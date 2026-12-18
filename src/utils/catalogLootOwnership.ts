import type { CatalogDifficulty, CatalogLootItem, SeasonLootCatalog } from "../../shared/lootCatalog";
import type { Player } from "../store/useRaidStore";
import { getPlayerSeasonProgress } from "./playerSeasonProgress";

const DIFFICULTY_RANK: Record<CatalogDifficulty, number> = {
  Normal: 1,
  Heroic: 2,
  Mythic: 3
};

export interface EquippedCatalogItem {
  difficulty: CatalogDifficulty;
  itemLevel: number;
}

function normalized(value: string | null | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("en-US");
}

export function difficultyAbbreviation(difficulty: CatalogDifficulty): "N" | "H" | "M" {
  if (difficulty === "Normal") return "N";
  if (difficulty === "Heroic") return "H";
  return "M";
}

export function difficultyMeets(owned: CatalogDifficulty | null, target: CatalogDifficulty): boolean {
  return owned !== null && DIFFICULTY_RANK[owned] >= DIFFICULTY_RANK[target];
}

export function manualLootDifficulty(
  player: Player,
  itemId: string,
  catalog?: Pick<SeasonLootCatalog, "id">
): CatalogDifficulty | null {
  const difficulties = catalog
    ? getPlayerSeasonProgress(player, catalog).obtainedLootDifficulties
    : player.obtainedLootDifficulties;
  const explicit = difficulties?.[itemId];
  if (explicit && explicit in DIFFICULTY_RANK) return explicit;
  return !catalog && player.obtainedLootItemIds.includes(itemId) ? "Heroic" : null;
}

export function equippedCatalogItem(
  player: Player,
  item: CatalogLootItem,
  itemLevels: Record<CatalogDifficulty, number>
): EquippedCatalogItem | null {
  const matches = (player.cachedGear?.items ?? []).filter((equipped) =>
    (item.wowItemId != null && equipped.itemId === item.wowItemId) ||
    normalized(equipped.name) === normalized(item.name)
  );
  if (matches.length === 0) return null;
  const itemLevel = Math.max(...matches.map((match) => match.itemLevel).filter(Number.isFinite));
  const difficulty: CatalogDifficulty = itemLevel >= itemLevels.Mythic
    ? "Mythic"
    : itemLevel >= itemLevels.Heroic ? "Heroic" : "Normal";
  return { difficulty, itemLevel };
}

export function resolvedLootDifficulty(
  player: Player,
  item: CatalogLootItem,
  itemLevels: Record<CatalogDifficulty, number>,
  catalog?: Pick<SeasonLootCatalog, "id">
): { difficulty: CatalogDifficulty; source: "manual" | "armory"; itemLevel?: number } | null {
  const manual = manualLootDifficulty(player, item.id, catalog);
  if (manual) return { difficulty: manual, source: "manual" };
  const equipped = equippedCatalogItem(player, item, itemLevels);
  return equipped ? { ...equipped, source: "armory" } : null;
}
