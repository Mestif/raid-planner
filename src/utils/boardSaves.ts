import type { BoardSaveFilter, Player, RaidLockout } from "../store/useRaidStore";
import {
  CURRENT_MIDNIGHT_RAIDS,
  TRACKED_RAID_DIFFICULTIES,
  getLastWeeklyResetAt,
  normalizeMidnightSaveFilter,
  normalizeRaidBossName
} from "../../shared/midnightRaids";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";

export function boardSaveFilterKey(filter: BoardSaveFilter): string {
  return `${filter.instance.trim().toLowerCase()}\u0000${filter.difficulty.trim().toLowerCase()}`;
}

export function getCatalogRaidInstances(catalog?: SeasonLootCatalog | null): string[] {
  if (!catalog) return [...CURRENT_MIDNIGHT_RAIDS];
  return [...new Set(catalog.bosses.map((boss) => boss.instance).filter(Boolean))];
}

export function filterBoardSaveFiltersForCatalog(
  filters: BoardSaveFilter[],
  catalog?: SeasonLootCatalog | null
): BoardSaveFilter[] {
  const allowed = new Set(getCatalogRaidInstances(catalog).map((instance) => instance.toLowerCase()));
  const result = new Map<string, BoardSaveFilter>();
  for (const filter of filters) {
    const normalized = normalizeMidnightSaveFilter(filter.instance, filter.difficulty);
    if (!normalized || !allowed.has(normalized.instance.toLowerCase())) continue;
    result.set(boardSaveFilterKey(normalized), normalized);
  }
  return [...result.values()];
}

export function getAvailableBoardSaveFilters(
  players: Player[],
  selected: BoardSaveFilter[],
  catalog?: SeasonLootCatalog | null
): BoardSaveFilter[] {
  const filters = new Map<string, BoardSaveFilter>();
  const catalogInstances = getCatalogRaidInstances(catalog);
  const allowedInstances = new Set(catalogInstances.map((instance) => instance.toLowerCase()));
  for (const instance of catalogInstances) {
    for (const difficulty of TRACKED_RAID_DIFFICULTIES) {
      const filter = { instance, difficulty };
      filters.set(boardSaveFilterKey(filter), filter);
    }
  }
  for (const normalized of filterBoardSaveFiltersForCatalog(selected, catalog)) {
    filters.set(boardSaveFilterKey(normalized), normalized);
  }
  for (const player of players) {
    for (const lockout of player.raidLockouts) {
      const filter = normalizeMidnightSaveFilter(lockout.instance, lockout.difficulty);
      if (filter && allowedInstances.has(filter.instance.toLowerCase())) {
        filters.set(boardSaveFilterKey(filter), filter);
      }
    }
  }
  const difficultyOrder = new Map([
    ["mythic", 0],
    ["heroic", 1],
    ["normal", 2],
    ["raid finder", 3]
  ]);
  const raidOrder = new Map<string, number>(catalogInstances.map((raid, index) => [raid, index]));
  return [...filters.values()].sort((left, right) => {
    const instance = (raidOrder.get(left.instance) ?? 10) - (raidOrder.get(right.instance) ?? 10);
    if (instance !== 0) return instance;
    return (difficultyOrder.get(left.difficulty.toLowerCase()) ?? 10) -
      (difficultyOrder.get(right.difficulty.toLowerCase()) ?? 10) ||
      left.difficulty.localeCompare(right.difficulty, "ru");
  });
}

export function getPlayerBoardSaveLockouts(player: Player, filters: BoardSaveFilter[]): RaidLockout[] {
  if (filters.length === 0) return [];
  const selected = new Set(filters
    .map((filter) => normalizeMidnightSaveFilter(filter.instance, filter.difficulty))
    .filter((filter): filter is BoardSaveFilter => filter !== null)
    .map(boardSaveFilterKey));
  const matching = new Map<string, RaidLockout>();
  for (const lockout of player.raidLockouts) {
    const normalized = normalizeMidnightSaveFilter(lockout.instance, lockout.difficulty);
    if (!normalized) continue;
    const key = boardSaveFilterKey(normalized);
    if (!selected.has(key)) continue;
    const current = matching.get(key);
    if (!current || lockout.killed > current.killed || lockout.lastKillAt > current.lastKillAt) {
      matching.set(key, { ...lockout, ...normalized });
    }
  }
  return [...matching.values()];
}

export function playerHasBoardSave(player: Player, filters: BoardSaveFilter[]): boolean {
  return getPlayerBoardSaveLockouts(player, filters).length > 0;
}

export function countPlayersWithBoardSave(
  players: Player[],
  playerIds: Set<string>,
  filters: BoardSaveFilter[]
): number {
  return players.reduce(
    (count, player) => count + Number(playerIds.has(player.id) && playerHasBoardSave(player, filters)),
    0
  );
}

export interface SaveClock {
  /** Evaluation time; lockouts killed before this week's reset are ignored. */
  now?: number;
  region?: string;
}

export function savedBossKey(instance: string, difficulty: string, bossName: string): string {
  return `${instance.trim().toLowerCase()}\u0000${difficulty.trim().toLowerCase()}\u0000${normalizeRaidBossName(bossName)}`;
}

/**
 * Bosses this character has already looted this lockout week. Retail raids use
 * personal boss lockouts for loot: a saved character can still help kill the
 * boss, but receives nothing from it. Stale Armory data from a previous week
 * is ignored instead of blocking loot forever.
 */
export function getPlayerSavedBossKeys(player: Player, clock: SaveClock = {}): Set<string> {
  const resetAt = getLastWeeklyResetAt(clock.region, clock.now ?? Date.now());
  const keys = new Set<string>();
  for (const lockout of player.raidLockouts ?? []) {
    const normalized = normalizeMidnightSaveFilter(lockout.instance, lockout.difficulty);
    if (!normalized) continue;
    if (lockout.bossDetails?.length) {
      for (const boss of lockout.bossDetails) {
        if (boss.killed && boss.lastKillAt >= resetAt) {
          keys.add(savedBossKey(normalized.instance, normalized.difficulty, boss.name));
        }
      }
    } else if (lockout.lastKillAt >= resetAt) {
      for (const bossName of lockout.bosses) {
        keys.add(savedBossKey(normalized.instance, normalized.difficulty, bossName));
      }
    }
  }
  return keys;
}
