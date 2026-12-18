import type { CatalogDifficulty, CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";
import type { BoardOptimizationMode, Player } from "../store/useRaidStore";
import { playerMatchesBisRule } from "./catalogBis";
import { difficultyMeets, resolvedLootDifficulty } from "./catalogLootOwnership";

export const BIS_TRINKET_SLOTS = 2;

export type TrinketNeedKind = "first-copy" | "second-copy" | "upgrade" | "rank-upgrade" | "placeholder" | "complete";

interface CatalogTrinketTarget {
  item: CatalogLootItem;
  itemLevels: Record<CatalogDifficulty, number>;
}

export interface PlayerTrinketTarget extends CatalogTrinketTarget {
  bisRank: number;
  isAlternative: boolean;
  ownedDifficulty: CatalogDifficulty | null;
}

export interface PlayerTrinketPlan {
  targetSlots: number;
  /** Owned true BiS targets (rank 1), regardless of difficulty. */
  ownedAnySlots: number;
  /** Owned true BiS targets (rank 1) at the board difficulty. */
  ownedTargetSlots: number;
  /** Physical trinket slots filled by either true BiS or temporary alternatives. */
  filledSlots: number;
  targets: PlayerTrinketTarget[];
}

export interface PlayerTrinketDemand {
  bisRank: number;
  isAlternative: boolean;
  needKind: TrinketNeedKind;
  ownedDifficulty: CatalogDifficulty | null;
  targetSlots: number;
  ownedAnySlots: number;
  ownedTargetSlots: number;
  filledSlots: number;
}

const catalogTargetsCache = new WeakMap<SeasonLootCatalog, Map<string, CatalogTrinketTarget>>();

function catalogTrinketTargets(catalog: SeasonLootCatalog): Map<string, CatalogTrinketTarget> {
  const cached = catalogTargetsCache.get(catalog);
  if (cached) return cached;
  const targets = new Map<string, CatalogTrinketTarget>();
  for (const boss of catalog.bosses) {
    for (const item of boss.items) {
      if (item.kind === "trinket") targets.set(item.id, { item, itemLevels: boss.itemLevel });
    }
  }
  catalogTargetsCache.set(catalog, targets);
  return targets;
}

export function targetDifficultyForMode(mode: BoardOptimizationMode): CatalogDifficulty {
  if (mode === "normal-split") return "Normal";
  if (mode === "mythic-progression") return "Mythic";
  return "Heroic";
}

export function getPlayerTrinketPlan(
  player: Player,
  catalog: SeasonLootCatalog,
  targetDifficulty: CatalogDifficulty
): PlayerTrinketPlan {
  const catalogTargets = catalogTrinketTargets(catalog);
  const ranksByItem = new Map<string, number>();
  for (const rule of catalog.bisRules) {
    const target = catalogTargets.get(rule.itemId);
    if (!target || !playerMatchesBisRule(player, rule)) continue;
    ranksByItem.set(rule.itemId, Math.min(ranksByItem.get(rule.itemId) ?? Number.POSITIVE_INFINITY, rule.rank));
  }

  const targets = Array.from(ranksByItem, ([itemId, bisRank]): PlayerTrinketTarget | null => {
    const target = catalogTargets.get(itemId);
    if (!target) return null;
    const owned = resolvedLootDifficulty(player, target.item, target.itemLevels, catalog);
    return { ...target, bisRank, isAlternative: bisRank > 1, ownedDifficulty: owned?.difficulty ?? null };
  }).filter((target): target is PlayerTrinketTarget => target !== null)
    .sort((left, right) => left.bisRank - right.bisRank || left.item.name.localeCompare(right.item.name, "en"));

  const targetSlots = Math.min(BIS_TRINKET_SLOTS, targets.length);
  const primaryTargets = targets.filter((target) => !target.isAlternative);
  const ownedAnySlots = Math.min(targetSlots, primaryTargets.filter((target) => target.ownedDifficulty !== null).length);
  const ownedTargetSlots = Math.min(targetSlots, targets.filter((target) =>
    !target.isAlternative && difficultyMeets(target.ownedDifficulty, targetDifficulty)
  ).length);
  const filledSlots = Math.min(targetSlots, targets.filter((target) => target.ownedDifficulty !== null).length);
  return { targetSlots, ownedAnySlots, ownedTargetSlots, filledSlots, targets };
}

export function getPlayerTrinketDemand(
  player: Player,
  catalog: SeasonLootCatalog,
  targetDifficulty: CatalogDifficulty,
  itemId: string,
  preparedPlan?: PlayerTrinketPlan
): PlayerTrinketDemand | null {
  const plan = preparedPlan ?? getPlayerTrinketPlan(player, catalog, targetDifficulty);
  const target = plan.targets.find((candidate) => candidate.item.id === itemId);
  if (!target || plan.targetSlots === 0) return null;

  let needKind: TrinketNeedKind;

  if (target.isAlternative) {
    // Alternatives only fill an empty physical slot. They are never upgraded and
    // never count toward true BiS completion.
    needKind = target.ownedDifficulty || plan.filledSlots >= plan.targetSlots ? "complete" : "placeholder";
  } else if (difficultyMeets(target.ownedDifficulty, targetDifficulty)) {
    needKind = "complete";
  } else if (target.ownedDifficulty) {
    needKind = plan.ownedTargetSlots >= plan.targetSlots ? "complete" : "upgrade";
  } else if (plan.ownedTargetSlots >= plan.targetSlots) {
    needKind = "complete";
  } else if (plan.filledSlots === 0) {
    needKind = "first-copy";
  } else if (plan.filledSlots < plan.targetSlots) {
    needKind = "second-copy";
  } else if (plan.ownedAnySlots < plan.targetSlots) {
    needKind = "rank-upgrade";
  } else {
    needKind = "upgrade";
  }

  return {
    bisRank: target.bisRank,
    isAlternative: target.isAlternative,
    needKind,
    ownedDifficulty: target.ownedDifficulty,
    targetSlots: plan.targetSlots,
    ownedAnySlots: plan.ownedAnySlots,
    ownedTargetSlots: plan.ownedTargetSlots,
    filledSlots: plan.filledSlots
  };
}

export function trinketDemandWeight(demand: PlayerTrinketDemand): number {
  if (demand.needKind === "second-copy") return 210;
  if (demand.needKind === "first-copy") return 180;
  if (demand.needKind === "rank-upgrade") return 105;
  if (demand.needKind === "upgrade") return 70;
  if (demand.needKind === "placeholder") return 20;
  return 0;
}

export function compareTrinketClaims(
  left: Pick<PlayerTrinketDemand, "needKind" | "bisRank"> & { priority: number | null; isGeared: boolean },
  right: Pick<PlayerTrinketDemand, "needKind" | "bisRank"> & { priority: number | null; isGeared: boolean }
): number {
  const needRank: Record<TrinketNeedKind, number> = {
    "second-copy": 0,
    "first-copy": 1,
    "rank-upgrade": 2,
    upgrade: 3,
    placeholder: 4,
    complete: 5
  };
  return Number(left.needKind === "complete") - Number(right.needKind === "complete") ||
    Number(left.isGeared) - Number(right.isGeared) ||
    (left.priority ?? 99) - (right.priority ?? 99) ||
    needRank[left.needKind] - needRank[right.needKind] ||
    left.bisRank - right.bisRank;
}
