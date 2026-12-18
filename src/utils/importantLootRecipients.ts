import type { CatalogDifficulty, CatalogLootItem, CatalogSlot, SeasonLootCatalog } from "../../shared/lootCatalog";
import type { Player, Raid } from "../store/useRaidStore";
import type { TierPriority } from "./classColors";
import {
  catalogUpgradeTracks,
  itemHasProfilePreference,
  itemNeedScore,
  playerSeasonTierSlots,
  itemProfilePreference,
  playerCatalogBisRank,
  selectedCatalogDrops,
  type ItemProfilePreference,
  type OptimizationContext
} from "./itemLootOptimizer";
import { getPlayerSavedBossKeys, savedBossKey } from "./boardSaves";
import { getPlayerTrinketDemand, getPlayerTrinketPlan, type TrinketNeedKind } from "./trinketDemand";

export interface ImportantLootRecipient {
  playerId: string;
  name: string;
  className: string;
  color: string;
  priority: TierPriority | null;
  score: number;
  needLabel: string;
  primaryTarget: boolean;
  alternativeTarget: boolean;
  bisRank: number | null;
  profilePreference: ItemProfilePreference;
  criticalTarget: boolean;
  fallbackTarget: boolean;
}

export interface ImportantLootRaidRecipients {
  raidId: string;
  raidName: string;
  recipients: ImportantLootRecipient[];
  activeRecipients: number;
  primaryActiveRecipients: number;
  preferredPrimaryActiveRecipients: number;
  criticalActiveRecipients: number;
  fallbackPriority: TierPriority | null;
  fallbackRecipients: number;
  primaryFallbackRecipients: number;
  preferredPrimaryFallbackRecipients: number;
  criticalFallbackRecipients: number;
}

export interface ImportantLootItemRecipients {
  item: CatalogLootItem;
  bossId: string;
  bossName: string;
  instance: string;
  difficulty: CatalogDifficulty;
  itemLevel: number;
  guaranteedPerKill: number | null;
  important: boolean;
  raids: ImportantLootRaidRecipients[];
}

const TRINKET_NEED_LABELS: Record<TrinketNeedKind, string> = {
  "first-copy": "1-я BiS",
  "second-copy": "2-я BiS",
  "rank-upgrade": "замена альтернативы",
  upgrade: "апгрейд BiS",
  placeholder: "временная",
  complete: "закрыто"
};

function lootPriority(player: Player): TierPriority | null {
  if (player.lootPriority != null) return player.lootPriority;
  const parsed = Number.parseInt(player.tierToken?.slice(1) ?? "", 10);
  return parsed >= 1 && parsed <= 8 ? parsed as TierPriority : null;
}

function normalizedEquippedSlot(slot: string): CatalogSlot | null {
  const normalized = slot.trim().toUpperCase();
  const direct: Record<string, CatalogSlot> = {
    HEAD: "head", NECK: "neck", SHOULDER: "shoulder", SHOULDERS: "shoulder",
    BACK: "back", CLOAK: "back", CHEST: "chest", WRIST: "wrist", WRISTS: "wrist",
    HANDS: "hands", WAIST: "waist", LEGS: "legs", FEET: "feet",
    MAIN_HAND: "main_hand", OFF_HAND: "off_hand"
  };
  if (direct[normalized]) return direct[normalized];
  if (normalized.startsWith("FINGER")) return "finger";
  if (normalized.startsWith("TRINKET")) return "trinket";
  return null;
}

function equippedLevel(player: Player, slot: CatalogSlot): number | null {
  const levels = (player.cachedGear?.items ?? [])
    .filter((item) => normalizedEquippedSlot(item.slot) === slot)
    .map((item) => item.itemLevel)
    .filter((level) => Number.isFinite(level) && level > 0)
    .sort((left, right) => left - right);
  if (levels.length > 0) return levels[0];
  return player.averageItemLevel ?? null;
}

