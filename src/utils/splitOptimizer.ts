/**
 * AUTO OPTIMIZE SPLITS — row rotation optimizer for WoW Raid Split Planner.
 * Optimizes by rotating each account's "row" (which character is in which raid)
 * to maximize gear efficiency for mains and balance tokens, buffs, roles, armor.
 */

import { TIER_PRIORITIES, type TierPriority, type TierToken, type WowClass } from "./classColors";
import type { Player, Raid } from "../store/useRaidStore";
import {
  getItemLootMetrics,
  hasExplicitLootTargets,
  optimizationModeFor,
  tierBreakpointNeed,
  usesItemFirstScoring,
  type ItemLootMetrics,
  type ItemPriorityMetrics,
  type OptimizationContext,
  type OptimizationMode
} from "./itemLootOptimizer";
import { MIDNIGHT_SEASON_LOOT_CATALOG } from "../../shared/midnightLootCatalog";
import { scopePlayerMapToLootSeason } from "./playerSeasonProgress";

// --- Token (tier) mapping ---
export type TokenName = "Mystic" | "Dreadful" | "Venerated" | "Zenith";

export const CLASS_TO_TOKEN: Record<WowClass, TokenName> = {
  "Demon Hunter": "Mystic",
  Monk: "Mystic",
  Druid: "Mystic",
  Rogue: "Mystic",
  Mage: "Dreadful",
  Priest: "Dreadful",
  Warlock: "Dreadful",
  Hunter: "Venerated",
  Evoker: "Venerated",
  Shaman: "Venerated",
  "Death Knight": "Zenith",
  Paladin: "Zenith",
  Warrior: "Zenith"
};

/** Priority 1 is the account main. Priorities 2–8 are optimized in later stages. */
const MAIN_TOKEN_REGEX = /^[MDVZ][1-8]$/;

export function isMainTierToken(tierToken: TierToken | null): boolean {
  return getMainPriorityLevel(tierToken) === 1;
}

/** Loot priority level: 1 = highest ... 8 = lowest. Returns 0 when unset. */
export function getMainPriorityLevel(tierToken: TierToken | null): TierPriority | 0 {
  if (!tierToken || !MAIN_TOKEN_REGEX.test(tierToken)) return 0;
  const n = parseInt(tierToken.slice(1), 10);
  return n >= 1 && n <= 8 ? n as TierPriority : 0;
}

/** New source of truth with a legacy fallback for pre-v9 layouts. */
export function getLootPriorityForPlayer(
  player: Pick<Player, "lootPriority" | "tierToken"> | null | undefined
): TierPriority | 0 {
  const explicit = player?.lootPriority;
  if (typeof explicit === "number" && explicit >= 1 && explicit <= 8) return explicit as TierPriority;
  return getMainPriorityLevel(player?.tierToken ?? null);
}

export function getTokenFromTierToken(tierToken: TierToken | null): TokenName | null {
  if (!tierToken) return null;
  if (tierToken.startsWith("M")) return "Mystic";
  if (tierToken.startsWith("D")) return "Dreadful";
  if (tierToken.startsWith("V")) return "Venerated";
  if (tierToken.startsWith("Z")) return "Zenith";
  return null;
}

export function getTokenForClass(wowClass: WowClass | ""): TokenName | null {
  if (!wowClass) return null;
  return CLASS_TO_TOKEN[wowClass as WowClass] ?? null;
}

// --- Tier pieces weight (lower pieces = higher loot priority) ---
const TIER_WEIGHT: Record<number, number> = {
  0: 100,
  1: 80,
  2: 60,
  3: 40,
  4: 20,
  5: 0
};

/** Loot need for every non-geared character. */
export function getLootWeight(player: Player): number {
  if (player.isGeared) return 0;
  const pieces = player.tierPieces ?? 0;
  const base = TIER_WEIGHT[Math.min(5, Math.max(0, pieces))] ?? 0;
  const priorityMultiplier = getLootPriorityForPlayer(player) === 1 ? 1.15 : 1;
  return base * priorityMultiplier;
}

// --- Tank / Healer (class-based; we don't have spec) ---
const TANK_CLASSES: Set<WowClass> = new Set([
  "Death Knight",
  "Warrior",
  "Paladin",
  "Druid",
  "Monk",
  "Demon Hunter"
]);

const HEALER_CLASSES: Set<WowClass> = new Set([
  "Priest",
  "Shaman",
  "Druid",
  "Paladin",
  "Monk",
  "Evoker"
]);

export function isTankClass(wowClass: WowClass | ""): boolean {
  return wowClass !== "" && TANK_CLASSES.has(wowClass as WowClass);
}

export function isHealerClass(wowClass: WowClass | ""): boolean {
  return wowClass !== "" && HEALER_CLASSES.has(wowClass as WowClass);
}

// --- Midnight raid effects and utility ---
export type RaidEffect =
  | "Battle Shout"
  | "Arcane Intellect"
  | "Fortitude"
  | "Mark of the Wild"
  | "Mystic Touch"
  | "Chaos Brand"
  | "Skyfury"
  | "Hunter's Mark"
  | "Devotion Aura"
  | "Atrophic Poison"
  | "Blessing of the Bronze"
  | "Bloodlust"
  | "Combat Resurrection"
  | "Demonic Gateway"
  | "Healthstone"
  | "Death Grip";

export const ESSENTIAL_RAID_EFFECTS: RaidEffect[] = [
  "Battle Shout",
  "Arcane Intellect",
  "Fortitude",
  "Mark of the Wild",
  "Mystic Touch",
  "Chaos Brand",
  "Skyfury",
  "Hunter's Mark",
  "Devotion Aura",
  "Atrophic Poison",
  "Blessing of the Bronze"
];

export const HEROIC_SPLIT_CORE_EFFECTS: RaidEffect[] = [
  "Battle Shout",
  "Arcane Intellect",
  "Fortitude",
  "Mark of the Wild",
  "Mystic Touch",
  "Chaos Brand"
];

export const HEROIC_REQUIRED_RAID_UTILITIES: RaidEffect[] = ["Bloodlust", "Combat Resurrection"];
export const MYTHIC_REQUIRED_RAID_UTILITIES: RaidEffect[] = [
  ...HEROIC_REQUIRED_RAID_UTILITIES,
  "Demonic Gateway"
];
export const REQUIRED_RAID_UTILITIES = MYTHIC_REQUIRED_RAID_UTILITIES;

export const RAID_EFFECT_LABELS_RU: Record<RaidEffect, string> = {
  "Battle Shout": "сила атаки",
  "Arcane Intellect": "интеллект",
  Fortitude: "выносливость",
  "Mark of the Wild": "универсальность",
  "Mystic Touch": "физический урон (Monk)",
  "Chaos Brand": "магический урон (Demon Hunter)",
  Skyfury: "мастерство (Shaman)",
  "Hunter's Mark": "урон по цели (Hunter)",
  "Devotion Aura": "снижение урона (Paladin)",
  "Atrophic Poison": "ослабление урона босса (Rogue)",
  "Blessing of the Bronze": "перезарядка мобильности (Evoker)",
  Bloodlust: "Bloodlust / Heroism",
  "Combat Resurrection": "боевое воскрешение",
  "Demonic Gateway": "Demonic Gateway",
  Healthstone: "Healthstone",
  "Death Grip": "Death Grip"
};

