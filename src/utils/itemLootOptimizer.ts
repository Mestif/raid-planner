import type { BoardOptimizationMode, BoardSaveFilter, Player, Raid } from "../store/useRaidStore";
import type { TierPriority } from "./classColors";
import { getArmorForClass, getTierPriority } from "./playerLoot";
import {
  MIDNIGHT_SEASON_LOOT_CATALOG
} from "../../shared/midnightLootCatalog";
import type {
  CatalogDifficulty,
  CatalogLootItem,
  CatalogSlot,
  SeasonLootCatalog
} from "../../shared/lootCatalog";
import { difficultyMeets, equippedCatalogItem, manualLootDifficulty } from "./catalogLootOwnership";
import {
  getPlayerTrinketDemand,
  getPlayerTrinketPlan,
  targetDifficultyForMode,
  trinketDemandWeight,
  type PlayerTrinketPlan
} from "./trinketDemand";
import { scopePlayerMapToLootSeason, scopePlayerToLootSeason } from "./playerSeasonProgress";
import { getCompatibleLootProfiles, inferLootProfileFromSpecialization } from "../../shared/armory";
import { playerMatchesBisRule } from "./catalogBis";
import { getPlayerSavedBossKeys, savedBossKey } from "./boardSaves";
import { getLastWeeklyResetAt } from "../../shared/midnightRaids";

export type OptimizationMode = BoardOptimizationMode;

export interface OptimizationContext {
  saveFilters?: BoardSaveFilter[];
  boardName?: string;
  mode?: OptimizationMode;
  catalog?: SeasonLootCatalog;
  targetBossIds?: string[];
  targetItemIds?: string[];
  lootPriorityLimit?: TierPriority;
  /** Evaluation time for weekly boss saves (defaults to now). */
  now?: number;
  /** Blizzard region that defines the weekly reset (defaults to EU). */
  region?: string;
}

export interface SelectedCatalogDrop {
  bossId: string;
  bossName: string;
  instance: string;
  difficulty: CatalogDifficulty;
  itemLevel: number;
  itemLevels: Record<CatalogDifficulty, number>;
  item: CatalogLootItem;
}

export interface ItemPriorityMetrics {
  priority: TierPriority;
  /** Selected primary BiS targets that could cover another raid at this priority. */
  avoidablePrimaryBisGaps: number;
  utility: number;
  tierUtility: number;
  trinketUtility: number;
  otherUtility: number;
  opportunityDrops: number;
  coveredDrops: number;
  missedDrops: number;
  recipientCapacity: number;
  demandSpread: number;
  unknownProfiles: number;
}

export interface ItemLootMetrics {
  catalogId: string;
  catalogVersion: string;
  mode: OptimizationMode;
  selectedBosses: number;
  selectedItems: number;
  expectedDrops: number;
  expectedUsefulLoot: number;
  /** Expected items without any eligible gearing recipient. */
  wasteRisk: number;
  /** Character-boss pairs already looted this week: no loot and no extra drop. */
  savedBossKills: number;
  trinkets: TrinketProgressMetrics;
  priorities: ItemPriorityMetrics[];
}

export interface TrinketProgressSlice {
  characters: number;
  targetSlots: number;
  anyVersionSlots: number;
  difficultySlots: number;
}

export interface TrinketProgressMetrics extends TrinketProgressSlice {
  difficulty: CatalogDifficulty;
  mains: TrinketProgressSlice;
}

const TIER_SLOTS: CatalogSlot[] = ["head", "shoulder", "chest", "hands", "legs"];
const WEAPON_CLASSES: Record<string, string[]> = {
  bow: ["Hunter"],
  gun: ["Hunter"],
  warglaive: ["Demon Hunter"],
  shield: ["Warrior", "Paladin", "Shaman"],
  dagger: ["Rogue", "Priest", "Shaman", "Mage", "Warlock", "Druid", "Demon Hunter", "Evoker"],
  "fist weapon": ["Warrior", "Hunter", "Rogue", "Shaman", "Monk", "Druid", "Demon Hunter"],
  polearm: ["Warrior", "Paladin", "Hunter", "Death Knight", "Monk", "Druid"],
  staff: ["Warrior", "Hunter", "Priest", "Shaman", "Mage", "Warlock", "Monk", "Druid", "Evoker"],
  "one-hand sword": ["Warrior", "Paladin", "Hunter", "Rogue", "Death Knight", "Mage", "Warlock", "Monk", "Demon Hunter"],
  "one-hand axe": ["Warrior", "Paladin", "Hunter", "Rogue", "Death Knight", "Shaman", "Monk", "Demon Hunter"],
  "one-hand mace": ["Warrior", "Paladin", "Priest", "Shaman", "Monk", "Druid"],
  "two-hand mace": ["Warrior", "Paladin", "Death Knight", "Shaman", "Monk", "Druid"],
  "two-hand axe": ["Warrior", "Paladin", "Hunter", "Death Knight", "Shaman"],
  "two-hand sword": ["Warrior", "Paladin", "Death Knight"],
  "two-hand staff": ["Hunter", "Monk", "Druid"],
  "caster off-hand": ["Priest", "Shaman", "Mage", "Warlock", "Druid", "Evoker"]
};

