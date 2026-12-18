import {
  LEGACY_PLAYER_PROGRESS_CATALOG_ID,
  type DomainPlayerSeasonProgress
} from "../../shared/domain";
import type { SeasonLootCatalog } from "../../shared/lootCatalog";
import type { Player } from "../store/useRaidStore";

const EMPTY_PROGRESS: DomainPlayerSeasonProgress = {
  isGeared: false,
  obtainedLootDifficulties: {}
};

export function getPlayerSeasonProgress(
  player: Player,
  catalogOrSeasonId: Pick<SeasonLootCatalog, "id"> | string
): DomainPlayerSeasonProgress {
  const seasonId = typeof catalogOrSeasonId === "string" ? catalogOrSeasonId : catalogOrSeasonId.id;
  const explicit = player.seasonProgress?.[seasonId];
  if (explicit) return explicit;
  if (seasonId !== LEGACY_PLAYER_PROGRESS_CATALOG_ID) return EMPTY_PROGRESS;
  const obtainedLootDifficulties = { ...(player.obtainedLootDifficulties ?? {}) };
  for (const itemId of player.obtainedLootItemIds ?? []) {
    if (!obtainedLootDifficulties[itemId]) obtainedLootDifficulties[itemId] = "Heroic";
  }
  return {
    isGeared: player.isGeared,
    obtainedLootDifficulties
  };
}

export function getPlayerSeasonTierPieces(player: Player, catalog: SeasonLootCatalog): number | null {
  if (catalog.tierItemIds?.length) {
    const tierIds = new Set(catalog.tierItemIds);
    const equippedTierIds = new Set((player.cachedGear?.items ?? [])
      .map((item) => item.itemId)
      .filter((itemId): itemId is number => itemId != null && tierIds.has(itemId)));
    return Math.min(5, equippedTierIds.size);
  }
  if (catalog.id === LEGACY_PLAYER_PROGRESS_CATALOG_ID) return player.tierPieces;
  return 0;
}

/** Projects legacy player fields onto the selected season without discarding equipped gear. */
export function scopePlayerToLootSeason(player: Player, catalog: SeasonLootCatalog): Player {
  const progress = getPlayerSeasonProgress(player, catalog);
  const obtainedLootDifficulties = { ...progress.obtainedLootDifficulties };
  return {
    ...player,
    tierPieces: getPlayerSeasonTierPieces(player, catalog),
    isGeared: progress.isGeared,
    obtainedLootItemIds: Object.keys(obtainedLootDifficulties),
    obtainedLootDifficulties
  };
}

export function scopePlayersToLootSeason(players: Player[], catalog: SeasonLootCatalog): Player[] {
  return players.map((player) => scopePlayerToLootSeason(player, catalog));
}

const scopedMapCache = new WeakMap<Map<string, Player>, Map<string, Map<string, Player>>>();

export function scopePlayerMapToLootSeason(
  playersById: Map<string, Player>,
  catalog: SeasonLootCatalog
): Map<string, Player> {
  let catalogs = scopedMapCache.get(playersById);
  if (!catalogs) {
    catalogs = new Map();
    scopedMapCache.set(playersById, catalogs);
  }
  const key = `${catalog.id}@${catalog.version}`;
  const cached = catalogs.get(key);
  if (cached) return cached;
  const scoped = new Map(Array.from(playersById, ([playerId, player]) => [
    playerId,
    scopePlayerToLootSeason(player, catalog)
  ]));
  catalogs.set(key, scoped);
  return scoped;
}