const RAID_EFFECTS_BY_CLASS: Record<WowClass, RaidEffect[]> = {
  Warrior: ["Battle Shout"],
  Paladin: ["Devotion Aura", "Combat Resurrection"],
  Hunter: ["Hunter's Mark", "Bloodlust"],
  Rogue: ["Atrophic Poison"],
  Priest: ["Fortitude"],
  "Death Knight": ["Combat Resurrection", "Death Grip"],
  Shaman: ["Skyfury", "Bloodlust"],
  Mage: ["Arcane Intellect", "Bloodlust"],
  Warlock: ["Combat Resurrection", "Demonic Gateway", "Healthstone"],
  Monk: ["Mystic Touch"],
  Druid: ["Mark of the Wild", "Combat Resurrection"],
  "Demon Hunter": ["Chaos Brand"],
  Evoker: ["Blessing of the Bronze", "Bloodlust"]
};

export function getBuffForClass(wowClass: WowClass | ""): string | null {
  if (!wowClass) return null;
  return (RAID_EFFECTS_BY_CLASS[wowClass as WowClass] ?? [])
    .find((effect) => ESSENTIAL_RAID_EFFECTS.includes(effect)) ?? null;
}

export function getRaidEffectsForClass(wowClass: WowClass | ""): RaidEffect[] {
  if (!wowClass) return [];
  return RAID_EFFECTS_BY_CLASS[wowClass as WowClass] ?? [];
}

// --- Armor types ---
export type ArmorType = "Cloth" | "Leather" | "Mail" | "Plate";

const ARMOR_BY_CLASS: Record<WowClass, ArmorType> = {
  Warrior: "Plate",
  Paladin: "Plate",
  Hunter: "Mail",
  Rogue: "Leather",
  Priest: "Cloth",
  "Death Knight": "Plate",
  Shaman: "Mail",
  Mage: "Cloth",
  Warlock: "Cloth",
  Monk: "Leather",
  Druid: "Leather",
  "Demon Hunter": "Leather",
  Evoker: "Mail"
};

export function getArmorForClass(wowClass: WowClass | ""): ArmorType | null {
  if (!wowClass) return null;
  return ARMOR_BY_CLASS[wowClass as WowClass] ?? null;
}

export type DpsArchetype = "melee" | "ranged";

const DEFAULT_DPS_ARCHETYPE_BY_CLASS: Partial<Record<WowClass, DpsArchetype>> = {
  Warrior: "melee",
  Monk: "melee",
  Paladin: "melee",
  Hunter: "ranged",
  Rogue: "melee",
  "Death Knight": "melee",
  "Demon Hunter": "melee",
  Priest: "ranged",
  Mage: "ranged",
  Evoker: "ranged",
  Warlock: "ranged"
};

export function getDpsArchetypeForPlayer(player: Pick<Player, "class" | "lootProfile">): DpsArchetype | null {
  if (player.lootProfile === "tank" || player.lootProfile === "healer") return null;
  if (player.lootProfile === "melee") return "melee";
  if (player.lootProfile === "caster" || player.lootProfile === "ranged") return "ranged";
  if (!player.class) return null;
  return DEFAULT_DPS_ARCHETYPE_BY_CLASS[player.class as WowClass] ?? null;
}

// --- Loot overlap (weapon/armor competition) — use class as proxy ---
/** Prefer not too many of same token in one raid (already in token competition). Spec dupes: count by class. */
export function getClassKey(wowClass: WowClass | ""): string {
  return wowClass || "unknown";
}

// --- Scoring constants (main distribution & priority) ---
const MAIN_SCORE_BONUS = 50;           // +50 per main character
const MAIN_TOKEN_CONFLICT_PENALTY = 80; // -80 per same-token main pair (e.g. two Venerated mains)
const IDEAL_RAID_BONUS = 120;          // raid has exactly 1 main per token (m+d+v+z)
const MAX_MAINS_PER_RAID = 4;          // ideal; 5 allowed as exception
const OVER_MAINS_PENALTY = 30;         // per main over 4 (5 mains = -30, 6 = -60, etc.)
const TARGET_SAME_TOKEN_PER_RAID = 2;   // non-main same token
const CLASS_BALANCE_PENALTY_PER_OVER = 10; // -10 per character over ideal for 0/5 class balance
const DUPLICATE_TANK_PENALTY = 30;
const TANK_DIVERSITY_BONUS = 15;
const HEALER_CLASS_BALANCE_PENALTY = 10; // per deviation from ideal healer class count
const DPS_CLASS_BALANCE_PENALTY = 5;      // per deviation from ideal DPS class count

export interface RaidRoster {
  raid: Raid;
  playerIds: string[];
  playersById: Map<string, Player>;
}

/** Context for scoring: ideal counts per raid for class/role balance. */
export interface RaidScoreContext {
  idealClassCountPerRaid: Record<string, number>;
  idealHealerClassCountPerRaid?: Record<string, number>;
  idealDpsClassCountPerRaid?: Record<string, number>;
}

export function getRaidRoster(raid: Raid, playersById: Map<string, Player>): RaidRoster {
  const all = [...raid.tanks, ...raid.healers, ...raid.damagers].filter((id) => id !== "");
  return { raid, playerIds: all, playersById };
}

