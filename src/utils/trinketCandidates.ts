import type { BoardOptimizationMode, BoardSaveFilter, Player, Raid } from "../store/useRaidStore";
import type { CatalogBoss, CatalogDifficulty, CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";
import { getLootPriorityForPlayer } from "./splitOptimizer";
import {
  equippedCatalogItem,
  manualLootDifficulty
} from "./catalogLootOwnership";
import {
  compareTrinketClaims,
  getPlayerTrinketDemand,
  getPlayerTrinketPlan,
  targetDifficultyForMode,
  type TrinketNeedKind
} from "./trinketDemand";
import { scopePlayersToLootSeason } from "./playerSeasonProgress";

export interface TrinketSwapOption {
  raidId: string;
  raidName: string;
  swapWithPlayerId: string;
  swapWithPlayerName: string;
}

export interface TrinketCandidate {
  playerId: string;
  playerName: string;
  accountId: string;
  priority: number | null;
  bisRank: number;
  isAlternative: boolean;
  ownsItem: boolean;
  manuallyObtained: boolean;
  manualDifficulty: CatalogDifficulty | null;
  equippedFromArmory: boolean;
  equippedDifficulty: CatalogDifficulty | null;
  ownedDifficulty: CatalogDifficulty | null;
  needKind: TrinketNeedKind;
  bisTargetSlots: number;
  bisOwnedSlots: number;
  bisDifficultySlots: number;
  filledTrinketSlots: number;
  bossLocked: boolean;
  isGeared: boolean;
  swapOptions: TrinketSwapOption[];
}

export interface RaidTrinketCandidates {
  raidId: string;
  raidName: string;
  candidates: TrinketCandidate[];
}

export interface TrinketCandidateSummary {
  item: CatalogLootItem;
  bossId: string;
  bossName: string;
  instance: string;
  difficulty: CatalogDifficulty;
  targetKind: "bis" | "alternative" | "mixed";
  raids: RaidTrinketCandidates[];
}

function normalized(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("en-US");
}

function bossIsLocked(
  player: Player,
  boss: Pick<CatalogBoss, "instance" | "name">,
  difficulty: CatalogDifficulty
): boolean {
  return player.raidLockouts.some((lockout) => {
    if (normalized(lockout.instance) !== normalized(boss.instance) || normalized(lockout.difficulty) !== normalized(difficulty)) return false;
    if (lockout.bosses.some((name) => normalized(name) === normalized(boss.name))) return true;
    return lockout.total > 0 && lockout.killed >= lockout.total;
  });
}

function playersForRaid(raid: Raid, playersById: Map<string, Player>): Player[] {
  return [...raid.tanks, ...raid.healers, ...raid.damagers]
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player));
}

export function buildTrinketCandidateSummaries(
  catalog: SeasonLootCatalog,
  raids: Raid[],
  players: Player[],
  _saveFilters: BoardSaveFilter[] = [],
  targetBossIds: string[] = [],
  targetItemIds: string[] = [],
  mode: BoardOptimizationMode = "heroic-split"
): TrinketCandidateSummary[] {
  players = scopePlayersToLootSeason(players, catalog);
  const targetDifficulty = targetDifficultyForMode(mode);
  const playersById = new Map(players.map((player) => [player.id, player]));
  const plansByPlayer = new Map(players.map((player) => [
    player.id,
    getPlayerTrinketPlan(player, catalog, targetDifficulty)
  ]));
  const bisItemIds = new Set(catalog.bisRules.map((rule) => rule.itemId));
  const selectedBosses = new Set(targetBossIds);
  const selectedItems = new Set(targetItemIds);
  const hasTargets = selectedBosses.size > 0 || selectedItems.size > 0;
  const summaries = catalog.bosses.flatMap((boss) => boss.items.flatMap((item): TrinketCandidateSummary[] => {
    if (item.kind !== "trinket" || !bisItemIds.has(item.id)) return [];
    if (hasTargets && !selectedBosses.has(boss.id) && !selectedItems.has(item.id)) return [];
    const raidCandidates = raids.map((raid): RaidTrinketCandidates => {
      const candidates = playersForRaid(raid, playersById).flatMap((player): TrinketCandidate[] => {
        const demand = getPlayerTrinketDemand(
          player,
          catalog,
          targetDifficulty,
          item.id,
          plansByPlayer.get(player.id)
        );
        if (!demand) return [];
        const manualDifficulty = manualLootDifficulty(player, item.id, catalog);
        const equipped = equippedCatalogItem(player, item, boss.itemLevel);
        return [{
          playerId: player.id,
          playerName: player.name,
          accountId: player.accountId,
          priority: getLootPriorityForPlayer(player) || null,
          bisRank: demand.bisRank,
          isAlternative: demand.isAlternative,
          ownsItem: demand.ownedDifficulty !== null,
          manuallyObtained: manualDifficulty !== null,
          manualDifficulty,
          equippedFromArmory: equipped !== null,
          equippedDifficulty: equipped?.difficulty ?? null,
          ownedDifficulty: demand.ownedDifficulty,
          needKind: demand.needKind,
          bisTargetSlots: demand.targetSlots,
          bisOwnedSlots: demand.ownedAnySlots,
          bisDifficultySlots: demand.ownedTargetSlots,
          filledTrinketSlots: demand.filledSlots,
          bossLocked: bossIsLocked(player, boss, targetDifficulty),
          isGeared: player.isGeared,
          swapOptions: []
        }];
      }).sort((left, right) => compareTrinketClaims(left, right) || left.playerName.localeCompare(right.playerName, "ru"));
      return { raidId: raid.id, raidName: raid.name, candidates };
    });

    for (const sourceRaid of raidCandidates) {
      for (const candidate of sourceRaid.candidates) {
        if (candidate.needKind === "complete" || candidate.bossLocked || candidate.isGeared) continue;
        const player = playersById.get(candidate.playerId);
        if (!player) continue;
        for (const targetRaid of raidCandidates) {
          if (targetRaid.raidId === sourceRaid.raidId) continue;
          const targetLayoutRaid = raids.find((raid) => raid.id === targetRaid.raidId);
          if (!targetLayoutRaid) continue;
          const swapWith = playersForRaid(targetLayoutRaid, playersById).find((other) => other.accountId === player.accountId);
          if (!swapWith) continue;
          const blockingClaim = targetRaid.candidates.some((other) =>
            other.accountId !== candidate.accountId &&
            other.needKind !== "complete" &&
            compareTrinketClaims(other, candidate) <= 0
          );
          if (blockingClaim) continue;
          candidate.swapOptions.push({
            raidId: targetRaid.raidId,
            raidName: targetRaid.raidName,
            swapWithPlayerId: swapWith.id,
            swapWithPlayerName: swapWith.name
          });
        }
      }
    }
    const itemRanks = catalog.bisRules.filter((rule) => rule.itemId === item.id).map((rule) => rule.rank);
    const hasBisRules = itemRanks.some((rank) => rank === 1);
    const hasAlternativeRules = itemRanks.some((rank) => rank > 1);
    const targetKind = hasBisRules && hasAlternativeRules ? "mixed" : hasBisRules ? "bis" : "alternative";
    return [{ item, bossId: boss.id, bossName: boss.name, instance: boss.instance, difficulty: targetDifficulty, targetKind, raids: raidCandidates }];
  }));
  return summaries.sort((left, right) =>
    left.instance.localeCompare(right.instance, "en") ||
    left.bossName.localeCompare(right.bossName, "en") ||
    left.item.name.localeCompare(right.item.name, "en")
  );
}