const WEAPON_TYPES_BY_SPECIALIZATION: Record<string, Record<string, string[]>> = {
  "Death Knight": {
    Blood: ["two-hand axe", "two-hand mace", "two-hand sword"],
    Frost: ["one-hand axe", "one-hand mace", "one-hand sword", "two-hand axe", "two-hand mace", "two-hand sword"],
    Unholy: ["two-hand axe", "two-hand mace", "two-hand sword"]
  },
  "Demon Hunter": {
    Devourer: ["dagger", "one-hand sword", "warglaive"],
    Havoc: ["fist weapon", "one-hand axe", "one-hand sword", "warglaive"],
    Vengeance: ["fist weapon", "one-hand axe", "one-hand sword", "warglaive"]
  },
  Druid: {
    Balance: ["caster off-hand", "dagger", "one-hand mace", "staff"],
    Feral: ["polearm", "staff", "two-hand mace", "two-hand staff"],
    Guardian: ["polearm", "staff", "two-hand mace", "two-hand staff"],
    Restoration: ["caster off-hand", "dagger", "one-hand mace", "staff"]
  },
  Evoker: {
    Augmentation: ["caster off-hand", "dagger", "one-hand mace", "one-hand sword", "staff"],
    Devastation: ["caster off-hand", "dagger", "one-hand mace", "one-hand sword", "staff"],
    Preservation: ["caster off-hand", "dagger", "one-hand mace", "one-hand sword", "staff"]
  },
  Hunter: {
    "Beast Mastery": ["bow", "gun"],
    Marksmanship: ["bow", "gun"],
    Survival: ["polearm", "staff", "two-hand staff"]
  },
  Mage: {
    Arcane: ["caster off-hand", "dagger", "one-hand sword", "staff"],
    Fire: ["caster off-hand", "dagger", "one-hand sword", "staff"],
    Frost: ["caster off-hand", "dagger", "one-hand sword", "staff"]
  },
  Monk: {
    Brewmaster: ["fist weapon", "one-hand axe", "one-hand mace", "one-hand sword", "polearm", "staff", "two-hand staff"],
    Mistweaver: ["caster off-hand", "one-hand mace", "one-hand sword", "staff"],
    Windwalker: ["fist weapon", "one-hand axe", "one-hand mace", "one-hand sword", "polearm", "staff", "two-hand staff"]
  },
  Paladin: {
    Holy: ["one-hand mace", "one-hand sword", "shield"],
    Protection: ["one-hand axe", "one-hand mace", "one-hand sword", "shield"],
    Retribution: ["polearm", "two-hand axe", "two-hand mace", "two-hand sword"]
  },
  Priest: {
    Discipline: ["caster off-hand", "dagger", "one-hand mace", "staff"],
    Holy: ["caster off-hand", "dagger", "one-hand mace", "staff"],
    Shadow: ["caster off-hand", "dagger", "one-hand mace", "staff"]
  },
  Rogue: {
    Assassination: ["dagger"],
    Outlaw: ["dagger", "fist weapon", "one-hand axe", "one-hand mace", "one-hand sword"],
    Subtlety: ["dagger"]
  },
  Shaman: {
    Elemental: ["caster off-hand", "dagger", "one-hand mace", "shield", "staff"],
    Enhancement: ["fist weapon", "one-hand axe", "one-hand mace"],
    Restoration: ["caster off-hand", "dagger", "one-hand mace", "shield", "staff"]
  },
  Warlock: {
    Affliction: ["caster off-hand", "dagger", "one-hand sword", "staff"],
    Demonology: ["caster off-hand", "dagger", "one-hand sword", "staff"],
    Destruction: ["caster off-hand", "dagger", "one-hand sword", "staff"]
  },
  Warrior: {
    Arms: ["polearm", "two-hand axe", "two-hand mace", "two-hand sword"],
    Fury: ["one-hand axe", "one-hand mace", "one-hand sword", "polearm", "two-hand axe", "two-hand mace", "two-hand sword"],
    Protection: ["one-hand axe", "one-hand mace", "one-hand sword", "shield"]
  }
};

interface PreparedLootTable {
  bossId: string;
  sharedDropIndexes: number[];
  sharedPoolSize: number;
  fixedDrops: Array<{ dropIndex: number; count: number }>;
}

interface PreparedItemLoot {
  drops: SelectedCatalogDrop[];
  tables: PreparedLootTable[];
  scoresByPlayer: Map<string, number[]>;
  claimsByPlayer: Map<string, boolean[]>;
  primaryTargetsByPlayer: Map<string, boolean[]>;
  /** Per player, per loot table: already saved on this boss at this difficulty. */
  savedTablesByPlayer: Map<string, boolean[]>;
}

const preparedLootCache = new WeakMap<Map<string, Player>, Map<string, PreparedItemLoot>>();
const trinketProgressCache = new WeakMap<Map<string, Player>, Map<string, TrinketProgressMetrics>>();

export function optimizationModeFor(context: OptimizationContext = {}): OptimizationMode {
  if (context.mode) return context.mode;
  if ((context.saveFilters ?? []).some((filter) => filter.difficulty.toLowerCase() === "mythic")) {
    return "mythic-progression";
  }
  if ((context.saveFilters ?? []).some((filter) => filter.difficulty.toLowerCase() === "normal") || context.boardName?.toLowerCase().includes("normal")) {
    return "normal-split";
  }
  return context.boardName?.toLowerCase().includes("mythic") ? "mythic-progression" : "heroic-split";
}

export function hasExplicitLootTargets(context: OptimizationContext = {}): boolean {
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  const bossIds = new Set(catalog.bosses.map((boss) => boss.id));
  const itemIds = new Set(catalog.bosses.flatMap((boss) => boss.items.map((item) => item.id)));
  return (context.targetBossIds ?? []).some((id) => bossIds.has(id))
    || (context.targetItemIds ?? []).some((id) => itemIds.has(id));
}

/**
 * Split boards optimize the real season loot table even when the whole raid is
 * selected. Mythic progression keeps composition-first scoring unless a boss
 * or item was explicitly selected for an alt farm.
 */
export function usesItemFirstScoring(context: OptimizationContext = {}): boolean {
  return optimizationModeFor(context) !== "mythic-progression" || hasExplicitLootTargets(context);
}