export function scoreRaid(roster: RaidRoster, context?: RaidScoreContext): number {
  const { playerIds, playersById } = roster;
  const players = playerIds.map((id) => playersById.get(id)).filter(Boolean) as Player[];

  let mainLootPriority = 0;
  const tokenCount: Record<TokenName, number> = {
    Mystic: 0,
    Dreadful: 0,
    Venerated: 0,
    Zenith: 0
  };
  const mainCountByToken: Record<TokenName, number> = {
    Mystic: 0,
    Dreadful: 0,
    Venerated: 0,
    Zenith: 0
  };
  let mainCountTotal = 0;
  const buffsPresent = new Set<string>();
  const armorCount: Record<ArmorType, number> = {
    Cloth: 0,
    Leather: 0,
    Mail: 0,
    Plate: 0
  };
  const classCount: Record<string, number> = {};
  let tankCount = 0;
  let healerCount = 0;

  const damagePlayers = (roster.raid.damagers ?? [])
    .filter(Boolean)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player));
  for (const p of players) {
    mainLootPriority += getLootWeight(p);
    const token = getTokenForClass(p.class as WowClass) ?? getTokenFromTierToken(p.tierToken);
    if (token && !p.isGeared) {
      tokenCount[token]++;
      if (isMainTierToken(p.tierToken)) {
        mainCountByToken[token]++;
        mainCountTotal++;
      }
    }
    const buff = getBuffForClass(p.class as WowClass);
    if (buff) buffsPresent.add(buff);
    const armor = getArmorForClass(p.class as WowClass);
    if (armor) armorCount[armor]++;
    const ck = getClassKey(p.class as WowClass);
    classCount[ck] = (classCount[ck] ?? 0) + 1;
    if (isTankClass(p.class as WowClass)) tankCount++;
    if (isHealerClass(p.class as WowClass)) healerCount++;
  }

  const tokenNames: TokenName[] = ["Mystic", "Dreadful", "Venerated", "Zenith"];

  // --- Main distribution: bonus per main, penalty for same-token mains, ideal raid (1 per token) ---
  let mainScoreBonus = mainCountTotal * MAIN_SCORE_BONUS;
  let mainTokenConflictPenalty = 0;
  for (const t of tokenNames) {
    const n = mainCountByToken[t];
    if (n > 1) mainTokenConflictPenalty += (n - 1) * MAIN_TOKEN_CONFLICT_PENALTY;
  }
  const hasOneMainPerToken =
    mainCountByToken.Mystic === 1 &&
    mainCountByToken.Dreadful === 1 &&
    mainCountByToken.Venerated === 1 &&
    mainCountByToken.Zenith === 1;
  const idealRaidBonus = hasOneMainPerToken ? IDEAL_RAID_BONUS : 0;
  let overMainsPenalty = 0;
  if (mainCountTotal > MAX_MAINS_PER_RAID) {
    overMainsPenalty = (mainCountTotal - MAX_MAINS_PER_RAID) * OVER_MAINS_PENALTY;
  }

  // --- Token balance (non-main) and general token competition ---
  let tokenBalance = 0;
  for (const t of tokenNames) {
    const n = tokenCount[t];
    if (n <= 2) tokenBalance += 10;
    else if (n <= 4) tokenBalance += 5;
    else tokenBalance -= 5;
  }
  let tokenCompetition = 0;
  for (const t of tokenNames) {
    const n = tokenCount[t];
    if (n > 2) tokenCompetition += (n - 2) * 15;
  }
  for (const t of tokenNames) {
    if (mainCountByToken[t] > 0 && tokenCount[t] > TARGET_SAME_TOKEN_PER_RAID) {
      tokenCompetition += 20;
    }
  }

  const requiredBuffs = ["Battle Shout", "Arcane Intellect", "Fortitude", "Mark of the Wild", "Mystic Touch", "Chaos Brand"];
  let buffCoverage = 0;
  let missingBuff = 0;
  for (const b of requiredBuffs) {
    if (buffsPresent.has(b)) buffCoverage += 8;
    else missingBuff += 12;
  }

  let armorBalance = 0;
  let armorOverlap = 0;
  const armorTotals = Object.values(armorCount);
  const maxArmor = Math.max(0, ...armorTotals);
  const minArmor = Math.min(...armorTotals.filter((x) => x > 0), 99) || 0;
  if (maxArmor - minArmor <= 3) armorBalance += 15;
  else if (maxArmor - minArmor <= 6) armorBalance += 5;
  for (const v of Object.values(armorCount)) {
    if (v > 6) armorOverlap += (v - 6) * 5;
  }

  let meleeRangeBalance = 0;
  let melee = 0, range = 0;
  for (const p of damagePlayers) {
    const archetype = getDpsArchetypeForPlayer(p);
    if (archetype === "melee") melee++;
    else if (archetype === "ranged") range++;
  }
  const diff = Math.abs(melee - range);
  if (diff <= 3) meleeRangeBalance = 10;
  else if (diff <= 6) meleeRangeBalance = 5;

  let specDuplicates = 0;
  for (const count of Object.values(classCount)) {
    if (count > 2) specDuplicates += (count - 2) * 10;
  }

  // Tank diversity: avoid two tanks of same class; prefer different classes
  let tankDiversityScore = 0;
  const tankIds = (roster.raid.tanks ?? []).filter((id) => id !== "");
  if (tankIds.length === 2) {
    const p0 = playersById.get(tankIds[0]);
    const p1 = playersById.get(tankIds[1]);
    const c0 = (p0?.class as string) || "";
    const c1 = (p1?.class as string) || "";
    if (c0 && c1) {
      if (c0 === c1) tankDiversityScore -= DUPLICATE_TANK_PENALTY;
      else tankDiversityScore += TANK_DIVERSITY_BONUS;
    }
  }

  // Healer class distribution: penalize deviation from ideal per healer class
  let healerClassBalanceScore = 0;
  if (context?.idealHealerClassCountPerRaid) {
    const healerIds = (roster.raid.healers ?? []).filter((id) => id !== "");
    const healerClassCount: Record<string, number> = {};
    for (const id of healerIds) {
      const p = playersById.get(id);
      const c = (p?.class as string) || "";
      if (c) healerClassCount[c] = (healerClassCount[c] ?? 0) + 1;
    }
    for (const [className, ideal] of Object.entries(context.idealHealerClassCountPerRaid)) {
      const count = healerClassCount[className] ?? 0;
      healerClassBalanceScore -= HEALER_CLASS_BALANCE_PENALTY * Math.abs(count - ideal);
    }
  }

  // DPS class balance: penalize deviation from ideal per class
  let dpsClassBalanceScore = 0;
  if (context?.idealDpsClassCountPerRaid) {
    const dpsIds = (roster.raid.damagers ?? []).filter((id) => id !== "");
    const dpsClassCount: Record<string, number> = {};
    for (const id of dpsIds) {
      const p = playersById.get(id);
      const c = (p?.class as string) || "";
      if (c) dpsClassCount[c] = (dpsClassCount[c] ?? 0) + 1;
    }
    for (const [className, ideal] of Object.entries(context.idealDpsClassCountPerRaid)) {
      const count = dpsClassCount[className] ?? 0;
      dpsClassBalanceScore -= DPS_CLASS_BALANCE_PENALTY * Math.abs(count - ideal);
    }
  }

  // Class balance for 0/5 characters (priority after mains, tokens, tierPieces, buffs)
  let classBalanceScore = 0;
  if (context?.idealClassCountPerRaid) {
    const zeroTierByClass: Record<string, number> = {};
    for (const p of players) {
      if (p.isGeared) continue;
      if ((p.tierPieces ?? 0) !== 0) continue;
      const c = (p.class as string) || "";
      if (!c) continue;
      zeroTierByClass[c] = (zeroTierByClass[c] ?? 0) + 1;
    }
    for (const [className, ideal] of Object.entries(context.idealClassCountPerRaid)) {
      const count = zeroTierByClass[className] ?? 0;
      if (count > ideal) {
        classBalanceScore -= CLASS_BALANCE_PENALTY_PER_OVER * (count - ideal);
      }
    }
  }

  const raidScore =
    mainLootPriority * 0.3 +
    mainScoreBonus -
    mainTokenConflictPenalty +
    idealRaidBonus -
    overMainsPenalty +
    tokenBalance -
    tokenCompetition +
    buffCoverage -
    missingBuff +
    armorBalance -
    armorOverlap +
    meleeRangeBalance -
    specDuplicates +
    tankDiversityScore +
    healerClassBalanceScore +
    dpsClassBalanceScore +
    classBalanceScore;

  return raidScore;
}

/** Compute ideal 0/5 class count per raid (total 0/5 of each class across all raids / numRaids). */
function getIdealClassCountPerRaid(raids: Raid[], playersById: Map<string, Player>): Record<string, number> {
  const totalByClass: Record<string, number> = {};
  for (const r of raids) {
    const roster = getRaidRoster(r, playersById);
    const players = roster.playerIds.map((id) => playersById.get(id)).filter(Boolean) as Player[];
    for (const p of players) {
      if (p.isGeared) continue;
      if ((p.tierPieces ?? 0) !== 0) continue;
      const c = (p.class as string) || "";
      if (!c) continue;
      totalByClass[c] = (totalByClass[c] ?? 0) + 1;
    }
  }
  const numRaids = Math.max(1, raids.length);
  const ideal: Record<string, number> = {};
  for (const [className, sum] of Object.entries(totalByClass)) {
    ideal[className] = sum / numRaids;
  }
  return ideal;
}

