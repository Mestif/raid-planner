import {
  LEGACY_PLAYER_PROGRESS_CATALOG_ID,
  type DomainBoard,
  type DomainPlayer,
  type DomainRaid
} from "./domain";
import type { SeasonLootCatalog } from "./lootCatalog";

type UnknownRecord = Record<string, unknown>;

export const OPTIMIZATION_MODEL_VERSION = "2026-08-23-item-first-splits-v2";

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function gearSignature(player: DomainPlayer): Array<Record<string, unknown>> {
  if (!isRecord(player.cachedGear) || !Array.isArray(player.cachedGear.items)) return [];
  return player.cachedGear.items
    .filter(isRecord)
    .map((item) => ({
      itemId: typeof item.itemId === "number" ? item.itemId : null,
      name: typeof item.name === "string" ? item.name : "",
      slot: typeof item.slot === "string" ? item.slot : "",
      itemLevel: typeof item.itemLevel === "number" ? item.itemLevel : null
    }))
    .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right), "en"));
}

function seasonTierPieces(player: DomainPlayer, catalog?: SeasonLootCatalog | null): number | null {
  if (catalog?.tierItemIds?.length && isRecord(player.cachedGear) && Array.isArray(player.cachedGear.items)) {
    const tierIds = new Set(catalog.tierItemIds);
    return Math.min(5, new Set(player.cachedGear.items
      .filter(isRecord)
      .map((item) => item.itemId)
      .filter((itemId): itemId is number => typeof itemId === "number" && tierIds.has(itemId))).size);
  }
  if (!catalog || catalog.id === LEGACY_PLAYER_PROGRESS_CATALOG_ID) return player.tierPieces ?? null;
  return 0;
}

function legacyObtainedLoot(player: DomainPlayer): Record<string, DomainPlayer["obtainedLootDifficulties"][string]> {
  const difficulties = { ...(player.obtainedLootDifficulties ?? {}) };
  for (const itemId of player.obtainedLootItemIds ?? []) {
    if (!difficulties[itemId]) difficulties[itemId] = "Heroic";
  }
  return difficulties;
}

export function boardOptimizationSignature(
  board: DomainBoard | undefined,
  raids: DomainRaid[],
  players: DomainPlayer[],
  catalog?: SeasonLootCatalog | null
): string {
  const playerIds = [...new Set(raids.flatMap((raid) => [
    ...(raid.tanks ?? []),
    ...(raid.healers ?? []),
    ...(raid.damagers ?? [])
  ]).filter(Boolean))].sort();
  const playersById = new Map(players.map((player) => [player.id, player]));
  return JSON.stringify({
    optimizationModel: OPTIMIZATION_MODEL_VERSION,
    optimizationMode: board?.optimizationMode ?? "heroic-split",
    lootPriorityLimit: board?.lootPriorityLimit ?? 1,
    lootCatalog: catalog ? `${catalog.id}@${catalog.version}` : null,
    lootTargetBossIds: board?.lootTargetBossIds ?? [],
    lootTargetItemIds: board?.lootTargetItemIds ?? [],
    saveFilters: board?.saveFilters ?? [],
    raids: raids.map((raid) => ({
      id: raid.id,
      tanks: raid.tanks,
      damagers: raid.damagers,
      healers: raid.healers
    })),
    players: playerIds.flatMap((playerId) => {
      const player = playersById.get(playerId);
      if (!player) return [];
      const progress = catalog
        ? player.seasonProgress?.[catalog.id]
          ?? (catalog.id === LEGACY_PLAYER_PROGRESS_CATALOG_ID
            ? { isGeared: player.isGeared, obtainedLootDifficulties: legacyObtainedLoot(player) }
            : { isGeared: false, obtainedLootDifficulties: {} })
        : { isGeared: player.isGeared, obtainedLootDifficulties: legacyObtainedLoot(player) };
      return [{
        id: player.id,
        class: player.class ?? "",
        lootPriority: player.lootPriority ?? null,
        tierToken: player.tierToken ?? null,
        averageItemLevel: player.averageItemLevel ?? null,
        tierPieces: seasonTierPieces(player, catalog),
        isGeared: progress.isGeared === true,
        lootProfile: player.lootProfile,
        specialization: player.specialization ?? null,
        obtainedLootItemIds: Object.keys(progress.obtainedLootDifficulties).sort(),
        obtainedLootDifficulties: Object.entries(progress.obtainedLootDifficulties).sort(([left], [right]) => left.localeCompare(right)),
        gear: gearSignature(player)
      }];
    })
  });
}