export function selectedCatalogDrops(context: OptimizationContext = {}): SelectedCatalogDrop[] {
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  const filters = context.saveFilters ?? [];
  const mode = optimizationModeFor(context);
  const targetDifficulty = targetDifficultyForMode(mode);
  const catalogInstances = new Map(catalog.bosses.map((boss) => [boss.instance.toLowerCase(), boss.instance]));
  const currentFilterInstances = [...new Set(filters.flatMap((filter) => {
    const instance = catalogInstances.get(filter.instance.toLowerCase());
    return instance ? [instance] : [];
  }))];
  const selections = (currentFilterInstances.length > 0
    ? currentFilterInstances
    : [...new Set(catalog.bosses.map((boss) => boss.instance))])
    .map((instance) => ({ instance, difficulty: targetDifficulty }));
  const keys = new Set<string>();
  const uniqueSelections = selections.filter((selection) => {
    const key = `${selection.instance.toLowerCase()}\u0000${selection.difficulty}`;
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });
  const catalogBossIds = new Set(catalog.bosses.map((boss) => boss.id));
  const catalogItemIds = new Set(catalog.bosses.flatMap((boss) => boss.items.map((item) => item.id)));
  const selectedBossIds = new Set((context.targetBossIds ?? []).filter((id) => catalogBossIds.has(id)));
  const selectedItemIds = new Set((context.targetItemIds ?? []).filter((id) => catalogItemIds.has(id)));
  const hasLootTargets = selectedBossIds.size > 0 || selectedItemIds.size > 0;
  return catalog.bosses.flatMap((boss) => uniqueSelections.flatMap((selection) => {
    if (boss.instance.toLowerCase() !== selection.instance.toLowerCase()) return [];
    return boss.items.flatMap((catalogItem) => {
      if (hasLootTargets && !selectedBossIds.has(boss.id) && !selectedItemIds.has(catalogItem.id)) return [];
      return [{
      bossId: boss.id,
      bossName: boss.name,
      instance: boss.instance,
      difficulty: selection.difficulty,
      itemLevel: boss.itemLevel[selection.difficulty],
      itemLevels: boss.itemLevel,
      item: catalogItem
      }];
    });
  }));
}

function priorityFor(player: Player): TierPriority | null {
  if (player.lootPriority != null) return player.lootPriority;
  return getTierPriority(player.tierToken);
}