/** Ideal healer count per class per raid (only players in healer slots). */
function getIdealHealerClassCountPerRaid(raids: Raid[], playersById: Map<string, Player>): Record<string, number> {
  const totalByClass: Record<string, number> = {};
  for (const r of raids) {
    const healerIds = (r.healers ?? []).filter((id) => id !== "");
    for (const id of healerIds) {
      const p = playersById.get(id);
      const c = (p?.class as string) || "";
      if (c) totalByClass[c] = (totalByClass[c] ?? 0) + 1;
    }
  }
  const numRaids = Math.max(1, raids.length);
  const ideal: Record<string, number> = {};
  for (const [className, sum] of Object.entries(totalByClass)) {
    ideal[className] = sum / numRaids;
  }
  return ideal;
}

/** Ideal DPS count per class per raid (only players in damagers slots). */
function getIdealDpsClassCountPerRaid(raids: Raid[], playersById: Map<string, Player>): Record<string, number> {
  const totalByClass: Record<string, number> = {};
  for (const r of raids) {
    const dpsIds = (r.damagers ?? []).filter((id) => id !== "");
    for (const id of dpsIds) {
      const p = playersById.get(id);
      const c = (p?.class as string) || "";
      if (c) totalByClass[c] = (totalByClass[c] ?? 0) + 1;
    }
  }
  const numRaids = Math.max(1, raids.length);
  const ideal: Record<string, number> = {};
  for (const [className, sum] of Object.entries(totalByClass)) {
    ideal[className] = sum / numRaids;
  }
  return ideal;
}

export function scoreRaids(raids: Raid[], playersById: Map<string, Player>): number {
  const idealClassCountPerRaid = getIdealClassCountPerRaid(raids, playersById);
  const idealHealerClassCountPerRaid = getIdealHealerClassCountPerRaid(raids, playersById);
  const idealDpsClassCountPerRaid = getIdealDpsClassCountPerRaid(raids, playersById);
  const context: RaidScoreContext = {
    idealClassCountPerRaid,
    idealHealerClassCountPerRaid,
    idealDpsClassCountPerRaid
  };
  let total = 0;
  for (const r of raids) {
    const roster = getRaidRoster(r, playersById);
    total += scoreRaid(roster, context);
  }
  return total;
}

/** Template deviation penalties (minimize this). */
export const DEVIATION = {
  DUPLICATE_MAIN: 100,
  MISSING_CLASS: 40,
  DUPLICATE_TANK: 30,
  HEALER_STACKING: 20,
  CLASS_IMBALANCE: 10
} as const;

/**
 * Optimization pipeline order (swap-only, same role):
 * 1. Token balancing — no two same-token mains in one raid when another has none; prefer fewer tier pieces in raid.
 * 2. Tank diversity — no duplicate tank class (e.g. DK+DK) when avoidable.
 * 3. Healer class balance — avoid stacking (e.g. 2 Shaman in one raid, 0 in another).
 * 4. DPS class balance — distribute classes evenly across raids.
 */
export const DEVIATION_SA = {
  /** Two same-token mains in one raid when avoidable (total <= numRaids). */
  TOKEN_DUPLICATE_STRICT: 500,
  /** Raid has 0 of token when we have enough to put one per raid. */
  TOKEN_MISSING: 150,
  /** Unavoidable duplicate (total > numRaids) — still prefer to minimize. */
  TOKEN_DUPLICATE_OVER: 80,
  MISSING_CLASS: 80,
  DUPLICATE_TANK: 200,
  HEALER_STACKING: 40,
  CLASS_IMBALANCE: 10
} as const;

const TOKEN_NAMES: TokenName[] = ["Mystic", "Dreadful", "Venerated", "Zenith"];

/** Total mains per token across all raids. */
function getMainCountByToken(raids: Raid[], playersById: Map<string, Player>): Record<TokenName, number> {
  const total: Record<TokenName, number> = { Mystic: 0, Dreadful: 0, Venerated: 0, Zenith: 0 };
  for (const r of raids) {
    for (const id of [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])]) {
      if (id === "") continue;
      const p = playersById.get(id);
      if (!p || p.isGeared || getLootPriorityForPlayer(p) < 1) continue;
      const token = getTokenFromTierToken(p.tierToken);
      if (token) total[token]++;
    }
  }
  return total;
}

/**
 * Returns true if layout satisfies HARD constraints (required for constraint-based SA).
 * - Each raid: at most one main per token, EXCEPT when total mains of that token > numRaids (then one raid may have 2+).
 * - Each raid: two tanks must be different classes (no DK+DK, etc.).
 */
export function satisfiesHardConstraints(raids: Raid[], playersById: Map<string, Player>): boolean {
  const numRaids = Math.max(1, raids.length);
  const totalByToken = getMainCountByToken(raids, playersById);

  for (const r of raids) {
    const mainByToken: Record<TokenName, number> = {
      Mystic: 0,
      Dreadful: 0,
      Venerated: 0,
      Zenith: 0
    };
    for (const id of [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])]) {
      if (id === "") continue;
      const p = playersById.get(id);
      if (!p || p.isGeared || getLootPriorityForPlayer(p) < 1) continue;
      const token = getTokenFromTierToken(p.tierToken);
      if (token) mainByToken[token]++;
    }
    for (const t of TOKEN_NAMES) {
      if (mainByToken[t] > 1 && totalByToken[t] <= numRaids) return false;
    }

    const tankIds = (r.tanks ?? []).filter((id) => id !== "");
    if (tankIds.length === 2) {
      const c0 = (playersById.get(tankIds[0])?.class as string) || "";
      const c1 = (playersById.get(tankIds[1])?.class as string) || "";
      if (c0 && c1 && c0 === c1) return false;
    }
  }
  return true;
}

/**
 * Total deviation from ideal raid template (lower is better).
 * Sum over raids: duplicate main, missing class floor, duplicate tank, healer stacking, class imbalance.
 */
