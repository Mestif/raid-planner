import type {
  DomainMythicPlusProfile,
  DomainMythicPlusRun,
  DomainPlayer,
  DomainRaidLockout,
  LockoutStatus,
  LootProfile
} from "./domain";
import { dedupeMidnightRaidLockouts, normalizeMidnightSaveFilter } from "./midnightRaids";

export interface ArmoryItem {
  slot: string;
  name: string;
  itemLevel: number;
  icon: string;
  quality: string;
  itemId?: number;
  enchantments?: string[];
  sockets?: string[];
  emptySockets?: string[];
  setName?: string;
  stats?: ArmoryItemStat[];
  upgradeLabel?: string;
  context?: string;
  bonusList?: number[];
  durability?: string;
}

export interface ArmoryItemStat {
  type: string;
  name: string;
  value: number;
  display: string;
}

export interface ArmorySetEffect {
  requiredCount: number;
  active: boolean;
  description: string;
}

export interface ArmorySetBonus {
  name: string;
  equippedCount: number;
  totalItems: number;
  effects: ArmorySetEffect[];
}

export interface ArmoryGearResult {
  averageItemLevel: number;
  maximumItemLevel?: number;
  tierPieces: number;
  items: ArmoryItem[];
  setBonuses: ArmorySetBonus[];
  characterClass?: string;
  specialization?: string;
  specializationRole?: string;
  characterLevel?: number;
  guildName?: string;
  lastLoginAt?: number;
  armoryUpdatedAt?: number;
  profileUpdatedAt?: number;
  lockoutStatus?: LockoutStatus;
  raidLockouts?: DomainRaidLockout[];
  lockoutUpdatedAt?: number;
  mythicPlusProfile?: DomainMythicPlusProfile;
}

const QUALITY_MAP: Record<string, string> = {
  COMMON: "common",
  UNCOMMON: "uncommon",
  RARE: "rare",
  EPIC: "epic",
  LEGENDARY: "legendary"
};

