export const LOOT_CATALOG_SCHEMA_VERSION = 1;

export type CatalogDifficulty = "Normal" | "Heroic" | "Mythic";
export type CatalogArmorType = "Cloth" | "Leather" | "Mail" | "Plate";
export type CatalogPrimaryStat = "Agility" | "Strength" | "Intellect";
export type CatalogLootProfile = "tank" | "melee" | "caster" | "ranged" | "healer";
export type CatalogSlot =
  | "head" | "neck" | "shoulder" | "back" | "chest" | "wrist"
  | "hands" | "waist" | "legs" | "feet" | "finger" | "trinket"
  | "main_hand" | "off_hand";
export type CatalogItemKind = "armor" | "accessory" | "weapon" | "trinket" | "tier" | "curio";

export interface CatalogLootItem {
  /** Stable season-local identifier used by board targets and BiS rules. */
  id: string;
  /** Blizzard item id, used to detect ownership from cached Armory gear. */
  wowItemId?: number;
  /** Optional CDN image; cached Armory gear is used as a fallback when absent. */
  iconUrl?: string;
  name: string;
  kind: CatalogItemKind;
  slot: CatalogSlot;
  armorType?: CatalogArmorType;
  profiles?: CatalogLootProfile[];
  /** Relative recipient value inside the eligible profile pool. Omitted profiles use 1. */
  profileWeights?: Partial<Record<CatalogLootProfile, number>>;
  /** Primary attributes shown on a weapon. Used to reject technically equippable but useless weapons. */
  primaryStats?: CatalogPrimaryStat[];
  weaponType?: string;
  eligibleClasses?: string[];
  eligibleSpecializations?: string[];
  /** Guaranteed/independent quantity from one boss kill, outside the shared equipment pool. */
  dropsPerKill?: number;
}

export interface CatalogBoss {
  id: string;
  instance: string;
  name: string;
  itemLevel: Record<CatalogDifficulty, number>;
  items: CatalogLootItem[];
}

export interface CatalogBisRule {
  id: string;
  itemId: string;
  /** 1 is a true BiS target; larger values are temporary, lower-priority alternatives. */
  rank: 1 | 2 | 3 | 4 | 5;
  classes?: string[];
  specializations?: string[];
  armorTypes?: CatalogArmorType[];
  lootProfiles?: CatalogLootProfile[];
  notes?: string;
}

export interface SeasonLootCatalog {
  schemaVersion: typeof LOOT_CATALOG_SCHEMA_VERSION;
  id: string;
  version: string;
  name: string;
  season: string;
  /** Equippable class-set item ids for this season. Used to ignore tier from previous seasons. */
  tierItemIds?: number[];
  /** Max upgrade level per raid difficulty track. Defaults to the first boss level + 16. */
  upgradeCeilings?: Partial<Record<CatalogDifficulty, number>>;
  bosses: CatalogBoss[];
  bisRules: CatalogBisRule[];
}

type UnknownRecord = Record<string, unknown>;

const DIFFICULTIES: CatalogDifficulty[] = ["Normal", "Heroic", "Mythic"];
const ARMOR_TYPES: CatalogArmorType[] = ["Cloth", "Leather", "Mail", "Plate"];
const PRIMARY_STATS: CatalogPrimaryStat[] = ["Agility", "Strength", "Intellect"];
const LOOT_PROFILES: CatalogLootProfile[] = ["tank", "melee", "caster", "ranged", "healer"];
const SLOTS: CatalogSlot[] = [
  "head", "neck", "shoulder", "back", "chest", "wrist", "hands", "waist", "legs", "feet",
  "finger", "trinket", "main_hand", "off_hand"
];
const ITEM_KINDS: CatalogItemKind[] = ["armor", "accessory", "weapon", "trinket", "tier", "curio"];

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanString(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanHttpUrl(value: unknown): string {
  const raw = cleanString(value, 2_000);
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

function cleanStringArray(value: unknown, maxEntries = 40): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((entry) => cleanString(entry, 100)).filter(Boolean))].slice(0, maxEntries);
}

function cleanPositiveIntegerArray(value: unknown, maxEntries = 500): number[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .map((entry) => Number(entry))
    .filter((entry) => Number.isSafeInteger(entry) && entry > 0))]
    .slice(0, maxEntries);
}

function enumValue<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : null;
}

function enumArray<T extends string>(value: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((entry) => {
    const normalized = enumValue(entry, allowed);
    return normalized ? [normalized] : [];
  }))];
}

function normalizeProfileWeights(value: unknown): Partial<Record<CatalogLootProfile, number>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(LOOT_PROFILES.flatMap((profile) => {
    const weight = Number(value[profile]);
    return Number.isFinite(weight) && weight > 0 && weight <= 5
      ? [[profile, Math.round(weight * 100) / 100] as const]
      : [];
  }));
}