export function getTotalDeviation(raids: Raid[], playersById: Map<string, Player>): number {
  const numRaids = Math.max(1, raids.length);
  const idealHealer = getIdealHealerClassCountPerRaid(raids, playersById);
  const idealDps = getIdealDpsClassCountPerRaid(raids, playersById);
  const classTotals: Record<string, number> = {};
  for (const r of raids) {
    for (const id of [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])]) {
      if (id === "") continue;
      const c = (playersById.get(id)?.class as string) || "";
      if (c) classTotals[c] = (classTotals[c] ?? 0) + 1;
    }
  }
  const mainCountByPriority: Record<number, number> = {};
  for (const r of raids) {
    for (const id of [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])]) {
      if (id === "") continue;
      const p = playersById.get(id);
      if (!p || p.isGeared) continue;
      const pri = getLootPriorityForPlayer(p);
      if (pri >= 1) mainCountByPriority[pri] = (mainCountByPriority[pri] ?? 0) + 1;
    }
  }

  let total = 0;
  for (const r of raids) {
    const allIds = [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])].filter((id) => id !== "");
    const players = allIds.map((id) => playersById.get(id)).filter(Boolean) as Player[];

    for (const priority of TIER_PRIORITIES) {
      const countInRaid = players.filter((p) => !p.isGeared && getLootPriorityForPlayer(p) === priority).length;
      const totalOfPriority = mainCountByPriority[priority] ?? 0;
      if (totalOfPriority > 0 && totalOfPriority <= numRaids && countInRaid > 1) {
        total += DEVIATION.DUPLICATE_MAIN * (countInRaid - 1);
      }
    }

    const tankIds = (r.tanks ?? []).filter((id) => id !== "");
    if (tankIds.length === 2) {
      const c0 = (playersById.get(tankIds[0])?.class as string) || "";
      const c1 = (playersById.get(tankIds[1])?.class as string) || "";
      if (c0 && c1 && c0 === c1) total += DEVIATION.DUPLICATE_TANK;
    }

    const healerClassCount: Record<string, number> = {};
    for (const id of r.healers ?? []) {
      if (id === "") continue;
      const c = (playersById.get(id)?.class as string) || "";
      if (c) healerClassCount[c] = (healerClassCount[c] ?? 0) + 1;
    }
    for (const [className, ideal] of Object.entries(idealHealer)) {
      const count = healerClassCount[className] ?? 0;
      if (ideal > 0) total += DEVIATION.HEALER_STACKING * Math.abs(count - ideal);
    }

    const dpsClassCount: Record<string, number> = {};
    for (const id of r.damagers ?? []) {
      if (id === "") continue;
      const c = (playersById.get(id)?.class as string) || "";
      if (c) dpsClassCount[c] = (dpsClassCount[c] ?? 0) + 1;
    }
    for (const [className, ideal] of Object.entries(idealDps)) {
      const count = dpsClassCount[className] ?? 0;
      total += DEVIATION.CLASS_IMBALANCE * Math.abs(count - ideal);
    }
  }

  for (const [className, totalClass] of Object.entries(classTotals)) {
    if (totalClass < numRaids) continue;
    for (const r of raids) {
      let count = 0;
      for (const id of [...(r.tanks ?? []), ...(r.healers ?? []), ...(r.damagers ?? [])]) {
        if (id === "" || (playersById.get(id)?.class as string) !== className) continue;
        count++;
      }
      if (count === 0) total += DEVIATION.MISSING_CLASS;
    }
  }

  return total;
}

export interface OptimizationPriorityMetrics {
  priority: TierPriority;
  /** Primary loot wave selected in the UI. Later priorities remain fallback recipients. */
  activeForLoot: boolean;
  fallbackForLoot: boolean;
  characters: number;
  gearedCharacters: number;
  tierConflicts: number;
  armorConflicts: number;
  lootConflicts: number;
  tierPenalty: number;
  armorPenalty: number;
  lootPenalty: number;
  itemPrimaryBisGaps: number;
  itemUtility: number;
  tierItemUtility: number;
  trinketItemUtility: number;
  otherItemUtility: number;
  itemOpportunityDrops: number;
  itemCoverage: number;
  itemMissedDrops: number;
  itemRecipientCapacity: number;
  itemDemandSpread: number;
  demandSpread: number;
  unassignedLootProfiles: number;
  unknownDataPenalty: number;
}

export interface OptimizationDiagnostics {
  viability: OptimizationViabilityMetrics;
  viabilityPenalty: number;
  priorities: OptimizationPriorityMetrics[];
  itemLoot: ItemLootMetrics;
  /** Общий баланс tier-семейств всех неодетых P1–P8 после фиксации активной loot-волны. */
  tierCoverage?: OptimizationTierCoverageMetrics;
  composition: OptimizationCompositionMetrics;
  compositionPenalty: number;
  scoreVector: number[];
  totalPenalty: number;
}

/** Number of lexicographic metrics reserved for each P1-P8 loot wave. */
export const OPTIMIZATION_PRIORITY_VECTOR_WIDTH = 7;

export interface OptimizationViabilityMetrics {
  missingEssentialEffects: number;
  avoidableEssentialGaps: number;
  avoidableCoreEffectGaps: number;
  avoidableAdvancedEffectGaps: number;
  raidsWithoutBloodlust: number;
  raidsWithoutCombatRes: number;
  raidsWithoutDemonicGateway: number;
  avoidableCoreUtilityGaps: number;
  avoidableMythicUtilityGaps: number;
  avoidableUtilityGaps: number;
  duplicateTanks: number;
  duplicateHealers: number;
  mainHealerOverstack: number;
  avoidableMainHealerGaps: number;
  avoidableDpsArchetypeGaps: number;
}

export interface OptimizationCompositionMetrics {
  missingBuffCoverage: number;
  duplicateTanks: number;
  duplicateHealers: number;
  tankClassDeviation: number;
  healerClassDeviation: number;
  dpsArchetypeDeviation: number;
  unknownDamagers: number;
  classDeviation: number;
}

export interface OptimizationTierCoverageMetrics {
  characters: number;
  conflicts: number;
  avoidableGaps: number;
  penalty: number;
  applied: boolean;
}

interface CategoryBalance {
  conflicts: number;
  avoidableGaps: number;
  penalty: number;
}

function playerIdsInRaid(raid: Raid): string[] {
  return [...(raid.tanks ?? []), ...(raid.healers ?? []), ...(raid.damagers ?? [])].filter(Boolean);
}

function getGearDemand(player: Player): number {
  if (player.isGeared) return 0;
  return tierBreakpointNeed(player.tierPieces);
}

function categoryBalance(
  raidPlayers: Player[][],
  categoryFor: (player: Player) => string | null
): CategoryBalance {
  const totals = new Map<string, number>();
  const counts = raidPlayers.map(() => new Map<string, number>());
  for (let raidIndex = 0; raidIndex < raidPlayers.length; raidIndex += 1) {
    for (const player of raidPlayers[raidIndex]) {
      const category = categoryFor(player);
      if (!category) continue;
      totals.set(category, (totals.get(category) ?? 0) + 1);
      counts[raidIndex].set(category, (counts[raidIndex].get(category) ?? 0) + 1);
    }
  }

  let conflicts = 0;
  let deviation = 0;
  let avoidableGaps = 0;
  const raidCount = Math.max(1, raidPlayers.length);
  for (const [category, total] of totals) {
    const ideal = total / raidCount;
    const targetMax = Math.ceil(ideal);
    let coveredRaids = 0;
    for (const raidCounts of counts) {
      const count = raidCounts.get(category) ?? 0;
      if (count > 0) coveredRaids += 1;
      conflicts += Math.max(0, count - targetMax);
      deviation += Math.abs(count - ideal);
    }
    avoidableGaps += Math.max(0, Math.min(total, raidCount) - coveredRaids);
  }
  return {
    conflicts,
    avoidableGaps,
    penalty: conflicts * 100 + avoidableGaps * 35 + deviation * 10
  };
}

function getTierCoverageMetrics(
  raids: Raid[],
  playersById: Map<string, Player>,
  applied: boolean
): OptimizationTierCoverageMetrics {
  const raidPlayers = raids.map((raid) => playerIdsInRaid(raid)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => player != null
      && !player.isGeared
      && getLootPriorityForPlayer(player) > 0));
  const balance = categoryBalance(
    raidPlayers,
    (player) => getTokenForClass(player.class)
  );
  return {
    characters: raidPlayers.reduce((sum, players) => sum + players.length, 0),
    conflicts: balance.conflicts,
    avoidableGaps: balance.avoidableGaps,
    penalty: applied ? balance.penalty : 0,
    applied
  };
}