function normalizeEquippedSlot(slot: string): CatalogSlot | null {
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

const DIFFICULTY_ORDER: CatalogDifficulty[] = ["Normal", "Heroic", "Mythic"];
/** Upgrade tracks span 16 item levels above the first boss of each difficulty. */
const DEFAULT_TRACK_SPAN = 16;
const trackCache = new WeakMap<SeasonLootCatalog, { base: Record<CatalogDifficulty, number>; ceiling: Record<CatalogDifficulty, number> }>();

/**
 * Base and maximum upgrade level for the Normal/Heroic/Mythic upgrade tracks.
 * Raid drops are upgraded with crests, so a Heroic drop is worth its Hero-track
 * ceiling, not the item level it drops at.
 */
export function catalogUpgradeTracks(catalog: SeasonLootCatalog): { base: Record<CatalogDifficulty, number>; ceiling: Record<CatalogDifficulty, number> } {
  const cached = trackCache.get(catalog);
  if (cached) return cached;
  const base = {} as Record<CatalogDifficulty, number>;
  const ceiling = {} as Record<CatalogDifficulty, number>;
  for (const difficulty of DIFFICULTY_ORDER) {
    const levels = catalog.bosses.map((boss) => boss.itemLevel[difficulty]).filter((level) => level > 0);
    base[difficulty] = levels.length > 0 ? Math.min(...levels) : 0;
    const explicit = catalog.upgradeCeilings?.[difficulty];
    ceiling[difficulty] = explicit && explicit > 0 ? explicit : base[difficulty] + DEFAULT_TRACK_SPAN;
  }
  const tracks = { base, ceiling };
  trackCache.set(catalog, tracks);
  return tracks;
}

/** Upgrade track from Armory's upgrade label, e.g. "Heroic", "Mythic Venomcursed" or "...: Hero". */
export function equippedUpgradeTrack(label: string | null | undefined): CatalogDifficulty | null {
  const value = String(label ?? "").trim();
  if (!value) return null;
  const explicit = value.match(/:\s*(Myth|Hero|Champion)\b/i);
  if (explicit) {
    const track = explicit[1].toLowerCase();
    return track === "myth" ? "Mythic" : track === "hero" ? "Heroic" : "Normal";
  }
  if (/^Mythic\+/i.test(value)) return null;
  if (/^Mythic\b/i.test(value)) return "Mythic";
  if (/^Heroic\b/i.test(value)) return "Heroic";
  if (/^Normal\b/i.test(value)) return "Normal";
  return null;
}

function dropCeilingLevel(drop: SelectedCatalogDrop, catalog: SeasonLootCatalog): number {
  return Math.max(drop.itemLevel, catalogUpgradeTracks(catalog).ceiling[drop.difficulty] ?? 0);
}

function equippedEffectiveLevel(
  equipped: { itemLevel: number; upgradeLabel?: string },
  catalog: SeasonLootCatalog | undefined
): number {
  if (!catalog) return equipped.itemLevel;
  const track = equippedUpgradeTrack(equipped.upgradeLabel);
  if (!track) return equipped.itemLevel;
  const tracks = catalogUpgradeTracks(catalog);
  // Only current-season items share the catalog's tracks; older gear keeps its real level.
  if (equipped.itemLevel < tracks.base[track]) return equipped.itemLevel;
  return Math.max(equipped.itemLevel, tracks.ceiling[track]);
}

/** Tier slots that already hold a current-season set piece (null when the catalog lists no set ids). */
export function playerSeasonTierSlots(player: Player, catalog: SeasonLootCatalog): Set<CatalogSlot> | null {
  if (!catalog.tierItemIds?.length) return null;
  const tierIds = new Set(catalog.tierItemIds);
  const slots = new Set<CatalogSlot>();
  for (const equipped of player.cachedGear?.items ?? []) {
    if (equipped.itemId == null || !tierIds.has(equipped.itemId)) continue;
    const slot = normalizeEquippedSlot(equipped.slot);
    if (slot) slots.add(slot);
  }
  return slots;
}

/** Set-bonus value of a tier token: zero when that slot already holds a set piece. */
export function tierTokenBreakpointNeed(player: Player, item: CatalogLootItem, catalog: SeasonLootCatalog): number {
  const breakpoint = tierBreakpointNeed(player.tierPieces);
  if (breakpoint <= 0 || item.kind !== "tier") return breakpoint;
  const tierSlots = playerSeasonTierSlots(player, catalog);
  return tierSlots?.has(item.slot) ? 0 : breakpoint;
}

function equippedLevels(player: Player, slot: CatalogSlot, catalog?: SeasonLootCatalog): number[] {
  const values = (player.cachedGear?.items ?? [])
    .filter((equipped) => normalizeEquippedSlot(equipped.slot) === slot)
    .filter((equipped) => Number.isFinite(equipped.itemLevel) && equipped.itemLevel > 0)
    .map((equipped) => equippedEffectiveLevel(equipped, catalog))
    .sort((left, right) => left - right);
  if (values.length > 0) return values;
  return player.averageItemLevel && player.averageItemLevel > 0 ? [player.averageItemLevel] : [];
}

function comparisonLevel(player: Player, slot: CatalogSlot, catalog?: SeasonLootCatalog): number {
  if (slot === "off_hand") {
    return equippedLevels(player, "off_hand", catalog)[0]
      ?? equippedLevels(player, "main_hand", catalog)[0]
      ?? player.averageItemLevel ?? 0;
  }
  return equippedLevels(player, slot, catalog)[0] ?? player.averageItemLevel ?? 0;
}

export function tierBreakpointNeed(tierPieces: number | null | undefined): number {
  if (tierPieces == null) return 25;
  const pieces = Math.max(0, Math.min(5, tierPieces));
  if (pieces === 1) return 140;
  if (pieces === 3) return 180;
  if (pieces === 0) return 45;
  if (pieces === 2) return 60;
  return 0;
}

function profileEligible(player: Player, item: CatalogLootItem): boolean {
  if (!item.profiles || item.profiles.length === 0) return true;
  return getCompatibleLootProfiles(player).some((profile) => item.profiles?.includes(profile));
}

export function itemProfileWeight(player: Player, item: CatalogLootItem): number {
  if (!item.profileWeights) return 1;
  const weights = getCompatibleLootProfiles(player)
    .map((profile) => item.profileWeights?.[profile])
    .filter((weight): weight is number => weight != null && Number.isFinite(weight) && weight > 0);
  return weights.length > 0 ? Math.max(...weights) : 1;
}

export type ItemProfilePreference = "preferred" | "secondary" | "neutral";

export function itemHasProfilePreference(item: CatalogLootItem): boolean {
  const weights = (item.profiles ?? [])
    .map((profile) => item.profileWeights?.[profile] ?? 1);
  return weights.length > 1 && Math.max(...weights) - Math.min(...weights) > 0.000001;
}

export function itemProfilePreference(player: Player, item: CatalogLootItem): ItemProfilePreference {
  if (!itemHasProfilePreference(item)) return "neutral";
  const maximum = Math.max(...(item.profiles ?? []).map((profile) => item.profileWeights?.[profile] ?? 1));
  return itemProfileWeight(player, item) >= maximum - 0.000001 ? "preferred" : "secondary";
}

function playerPrimaryStats(player: Player): Set<"Agility" | "Strength" | "Intellect"> {
  if (["Warrior", "Paladin", "Death Knight"].includes(player.class)) {
    if (player.class === "Paladin" && getCompatibleLootProfiles(player).includes("healer")) return new Set(["Intellect"]);
    return new Set(["Strength"]);
  }
  if (["Hunter", "Rogue", "Demon Hunter"].includes(player.class)) return new Set(["Agility"]);
  if (["Priest", "Mage", "Warlock", "Evoker"].includes(player.class)) return new Set(["Intellect"]);
  if (["Shaman", "Monk", "Druid"].includes(player.class)) {
    const profiles = getCompatibleLootProfiles(player);
    const stats = new Set<"Agility" | "Intellect">();
    if (profiles.some((profile) => profile === "tank" || profile === "melee")) stats.add("Agility");
    if (profiles.some((profile) => profile === "caster" || profile === "healer")) stats.add("Intellect");
    if (stats.size > 0) return stats;
    return new Set(["Agility", "Intellect"]);
  }
  return new Set();
}

function normalizedWeaponType(value: string): string {
  const normalized = value.trim().toLowerCase();
  return normalized === "two-hand staff" ? "two-hand staff" : normalized;
}

function specializationWeaponTypes(player: Player): Set<string> | null {
  const classSpecializations = WEAPON_TYPES_BY_SPECIALIZATION[player.class];
  if (!classSpecializations) return null;
  const specialization = String(player.specialization ?? "").trim();
  if (specialization && !player.lootProfileLocked) {
    const exact = Object.entries(classSpecializations).find(([name]) => name.toLowerCase() === specialization.toLowerCase());
    if (exact) return new Set(exact[1]);
  }
  if (player.lootProfileLocked && player.lootProfile !== "unassigned") {
    const matching = Object.entries(classSpecializations).flatMap(([name, weaponTypes]) =>
      inferLootProfileFromSpecialization(player.class, name, null) === player.lootProfile ? weaponTypes : []
    );
    if (matching.length > 0) return new Set(matching);
  }
  return new Set(Object.values(classSpecializations).flat());
}

export function playerCatalogBisRank(
  player: Player,
  item: CatalogLootItem,
  catalog: SeasonLootCatalog
): number | null {
  const ranks = catalog.bisRules
    .filter((rule) => rule.itemId === item.id && playerMatchesBisRule(player, rule))
    .map((rule) => rule.rank);
  return ranks.length > 0 ? Math.min(...ranks) : null;
}

export function playerCanUseCatalogItem(player: Player, item: CatalogLootItem): boolean {
  if (!player.class) return false;
  if (item.eligibleClasses && !item.eligibleClasses.includes(player.class)) return false;
  if (player.specialization && item.eligibleSpecializations?.length) {
    const specialization = player.specialization.trim().toLowerCase();
    const exactSpecialization = item.eligibleSpecializations.find((candidate) => candidate.toLowerCase() === specialization);
    if (exactSpecialization) {
      const exactProfile = inferLootProfileFromSpecialization(player.class, exactSpecialization, null);
      if (player.lootProfileLocked && player.lootProfile !== "unassigned" && exactProfile && exactProfile !== player.lootProfile) return false;
    } else {
      const manualRoleMatches = player.lootProfileLocked && player.lootProfile !== "unassigned" &&
        item.eligibleSpecializations.some((candidate) =>
          inferLootProfileFromSpecialization(player.class, candidate, null) === player.lootProfile
        );
      if (!manualRoleMatches) return false;
    }
  }
  if (item.kind === "weapon" && item.weaponType) {
    const weaponType = normalizedWeaponType(item.weaponType);
    const eligibleClasses = WEAPON_CLASSES[weaponType];
    if (eligibleClasses && !eligibleClasses.includes(player.class)) return false;
    const specializationTypes = specializationWeaponTypes(player);
    if (specializationTypes && !specializationTypes.has(weaponType)) return false;
  }
  if (item.kind === "weapon" && item.primaryStats?.length) {
    const primaryStats = playerPrimaryStats(player);
    if (!item.primaryStats.some((stat) => primaryStats.has(stat))) return false;
  }
  if ((item.kind === "armor" || item.kind === "tier") && item.armorType !== getArmorForClass(player.class)) return false;
  return profileEligible(player, item);
}

export function itemNeedScore(
  player: Player,
  drop: SelectedCatalogDrop,
  catalog: SeasonLootCatalog = MIDNIGHT_SEASON_LOOT_CATALOG,
  preparedTrinketPlan?: PlayerTrinketPlan
): number {
  player = scopePlayerToLootSeason(player, catalog);
  if (player.isGeared || !playerCanUseCatalogItem(player, drop.item)) return 0;
  const confidence = player.cachedGear?.items?.length ? 1 : player.averageItemLevel != null ? 0.75 : 0.35;
  const compare = (slot: CatalogSlot) => {
    const knownLevel = comparisonLevel(player, slot, catalog);
    return knownLevel > 0 ? knownLevel : Math.max(0, drop.itemLevel - 5);
  };
  // Compare the drop's upgrade-track ceiling against the equipped item's ceiling.
  const dropLevel = dropCeilingLevel(drop, catalog);
  if (drop.item.kind === "trinket") {
    const demand = getPlayerTrinketDemand(player, catalog, drop.difficulty, drop.item.id, preparedTrinketPlan);
    if (!demand || demand.needKind === "complete") return 0;
    const upgrade = Math.max(0, dropLevel - compare(drop.item.slot));
    const profileWeight = itemProfileWeight(player, drop.item);
    if (demand.isAlternative) {
      const alternativeRankBonus = Math.max(2, 10 - demand.bisRank * 2);
      return (trinketDemandWeight(demand) + alternativeRankBonus + Math.min(15, upgrade)) * confidence * profileWeight;
    }
    const rankBonus = 45;
    return (trinketDemandWeight(demand) + rankBonus + upgrade * 2) * confidence * profileWeight;
  }
  const manualDifficulty = manualLootDifficulty(player, drop.item.id, catalog);
  const equipped = equippedCatalogItem(player, drop.item, drop.itemLevels);
  if (difficultyMeets(manualDifficulty, drop.difficulty)) return 0;
  if (!manualDifficulty && equipped && equipped.itemLevel >= drop.itemLevel) return 0;
  if (drop.item.kind === "curio") {
    const bestUpgrade = Math.max(...TIER_SLOTS.map((slot) => dropLevel - compare(slot)));
    const breakpoint = tierBreakpointNeed(player.tierPieces);
    return breakpoint > 0 || bestUpgrade > 0 ? (breakpoint + Math.max(0, bestUpgrade) * 2 + 25) * confidence : 0;
  }
  const upgrade = dropLevel - compare(drop.item.slot);
  if (drop.item.kind === "tier") {
    const breakpoint = tierTokenBreakpointNeed(player, drop.item, catalog);
    if (breakpoint > 0) return (breakpoint + Math.max(0, upgrade) * 2 + 20) * confidence;
    // The slot already has a set piece (or the bonus is complete): only item level matters.
    return upgrade > 0 ? (20 + upgrade) * confidence : 0;
  }
  const bisRank = playerCatalogBisRank(player, drop.item, catalog);
  const bisBonus = bisRank === 1 ? 60 : bisRank === 2 ? 18 : 0;
  if (upgrade <= 0 && bisBonus === 0) return 0;
  if (drop.item.kind === "weapon") return (30 + Math.max(0, upgrade) * 2 + bisBonus) * confidence;
  return (20 + Math.max(0, upgrade) + bisBonus) * confidence;
}

function emptyTrinketProgress(): TrinketProgressSlice {
  return { characters: 0, targetSlots: 0, anyVersionSlots: 0, difficultySlots: 0 };
}

function getTrinketProgress(
  players: Player[],
  catalog: SeasonLootCatalog,
  difficulty: CatalogDifficulty
): TrinketProgressMetrics {
  const progress: TrinketProgressMetrics = {
    difficulty,
    ...emptyTrinketProgress(),
    mains: emptyTrinketProgress()
  };
  for (const player of players) {
    if (player.isGeared) continue;
    const plan = getPlayerTrinketPlan(player, catalog, difficulty);
    if (plan.targetSlots === 0) continue;
    const slices = [progress, ...(priorityFor(player) === 1 ? [progress.mains] : [])];
    for (const slice of slices) {
      slice.characters += 1;
      slice.targetSlots += plan.targetSlots;
      slice.anyVersionSlots += plan.ownedAnySlots;
      slice.difficultySlots += plan.ownedTargetSlots;
    }
  }
  return progress;
}

function getCachedTrinketProgress(
  playersById: Map<string, Player>,
  players: Player[],
  catalog: SeasonLootCatalog,
  difficulty: CatalogDifficulty
): TrinketProgressMetrics {
  let cache = trinketProgressCache.get(playersById);
  if (!cache) {
    cache = new Map();
    trinketProgressCache.set(playersById, cache);
  }
  const key = JSON.stringify({
    catalog: `${catalog.id}@${catalog.version}`,
    difficulty,
    playerIds: players.map((player) => player.id).sort()
  });
  const cached = cache.get(key);
  if (cached) return cached;
  const progress = getTrinketProgress(players, catalog, difficulty);
  cache.set(key, progress);
  return progress;
}

function preparationKey(context: OptimizationContext): string {
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  const filters = (context.saveFilters ?? [])
    .map((filter) => `${filter.instance.trim().toLowerCase()}\u0000${filter.difficulty.trim().toLowerCase()}`)
    .sort();
  return JSON.stringify({
    catalog: `${catalog.id}@${catalog.version}`,
    mode: optimizationModeFor(context),
    filters,
    targetBossIds: [...new Set(context.targetBossIds ?? [])].sort(),
    targetItemIds: [...new Set(context.targetItemIds ?? [])].sort(),
    lockoutWeek: getLastWeeklyResetAt(context.region, context.now ?? Date.now())
  });
}

function prepareItemLoot(playersById: Map<string, Player>, context: OptimizationContext): PreparedItemLoot {
  const key = preparationKey(context);
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  let cache = preparedLootCache.get(playersById);
  if (!cache) {
    cache = new Map();
    preparedLootCache.set(playersById, cache);
  }
  const cached = cache.get(key);
  if (cached) return cached;

  const drops = selectedCatalogDrops(context);
  const tableIndexes = drops.reduce((tables, drop, index) => {
    const tableKey = `${drop.bossId}\u0000${drop.difficulty}`;
    const indexes = tables.get(tableKey) ?? [];
    indexes.push(index);
    tables.set(tableKey, indexes);
    return tables;
  }, new Map<string, number[]>());
  const bossesById = new Map(catalog.bosses.map((boss) => [boss.id, boss]));
  const scoresByPlayer = new Map<string, number[]>();
  const claimsByPlayer = new Map<string, boolean[]>();
  const primaryTargetsByPlayer = new Map<string, boolean[]>();
  const savedTablesByPlayer = new Map<string, boolean[]>();
  const tableEntries = Array.from(tableIndexes);
  const tableSaveKeys = tableEntries.map(([, dropIndexes]) => {
    const drop = drops[dropIndexes[0]];
    return savedBossKey(drop.instance, drop.difficulty, drop.bossName);
  });
  const tableOfDrop = new Array<number>(drops.length);
  tableEntries.forEach(([, dropIndexes], tableIndex) => {
    for (const dropIndex of dropIndexes) tableOfDrop[dropIndex] = tableIndex;
  });
  for (const [playerId, player] of playersById) {
    const savedKeys = getPlayerSavedBossKeys(player, { now: context.now, region: context.region });
    const savedTables = tableSaveKeys.map((key) => savedKeys.has(key));
    savedTablesByPlayer.set(playerId, savedTables);
    const trinketPlans = new Map<CatalogDifficulty, PlayerTrinketPlan>();
    for (const difficulty of new Set(drops.filter((drop) => drop.item.kind === "trinket").map((drop) => drop.difficulty))) {
      trinketPlans.set(difficulty, getPlayerTrinketPlan(player, catalog, difficulty));
    }
    const scores = drops.map((drop, dropIndex) => savedTables[tableOfDrop[dropIndex]] ? 0 : itemNeedScore(
      player,
      drop,
      catalog,
      drop.item.kind === "trinket" ? trinketPlans.get(drop.difficulty) : undefined
    ));
    scoresByPlayer.set(playerId, scores);
    claimsByPlayer.set(playerId, drops.map((drop, index) => {
      if (scores[index] <= 0) return false;
      return !itemHasProfilePreference(drop.item) || itemProfilePreference(player, drop.item) === "preferred";
    }));
    primaryTargetsByPlayer.set(playerId, drops.map((drop, index) => {
      if (scores[index] <= 0) return false;
      if (itemHasProfilePreference(drop.item) && itemProfilePreference(player, drop.item) !== "preferred") return false;
      if (drop.item.kind === "trinket") {
        const demand = getPlayerTrinketDemand(
          player,
          catalog,
          drop.difficulty,
          drop.item.id,
          trinketPlans.get(drop.difficulty)
        );
        return Boolean(demand && !demand.isAlternative && demand.needKind !== "complete");
      }
      if (drop.item.kind === "curio" || drop.item.kind === "tier") {
        return tierTokenBreakpointNeed(player, drop.item, catalog) > 0;
      }
      return playerCatalogBisRank(player, drop.item, catalog) === 1;
    }));
  }

  const prepared: PreparedItemLoot = {
    drops,
    tables: tableEntries.map(([tableKey, dropIndexes]) => {
      const [bossId] = tableKey.split("\u0000");
      const boss = bossesById.get(bossId);
      return {
        bossId,
        sharedDropIndexes: dropIndexes.filter((index) => !drops[index].item.dropsPerKill),
        sharedPoolSize: Math.max(1, boss?.items.filter((item) => !item.dropsPerKill).length ?? 1),
        fixedDrops: dropIndexes.flatMap((index) => drops[index].item.dropsPerKill
          ? [{ dropIndex: index, count: drops[index].item.dropsPerKill }]
          : [])
      };
    }),
    scoresByPlayer,
    claimsByPlayer,
    primaryTargetsByPlayer,
    savedTablesByPlayer
  };
  cache.set(key, prepared);
  return prepared;
}

export interface ItemNeedMatrix {
  drops: SelectedCatalogDrop[];
  /** Expected copies of each drop per boss kill for a raid of `raidSize` eligible players. */
  dropRate: (dropIndex: number, raidSize: number) => number;
  scoresByPlayer: Map<string, number[]>;
  primaryTargetsByPlayer: Map<string, boolean[]>;
  preferredByPlayer: Map<string, boolean[]>;
}

/** Per-character need for every selected drop, with weekly saves already applied. */
export function getItemNeedMatrix(playersById: Map<string, Player>, context: OptimizationContext = {}): ItemNeedMatrix {
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  const scoped = scopePlayerMapToLootSeason(playersById, catalog);
  const prepared = prepareItemLoot(scoped, context);
  const rate = new Map<number, { shared: boolean; value: number }>();
  for (const table of prepared.tables) {
    for (const dropIndex of table.sharedDropIndexes) rate.set(dropIndex, { shared: true, value: 1 / table.sharedPoolSize });
    for (const { dropIndex, count } of table.fixedDrops) rate.set(dropIndex, { shared: false, value: count });
  }
  return {
    drops: prepared.drops,
    dropRate: (dropIndex, raidSize) => {
      const entry = rate.get(dropIndex);
      if (!entry) return 0;
      return entry.shared ? (raidSize / 5) * entry.value : entry.value;
    },
    scoresByPlayer: prepared.scoresByPlayer,
    primaryTargetsByPlayer: prepared.primaryTargetsByPlayer,
    preferredByPlayer: prepared.claimsByPlayer
  };
}

export function lootPriorityOf(player: Player): TierPriority | null {
  return priorityFor(player);
}

function playersInRaid(raid: Raid, playersById: Map<string, Player>): Player[] {
  return [...raid.tanks, ...raid.healers, ...raid.damagers]
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player));
}