function genericNeedLabel(
  player: Player,
  item: CatalogLootItem,
  targetLevel: number,
  bisRank: number | null,
  catalog: SeasonLootCatalog,
  ceilingLevel: number
): string {
  if (item.kind === "tier" && playerSeasonTierSlots(player, catalog)?.has(item.slot)) {
    return `тир уже в слоте · до ${ceilingLevel}`;
  }
  if (item.kind === "curio") {
    const pieces = player.tierPieces ?? 0;
    if (pieces === 1) return "до 2-set";
    if (pieces === 3) return "до 4-set";
    return `тир ${pieces}/5`;
  }
  const currentLevel = equippedLevel(player, item.slot);
  const prefix = bisRank === 1 ? "BiS · " : bisRank === 2 ? "цель · " : "";
  const target = ceilingLevel > targetLevel ? `${targetLevel} (↑${ceilingLevel})` : `${targetLevel}`;
  return currentLevel ? `${prefix}ilvl ${currentLevel} → ${target}` : `${prefix}нужен слот · ${target}`;
}

function playersInRaid(raid: Raid, playersById: Map<string, Player>): Player[] {
  return [...raid.tanks, ...raid.healers, ...raid.damagers]
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player));
}

export function buildImportantLootRecipients(
  catalog: SeasonLootCatalog,
  raids: Raid[],
  players: Player[],
  context: OptimizationContext,
  lootPriorityLimit: TierPriority
): ImportantLootItemRecipients[] {
  const playersById = new Map(players.map((player) => [player.id, player]));
  const planCache = new Map<string, ReturnType<typeof getPlayerTrinketPlan>>();
  const drops = selectedCatalogDrops({ ...context, catalog });
  const tracks = catalogUpgradeTracks(catalog);
  const savedKeysByPlayer = new Map(players.map((player) => [
    player.id,
    getPlayerSavedBossKeys(player, { now: context.now, region: context.region })
  ]));

  return drops.map((drop) => {
    const raidRecipients = raids.map((raid): ImportantLootRaidRecipients => {
      const recipients = playersInRaid(raid, playersById).flatMap((player): ImportantLootRecipient[] => {
        const planKey = `${player.id}\u0000${drop.difficulty}`;
        let plan = planCache.get(planKey);
        if (!plan && drop.item.kind === "trinket") {
          plan = getPlayerTrinketPlan(player, catalog, drop.difficulty);
          planCache.set(planKey, plan);
        }
        if (savedKeysByPlayer.get(player.id)?.has(savedBossKey(drop.instance, drop.difficulty, drop.bossName))) return [];
        const score = itemNeedScore(player, drop, catalog, plan);
        if (score <= 0) return [];
        const demand = drop.item.kind === "trinket"
          ? getPlayerTrinketDemand(player, catalog, drop.difficulty, drop.item.id, plan)
          : null;
        const bisRank = demand?.bisRank ?? playerCatalogBisRank(player, drop.item, catalog);
        const profilePreference = itemProfilePreference(player, drop.item);
        return [{
          playerId: player.id,
          name: player.name,
          className: player.class,
          color: player.color,
          priority: lootPriority(player),
          score,
          needLabel: demand ? TRINKET_NEED_LABELS[demand.needKind] : genericNeedLabel(
            player,
            drop.item,
            drop.itemLevel,
            bisRank,
            catalog,
            Math.max(drop.itemLevel, tracks.ceiling[drop.difficulty] ?? 0)
          ),
          primaryTarget: demand ? !demand.isAlternative : bisRank === 1,
          alternativeTarget: demand ? demand.isAlternative : bisRank != null && bisRank > 1,
          bisRank,
          profilePreference,
          criticalTarget: Boolean(
            (demand ? !demand.isAlternative : bisRank === 1)
            || ((drop.item.kind === "curio" || drop.item.kind === "tier")
              && (player.tierPieces ?? 0) < 4
              && !(drop.item.kind === "tier" && playerSeasonTierSlots(player, catalog)?.has(drop.item.slot)))
          ),
          fallbackTarget: false
        }];
      }).sort((left, right) =>
        (left.priority ?? 99) - (right.priority ?? 99)
        || Number(right.profilePreference === "preferred") - Number(left.profilePreference === "preferred")
        || Number(right.primaryTarget) - Number(left.primaryTarget)
        || right.score - left.score
        || left.name.localeCompare(right.name, "ru")
      );
      const active = recipients.filter((recipient) => recipient.priority != null && recipient.priority <= lootPriorityLimit);
      const hasPreferredProfile = itemHasProfilePreference(drop.item)
        && recipients.some((recipient) => recipient.profilePreference === "preferred");
      const activeClaimants = hasPreferredProfile
        ? active.filter((recipient) => recipient.profilePreference === "preferred")
        : active;
      const fallbackPriority = activeClaimants.length === 0
        ? recipients.reduce<TierPriority | null>((lowest, recipient) => {
            if (recipient.priority == null || recipient.priority <= lootPriorityLimit) return lowest;
            if (hasPreferredProfile && recipient.profilePreference !== "preferred") return lowest;
            return lowest == null || recipient.priority < lowest ? recipient.priority : lowest;
          }, null)
        : null;
      const recipientsWithFallback = recipients.map((recipient) => ({
        ...recipient,
        fallbackTarget: fallbackPriority != null
          && recipient.priority === fallbackPriority
          && (!hasPreferredProfile || recipient.profilePreference === "preferred")
      }));
      const fallback = recipientsWithFallback.filter((recipient) => recipient.fallbackTarget);
      return {
        raidId: raid.id,
        raidName: raid.name,
        recipients: recipientsWithFallback,
        activeRecipients: active.length,
        primaryActiveRecipients: active.filter((recipient) => recipient.primaryTarget).length,
        preferredPrimaryActiveRecipients: active.filter((recipient) =>
          recipient.primaryTarget && recipient.profilePreference !== "secondary"
        ).length,
        criticalActiveRecipients: active.filter((recipient) => recipient.criticalTarget).length,
        fallbackPriority,
        fallbackRecipients: fallback.length,
        primaryFallbackRecipients: fallback.filter((recipient) => recipient.primaryTarget).length,
        preferredPrimaryFallbackRecipients: fallback.filter((recipient) =>
          recipient.primaryTarget && recipient.profilePreference !== "secondary"
        ).length,
        criticalFallbackRecipients: fallback.filter((recipient) => recipient.criticalTarget).length
      };
    });
    const effectiveRecipients = raidRecipients.flatMap((raid) => raid.recipients.filter(
      (recipient) => (recipient.priority != null && recipient.priority <= lootPriorityLimit) || recipient.fallbackTarget
    ));
    return {
      item: drop.item,
      bossId: drop.bossId,
      bossName: drop.bossName,
      instance: drop.instance,
      difficulty: drop.difficulty,
      itemLevel: drop.itemLevel,
      guaranteedPerKill: drop.item.dropsPerKill ?? null,
      important: drop.item.kind === "curio"
        || drop.item.kind === "tier"
        || (drop.item.kind === "trinket" && effectiveRecipients.some((recipient) => recipient.primaryTarget))
        || (drop.item.kind === "weapon" && effectiveRecipients.length > 0)
        || effectiveRecipients.some((recipient) => recipient.primaryTarget),
      raids: raidRecipients
    };
  }).sort((left, right) => {
    const rank = (item: ImportantLootItemRecipients) => item.item.kind === "curio" ? 0
      : item.item.kind === "trinket" ? 1
        : item.item.kind === "tier" ? 2
          : item.item.kind === "weapon" ? 3
            : item.item.kind === "accessory" ? 4 : 5;
    return rank(left) - rank(right)
      || left.bossName.localeCompare(right.bossName, "ru")
      || left.item.name.localeCompare(right.item.name, "ru");
  });
}