function priorityMetrics(
  raids: Raid[],
  playersById: Map<string, Player>,
  priority: TierPriority,
  activeForLoot: boolean,
  itemMetrics: ItemPriorityMetrics
): OptimizationPriorityMetrics {
  const priorityRaidPlayers = raids.map((raid) => playerIdsInRaid(raid)
    .map((id) => playersById.get(id))
    .filter((player): player is Player => player != null && getLootPriorityForPlayer(player) === priority));
  const gearRaidPlayers = priorityRaidPlayers.map((players) => players.filter((player) => !player.isGeared));
  const tier = categoryBalance(gearRaidPlayers, (player) => getTokenForClass(player.class));
  const armor = categoryBalance(gearRaidPlayers, (player) => getArmorForClass(player.class));
  const loot = categoryBalance(gearRaidPlayers, (player) => player.lootProfile === "unassigned" ? null : player.lootProfile);
  const raidDemand = gearRaidPlayers.map((players) => players.reduce((sum, player) => sum + getGearDemand(player), 0));
  const demandSpread = raidDemand.length > 1 ? Math.max(...raidDemand) - Math.min(...raidDemand) : 0;
  const priorityPlayers = priorityRaidPlayers.flat();
  const gearPlayers = gearRaidPlayers.flat();
  return {
    priority,
    activeForLoot,
    fallbackForLoot: !activeForLoot,
    characters: priorityPlayers.length,
    gearedCharacters: priorityPlayers.filter((player) => player.isGeared).length,
    tierConflicts: tier.conflicts,
    armorConflicts: armor.conflicts,
    lootConflicts: loot.conflicts,
    tierPenalty: activeForLoot ? tier.penalty : 0,
    armorPenalty: activeForLoot ? armor.penalty : 0,
    lootPenalty: activeForLoot ? loot.penalty : 0,
    itemPrimaryBisGaps: itemMetrics.avoidablePrimaryBisGaps,
    itemUtility: itemMetrics.utility,
    tierItemUtility: itemMetrics.tierUtility,
    trinketItemUtility: itemMetrics.trinketUtility,
    otherItemUtility: itemMetrics.otherUtility,
    itemOpportunityDrops: itemMetrics.opportunityDrops,
    itemCoverage: itemMetrics.coveredDrops,
    itemMissedDrops: itemMetrics.missedDrops,
    itemRecipientCapacity: itemMetrics.recipientCapacity,
    itemDemandSpread: itemMetrics.demandSpread,
    demandSpread: activeForLoot ? demandSpread : 0,
    unassignedLootProfiles: gearPlayers.filter((player) => player.lootProfile === "unassigned").length,
    unknownDataPenalty: gearPlayers.reduce(
      (sum, player) => sum
        + Number(!player.class) * 150
        + Number(player.lootProfile === "unassigned") * 100
        + Number(player.tierPieces == null) * 80
        + Number(player.averageItemLevel == null) * 80
        + Number(!player.cachedGear?.items?.length) * 40,
      0
    )
  };
}

function categoryDeviation(categoryCounts: Map<string, number>[], raidCount: number): number {
  const totals = new Map<string, number>();
  for (const counts of categoryCounts) {
    for (const [category, count] of counts) totals.set(category, (totals.get(category) ?? 0) + count);
  }

  let deviation = 0;
  for (const [category, total] of totals) {
    const ideal = total / raidCount;
    for (const counts of categoryCounts) deviation += Math.abs((counts.get(category) ?? 0) - ideal);
  }
  return deviation;
}

function getRaidEffectCounts(raids: Raid[], playersById: Map<string, Player>): Map<RaidEffect, number>[] {
  return raids.map((raid) => {
    const counts = new Map<RaidEffect, number>();
    for (const id of playerIdsInRaid(raid)) {
      const player = playersById.get(id);
      for (const effect of getRaidEffectsForClass(player?.class ?? "")) {
        counts.set(effect, (counts.get(effect) ?? 0) + 1);
      }
    }
    return counts;
  });
}

function getOptimizationViability(
  raids: Raid[],
  playersById: Map<string, Player>
): OptimizationViabilityMetrics {
  const effectCounts = getRaidEffectCounts(raids, playersById);
  const raidCount = raids.length;
  const coverage = (effect: RaidEffect) => {
    const totalProviders = effectCounts.reduce((sum, counts) => sum + (counts.get(effect) ?? 0), 0);
    const coveredRaids = effectCounts.filter((counts) => (counts.get(effect) ?? 0) > 0).length;
    return {
      missing: Math.max(0, raidCount - coveredRaids),
      avoidable: Math.max(0, Math.min(totalProviders, raidCount) - coveredRaids)
    };
  };

  const essential = ESSENTIAL_RAID_EFFECTS.map((effect) => ({ effect, ...coverage(effect) }));
  const core = essential.filter((item) => HEROIC_SPLIT_CORE_EFFECTS.includes(item.effect));
  const advanced = essential.filter((item) => !HEROIC_SPLIT_CORE_EFFECTS.includes(item.effect));
  const bloodlust = coverage("Bloodlust");
  const combatRes = coverage("Combat Resurrection");
  const demonicGateway = coverage("Demonic Gateway");
  let duplicateTanks = 0;
  let duplicateHealers = 0;
  const mainHealersPerRaid: number[] = [];
  const dpsArchetypeCounts = raids.map(() => new Map<DpsArchetype, number>());
  raids.forEach((raid, raidIndex) => {
    for (const role of ["tanks", "healers"] as const) {
      const classCounts = new Map<string, number>();
      for (const playerId of raid[role] ?? []) {
        const wowClass = playersById.get(playerId)?.class;
        if (wowClass) classCounts.set(wowClass, (classCounts.get(wowClass) ?? 0) + 1);
      }
      const duplicates = Array.from(classCounts.values()).reduce((sum, count) => sum + Math.max(0, count - 1), 0);
      if (role === "tanks") duplicateTanks += duplicates;
      else duplicateHealers += duplicates;
    }
    mainHealersPerRaid.push((raid.healers ?? []).reduce((count, playerId) => {
      const player = playersById.get(playerId);
      return count + Number(player != null && getLootPriorityForPlayer(player) === 1);
    }, 0));
    for (const playerId of raid.damagers ?? []) {
      const player = playersById.get(playerId);
      if (!player) continue;
      const archetype = getDpsArchetypeForPlayer(player);
      if (archetype) dpsArchetypeCounts[raidIndex].set(archetype, (dpsArchetypeCounts[raidIndex].get(archetype) ?? 0) + 1);
    }
  });
  const avoidableDpsArchetypeGaps = (["melee", "ranged"] as DpsArchetype[]).reduce((sum, archetype) => {
    const total = dpsArchetypeCounts.reduce((count, raidCounts) => count + (raidCounts.get(archetype) ?? 0), 0);
    const covered = dpsArchetypeCounts.filter((raidCounts) => (raidCounts.get(archetype) ?? 0) > 0).length;
    return sum + Math.max(0, Math.min(total, raids.length) - covered);
  }, 0);
  const mainHealerTotal = mainHealersPerRaid.reduce((sum, count) => sum + count, 0);
  const mainHealerTargetMax = Math.ceil(mainHealerTotal / Math.max(1, raidCount));
  const mainHealerCoveredRaids = mainHealersPerRaid.filter((count) => count > 0).length;
  return {
    missingEssentialEffects: essential.reduce((sum, item) => sum + item.missing, 0),
    avoidableEssentialGaps: essential.reduce((sum, item) => sum + item.avoidable, 0),
    avoidableCoreEffectGaps: core.reduce((sum, item) => sum + item.avoidable, 0),
    avoidableAdvancedEffectGaps: advanced.reduce((sum, item) => sum + item.avoidable, 0),
    raidsWithoutBloodlust: bloodlust.missing,
    raidsWithoutCombatRes: combatRes.missing,
    raidsWithoutDemonicGateway: demonicGateway.missing,
    avoidableCoreUtilityGaps: bloodlust.avoidable + combatRes.avoidable,
    avoidableMythicUtilityGaps: bloodlust.avoidable + combatRes.avoidable + demonicGateway.avoidable,
    avoidableUtilityGaps: bloodlust.avoidable + combatRes.avoidable + demonicGateway.avoidable,
    duplicateTanks,
    duplicateHealers,
    mainHealerOverstack: mainHealersPerRaid.reduce(
      (sum, count) => sum + Math.max(0, count - mainHealerTargetMax),
      0
    ),
    avoidableMainHealerGaps: Math.max(
      0,
      Math.min(mainHealerTotal, raidCount) - mainHealerCoveredRaids
    ),
    avoidableDpsArchetypeGaps
  };
}