function normalizeItem(value: unknown): CatalogLootItem | null {
  if (!isRecord(value)) return null;
  const id = cleanString(value.id, 120);
  const name = cleanString(value.name, 240);
  const kind = enumValue(value.kind, ITEM_KINDS);
  const slot = enumValue(value.slot, SLOTS);
  if (!id || !name || !kind || !slot) return null;
  const wowItemId = Number(value.wowItemId);
  const iconUrl = cleanHttpUrl(value.iconUrl);
  const armorType = enumValue(value.armorType, ARMOR_TYPES);
  const profiles = enumArray(value.profiles, LOOT_PROFILES);
  const profileWeights = normalizeProfileWeights(value.profileWeights);
  const primaryStats = enumArray(value.primaryStats, PRIMARY_STATS);
  const eligibleClasses = cleanStringArray(value.eligibleClasses);
  const eligibleSpecializations = cleanStringArray(value.eligibleSpecializations, 80);
  const weaponType = cleanString(value.weaponType, 100);
  const dropsPerKill = Number(value.dropsPerKill);
  return {
    id,
    name,
    kind,
    slot,
    ...(Number.isSafeInteger(wowItemId) && wowItemId > 0 ? { wowItemId } : {}),
    ...(iconUrl ? { iconUrl } : {}),
    ...(armorType ? { armorType } : {}),
    ...(profiles.length > 0 ? { profiles } : {}),
    ...(Object.keys(profileWeights).length > 0 ? { profileWeights } : {}),
    ...(primaryStats.length > 0 ? { primaryStats } : {}),
    ...(weaponType ? { weaponType } : {}),
    ...(eligibleClasses.length > 0 ? { eligibleClasses } : {}),
    ...(eligibleSpecializations.length > 0 ? { eligibleSpecializations } : {}),
    ...(Number.isFinite(dropsPerKill) && dropsPerKill > 0 && dropsPerKill <= 10
      ? { dropsPerKill: Math.round(dropsPerKill * 100) / 100 }
      : {})
  };
}

function normalizeBoss(value: unknown, itemIds: Set<string>): CatalogBoss | null {
  if (!isRecord(value) || !isRecord(value.itemLevel)) return null;
  const rawItemLevel = value.itemLevel;
  const id = cleanString(value.id, 120);
  const instance = cleanString(value.instance, 200);
  const name = cleanString(value.name, 200);
  if (!id || !instance || !name || !Array.isArray(value.items)) return null;
  const itemLevel = Object.fromEntries(DIFFICULTIES.map((difficulty) => {
    const level = Number(rawItemLevel[difficulty]);
    return [difficulty, Number.isFinite(level) && level > 0 ? Math.round(level) : 0];
  })) as Record<CatalogDifficulty, number>;
  if (DIFFICULTIES.some((difficulty) => itemLevel[difficulty] <= 0)) return null;
  const items: CatalogLootItem[] = [];
  for (const rawItem of value.items.slice(0, 300)) {
    const normalized = normalizeItem(rawItem);
    if (!normalized || itemIds.has(normalized.id)) return null;
    itemIds.add(normalized.id);
    items.push(normalized);
  }
  if (items.length === 0) return null;
  return { id, instance, name, itemLevel, items };
}

function normalizeBisRule(value: unknown, itemIds: Set<string>): CatalogBisRule | null {
  if (!isRecord(value)) return null;
  const id = cleanString(value.id, 140);
  const itemId = cleanString(value.itemId, 120);
  const rank = Number(value.rank);
  if (!id || !itemIds.has(itemId) || !Number.isInteger(rank) || rank < 1 || rank > 5) return null;
  const classes = cleanStringArray(value.classes);
  const specializations = cleanStringArray(value.specializations);
  const armorTypes = enumArray(value.armorTypes, ARMOR_TYPES);
  const lootProfiles = enumArray(value.lootProfiles, LOOT_PROFILES);
  const notes = cleanString(value.notes, 500);
  return {
    id,
    itemId,
    rank: rank as CatalogBisRule["rank"],
    ...(classes.length > 0 ? { classes } : {}),
    ...(specializations.length > 0 ? { specializations } : {}),
    ...(armorTypes.length > 0 ? { armorTypes } : {}),
    ...(lootProfiles.length > 0 ? { lootProfiles } : {}),
    ...(notes ? { notes } : {})
  };
}

export function normalizeSeasonLootCatalog(value: unknown): SeasonLootCatalog | null {
  if (!isRecord(value)) return null;
  const id = cleanString(value.id, 120);
  const version = cleanString(value.version, 80);
  const name = cleanString(value.name, 200);
  const season = cleanString(value.season, 120);
  const tierItemIds = cleanPositiveIntegerArray(value.tierItemIds);
  if (!id || !version || !name || !season || !Array.isArray(value.bosses)) return null;
  const rawCeilings = isRecord(value.upgradeCeilings) ? value.upgradeCeilings : {};
  const upgradeCeilings = Object.fromEntries(DIFFICULTIES.flatMap((difficulty) => {
    const level = Number(rawCeilings[difficulty]);
    return Number.isFinite(level) && level > 0 && level < 10_000 ? [[difficulty, Math.round(level)]] : [];
  })) as Partial<Record<CatalogDifficulty, number>>;
  const bossIds = new Set<string>();
  const itemIds = new Set<string>();
  const bosses: CatalogBoss[] = [];
  for (const rawBoss of value.bosses.slice(0, 100)) {
    const normalized = normalizeBoss(rawBoss, itemIds);
    if (!normalized || bossIds.has(normalized.id)) return null;
    bossIds.add(normalized.id);
    bosses.push(normalized);
  }
  if (bosses.length === 0) return null;
  const ruleIds = new Set<string>();
  const bisRules: CatalogBisRule[] = [];
  for (const rawRule of (Array.isArray(value.bisRules) ? value.bisRules : []).slice(0, 10_000)) {
    const normalized = normalizeBisRule(rawRule, itemIds);
    if (!normalized || ruleIds.has(normalized.id)) return null;
    ruleIds.add(normalized.id);
    bisRules.push(normalized);
  }
  return {
    schemaVersion: LOOT_CATALOG_SCHEMA_VERSION,
    id,
    version,
    name,
    season,
    ...(tierItemIds.length > 0 ? { tierItemIds } : {}),
    ...(Object.keys(upgradeCeilings).length > 0 ? { upgradeCeilings } : {}),
    bosses,
    bisRules
  };
}