export function getItemLootMetrics(
  raids: Raid[],
  playersById: Map<string, Player>,
  context: OptimizationContext = {}
): ItemLootMetrics {
  const catalog = context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG;
  playersById = scopePlayerMapToLootSeason(playersById, catalog);
  const prepared = prepareItemLoot(playersById, context);
  const { drops } = prepared;
  const priorities: ItemPriorityMetrics[] = Array.from({ length: 8 }, (_, index) => ({
    priority: (index + 1) as TierPriority,
    avoidablePrimaryBisGaps: 0,
    utility: 0,
    tierUtility: 0,
    trinketUtility: 0,
    otherUtility: 0,
    opportunityDrops: 0,
    coveredDrops: 0,
    missedDrops: 0,
    recipientCapacity: 0,
    demandSpread: 0,
    unknownProfiles: 0
  }));
  const demandByPriorityAndRaid = priorities.map(() => raids.map(() => 0));
  const raidPlayerRows = raids.map((raid) => playersInRaid(raid, playersById));
  const allPlayers = Array.from(new Map(raidPlayerRows.flatMap((players) =>
    players.map((player) => [player.id, player] as const)
  )).values());
  for (const player of allPlayers) {
    const priority = priorityFor(player);
    if (!priority || player.isGeared) continue;
    if (!player.class || player.lootProfile === "unassigned") priorities[priority - 1].unknownProfiles += 1;
  }

  // Spread real primary targets for every selected item. The exact P1 -> P8
  // cascade preserves loot priority, while the active-wave check makes sure a
  // P1-P2 board does not leave one raid empty and stack both waves elsewhere.
  for (let dropIndex = 0; dropIndex < drops.length; dropIndex += 1) {
    const blockedByHigherPriority = raids.map(() => false);
    const exactGaps = priorities.map(() => 0);
    for (let priorityIndex = 0; priorityIndex < priorities.length; priorityIndex += 1) {
      const primaryCounts = raidPlayerRows.map((players, raidIndex) => blockedByHigherPriority[raidIndex]
        ? 0
        : players.filter((player) =>
            priorityFor(player) === priorities[priorityIndex].priority
            && (prepared.primaryTargetsByPlayer.get(player.id)?.[dropIndex] ?? false)
          ).length
      );
      const eligibleRaidCount = blockedByHigherPriority.filter((blocked) => !blocked).length;
      const totalRecipients = primaryCounts.reduce((sum, count) => sum + count, 0);
      const coveredRaids = primaryCounts.filter((count) => count > 0).length;
      exactGaps[priorityIndex] = Math.max(
        0,
        Math.min(totalRecipients, eligibleRaidCount) - coveredRaids
      );
      raidPlayerRows.forEach((players, raidIndex) => {
        if (blockedByHigherPriority[raidIndex]) return;
        const hasClaim = players.some((player) =>
          priorityFor(player) === priorities[priorityIndex].priority
          && (prepared.claimsByPlayer.get(player.id)?.[dropIndex] ?? false)
        );
        if (hasClaim) blockedByHigherPriority[raidIndex] = true;
      });
    }

    const activeLimit = context.lootPriorityLimit ?? 8;
    const activeCounts = raidPlayerRows.map((players) => players.filter((player) => {
      const priority = priorityFor(player);
      return priority != null
        && priority <= activeLimit
        && (prepared.primaryTargetsByPlayer.get(player.id)?.[dropIndex] ?? false);
    }).length);
    const activeTotal = activeCounts.reduce((sum, count) => sum + count, 0);
    const activeCovered = activeCounts.filter((count) => count > 0).length;
    const activeGap = Math.max(0, Math.min(activeTotal, raids.length) - activeCovered);
    priorities[0].avoidablePrimaryBisGaps += Math.max(exactGaps[0], activeGap);
    for (let priorityIndex = 1; priorityIndex < priorities.length; priorityIndex += 1) {
      priorities[priorityIndex].avoidablePrimaryBisGaps += exactGaps[priorityIndex];
    }
  }

  let wasteRisk = 0;
  let savedBossKills = 0;
  let expectedDrops = 0;
  let expectedUsefulLoot = 0;
  for (let raidIndex = 0; raidIndex < raids.length; raidIndex += 1) {
    const raidPlayers = raidPlayerRows[raidIndex];
    const playersByPriority = priorities.map((metrics) => raidPlayers.filter(
      (player) => priorityFor(player) === metrics.priority
    ));
    for (let tableIndex = 0; tableIndex < prepared.tables.length; tableIndex += 1) {
      const table = prepared.tables[tableIndex];
      // Group loot scales with eligible players; saved characters add no drops.
      const savedCount = raidPlayers.filter((player) =>
        prepared.savedTablesByPlayer.get(player.id)?.[tableIndex] ?? false
      ).length;
      savedBossKills += savedCount;
      const dropsPerBoss = (raidPlayers.length - savedCount) / 5;
      if (dropsPerBoss <= 0) continue;
      const weightedDrops = [
        ...table.sharedDropIndexes.map((dropIndex) => ({
          dropIndex,
          itemWeight: dropsPerBoss / table.sharedPoolSize
        })),
        ...table.fixedDrops.map(({ dropIndex, count }) => ({ dropIndex, itemWeight: count }))
      ];
      expectedDrops += weightedDrops.reduce((sum, drop) => sum + drop.itemWeight, 0);
      for (const { dropIndex, itemWeight } of weightedDrops) {
        const dropItem = drops[dropIndex].item;
        const preferredProfileAvailable = itemHasProfilePreference(dropItem) && raidPlayers.some((player) => {
          const score = prepared.scoresByPlayer.get(player.id)?.[dropIndex] ?? 0;
          return score > 0 && itemProfilePreference(player, dropItem) === "preferred";
        });
        let residual = 1;
        for (let priorityIndex = 0; priorityIndex < priorities.length; priorityIndex += 1) {
          const metrics = priorities[priorityIndex];
          metrics.opportunityDrops += residual * itemWeight;
          let recipientCount = 0;
          let first = 0;
          let second = 0;
          let third = 0;
          let totalDemand = 0;
          for (const player of playersByPriority[priorityIndex]) {
            const score = prepared.scoresByPlayer.get(player.id)?.[dropIndex] ?? 0;
            if (score <= 0) continue;
            if (preferredProfileAvailable && itemProfilePreference(player, dropItem) !== "preferred") continue;
            recipientCount += 1;
            totalDemand += score;
            if (score > first) {
              third = second;
              second = first;
              first = score;
            } else if (score > second) {
              third = second;
              second = score;
            } else if (score > third) {
              third = score;
            }
          }
          demandByPriorityAndRaid[priorityIndex][raidIndex] += totalDemand * itemWeight;
          if (recipientCount === 0) {
            metrics.missedDrops += residual * itemWeight;
            continue;
          }
          metrics.coveredDrops += residual * itemWeight;
          metrics.recipientCapacity += residual * recipientCount * itemWeight;
          const utility = residual * (first + second * 0.35 + third * 0.15) * itemWeight;
          metrics.utility += utility;
          const itemKind = dropItem.kind;
          if (itemKind === "curio" || itemKind === "tier") metrics.tierUtility += utility;
          else if (itemKind === "trinket") metrics.trinketUtility += utility;
          else metrics.otherUtility += utility;
          // Loot priority is a strict cascade: a lower wave is considered only
          // when nobody in the current wave can use this specific item.
          residual = 0;
        }
        wasteRisk += residual * itemWeight;
        expectedUsefulLoot += (1 - residual) * itemWeight;
      }
    }
  }

  for (const metrics of priorities) {
    metrics.utility = Math.round(metrics.utility * 100) / 100;
    metrics.tierUtility = Math.round(metrics.tierUtility * 100) / 100;
    metrics.trinketUtility = Math.round(metrics.trinketUtility * 100) / 100;
    metrics.otherUtility = Math.round(metrics.otherUtility * 100) / 100;
    metrics.opportunityDrops = Math.round(metrics.opportunityDrops * 100) / 100;
    metrics.coveredDrops = Math.round(metrics.coveredDrops * 100) / 100;
    metrics.missedDrops = Math.round(metrics.missedDrops * 100) / 100;
    metrics.recipientCapacity = Math.round(metrics.recipientCapacity * 100) / 100;
    const raidDemand = demandByPriorityAndRaid[metrics.priority - 1];
    metrics.demandSpread = raidDemand.length > 1
      ? Math.round((Math.max(...raidDemand) - Math.min(...raidDemand)) * 100) / 100
      : 0;
  }
  return {
    catalogId: catalog.id,
    catalogVersion: catalog.version,
    mode: optimizationModeFor(context),
    selectedBosses: new Set(drops.map((drop) => `${drop.bossId}\u0000${drop.difficulty}`)).size,
    selectedItems: drops.length,
    expectedDrops: Math.round(expectedDrops * 100) / 100,
    expectedUsefulLoot: Math.round(expectedUsefulLoot * 100) / 100,
    wasteRisk: Math.round(wasteRisk * 100) / 100,
    savedBossKills,
    trinkets: getCachedTrinketProgress(
      playersById,
      allPlayers,
      catalog,
      targetDifficultyForMode(optimizationModeFor(context))
    ),
    priorities
  };
}