function getViabilityPenalty(metrics: OptimizationViabilityMetrics, mode: OptimizationMode): number {
  const rolePenalty = metrics.mainHealerOverstack * 25_000
    + metrics.avoidableMainHealerGaps * 8_000
    + metrics.duplicateTanks * 10_000
    + metrics.duplicateHealers * 2_000
    + metrics.avoidableDpsArchetypeGaps * 1_500;
  if (mode === "mythic-progression") {
    return rolePenalty + metrics.avoidableEssentialGaps * 1000 + metrics.avoidableMythicUtilityGaps * 900;
  }
  return rolePenalty + metrics.avoidableCoreEffectGaps * 900
    + metrics.avoidableCoreUtilityGaps * 800
    + metrics.avoidableAdvancedEffectGaps * 120;
}

function getCompositionMetrics(raids: Raid[], playersById: Map<string, Player>): OptimizationCompositionMetrics {
  const raidCount = Math.max(1, raids.length);
  const classCounts = raids.map(() => new Map<string, number>());
  const tankClassCounts = raids.map(() => new Map<string, number>());
  const healerClassCounts = raids.map(() => new Map<string, number>());
  const dpsArchetypeCounts = raids.map(() => new Map<string, number>());
  const buffCounts = raids.map(() => new Map<string, number>());
  let duplicateTanks = 0;
  let duplicateHealers = 0;
  let unknownDamagers = 0;

  const countPlayerClass = (counts: Map<string, number>, player: Player | undefined) => {
    if (!player?.class) return;
    counts.set(player.class, (counts.get(player.class) ?? 0) + 1);
  };

  raids.forEach((raid, raidIndex) => {
    for (const id of playerIdsInRaid(raid)) {
      const player = playersById.get(id);
      countPlayerClass(classCounts[raidIndex], player);
      for (const effect of getRaidEffectsForClass(player?.class ?? "")) {
        if (!ESSENTIAL_RAID_EFFECTS.includes(effect)) continue;
        buffCounts[raidIndex].set(effect, (buffCounts[raidIndex].get(effect) ?? 0) + 1);
      }
    }

    for (const id of raid.tanks ?? []) countPlayerClass(tankClassCounts[raidIndex], playersById.get(id));
    for (const id of raid.healers ?? []) countPlayerClass(healerClassCounts[raidIndex], playersById.get(id));
    for (const id of raid.damagers ?? []) {
      if (!id) continue;
      const player = playersById.get(id);
      if (!player) continue;
      const archetype = getDpsArchetypeForPlayer(player);
      if (!archetype) {
        unknownDamagers += 1;
        continue;
      }
      dpsArchetypeCounts[raidIndex].set(archetype, (dpsArchetypeCounts[raidIndex].get(archetype) ?? 0) + 1);
    }

    duplicateTanks += Array.from(tankClassCounts[raidIndex].values()).reduce((sum, count) => sum + Math.max(0, count - 1), 0);
    duplicateHealers += Array.from(healerClassCounts[raidIndex].values()).reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  });

  const buffTotals = new Map<string, number>();
  for (const counts of buffCounts) {
    for (const [buff, count] of counts) buffTotals.set(buff, (buffTotals.get(buff) ?? 0) + count);
  }
  let missingBuffCoverage = 0;
  for (const [buff, totalProviders] of buffTotals) {
    const coveredRaids = buffCounts.filter((counts) => (counts.get(buff) ?? 0) > 0).length;
    missingBuffCoverage += Math.max(0, Math.min(totalProviders, raids.length) - coveredRaids);
  }

  return {
    missingBuffCoverage,
    duplicateTanks,
    duplicateHealers,
    tankClassDeviation: categoryDeviation(tankClassCounts, raidCount),
    healerClassDeviation: categoryDeviation(healerClassCounts, raidCount),
    dpsArchetypeDeviation: categoryDeviation(dpsArchetypeCounts, raidCount),
    unknownDamagers,
    classDeviation: categoryDeviation(classCounts, raidCount)
  };
}

function getCompositionPenalty(metrics: OptimizationCompositionMetrics, mode: OptimizationMode): number {
  const mythicMultiplier = mode === "mythic-progression" ? 1.5 : 1;
  return metrics.missingBuffCoverage * 500 * mythicMultiplier
    + metrics.duplicateTanks * 350 * mythicMultiplier
    + metrics.duplicateHealers * 250 * mythicMultiplier
    + metrics.tankClassDeviation * 50
    + metrics.healerClassDeviation * 40
    + metrics.dpsArchetypeDeviation * 35 * mythicMultiplier
    + metrics.unknownDamagers * 120
    + metrics.classDeviation * 6;
}