export const ARMORY_CLASS_COLORS: Record<string, string> = {
  Warrior: "#C79C6E",
  Paladin: "#F58CBA",
  Hunter: "#ABD473",
  Rogue: "#FFF569",
  Priest: "#FFFFFF",
  "Death Knight": "#C41F3B",
  Shaman: "#0070DE",
  Mage: "#69CCF0",
  Warlock: "#9482C9",
  Monk: "#00FF96",
  Druid: "#FF7D0A",
  "Demon Hunter": "#A330C9",
  Evoker: "#33937F"
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getSlot(equipment: UnknownRecord): string {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  const slot = isRecord(equipment.slot) ? equipment.slot : isRecord(item?.slot) ? item.slot : undefined;
  return String(slot?.type ?? "").toUpperCase().replace(/\s/g, "_");
}

function getLevel(equipment: UnknownRecord): number {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  const level = equipment.level ?? item?.level;
  if (typeof level === "number") return level;
  if (isRecord(level)) return Number(level.value) || 0;
  return Number(equipment.item_level ?? item?.item_level) || 0;
}

function getName(equipment: UnknownRecord): string {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  return String(equipment.name ?? item?.name ?? "").trim();
}

function getIconUrl(equipment: UnknownRecord): string {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  const url = equipment.icon_url ?? item?.icon_url;
  return typeof url === "string" && url.startsWith("http") ? url.trim() : "";
}

function getQuality(equipment: UnknownRecord): string {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  const quality = equipment.quality ?? item?.quality;
  const type = isRecord(quality) ? quality.type : quality;
  return QUALITY_MAP[String(type ?? "")] ?? "common";
}

function getItemId(equipment: UnknownRecord): number | undefined {
  const item = isRecord(equipment.item) ? equipment.item : undefined;
  const rawId = item?.id ?? equipment.itemId ?? equipment.id;
  if (typeof rawId === "number") return rawId;
  if (typeof rawId === "string") return Number.parseInt(rawId, 10) || undefined;
  const key = item?.key;
  const href = isRecord(key) ? key.href : key;
  const match = typeof href === "string" ? href.match(/\/item\/(\d+)/) : null;
  return match ? Number.parseInt(match[1], 10) || undefined : undefined;
}

/** Убирает разметку игрового текста: иконки, цвета (|cffRRGGBB и |cnNAME:), ссылки и переносы. */
export function cleanGameDisplayString(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/\|A:[^|]*\|a/g, "")
    .replace(/\|T[^|]*\|t/g, "")
    .replace(/\|H[^|]*\|h/g, "")
    .replace(/\|h/g, "")
    .replace(/\|cn[^:|]*:/g, "")
    .replace(/\|c[0-9a-f]{8}/gi, "")
    .replace(/\|r/g, "")
    .replace(/\|n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getEnchantments(equipment: UnknownRecord): string[] {
  if (!Array.isArray(equipment.enchantments)) return [];
  return equipment.enchantments.flatMap((entry): string[] => {
    if (!isRecord(entry)) return [];
    const displayString = cleanGameDisplayString(entry.display_string ?? entry.displayString)
      .replace(/^Enchanted:\s*/i, "")
      .trim();
    return displayString ? [displayString] : [];
  });
}

function getSockets(equipment: UnknownRecord): string[] {
  if (!Array.isArray(equipment.sockets)) return [];
  return equipment.sockets.flatMap((entry): string[] => {
    if (!isRecord(entry) || !isRecord(entry.item)) return [];
    const displayString = cleanGameDisplayString(entry.display_string ?? entry.displayString);
    return displayString ? [displayString] : [];
  });
}

function getEmptySockets(equipment: UnknownRecord): string[] {
  if (!Array.isArray(equipment.sockets)) return [];
  return equipment.sockets.flatMap((entry): string[] => {
    if (!isRecord(entry) || isRecord(entry.item)) return [];
    const socketType = isRecord(entry.socket_type) ? entry.socket_type : isRecord(entry.socketType) ? entry.socketType : undefined;
    const label = cleanGameDisplayString(
      socketType?.name ?? socketType?.type ?? entry.display_string ?? entry.displayString
    );
    return [label || "Socket"];
  });
}

function getSetName(equipment: UnknownRecord): string | undefined {
  const set = isRecord(equipment.set) ? equipment.set : undefined;
  const displayString = cleanGameDisplayString(set?.display_string ?? set?.displayString);
  return displayString || undefined;
}

function getStats(equipment: UnknownRecord): ArmoryItemStat[] {
  if (!Array.isArray(equipment.stats)) return [];
  return equipment.stats.flatMap((entry): ArmoryItemStat[] => {
    if (!isRecord(entry)) return [];
    const typeValue = isRecord(entry.type) ? entry.type : undefined;
    const type = String(typeValue?.type ?? "").trim();
    const name = cleanGameDisplayString(typeValue?.name ?? type);
    const displayValue = isRecord(entry.display) ? entry.display : undefined;
    const display = cleanGameDisplayString(
      displayValue?.display_string ?? displayValue?.displayString ?? entry.display_string ?? entry.displayString
    );
    const value = Number(entry.value) || 0;
    if (!type && !name && !display) return [];
    return [{ type, name: name || type, value, display }];
  });
}

function getUpgradeLabel(equipment: UnknownRecord): string | undefined {
  const description = isRecord(equipment.name_description)
    ? equipment.name_description
    : isRecord(equipment.nameDescription)
      ? equipment.nameDescription
      : undefined;
  const label = cleanGameDisplayString(description?.display_string ?? description?.displayString);
  return label || undefined;
}

function getContext(equipment: UnknownRecord): string | undefined {
  const value = equipment.context;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function getBonusList(equipment: UnknownRecord): number[] {
  const raw = equipment.bonus_list ?? equipment.bonusList;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.flatMap((entry): number[] => {
    const value = typeof entry === "number" ? entry : Number.parseInt(String(entry), 10);
    return Number.isFinite(value) && value > 0 ? [Math.floor(value)] : [];
  }))];
}

function getDurability(equipment: UnknownRecord): string | undefined {
  const durability = isRecord(equipment.durability) ? equipment.durability : undefined;
  const value = cleanGameDisplayString(durability?.display_string ?? durability?.displayString);
  return value || undefined;
}

function setDisplayName(entry: UnknownRecord): string | undefined {
  const set = isRecord(entry.set) ? entry.set : isRecord(entry.item_set) ? entry.item_set : isRecord(entry.itemSet) ? entry.itemSet : undefined;
  const value = set?.display_string ?? set?.name ?? entry.display_string ?? entry.name;
  return typeof value === "string" ? value : undefined;
}

function isPvpSet(entry: UnknownRecord): boolean {
  return /gladiator|combatant|challenger|rival|duelist|elite|arena|pvp|conquest/i.test(setDisplayName(entry) ?? "");
}

function parseItemSets(data: UnknownRecord): ArmorySetBonus[] {
  const sets = data.equipped_item_sets ?? data.equippedItemSets;
  if (!Array.isArray(sets)) return [];
  return sets.flatMap((rawSet): ArmorySetBonus[] => {
    if (!isRecord(rawSet) || isPvpSet(rawSet)) return [];
    const setItems = Array.isArray(rawSet.items) ? rawSet.items : [];
    if (setItems.length === 0) return [];
    const equippedCount = setItems.filter((item) => isRecord(item) && item.is_equipped === true).length;
    const effects = (Array.isArray(rawSet.effects) ? rawSet.effects : []).flatMap((effect): ArmorySetEffect[] => {
      if (!isRecord(effect)) return [];
      const description = cleanGameDisplayString(effect.display_string ?? effect.displayString);
      const requiredCount = Number(effect.required_count ?? effect.requiredCount) || 0;
      if (!description && requiredCount <= 0) return [];
      return [{
        requiredCount,
        active: effect.is_active === true || (requiredCount > 0 && equippedCount >= requiredCount),
        description
      }];
    });
    const name = cleanGameDisplayString(setDisplayName(rawSet)) || "Item set";
    return [{ name, equippedCount, totalItems: setItems.length, effects }];
  });
}

function parseTierPieces(setBonuses: ArmorySetBonus[]): number {
  return setBonuses
    .filter((set) => set.totalItems === 5)
    .reduce((maximum, set) => Math.max(maximum, set.equippedCount), 0);
}

function parseRaidLockouts(value: unknown): DomainRaidLockout[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return dedupeMidnightRaidLockouts(value.flatMap((entry): DomainRaidLockout[] => {
    if (!isRecord(entry)) return [];
    const filter = normalizeMidnightSaveFilter(entry.instance, entry.difficulty);
    if (!filter || !(
      typeof entry.difficulty === "string" &&
      typeof entry.killed === "number" &&
      typeof entry.total === "number" &&
      Array.isArray(entry.bosses) &&
      typeof entry.lastKillAt === "number"
    )) return [];
    return [{
      instance: filter.instance,
      difficulty: filter.difficulty,
      killed: entry.killed,
      total: entry.total,
      bosses: entry.bosses.filter((boss): boss is string => typeof boss === "string"),
      bossDetails: (Array.isArray(entry.bossDetails) ? entry.bossDetails : []).flatMap((boss): NonNullable<DomainRaidLockout["bossDetails"]> => {
        if (!isRecord(boss) || typeof boss.name !== "string" || !boss.name.trim()) return [];
        return [{
          id: typeof boss.id === "number" ? boss.id : null,
          name: boss.name.trim(),
          killed: boss.killed === true,
          lastKillAt: typeof boss.lastKillAt === "number" ? boss.lastKillAt : 0,
          completedCount: typeof boss.completedCount === "number" ? boss.completedCount : 0
        }];
      }),
      lastKillAt: entry.lastKillAt
    }];
  }));
}

function parseMythicPlusProfile(value: unknown): DomainMythicPlusProfile | undefined {
  if (!isRecord(value)) return undefined;
  const runs = (Array.isArray(value.runs) ? value.runs : []).filter(isRecord).flatMap((run): DomainMythicPlusRun[] => {
    const dungeon = typeof run.dungeon === "string" ? run.dungeon.trim() : "";
    const keystoneLevel = Number(run.keystoneLevel) || 0;
    if (!dungeon || keystoneLevel <= 0) return [];
    return [{
      dungeonId: typeof run.dungeonId === "number" ? run.dungeonId : null,
      dungeon,
      keystoneLevel: Math.floor(keystoneLevel),
      completedAt: Number(run.completedAt) || 0,
      durationMs: Math.max(0, Math.floor(Number(run.durationMs) || 0)),
      timed: run.timed === true,
      rating: typeof run.rating === "number" ? run.rating : null,
      mapRating: typeof run.mapRating === "number" ? run.mapRating : null,
      affixes: (Array.isArray(run.affixes) ? run.affixes : []).filter(isRecord).flatMap((affix) => {
        const name = typeof affix.name === "string" ? affix.name.trim() : "";
        return name ? [{ id: typeof affix.id === "number" ? affix.id : null, name }] : [];
      })
    }];
  });
  return {
    periodId: typeof value.periodId === "number" ? value.periodId : null,
    rating: typeof value.rating === "number" ? value.rating : null,
    runs,
    updatedAt: Number(value.updatedAt) || 0
  };
}

export function parseArmoryResponse(value: unknown): ArmoryGearResult {
  const data = isRecord(value) ? value : {};
  const rawItems = data.equipped_items ?? data.equippedItems;
  const setBonuses = parseItemSets(data);
  const items: ArmoryItem[] = (Array.isArray(rawItems) ? rawItems : [])
    .filter(isRecord)
    .map((equipment) => ({
      slot: getSlot(equipment),
      name: getName(equipment),
      itemLevel: getLevel(equipment),
      icon: getIconUrl(equipment),
      quality: getQuality(equipment),
      itemId: getItemId(equipment),
      enchantments: getEnchantments(equipment),
      sockets: getSockets(equipment),
      emptySockets: getEmptySockets(equipment),
      setName: getSetName(equipment),
      stats: getStats(equipment),
      upgradeLabel: getUpgradeLabel(equipment),
      context: getContext(equipment),
      bonusList: getBonusList(equipment),
      durability: getDurability(equipment)
    }));
  const rawItemLevel = data.equipped_item_level ?? data.equippedItemLevel;
  let averageItemLevel = typeof rawItemLevel === "number" ? rawItemLevel : 0;
  if (averageItemLevel === 0 && items.length > 0) {
    const included = items.filter((item) => item.slot !== "TABARD" && item.slot !== "SHIRT");
    averageItemLevel = included.length > 0
      ? Math.round(included.reduce((sum, item) => sum + item.itemLevel, 0) / included.length)
      : 0;
  }
  const raidLockouts = parseRaidLockouts(data.raid_lockouts);
  const lockoutStatus: LockoutStatus | undefined = raidLockouts
    ? raidLockouts.length === 0
      ? "clear"
      : raidLockouts.some((lockout) => lockout.total > 0 && lockout.killed >= lockout.total)
        ? "locked"
        : "partial"
    : ["clear", "partial", "locked"].includes(String(data.lockout_status))
      ? data.lockout_status as LockoutStatus
      : undefined;
  const lockoutUpdatedAt = typeof data.lockout_updated_at === "number" ? data.lockout_updated_at : undefined;
  const characterClass = typeof data.character_class === "string" ? data.character_class.trim() : "";
  const specialization = typeof data.active_specialization === "string" ? data.active_specialization.trim() : "";
  const specializationRole = typeof data.active_specialization_role === "string" ? data.active_specialization_role.trim() : "";
  const maximumItemLevel = Number(data.profile_average_item_level) || 0;
  const characterLevel = Number(data.character_level) || 0;
  const guildName = typeof data.guild_name === "string" ? data.guild_name.trim() : "";
  const lastLoginAt = Number(data.last_login_at) || 0;
  const armoryUpdatedAt = Number(data.armory_updated_at) || 0;
  const profileUpdatedAt = Number(data.profile_updated_at) || 0;
  const mythicPlusProfile = parseMythicPlusProfile(data.mythic_plus_profile ?? data.mythicPlusProfile);
  return {
    averageItemLevel,
    ...(maximumItemLevel > 0 ? { maximumItemLevel } : {}),
    tierPieces: parseTierPieces(setBonuses),
    items,
    setBonuses,
    ...(characterClass ? { characterClass } : {}),
    ...(specialization ? { specialization } : {}),
    ...(specializationRole ? { specializationRole } : {}),
    ...(characterLevel > 0 ? { characterLevel } : {}),
    ...(guildName ? { guildName } : {}),
    ...(lastLoginAt > 0 ? { lastLoginAt } : {}),
    ...(armoryUpdatedAt > 0 ? { armoryUpdatedAt } : {}),
    ...(profileUpdatedAt > 0 ? { profileUpdatedAt } : {}),
    ...(lockoutStatus ? { lockoutStatus } : {}),
    ...(raidLockouts ? { raidLockouts } : {}),
    ...(lockoutUpdatedAt != null ? { lockoutUpdatedAt } : {}),
    ...(mythicPlusProfile ? { mythicPlusProfile } : {})
  };
}

export function normalizeArmoryClass(value: string | null | undefined): string | null {
  const normalized = String(value ?? "").trim().toLowerCase();
  return Object.keys(ARMORY_CLASS_COLORS).find((candidate) => candidate.toLowerCase() === normalized) ?? null;
}

export function inferLootProfileFromSpecialization(
  wowClass: string,
  specialization: string | null | undefined,
  role: string | null | undefined
): Exclude<LootProfile, "unassigned"> | null {
  const normalizedRole = String(role ?? "").trim().toUpperCase();
  const normalizedSpec = String(specialization ?? "").trim().toLowerCase();
  if (normalizedRole === "HEALER") return "healer";
  if (normalizedRole === "TANK") return "tank";

  switch (wowClass) {
    case "Hunter": return normalizedSpec === "survival" ? "melee" : "ranged";
    case "Druid":
      if (normalizedSpec === "restoration") return "healer";
      if (normalizedSpec === "guardian") return "tank";
      return normalizedSpec === "feral" ? "melee" : "caster";
    case "Shaman":
      if (normalizedSpec === "restoration") return "healer";
      return normalizedSpec === "enhancement" ? "melee" : "caster";
    case "Paladin":
      if (normalizedSpec === "holy") return "healer";
      return normalizedSpec === "protection" ? "tank" : "melee";
    case "Monk":
      if (normalizedSpec === "mistweaver") return "healer";
      return normalizedSpec === "brewmaster" ? "tank" : "melee";
    case "Priest": return normalizedSpec === "discipline" || normalizedSpec === "holy" ? "healer" : "caster";
    case "Evoker": return normalizedSpec === "preservation" ? "healer" : "caster";
    case "Demon Hunter":
      if (normalizedSpec === "vengeance") return "tank";
      return normalizedSpec === "devourer" ? "caster" : "melee";
    case "Mage":
    case "Warlock": return "caster";
    case "Warrior": return normalizedSpec === "protection" ? "tank" : "melee";
    case "Rogue":
      return "melee";
    case "Death Knight": return normalizedSpec === "blood" ? "tank" : "melee";
    default: return normalizedRole === "DAMAGE" && normalizedSpec ? "caster" : null;
  }
}

export function getCompatibleLootProfiles(
  player: Pick<DomainPlayer, "class" | "specialization" | "lootProfile" | "lootProfileLocked">
): Exclude<LootProfile, "unassigned">[] {
  const profiles = new Set<Exclude<LootProfile, "unassigned">>();
  if (player.lootProfileLocked) {
    if (player.lootProfile !== "unassigned") profiles.add(player.lootProfile);
  } else {
    const inferred = String(player.specialization ?? "").trim()
      ? inferLootProfileFromSpecialization(player.class ?? "", player.specialization, null)
      : null;
    if (inferred) profiles.add(inferred);
    else if (player.lootProfile !== "unassigned") profiles.add(player.lootProfile);
  }
  // Tanks use the physical weapon pool in addition to explicitly tank-tagged loot.
  if (profiles.has("tank")) profiles.add("melee");
  return [...profiles];
}

export function getArmoryProfileUpdates(
  player: Pick<DomainPlayer, "class" | "lootProfileLocked">,
  specialization: string | null | undefined,
  role: string | null | undefined
): Partial<Pick<DomainPlayer, "specialization" | "lootProfile">> {
  const normalizedSpecialization = String(specialization ?? "").trim();
  const updates: Partial<Pick<DomainPlayer, "specialization" | "lootProfile">> = {};
  if (normalizedSpecialization) updates.specialization = normalizedSpecialization;
  if (player.lootProfileLocked) return updates;
  const inferred = inferLootProfileFromSpecialization(player.class ?? "", normalizedSpecialization, role);
  if (inferred) updates.lootProfile = inferred;
  return updates;
}

export function buildArmoryPlayerUpdates(player: DomainPlayer, rawResponse: unknown): Record<string, unknown> {
  const result = parseArmoryResponse(rawResponse);
  const armoryClass = normalizeArmoryClass(result.characterClass);
  const effectiveClass = armoryClass ?? player.class ?? "";
  const cachedGear = {
    averageItemLevel: result.averageItemLevel,
    ...(result.maximumItemLevel != null ? { maximumItemLevel: result.maximumItemLevel } : {}),
    tierPieces: result.tierPieces,
    items: result.items,
    setBonuses: result.setBonuses,
    ...(result.armoryUpdatedAt != null ? { fetchedAt: result.armoryUpdatedAt } : {})
  };
  return {
    averageItemLevel: result.averageItemLevel,
    ...(result.maximumItemLevel != null ? { maximumItemLevel: result.maximumItemLevel } : {}),
    tierPieces: result.tierPieces,
    cachedGear,
    ...(result.characterLevel != null ? { characterLevel: result.characterLevel } : {}),
    ...(result.guildName ? { guildName: result.guildName } : {}),
    ...(result.lastLoginAt != null ? { lastLoginAt: result.lastLoginAt } : {}),
    ...(result.armoryUpdatedAt != null ? { armoryUpdatedAt: result.armoryUpdatedAt } : {}),
    ...(result.profileUpdatedAt != null ? { profileUpdatedAt: result.profileUpdatedAt } : {}),
    ...(result.mythicPlusProfile ? { mythicPlusProfile: result.mythicPlusProfile } : {}),
    ...(armoryClass ? { class: armoryClass, color: ARMORY_CLASS_COLORS[armoryClass] } : {}),
    ...getArmoryProfileUpdates(
      { class: effectiveClass, lootProfileLocked: player.lootProfileLocked },
      result.specialization,
      result.specializationRole
    ),
    ...(result.lockoutStatus && result.raidLockouts && result.lockoutUpdatedAt != null
      ? {
          lockoutStatus: result.lockoutStatus,
          raidLockouts: result.raidLockouts,
          lockoutUpdatedAt: result.lockoutUpdatedAt
        }
      : {})
  };
}