export function getOptimizationDiagnostics(
  raids: Raid[],
  playersById: Map<string, Player>,
  lootPriorityLimit: TierPriority = 8,
  context: OptimizationContext = {}
): OptimizationDiagnostics {
  playersById = scopePlayerMapToLootSeason(
    playersById,
    context.catalog ?? MIDNIGHT_SEASON_LOOT_CATALOG
  );
  const mode = optimizationModeFor(context);
  const targetedLoot = hasExplicitLootTargets(context);
  const itemFirst = usesItemFirstScoring(context);
  const itemLoot = getItemLootMetrics(raids, playersById, { ...context, lootPriorityLimit });
  const viability = getOptimizationViability(raids, playersById);
  const viabilityPenalty = getViabilityPenalty(viability, mode);
  const priorities = TIER_PRIORITIES.map((priority, index) => priorityMetrics(
    raids,
    playersById,
    priority,
    priority <= lootPriorityLimit,
    itemLoot.priorities[index]
  ));
  const tierCoverage = getTierCoverageMetrics(raids, playersById, !targetedLoot);
  const composition = getCompositionMetrics(raids, playersById);
  const compositionPenalty = getCompositionPenalty(composition, mode);
  const maximize = (value: number) => value === 0 ? 0 : -value;
  const priorityVector = priorities.flatMap((metrics) => itemFirst
    ? [
        metrics.itemPrimaryBisGaps,
        maximize(metrics.tierItemUtility),
        maximize(metrics.trinketItemUtility),
        maximize(metrics.otherItemUtility),
        maximize(metrics.itemCoverage),
        metrics.itemDemandSpread,
        metrics.unknownDataPenalty
      ]
    : [
        metrics.tierPenalty,
        metrics.armorPenalty,
        metrics.lootPenalty,
        -metrics.itemUtility,
        metrics.demandSpread,
        metrics.unknownDataPenalty
      ]);
  const scoreVector = mode === "mythic-progression"
    ? [viabilityPenalty, compositionPenalty, ...priorityVector, tierCoverage.penalty, itemLoot.wasteRisk]
    : [viabilityPenalty, ...priorityVector, tierCoverage.penalty, itemLoot.wasteRisk, compositionPenalty];
  const priorityWeights = [128, 64, 32, 16, 8, 4, 2, 1];
  const lootPenalty = priorities.reduce((sum, metrics, index) => sum + priorityWeights[index] * (itemFirst
    ? metrics.itemPrimaryBisGaps * 5_000_000
      - metrics.tierItemUtility * 1_000_000
      - metrics.trinketItemUtility * 10_000
      - metrics.otherItemUtility * 100
      - metrics.itemCoverage
      + metrics.itemDemandSpread
      + metrics.unknownDataPenalty
    : metrics.tierPenalty * 100
      + metrics.armorPenalty * 50
      + metrics.lootPenalty * 10
      - metrics.itemUtility * 5
      + metrics.demandSpread
      + metrics.unknownDataPenalty
  ), 0);
  const totalPenalty = mode === "mythic-progression"
    ? viabilityPenalty * 1_000_000_000
      + compositionPenalty * 1_000_000
      + lootPenalty
      + tierCoverage.penalty * 10
      + itemLoot.wasteRisk * 10
    : viabilityPenalty * 10_000_000
      + lootPenalty
      + tierCoverage.penalty * 10
      + itemLoot.wasteRisk * 10
      + compositionPenalty;
  return {
    viability,
    viabilityPenalty,
    priorities,
    itemLoot,
    tierCoverage,
    composition,
    compositionPenalty,
    scoreVector,
    totalPenalty
  };
}

export function getOptimizationScoreVector(
  raids: Raid[],
  playersById: Map<string, Player>,
  lootPriorityLimit: TierPriority = 8,
  context: OptimizationContext = {}
): number[] {
  return getOptimizationDiagnostics(raids, playersById, lootPriorityLimit, context).scoreVector;
}

/** Negative means left is better. `prefixLength` locks all later optimization stages. */
export function compareOptimizationScoreVectors(left: number[], right: number[], prefixLength = Math.max(left.length, right.length)): number {
  for (let index = 0; index < prefixLength; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (Math.abs(difference) > 0.000001) return difference;
  }
  return 0;
}

export function getTotalDeviationSA(
  raids: Raid[],
  playersById: Map<string, Player>,
  lootPriorityLimit: TierPriority = 8,
  context: OptimizationContext = {}
): number {
  return getOptimizationDiagnostics(raids, playersById, lootPriorityLimit, context).totalPenalty;
}

/** Seeded RNG returning values in [0, 1). LCG so each run with same seed gives same sequence. */
export function createSeededRng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / (0x7fffffff + 1);
  };
}

/** Fisher–Yates shuffle using seeded RNG so optimizer explores different search paths. */
export function shuffleArrayWithRng<T>(array: T[], rng: () => number): T[] {
  const out = [...array];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** One account's row: list of (raidId, slotKey, slotIndex, playerId) in raid order. */
export interface AccountPlacement {
  raidId: string;
  slotKey: "tanks" | "healers" | "damagers";
  slotIndex: number;
  playerId: string;
}

export function getAccountPlacements(
  accountId: string,
  tierRaids: Raid[],
  playersById: Map<string, Player>
): AccountPlacement[] {
  const out: AccountPlacement[] = [];
  for (const raid of tierRaids) {
    for (const key of ["tanks", "healers", "damagers"] as const) {
      const arr = raid[key];
      for (let i = 0; i < arr.length; i++) {
        const id = arr[i];
        if (id === "") continue;
        const p = playersById.get(id);
        if (p?.accountId === accountId) {
          out.push({ raidId: raid.id, slotKey: key, slotIndex: i, playerId: id });
        }
      }
    }
  }
  return out.sort((a, b) => {
    const raidIndexA = tierRaids.findIndex((r) => r.id === a.raidId);
    const raidIndexB = tierRaids.findIndex((r) => r.id === b.raidId);
    return raidIndexA - raidIndexB;
  });
}

/** Apply rotation to placements: placement at index i gets playerId from (i + rotation) % n. */
export function rotatePlacements(placements: AccountPlacement[], rotation: number): Map<string, string> {
  const n = placements.length;
  if (n === 0) return new Map();
  const r = ((rotation % n) + n) % n;
  const map = new Map<string, string>();
  for (let i = 0; i < n; i++) {
    const target = placements[i];
    const sourceIndex = (i + n - r) % n;
    const sourcePlayerId = placements[sourceIndex].playerId;
    map.set(`${target.raidId}::${target.slotKey}::${target.slotIndex}`, sourcePlayerId);
  }
  return map;
}

/** Build key "raidId::slotKey" -> placement (one per role per raid). */
function getPlacementsByRaidAndSlot(placements: AccountPlacement[]): Map<string, AccountPlacement> {
  const map = new Map<string, AccountPlacement>();
  for (const p of placements) map.set(`${p.raidId}::${p.slotKey}`, p);
  return map;
}

/**
 * Swap two account rows only within the same role (tank↔tank, healer↔healer, damager↔damager).
 * In each (raid, slotKey) where both A and B have a character, swap those two player IDs. Roles stay fixed.
 */
export function applyAccountRowSwap(
  raids: Raid[],
  accountIdA: string,
  accountIdB: string,
  tierRaids: Raid[],
  playersById: Map<string, Player>
): Raid[] {
  const placementsA = getAccountPlacements(accountIdA, tierRaids, playersById);
  const placementsB = getAccountPlacements(accountIdB, tierRaids, playersById);
  const byRaidSlotA = getPlacementsByRaidAndSlot(placementsA);
  const byRaidSlotB = getPlacementsByRaidAndSlot(placementsB);
  const raidsCopy = raids.map((r) => ({
    ...r,
    tanks: [...(r.tanks ?? [])],
    healers: [...(r.healers ?? [])],
    damagers: [...(r.damagers ?? [])]
  }));
  for (const raid of tierRaids) {
    const raidId = raid.id;
    const r = raidsCopy.find((x) => x.id === raidId);
    if (!r) continue;
    for (const slotKey of ["tanks", "healers", "damagers"] as const) {
      const key = `${raidId}::${slotKey}`;
      const pa = byRaidSlotA.get(key);
      const pb = byRaidSlotB.get(key);
      if (!pa || !pb) continue;
      const arr = r[slotKey];
      if (arr[pa.slotIndex] !== pa.playerId || arr[pb.slotIndex] !== pb.playerId) continue;
      const tmp = arr[pa.slotIndex];
      arr[pa.slotIndex] = arr[pb.slotIndex];
      arr[pb.slotIndex] = tmp;
    }
  }
  return raidsCopy;
}
