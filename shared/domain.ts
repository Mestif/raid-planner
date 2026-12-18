import { dedupeMidnightRaidLockouts, midnightRaidsForCatalogId, normalizeMidnightSaveFilter } from "./midnightRaids";
import type { CatalogDifficulty } from "./lootCatalog";

export const LAYOUT_SCHEMA_VERSION = 21;
/** Pre-seasonal fields in layouts created before schema v14 belong to this catalog. */
export const LEGACY_PLAYER_PROGRESS_CATALOG_ID = "midnight-s1";
export const EMPTY_SLOT = "";
export const RAID_SLOTS = { tanks: 3, damagers: 25, healers: 8 } as const;
export const PARTY_GROUP_SIZE = 5;
/** Recommended 1/3/1 composition. Party roles themselves are not hard-capped. */
export const PARTY_SLOTS = { tanks: 1, damagers: 3, healers: 1 } as const;

export type RaidRole = keyof typeof RAID_SLOTS;
export const BOARD_KINDS = ["raid", "party"] as const;
export type BoardKind = typeof BOARD_KINDS[number];
/** Game a board or character belongs to. Retail characters never mix with WoW: Forever. */
export const GAME_IDS = ["retail", "forever"] as const;
export type GameId = typeof GAME_IDS[number];
/** WoW: Forever raids: 40 (Molten Core, Blackwing Lair) or 20 (Zul'Gurub, AQ20). */
export const FOREVER_RAID_SIZES = [40, 20] as const;
export type ForeverRaidSize = typeof FOREVER_RAID_SIZES[number];
const FOREVER_RAID_SLOTS: Record<ForeverRaidSize, Record<RaidRole, number>> = {
  40: { tanks: 8, damagers: 40, healers: 14 },
  20: { tanks: 4, damagers: 20, healers: 7 }
};

export type LockoutStatus = "clear" | "partial" | "locked";
export type LootProfile = "unassigned" | "tank" | "melee" | "caster" | "ranged" | "healer";
export type LootPriority = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export const LOOT_DIFFICULTIES = ["Normal", "Heroic", "Mythic"] as const satisfies readonly CatalogDifficulty[];
export type LootDifficulty = CatalogDifficulty;
export const BOARD_OPTIMIZATION_MODES = ["normal-split", "heroic-split", "mythic-progression"] as const;
export type BoardOptimizationMode = typeof BOARD_OPTIMIZATION_MODES[number];

export interface DomainRaidLockout {
  instance: string;
  difficulty: string;
  killed: number;
  total: number;
  bosses: string[];
  bossDetails?: DomainRaidBossLockout[];
  lastKillAt: number;
}

export interface DomainRaidBossLockout {
  id: number | null;
  name: string;
  killed: boolean;
  lastKillAt: number;
  completedCount: number;
}

export interface DomainMythicPlusAffix {
  id: number | null;
  name: string;
}

export interface DomainMythicPlusRun {
  dungeonId: number | null;
  dungeon: string;
  keystoneLevel: number;
  completedAt: number;
  durationMs: number;
  timed: boolean;
  rating: number | null;
  mapRating: number | null;
  affixes: DomainMythicPlusAffix[];
}

export interface DomainMythicPlusProfile {
  periodId: number | null;
  rating: number | null;
  runs: DomainMythicPlusRun[];
  updatedAt: number;
}

export interface DomainAccount {
  id: string;
  nickname: string;
  server: string;
}

export interface DomainPlayer {
  id: string;
  accountId: string;
  /** "retail" (default when absent) or "forever". Fixed at creation. */
  game?: GameId;
  name: string;
  realm?: string;
  /** WoW: Forever has no realms: a character is identified by name + surname. */
  surname?: string;
  class?: string;
  color?: string;
  /** Independent gearing order. Tier family is derived from class. */
  lootPriority: LootPriority | null;
  /** @deprecated Legacy combined tier-family/priority value kept for old clients and backups. */
  tierToken?: string | null;
  notes?: string;
  averageItemLevel?: number | null;
  maximumItemLevel?: number | null;
  tierPieces?: number | null;
  cachedGear?: unknown;
  characterLevel: number | null;
  guildName: string | null;
  lastLoginAt: number | null;
  armoryUpdatedAt: number | null;
  profileUpdatedAt: number | null;
  /** Geared characters stay in composition scoring but are excluded from loot-demand scoring. */
  isGeared: boolean;
  /** Derived from raidLockouts returned by the Blizzard encounters API. */
  lockoutStatus: LockoutStatus;
  raidLockouts: DomainRaidLockout[];
  lockoutUpdatedAt: number | null;
  /** Best Mythic+ runs returned for the current weekly period. */
  mythicPlusProfile: DomainMythicPlusProfile | null;
  /** Trinket/weapon loot family. Explicit because hybrid classes cannot be inferred safely. */
  lootProfile: LootProfile;
  /** Last active specialization returned by the Blizzard Character Profile API. */
  specialization: string | null;
  /** Manual profiles are protected from subsequent Armory refreshes. */
  lootProfileLocked: boolean;
  /** Season catalog item ids manually marked as obtained (including items kept in bags). */
  obtainedLootItemIds: string[];
  /** Highest manually confirmed difficulty for each season catalog item. */
  obtainedLootDifficulties: Record<string, LootDifficulty>;
  /** Loot progress isolated by immutable season catalog id. */
  seasonProgress: Record<string, DomainPlayerSeasonProgress>;
}

export interface DomainPlayerSeasonProgress {
  isGeared: boolean;
  obtainedLootDifficulties: Record<string, LootDifficulty>;
}

export interface DomainBoard {
  id: string;
  name: string;
  /** Raid split board or manually assembled five-player groups. */
  kind: BoardKind;
  /** "retail" (default when absent) or "forever". Fixed at creation. */
  game?: GameId;
  /** WoW: Forever raid boards only: raid capacity. */
  raidSize?: ForeverRaidSize;
  alignByAccount?: boolean;
  locked?: boolean;
  /** Season catalog selected for this board. Empty means the server-active catalog. */
  lootCatalogId: string;
  optimizationMode: BoardOptimizationMode;
  /** Highest loot priority included in the active gearing wave (P1 through this value). */
  lootPriorityLimit: LootPriority;
  lootTargetBossIds: string[];
  lootTargetItemIds: string[];
  saveFilters: BoardSaveFilter[];
  /** Stable display order of whole raids/groups on this board. */
  raidOrder?: string[];
}

export interface BoardSaveFilter {
  instance: string;
  difficulty: string;
}

export interface DomainRaid {
  id: string;
  name: string;
  /** Legacy field name kept on disk for compatibility. It contains boardId. */
  tier: string;
  tanks: string[];
  damagers: string[];
  healers: string[];
}

export interface DomainLayoutState {
  schemaVersion: number;
  version: number;
  accounts: DomainAccount[];
  players: DomainPlayer[];
  boards: DomainBoard[];
  raids: DomainRaid[];
  /** Compatibility alias for rosterOrder. It no longer means a global placement. */
  bench: string[];
  rosterOrder: string[];
  boardVersions: Record<string, number>;
  rosterVersion: number;
}

export type BoardOperation =
  | { type: "MOVE_PLAYER"; playerId: string; fromContainerId: string; toContainerId: string; index?: number; targetPlayerId?: string | null; boardId?: string }
  | { type: "REMOVE_PLAYER"; playerId: string; raidId: string }
  | { type: "REORDER"; containerId: string; fromIndex: number; toIndex: number; playerId?: string; targetPlayerId?: string | null }
  | { type: "REORDER_ACCOUNT_PLAYERS"; accountId: string; fromIndex: number; toIndex: number; playerId?: string; targetPlayerId?: string | null }
  | { type: "CREATE_RAID"; boardId: string; name?: string; raidId?: string }
  | { type: "DELETE_RAID"; raidId: string }
  | { type: "RENAME_RAID"; raidId: string; name: string }
  | { type: "REORDER_RAID"; boardId: string; raidId: string; targetRaidId: string | null }
  | { type: "SWAP_PLAYERS"; playerAId: string; playerBId: string; boardId: string }
  | { type: "ADD_BOARD"; name: string; kind?: BoardKind; game?: GameId; raidSize?: ForeverRaidSize; boardId?: string }
  | { type: "RENAME_BOARD"; boardId: string; name: string }
  | { type: "DELETE_BOARD"; boardId: string }
  | { type: "SET_BOARD_LOCKED"; boardId: string; locked: boolean }
  | { type: "SET_BOARD_ALIGN"; boardId: string; enabled: boolean }
  | { type: "SET_BOARD_LOOT_CATALOG"; boardId: string; catalogId: string }
  | { type: "SET_BOARD_OPTIMIZATION_MODE"; boardId: string; mode: BoardOptimizationMode }
  | { type: "SET_BOARD_LOOT_PRIORITY_LIMIT"; boardId: string; limit: LootPriority }
  | { type: "SET_BOARD_LOOT_TARGETS"; boardId: string; bossIds: string[]; itemIds: string[] }
  | { type: "SET_BOARD_SAVE_FILTERS"; boardId: string; filters: BoardSaveFilter[] }
  | { type: "COMPACT_BOARD"; boardId: string }
  | { type: "COPY_RAID_TO_BOARD"; raidId: string; targetBoardId: string; raidIdCopy?: string }
  | { type: "PLACE_ACCOUNT_AS_ROLE"; boardId: string; accountId: string; role: RaidRole }
  | { type: "REPLACE_BOARD_RAIDS"; boardId: string; raids: DomainRaid[] }
  | {
      type: "ADD_PLAYER";
      account?: Partial<DomainAccount>;
      player: Partial<DomainPlayer> & { name: string };
    }
  | { type: "UPDATE_PLAYER"; playerId: string; updates: Record<string, unknown> }
  | { type: "SET_PLAYER_LOOT_OBTAINED"; playerId: string; itemId: string; obtained: boolean; difficulty?: LootDifficulty; seasonId?: string }
  | { type: "SET_PLAYER_SEASON_GEARED"; playerId: string; seasonId: string; isGeared: boolean }
  | { type: "UPDATE_ACCOUNT"; accountId: string; updates: Record<string, unknown> }
  | { type: "DELETE_PLAYER"; playerId: string }
  | { type: "DELETE_ACCOUNT"; accountId: string };

export interface OperationMetadata {
  clientOpId?: string;
  commandId?: string;
  concurrencyMode?: "scoped";
  baseVersion?: number;
  baseBoardVersions?: Record<string, number>;
  baseRosterVersion?: number;
  scopeBoardIds?: string[];
  layoutVersion?: number;
  boardVersion?: number;
  boardVersions?: Record<string, number>;
  removedBoardIds?: string[];
  rosterVersion?: number;
  rosterChanged?: boolean;
}

export type BoardOperationReceived = BoardOperation & OperationMetadata;

export interface DomainIssue {
  code: string;
  path: string;
  message: string;
}

export type ApplyBoardOperationResult =
  | {
      ok: true;
      state: DomainLayoutState;
      broadcast: Record<string, unknown>;
      touchedBoardIds: string[];
      touchedRoster: boolean;
    }
  | { ok: false; error: string; issues?: DomainIssue[] };

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => (item == null ? EMPTY_SLOT : String(item)));
}

function asEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && allowed.includes(value as T) ? value as T : fallback;
}

function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function createId(): string {
  const cryptoObject = globalThis.crypto as Crypto | undefined;
  if (cryptoObject?.randomUUID) return cryptoObject.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeAccount(value: unknown): DomainAccount | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id).trim();
  if (!id) return null;
  return {
    ...value,
    id,
    nickname: asString(value.nickname, "Unnamed").trim() || "Unnamed",
    server: asString(value.server).trim()
  } as DomainAccount;
}

function normalizeLootDifficulties(
  rawDifficulties: unknown,
  rawItemIds: unknown = []
): Record<string, LootDifficulty> {
  const result: Record<string, LootDifficulty> = {};
  if (isRecord(rawDifficulties)) {
    for (const [rawItemId, rawDifficulty] of Object.entries(rawDifficulties).slice(0, 1_000)) {
      const itemId = rawItemId.trim().slice(0, 120);
      if (!itemId || itemId === "__proto__" || itemId === "constructor" || itemId === "prototype") continue;
      const difficulty = typeof rawDifficulty === "string" && LOOT_DIFFICULTIES.includes(rawDifficulty as LootDifficulty)
        ? rawDifficulty as LootDifficulty
        : null;
      if (difficulty) result[itemId] = difficulty;
    }
  }
  for (const itemId of uniqueStrings(asStringArray(rawItemIds).map((entry) => entry.trim()).filter(Boolean)).slice(0, 1_000)) {
    if (!result[itemId]) result[itemId] = "Heroic";
  }
  return result;
}

function normalizeSeasonProgress(value: unknown): Record<string, DomainPlayerSeasonProgress> {
  if (!isRecord(value)) return {};
  const result: Record<string, DomainPlayerSeasonProgress> = {};
  for (const [rawSeasonId, rawProgress] of Object.entries(value).slice(0, 30)) {
    const seasonId = rawSeasonId.trim().slice(0, 120);
    if (!seasonId || seasonId === "__proto__" || seasonId === "constructor" || seasonId === "prototype" || !isRecord(rawProgress)) continue;
    const obtainedLootDifficulties = normalizeLootDifficulties(
      rawProgress.obtainedLootDifficulties,
      rawProgress.obtainedLootItemIds
    );
    result[seasonId] = {
      isGeared: rawProgress.isGeared === true,
      obtainedLootDifficulties
    };
  }
  return result;
}

function normalizeMythicPlusProfile(value: unknown): DomainMythicPlusProfile | null {
  if (!isRecord(value)) return null;
  const runs = (Array.isArray(value.runs) ? value.runs : []).filter(isRecord).flatMap((run): DomainMythicPlusRun[] => {
    const dungeon = asString(run.dungeon).trim().slice(0, 160);
    const keystoneLevel = typeof run.keystoneLevel === "number" && Number.isFinite(run.keystoneLevel)
      ? Math.max(0, Math.floor(run.keystoneLevel))
      : 0;
    if (!dungeon || keystoneLevel <= 0) return [];
    const affixes = (Array.isArray(run.affixes) ? run.affixes : []).filter(isRecord).flatMap((affix): DomainMythicPlusAffix[] => {
      const name = asString(affix.name).trim().slice(0, 120);
      if (!name) return [];
      return [{
        id: typeof affix.id === "number" && Number.isFinite(affix.id) ? Math.floor(affix.id) : null,
        name
      }];
    }).slice(0, 8);
    return [{
      dungeonId: typeof run.dungeonId === "number" && Number.isFinite(run.dungeonId)
        ? Math.floor(run.dungeonId)
        : null,
      dungeon,
      keystoneLevel,
      completedAt: typeof run.completedAt === "number" && Number.isFinite(run.completedAt) ? run.completedAt : 0,
      durationMs: typeof run.durationMs === "number" && Number.isFinite(run.durationMs)
        ? Math.max(0, Math.floor(run.durationMs))
        : 0,
      timed: run.timed === true,
      rating: typeof run.rating === "number" && Number.isFinite(run.rating) ? run.rating : null,
      mapRating: typeof run.mapRating === "number" && Number.isFinite(run.mapRating) ? run.mapRating : null,
      affixes
    }];
  }).slice(0, 50);
  return {
    periodId: typeof value.periodId === "number" && Number.isFinite(value.periodId)
      ? Math.floor(value.periodId)
      : null,
    rating: typeof value.rating === "number" && Number.isFinite(value.rating) ? value.rating : null,
    runs,
    updatedAt: typeof value.updatedAt === "number" && Number.isFinite(value.updatedAt) ? value.updatedAt : 0
  };
}

function normalizePlayer(value: unknown): DomainPlayer | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id).trim();
  const accountId = asString(value.accountId).trim();
  if (!id || !accountId) return null;
  const normalizedValue = { ...value };
  delete normalizedValue.availabilityStatus;
  delete normalizedValue.gearStatus;
  const raidLockouts = dedupeMidnightRaidLockouts((Array.isArray(value.raidLockouts) ? value.raidLockouts : [])
    .filter(isRecord)
    .map((lockout): DomainRaidLockout | null => {
      const filter = normalizeMidnightSaveFilter(lockout.instance, lockout.difficulty);
      if (!filter) return null;
      const bossDetails = (Array.isArray(lockout.bossDetails) ? lockout.bossDetails : [])
        .filter(isRecord)
        .flatMap((boss): DomainRaidBossLockout[] => {
          const name = asString(boss.name).trim();
          if (!name) return [];
          return [{
            id: typeof boss.id === "number" && Number.isFinite(boss.id) ? Math.floor(boss.id) : null,
            name,
            killed: boss.killed === true,
            lastKillAt: typeof boss.lastKillAt === "number" && Number.isFinite(boss.lastKillAt)
              ? boss.lastKillAt
              : 0,
            completedCount: typeof boss.completedCount === "number" && Number.isFinite(boss.completedCount)
              ? Math.max(0, Math.floor(boss.completedCount))
              : 0
          }];
        });
      return {
        ...filter,
        killed: typeof lockout.killed === "number" ? Math.max(0, Math.floor(lockout.killed)) : 0,
        total: typeof lockout.total === "number" ? Math.max(0, Math.floor(lockout.total)) : 0,
        bosses: asStringArray(lockout.bosses).filter(Boolean),
        ...(bossDetails.length > 0 ? { bossDetails } : {}),
        lastKillAt: typeof lockout.lastKillAt === "number" ? lockout.lastKillAt : 0
      };
    })
    .filter((lockout): lockout is DomainRaidLockout => lockout !== null && lockout.killed > 0));
  const lockoutStatus: LockoutStatus = raidLockouts.length === 0
    ? "clear"
    : raidLockouts.some((lockout) => lockout.total > 0 && lockout.killed >= lockout.total)
      ? "locked"
      : "partial";
  const lootProfile = asEnum(value.lootProfile, ["unassigned", "tank", "melee", "caster", "ranged", "healer"] as const, "unassigned");
  const legacyTierToken = value.tierToken == null ? null : String(value.tierToken);
  const hasExplicitPriority = Object.prototype.hasOwnProperty.call(value, "lootPriority");
  const explicitPriority = typeof value.lootPriority === "number" ? Math.floor(value.lootPriority) : 0;
  const legacyPriority = legacyTierToken && /^[MDVZ][1-8]$/.test(legacyTierToken)
    ? Number.parseInt(legacyTierToken.slice(1), 10)
    : 0;
  const lootPriority = (hasExplicitPriority
    ? explicitPriority >= 1 && explicitPriority <= 8 ? explicitPriority : null
    : legacyPriority >= 1 && legacyPriority <= 8 ? legacyPriority : null) as LootPriority | null;
  const obtainedLootDifficulties = normalizeLootDifficulties(value.obtainedLootDifficulties, value.obtainedLootItemIds);
  const legacyIsGeared = value.isGeared === true || (value.isGeared == null && value.gearStatus === "ready");
  const seasonProgress = normalizeSeasonProgress(value.seasonProgress);
  if (!seasonProgress[LEGACY_PLAYER_PROGRESS_CATALOG_ID] && (legacyIsGeared || Object.keys(obtainedLootDifficulties).length > 0)) {
    seasonProgress[LEGACY_PLAYER_PROGRESS_CATALOG_ID] = {
      isGeared: legacyIsGeared,
      obtainedLootDifficulties: { ...obtainedLootDifficulties }
    };
  }
  const classTierCode: Record<string, "M" | "D" | "V" | "Z"> = {
    "Demon Hunter": "M", Monk: "M", Druid: "M", Rogue: "M",
    Mage: "D", Priest: "D", Warlock: "D",
    Hunter: "V", Evoker: "V", Shaman: "V",
    "Death Knight": "Z", Paladin: "Z", Warrior: "Z"
  };
  const tierCode = classTierCode[asString(value.class)] ?? legacyTierToken?.charAt(0);
  const tierToken = lootPriority && ["M", "D", "V", "Z"].includes(tierCode ?? "")
    ? `${tierCode}${lootPriority}`
    : null;
  return {
    ...normalizedValue,
    id,
    accountId,
    game: asEnum(value.game, GAME_IDS, "retail"),
    name: asString(value.name, "Unnamed").trim() || "Unnamed",
    realm: asString(value.realm).trim(),
    surname: asString(value.surname).trim().slice(0, 64),
    class: asString(value.class),
    color: asString(value.color, "#888888"),
    lootPriority,
    tierToken,
    notes: asString(value.notes),
    averageItemLevel: typeof value.averageItemLevel === "number" ? value.averageItemLevel : null,
    maximumItemLevel: typeof value.maximumItemLevel === "number" ? value.maximumItemLevel : null,
    tierPieces: typeof value.tierPieces === "number" ? value.tierPieces : null,
    characterLevel: typeof value.characterLevel === "number" ? Math.max(0, Math.floor(value.characterLevel)) : null,
    guildName: typeof value.guildName === "string" && value.guildName.trim() ? value.guildName.trim() : null,
    lastLoginAt: typeof value.lastLoginAt === "number" ? value.lastLoginAt : null,
    armoryUpdatedAt: typeof value.armoryUpdatedAt === "number" ? value.armoryUpdatedAt : null,
    profileUpdatedAt: typeof value.profileUpdatedAt === "number" ? value.profileUpdatedAt : null,
    isGeared: legacyIsGeared,
    lockoutStatus,
    raidLockouts,
    lockoutUpdatedAt: typeof value.lockoutUpdatedAt === "number" ? value.lockoutUpdatedAt : null,
    mythicPlusProfile: normalizeMythicPlusProfile(value.mythicPlusProfile),
    lootProfile,
    specialization: typeof value.specialization === "string" && value.specialization.trim()
      ? value.specialization.trim()
      : null,
    lootProfileLocked: typeof value.lootProfileLocked === "boolean"
      ? value.lootProfileLocked
      : lootProfile !== "unassigned",
    obtainedLootItemIds: Object.keys(obtainedLootDifficulties),
    obtainedLootDifficulties,
    seasonProgress
  } as DomainPlayer;
}

function normalizeBoard(value: unknown): DomainBoard | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id).trim();
  if (!id) return null;
  const lootCatalogId = asString(value.lootCatalogId).trim().slice(0, 120);
  const catalogRaidNames = midnightRaidsForCatalogId(lootCatalogId);
  const catalogRaidSet = catalogRaidNames
    ? new Set(catalogRaidNames.map((raid) => raid.toLowerCase()))
    : null;
  const saveFilterKeys = new Set<string>();
  const saveFilters = (Array.isArray(value.saveFilters) ? value.saveFilters : [])
    .filter(isRecord)
    .map((filter) => normalizeMidnightSaveFilter(filter.instance, filter.difficulty))
    .filter((filter): filter is BoardSaveFilter => filter !== null)
    .filter((filter) => !catalogRaidSet || catalogRaidSet.has(filter.instance.toLowerCase()))
    .filter((filter) => {
      const key = `${filter.instance.toLowerCase()}\u0000${filter.difficulty.toLowerCase()}`;
      if (!filter.instance || !filter.difficulty || saveFilterKeys.has(key)) return false;
      saveFilterKeys.add(key);
      return true;
    })
    .slice(0, 50);
  const inferredOptimizationMode: BoardOptimizationMode =
    saveFilters.some((filter) => filter.difficulty.toLowerCase() === "mythic") ||
    `${id} ${asString(value.name)}`.toLowerCase().includes("mythic")
      ? "mythic-progression"
      : saveFilters.some((filter) => filter.difficulty.toLowerCase() === "normal") ||
        `${id} ${asString(value.name)}`.toLowerCase().includes("normal")
        ? "normal-split"
      : "heroic-split";
  const lootTargetBossIds = uniqueStrings(asStringArray(value.lootTargetBossIds)
    .map((target) => target.trim()).filter(Boolean)).slice(0, 100);
  const lootTargetItemIds = uniqueStrings(asStringArray(value.lootTargetItemIds)
    .map((target) => target.trim()).filter(Boolean)).slice(0, 1_000);
  const rawLootPriorityLimit = typeof value.lootPriorityLimit === "number"
    ? Math.floor(value.lootPriorityLimit)
    : 1;
  const lootPriorityLimit = (
    rawLootPriorityLimit >= 1 && rawLootPriorityLimit <= 8 ? rawLootPriorityLimit : 1
  ) as LootPriority;
  const game = asEnum(value.game, GAME_IDS, "retail");
  const kind = asEnum(value.kind, BOARD_KINDS, "raid");
  const { raidSize: _rawRaidSize, ...rest } = value;
  return {
    ...rest,
    id,
    name: asString(value.name, "Board").trim() || "Board",
    kind,
    game,
    ...(game === "forever" && kind === "raid"
      ? { raidSize: FOREVER_RAID_SIZES.includes(value.raidSize as ForeverRaidSize) ? value.raidSize as ForeverRaidSize : 40 }
      : {}),
    alignByAccount: value.kind === "party" ? false : value.alignByAccount !== false,
    locked: value.locked === true,
    lootCatalogId,
    optimizationMode: asEnum(value.optimizationMode, BOARD_OPTIMIZATION_MODES, inferredOptimizationMode),
    lootPriorityLimit,
    lootTargetBossIds,
    lootTargetItemIds,
    saveFilters,
    raidOrder: uniqueStrings(asStringArray(value.raidOrder).map((raidId) => raidId.trim()).filter(Boolean)).slice(0, 1_000)
  } as DomainBoard;
}

function normalizeRaid(value: unknown): DomainRaid | null {
  if (!isRecord(value)) return null;
  const id = asString(value.id).trim();
  const tier = asString(value.tier ?? value.boardId).trim();
  if (!id || !tier) return null;
  return {
    ...value,
    id,
    name: asString(value.name, "Raid").trim() || "Raid",
    tier,
    tanks: asStringArray(value.tanks),
    damagers: asStringArray(value.damagers ?? value.players),
    healers: asStringArray(value.healers)
  } as DomainRaid;
}

export function normalizeLayout(input: unknown): DomainLayoutState {
  const raw = isRecord(input) ? input : {};
  const accounts = (Array.isArray(raw.accounts) ? raw.accounts : [])
    .map(normalizeAccount)
    .filter((value): value is DomainAccount => value !== null);
  const players = (Array.isArray(raw.players) ? raw.players : [])
    .map(normalizePlayer)
    .filter((value): value is DomainPlayer => value !== null);
  const raids = (Array.isArray(raw.raids) ? raw.raids : [])
    .map(normalizeRaid)
    .filter((value): value is DomainRaid => value !== null);
  let boards = (Array.isArray(raw.boards) ? raw.boards : [])
    .map(normalizeBoard)
    .filter((value): value is DomainBoard => value !== null);

  if (boards.length === 0) {
    boards = uniqueStrings(raids.map((raid) => raid.tier)).map((id) => ({
      id,
      name: id.toUpperCase(),
      kind: "raid",
      game: "retail",
      alignByAccount: true,
      locked: false,
      lootCatalogId: "",
      optimizationMode: id.toLowerCase().includes("mythic")
        ? "mythic-progression"
        : id.toLowerCase().includes("normal") ? "normal-split" : "heroic-split",
      lootPriorityLimit: 1,
      lootTargetBossIds: [],
      lootTargetItemIds: [],
      saveFilters: [],
      raidOrder: raids.filter((raid) => raid.tier === id).map((raid) => raid.id)
    }));
  }

  boards = boards.map((board) => {
    const boardRaidIds = raids.filter((raid) => raid.tier === board.id).map((raid) => raid.id);
    const boardRaidIdSet = new Set(boardRaidIds);
    return {
      ...board,
      raidOrder: uniqueStrings([
        ...(board.raidOrder ?? []).filter((raidId) => boardRaidIdSet.has(raidId)),
        ...boardRaidIds
      ])
    };
  });

  const playerIds = players.map((player) => player.id);
  const rawRoster = asStringArray(raw.rosterOrder ?? raw.bench).filter((id) => id !== EMPTY_SLOT);
  const playerIdSet = new Set(playerIds);
  const rosterOrder = uniqueStrings([...rawRoster.filter((id) => playerIdSet.has(id)), ...playerIds]);
  const rawBoardVersions = isRecord(raw.boardVersions) ? raw.boardVersions : {};
  const boardVersions: Record<string, number> = {};
  for (const board of boards) {
    const candidate = rawBoardVersions[board.id];
    boardVersions[board.id] = typeof candidate === "number" && Number.isFinite(candidate) ? candidate : 1;
  }

  return {
    ...raw,
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    version: typeof raw.version === "number" && Number.isFinite(raw.version) ? raw.version : 1,
    accounts,
    players,
    boards,
    raids,
    bench: rosterOrder,
    rosterOrder,
    boardVersions,
    rosterVersion: typeof raw.rosterVersion === "number" && Number.isFinite(raw.rosterVersion)
      ? raw.rosterVersion
      : 1
  } as DomainLayoutState;
}

export function isBoardLocked(state: Pick<DomainLayoutState, "boards">, boardId: string | null | undefined): boolean {
  if (!boardId) return false;
  return state.boards.some((board) => board.id === boardId && board.locked === true);
}

export function getBoardSlotLimits(board: Pick<DomainBoard, "kind"> & Partial<Pick<DomainBoard, "game" | "raidSize">> | null | undefined) {
  if (board?.kind === "party") return PARTY_SLOTS;
  if (board?.game === "forever") return FOREVER_RAID_SLOTS[board.raidSize === 20 ? 20 : 40];
  return RAID_SLOTS;
}

/** Hard cap on characters in one raid/group, or null when only role limits apply. */
export function getBoardGroupCapacity(board: Pick<DomainBoard, "kind"> & Partial<Pick<DomainBoard, "game" | "raidSize">> | null | undefined): number | null {
  if (board?.kind === "party") return PARTY_GROUP_SIZE;
  if (board?.game === "forever") return board.raidSize === 20 ? 20 : 40;
  return null;
}

export function boardGame(board: Partial<Pick<DomainBoard, "game">> | null | undefined): GameId {
  return board?.game === "forever" ? "forever" : "retail";
}

export function playerGame(player: Partial<Pick<DomainPlayer, "game">> | null | undefined): GameId {
  return player?.game === "forever" ? "forever" : "retail";
}

export function orderedRaidsForBoard<T extends DomainRaid>(
  raids: T[],
  board: Pick<DomainBoard, "id" | "raidOrder"> | null | undefined
): T[] {
  if (!board) return [];
  const rank = new Map((board.raidOrder ?? []).map((raidId, index) => [raidId, index]));
  return raids
    .map((raid, sourceIndex) => ({ raid, sourceIndex }))
    .filter(({ raid }) => raid.tier === board.id)
    .sort((left, right) => {
      const leftRank = rank.get(left.raid.id);
      const rightRank = rank.get(right.raid.id);
      if (leftRank != null && rightRank != null) return leftRank - rightRank;
      if (leftRank != null) return -1;
      if (rightRank != null) return 1;
      return left.sourceIndex - right.sourceIndex;
    })
    .map(({ raid }) => raid);
}

function roleForContainer(containerId: string): RaidRole {
  const slot = containerId.includes("::") ? containerId.split("::")[1] : "damagers";
  return slot === "tanks" ? "tanks" : slot === "healers" ? "healers" : "damagers";
}

function raidIdForContainer(containerId: string): string | null {
  if (!containerId || containerId === "bench" || containerId === "roster") return null;
  return containerId.includes("::") ? containerId.split("::")[0] : containerId;
}

function boardIdForContainer(state: DomainLayoutState, containerId: string): string | null {
  const raidId = raidIdForContainer(containerId);
  return raidId ? state.raids.find((raid) => raid.id === raidId)?.tier ?? null : null;
}

function filledSlotCount(ids: string[]): number {
  return ids.filter((id) => id !== EMPTY_SLOT).length;
}

function replacePlayerWithEmpty(ids: string[], playerId: string): string[] {
  return ids.map((id) => (id === playerId ? EMPTY_SLOT : id));
}

function removePlayerFromRaid(raid: DomainRaid, playerId: string): DomainRaid {
  return {
    ...raid,
    tanks: replacePlayerWithEmpty(raid.tanks, playerId),
    damagers: replacePlayerWithEmpty(raid.damagers, playerId),
    healers: replacePlayerWithEmpty(raid.healers, playerId)
  };
}

function addPlayerToSlots(
  ids: string[],
  playerId: string,
  index: number | undefined,
  maxSlots: number,
  targetPlayerId?: string | null
): string[] | null {
  if (ids.includes(playerId)) return [...ids];
  const next = [...ids];
  // DnD placeholders are UI-only ids and must never be resolved as players.
  const normalizedTargetPlayerId = targetPlayerId === "empty" || targetPlayerId === EMPTY_SLOT
    ? null
    : targetPlayerId;
  const targetPlayerIndex = typeof normalizedTargetPlayerId === "string" ? next.indexOf(normalizedTargetPlayerId) : -1;
  if (typeof normalizedTargetPlayerId === "string" && targetPlayerIndex < 0) return null;
  const rawIndex = normalizedTargetPlayerId === null
    ? typeof index === "number" && Number.isFinite(index) ? index : next.length
    : targetPlayerIndex >= 0
      ? targetPlayerIndex
      : typeof index === "number" && Number.isFinite(index)
        ? index
        : next.length;
  const targetIndex = Math.max(0, Math.min(rawIndex, next.length));
  if (next[targetIndex] === EMPTY_SLOT) {
    next[targetIndex] = playerId;
    return next;
  }
  const firstEmpty = next.indexOf(EMPTY_SLOT);
  if (firstEmpty >= 0) {
    next[firstEmpty] = playerId;
    return next;
  }
  if (filledSlotCount(next) >= maxSlots) return null;
  next.splice(targetIndex, 0, playerId);
  return next;
}

function playerIdsInRaid(raid: DomainRaid): string[] {
  return [...raid.tanks, ...raid.damagers, ...raid.healers].filter((id) => id !== EMPTY_SLOT);
}

function playerIsOnLockedBoard(state: DomainLayoutState, playerId: string): boolean {
  return state.raids.some((raid) => isBoardLocked(state, raid.tier) && playerIdsInRaid(raid).includes(playerId));
}

function finalizeState(
  previous: DomainLayoutState,
  candidate: DomainLayoutState,
  touchedBoardIds: string[],
  broadcast: Record<string, unknown> = {},
  touchedRoster = false
): ApplyBoardOperationResult {
  const uniqueBoards = uniqueStrings(touchedBoardIds);
  const boardVersions = { ...previous.boardVersions };
  for (const boardId of uniqueBoards) boardVersions[boardId] = (boardVersions[boardId] ?? 1) + 1;
  const state = normalizeLayout({
    ...candidate,
    version: previous.version + 1,
    boardVersions,
    rosterVersion: touchedRoster ? previous.rosterVersion + 1 : previous.rosterVersion
  });
  const issues = validateLayout(state);
  if (issues.length > 0) {
    return { ok: false, error: "Operation violates layout invariants", issues };
  }
  return { ok: true, state, broadcast, touchedBoardIds: uniqueBoards, touchedRoster };
}

function replaceAt<T>(list: T[], index: number, value: T): T[] {
  const next = [...list];
  next[index] = value;
  return next;
}

function applyMovePlayer(state: DomainLayoutState, op: Extract<BoardOperation, { type: "MOVE_PLAYER" }>): ApplyBoardOperationResult {
  const player = state.players.find((item) => item.id === op.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const fromBoardId = boardIdForContainer(state, op.fromContainerId);
  const toBoardId = boardIdForContainer(state, op.toContainerId) ?? op.boardId ?? null;

  if (op.toContainerId === "bench" || op.toContainerId === "roster") {
    if (!fromBoardId) return { ok: false, error: "Source raid not found" };
    if (isBoardLocked(state, fromBoardId)) return { ok: false, error: "Board is locked" };
    const raids = state.raids.map((raid) =>
      raid.tier === fromBoardId ? removePlayerFromRaid(raid, op.playerId) : raid
    );
    return finalizeState(state, { ...state, raids }, [fromBoardId]);
  }

  const targetRaidId = raidIdForContainer(op.toContainerId);
  const targetRaid = targetRaidId ? state.raids.find((raid) => raid.id === targetRaidId) : null;
  if (!targetRaid || !toBoardId) return { ok: false, error: "Target raid not found" };
  if (isBoardLocked(state, toBoardId)) return { ok: false, error: "Board is locked" };
  if (fromBoardId === toBoardId && isBoardLocked(state, fromBoardId)) {
    return { ok: false, error: "Board is locked" };
  }

  const targetAccountIds = playerIdsInRaid(targetRaid)
    .filter((id) => id !== op.playerId)
    .map((id) => state.players.find((candidate) => candidate.id === id)?.accountId)
    .filter((id): id is string => Boolean(id));
  if (targetAccountIds.includes(player.accountId)) {
    return { ok: false, error: "Another character from this account is already in the raid" };
  }

  const role = roleForContainer(op.toContainerId);
  const targetBoard = state.boards.find((board) => board.id === toBoardId);
  if (playerGame(player) !== boardGame(targetBoard)) {
    return { ok: false, error: "Character belongs to another game" };
  }
  const groupCapacity = getBoardGroupCapacity(targetBoard);
  let raids = state.raids.map((raid) => {
    if (raid.tier !== toBoardId) return raid;
    return removePlayerFromRaid(raid, op.playerId);
  });
  const targetIndex = raids.findIndex((raid) => raid.id === targetRaid.id);
  if (targetIndex < 0) return { ok: false, error: "Target raid not found" };
  const cleanedTarget = raids[targetIndex];
  if (groupCapacity != null && playerIdsInRaid(cleanedTarget).length >= groupCapacity) {
    return { ok: false, error: targetBoard?.kind === "party" ? "Party group is full" : "Raid is full" };
  }
  const nextSlots = addPlayerToSlots(
    cleanedTarget[role],
    op.playerId,
    op.index,
    targetBoard?.kind === "party" ? PARTY_GROUP_SIZE : getBoardSlotLimits(targetBoard)[role],
    op.targetPlayerId
  );
  if (!nextSlots) return { ok: false, error: "Target role is full" };
  raids = replaceAt(raids, targetIndex, { ...cleanedTarget, [role]: nextSlots });

  return finalizeState(state, { ...state, raids }, [toBoardId]);
}

function applyRemovePlayer(state: DomainLayoutState, op: Extract<BoardOperation, { type: "REMOVE_PLAYER" }>): ApplyBoardOperationResult {
  const raid = state.raids.find((item) => item.id === op.raidId);
  if (!raid) return { ok: false, error: "Raid not found" };
  if (isBoardLocked(state, raid.tier)) return { ok: false, error: "Board is locked" };
  if (!playerIdsInRaid(raid).includes(op.playerId)) return { ok: false, error: "Player is not in this raid" };
  const raids = state.raids.map((item) => (item.id === raid.id ? removePlayerFromRaid(item, op.playerId) : item));
  return finalizeState(state, { ...state, raids }, [raid.tier]);
}

function moveArrayItem<T>(list: T[], fromIndex: number, toIndex: number): T[] | null {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex > list.length) return null;
  const next = [...list];
  const [item] = next.splice(fromIndex, 1);
  next.splice(Math.min(toIndex, next.length), 0, item);
  return next;
}

function moveArrayItemByIdentity(
  list: string[],
  fallbackFromIndex: number,
  fallbackToIndex: number,
  itemId?: string,
  targetItemId?: string | null
): string[] | null {
  const fromIndex = itemId ? list.indexOf(itemId) : fallbackFromIndex;
  if (itemId && fromIndex < 0) return null;
  const targetIndex = typeof targetItemId === "string" ? list.indexOf(targetItemId) : -1;
  if (typeof targetItemId === "string" && targetIndex < 0) return null;
  const toIndex = targetItemId === null ? list.length : targetIndex >= 0 ? targetIndex : fallbackToIndex;
  return moveArrayItem(list, fromIndex, toIndex);
}

function applyReorder(state: DomainLayoutState, op: Extract<BoardOperation, { type: "REORDER" }>): ApplyBoardOperationResult {
  if (!op.playerId && op.fromIndex === op.toIndex) return { ok: false, error: "Nothing to reorder" };
  if (op.containerId === "bench" || op.containerId === "roster") {
    const rosterOrder = moveArrayItemByIdentity(
      state.rosterOrder,
      op.fromIndex,
      op.toIndex,
      op.playerId,
      op.targetPlayerId
    );
    if (!rosterOrder) return { ok: false, error: "Invalid roster indices" };
    return finalizeState(state, { ...state, rosterOrder, bench: rosterOrder }, [], {}, true);
  }
  const raidId = raidIdForContainer(op.containerId);
  const raid = raidId ? state.raids.find((item) => item.id === raidId) : null;
  if (!raid) return { ok: false, error: "Raid not found" };
  if (isBoardLocked(state, raid.tier)) return { ok: false, error: "Board is locked" };
  const role = roleForContainer(op.containerId);
  const slots = moveArrayItemByIdentity(raid[role], op.fromIndex, op.toIndex, op.playerId, op.targetPlayerId);
  if (!slots) return { ok: false, error: "Invalid raid indices" };
  const raids = state.raids.map((item) => (item.id === raid.id ? { ...item, [role]: slots } : item));
  return finalizeState(state, { ...state, raids }, [raid.tier]);
}

function applyReorderAccountPlayers(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "REORDER_ACCOUNT_PLAYERS" }>
): ApplyBoardOperationResult {
  const accountPlayers = state.players.filter((player) => player.accountId === op.accountId);
  const playerIds = accountPlayers.map((player) => player.id);
  const reorderedIds = moveArrayItemByIdentity(
    playerIds,
    op.fromIndex,
    op.toIndex,
    op.playerId,
    op.targetPlayerId
  );
  const reordered = reorderedIds?.map((id) => accountPlayers.find((player) => player.id === id)!);
  if (!reordered) return { ok: false, error: "Invalid account player indices" };
  let cursor = 0;
  const players = state.players.map((player) =>
    player.accountId === op.accountId ? reordered[cursor++] : player
  );
  return finalizeState(state, { ...state, players }, [], {}, true);
}

function applyCreateRaid(state: DomainLayoutState, op: Extract<BoardOperation, { type: "CREATE_RAID" }>): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  const id = op.raidId?.trim() || createId();
  if (state.raids.some((raid) => raid.id === id)) return { ok: false, error: "Raid id already exists" };
  const ordinal = state.raids.filter((raid) => raid.tier === op.boardId).length + 1;
  const raid: DomainRaid = {
    id,
    name: op.name?.trim() || `${board.kind === "party" ? "Group" : "Raid"} ${ordinal}`,
    tier: op.boardId,
    tanks: [],
    damagers: [],
    healers: []
  };
  return finalizeState(state, { ...state, raids: [...state.raids, raid] }, [op.boardId], { raidId: id });
}

function applyDeleteRaid(state: DomainLayoutState, op: Extract<BoardOperation, { type: "DELETE_RAID" }>): ApplyBoardOperationResult {
  const raid = state.raids.find((item) => item.id === op.raidId);
  if (!raid) return { ok: false, error: "Raid not found" };
  if (isBoardLocked(state, raid.tier)) return { ok: false, error: "Board is locked" };
  return finalizeState(state, { ...state, raids: state.raids.filter((item) => item.id !== raid.id) }, [raid.tier]);
}

function applyRenameRaid(state: DomainLayoutState, op: Extract<BoardOperation, { type: "RENAME_RAID" }>): ApplyBoardOperationResult {
  const raid = state.raids.find((item) => item.id === op.raidId);
  if (!raid) return { ok: false, error: "Raid not found" };
  if (isBoardLocked(state, raid.tier)) return { ok: false, error: "Board is locked" };
  const name = op.name.trim();
  if (!name || name === raid.name) return { ok: false, error: "Raid name did not change" };
  const raids = state.raids.map((item) => (item.id === raid.id ? { ...item, name } : item));
  return finalizeState(state, { ...state, raids }, [raid.tier]);
}

function applyReorderRaid(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "REORDER_RAID" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (isBoardLocked(state, board.id)) return { ok: false, error: "Board is locked" };
  const raid = state.raids.find((item) => item.id === op.raidId && item.tier === board.id);
  if (!raid) return { ok: false, error: "Raid not found" };
  if (op.targetRaidId === op.raidId) return { ok: false, error: "Raid order did not change" };
  if (op.targetRaidId !== null && !state.raids.some((item) => item.id === op.targetRaidId && item.tier === board.id)) {
    return { ok: false, error: "Target raid not found" };
  }
  const currentOrder = board.raidOrder ?? state.raids.filter((item) => item.tier === board.id).map((item) => item.id);
  const raidOrder = moveArrayItemByIdentity(currentOrder, 0, 0, op.raidId, op.targetRaidId);
  if (!raidOrder || raidOrder.every((raidId, index) => raidId === currentOrder[index])) {
    return { ok: false, error: "Raid order did not change" };
  }
  const boards = state.boards.map((item) => item.id === board.id ? { ...item, raidOrder } : item);
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySwapPlayers(state: DomainLayoutState, op: Extract<BoardOperation, { type: "SWAP_PLAYERS" }>): ApplyBoardOperationResult {
  if (!op.boardId || !state.boards.some((board) => board.id === op.boardId)) return { ok: false, error: "Board not found" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  if (op.playerAId === op.playerBId) return { ok: false, error: "Players are identical" };
  const boardIds = new Set(
    state.raids
      .filter((raid) => raid.tier === op.boardId)
      .flatMap(playerIdsInRaid)
  );
  if (!boardIds.has(op.playerAId) && !boardIds.has(op.playerBId)) {
    return { ok: false, error: "Neither player is placed on this board" };
  }
  const swapGame = boardGame(state.boards.find((board) => board.id === op.boardId));
  const swapped = [op.playerAId, op.playerBId].map((id) => state.players.find((player) => player.id === id));
  if (swapped.some((player) => player && playerGame(player) !== swapGame)) {
    return { ok: false, error: "Character belongs to another game" };
  }
  const swap = (id: string) => (id === op.playerAId ? op.playerBId : id === op.playerBId ? op.playerAId : id);
  const raids = state.raids.map((raid) =>
    raid.tier !== op.boardId
      ? raid
      : {
          ...raid,
          tanks: raid.tanks.map(swap),
          damagers: raid.damagers.map(swap),
          healers: raid.healers.map(swap)
        }
  );
  return finalizeState(state, { ...state, raids }, [op.boardId]);
}

function applyAddBoard(state: DomainLayoutState, op: Extract<BoardOperation, { type: "ADD_BOARD" }>): ApplyBoardOperationResult {
  const id = op.boardId?.trim() || createId();
  if (state.boards.some((board) => board.id === id)) return { ok: false, error: "Board id already exists" };
  const kind = op.kind ?? "raid";
  if (!BOARD_KINDS.includes(kind)) return { ok: false, error: "Invalid board kind" };
  const game = op.game ?? "retail";
  if (!GAME_IDS.includes(game)) return { ok: false, error: "Invalid game" };
  if (op.raidSize != null && !FOREVER_RAID_SIZES.includes(op.raidSize)) return { ok: false, error: "Invalid raid size" };
  const board: DomainBoard = {
    id,
    name: op.name.trim() || "New Board",
    kind,
    game,
    ...(game === "forever" && kind === "raid" ? { raidSize: op.raidSize ?? 40 } : {}),
    alignByAccount: kind === "raid",
    locked: false,
    lootCatalogId: "",
    optimizationMode: "heroic-split",
    lootPriorityLimit: 1,
    lootTargetBossIds: [],
    lootTargetItemIds: [],
    saveFilters: [],
    raidOrder: []
  };
  return finalizeState(state, { ...state, boards: [...state.boards, board] }, [id], { boardId: id });
}

function applyRenameBoard(state: DomainLayoutState, op: Extract<BoardOperation, { type: "RENAME_BOARD" }>): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  const name = op.name.trim();
  if (!name || name === board.name) return { ok: false, error: "Board name did not change" };
  const boards = state.boards.map((item) => (item.id === board.id ? { ...item, name } : item));
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applyDeleteBoard(state: DomainLayoutState, op: Extract<BoardOperation, { type: "DELETE_BOARD" }>): ApplyBoardOperationResult {
  if (!state.boards.some((board) => board.id === op.boardId)) return { ok: false, error: "Board not found" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  const boards = state.boards.filter((board) => board.id !== op.boardId);
  const raids = state.raids.filter((raid) => raid.tier !== op.boardId);
  return finalizeState(state, { ...state, boards, raids }, [op.boardId]);
}

function applySetBoardLocked(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_LOCKED" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (board.locked === op.locked) return { ok: false, error: "Board lock did not change" };
  const boards = state.boards.map((item) => (item.id === board.id ? { ...item, locked: op.locked } : item));
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardAlign(state: DomainLayoutState, op: Extract<BoardOperation, { type: "SET_BOARD_ALIGN" }>): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (board.kind === "party" && op.enabled) return { ok: false, error: "Party boards do not support account alignment" };
  if (board.alignByAccount === op.enabled) return { ok: false, error: "Board alignment did not change" };
  const boards = state.boards.map((item) => (item.id === board.id ? { ...item, alignByAccount: op.enabled } : item));
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardOptimizationMode(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_OPTIMIZATION_MODE" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (!BOARD_OPTIMIZATION_MODES.includes(op.mode)) return { ok: false, error: "Invalid board optimization mode" };
  if (board.optimizationMode === op.mode) return { ok: false, error: "Board optimization mode did not change" };
  const boards = state.boards.map((item) => item.id === board.id ? { ...item, optimizationMode: op.mode } : item);
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardLootPriorityLimit(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_LOOT_PRIORITY_LIMIT" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (!Number.isInteger(op.limit) || op.limit < 1 || op.limit > 8) {
    return { ok: false, error: "Invalid board loot priority limit" };
  }
  if (board.lootPriorityLimit === op.limit) {
    return { ok: false, error: "Board loot priority limit did not change" };
  }
  const boards = state.boards.map((item) =>
    item.id === board.id ? { ...item, lootPriorityLimit: op.limit } : item
  );
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardLootCatalog(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_LOOT_CATALOG" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  const catalogId = asString(op.catalogId).trim().slice(0, 120);
  if (!catalogId) return { ok: false, error: "Valid loot catalog id is required" };
  if (board.lootCatalogId === catalogId) return { ok: false, error: "Board loot catalog did not change" };
  const boards = state.boards.map((item) =>
    item.id === board.id
      ? {
          ...item,
          lootCatalogId: catalogId,
          lootTargetBossIds: [],
          lootTargetItemIds: [],
          saveFilters: []
        }
      : item
  );
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardLootTargets(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_LOOT_TARGETS" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (!Array.isArray(op.bossIds) || !Array.isArray(op.itemIds)) {
    return { ok: false, error: "Board loot targets must be arrays" };
  }
  const normalizedBoard = normalizeBoard({
    ...board,
    lootTargetBossIds: op.bossIds,
    lootTargetItemIds: op.itemIds
  });
  if (!normalizedBoard) return { ok: false, error: "Invalid board loot targets" };
  if (
    JSON.stringify(normalizedBoard.lootTargetBossIds) === JSON.stringify(board.lootTargetBossIds) &&
    JSON.stringify(normalizedBoard.lootTargetItemIds) === JSON.stringify(board.lootTargetItemIds)
  ) {
    return { ok: false, error: "Board loot targets did not change" };
  }
  const boards = state.boards.map((item) => item.id === board.id ? normalizedBoard : item);
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applySetBoardSaveFilters(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_BOARD_SAVE_FILTERS" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (!Array.isArray(op.filters)) return { ok: false, error: "Save filters must be an array" };
  const normalizedBoard = normalizeBoard({ ...board, saveFilters: op.filters });
  if (!normalizedBoard) return { ok: false, error: "Invalid save filters" };
  if (JSON.stringify(normalizedBoard.saveFilters) === JSON.stringify(board.saveFilters)) {
    return { ok: false, error: "Board save filters did not change" };
  }
  const boards = state.boards.map((item) => item.id === board.id ? normalizedBoard : item);
  return finalizeState(state, { ...state, boards }, [board.id]);
}

function applyCompactBoard(state: DomainLayoutState, op: Extract<BoardOperation, { type: "COMPACT_BOARD" }>): ApplyBoardOperationResult {
  if (!state.boards.some((board) => board.id === op.boardId)) return { ok: false, error: "Board not found" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  const raids = state.raids.map((raid) =>
    raid.tier !== op.boardId
      ? raid
      : {
          ...raid,
          tanks: raid.tanks.filter(Boolean),
          damagers: raid.damagers.filter(Boolean),
          healers: raid.healers.filter(Boolean)
        }
  );
  const boards = state.boards.map((board) =>
    board.id === op.boardId ? { ...board, alignByAccount: false } : board
  );
  return finalizeState(state, { ...state, boards, raids }, [op.boardId]);
}

function applyCopyRaid(state: DomainLayoutState, op: Extract<BoardOperation, { type: "COPY_RAID_TO_BOARD" }>): ApplyBoardOperationResult {
  const source = state.raids.find((raid) => raid.id === op.raidId);
  if (!source) return { ok: false, error: "Source raid not found" };
  const sourceBoard = state.boards.find((board) => board.id === source.tier);
  const targetBoard = state.boards.find((board) => board.id === op.targetBoardId);
  if (!targetBoard) return { ok: false, error: "Target board not found" };
  if (sourceBoard?.kind !== targetBoard.kind || boardGame(sourceBoard) !== boardGame(targetBoard)) {
    return { ok: false, error: "Boards have incompatible types" };
  }
  if (isBoardLocked(state, source.tier) || isBoardLocked(state, op.targetBoardId)) return { ok: false, error: "Board is locked" };
  const sourcePlayers = new Set(playerIdsInRaid(source));
  const targetPlayers = new Set(
    state.raids.filter((raid) => raid.tier === op.targetBoardId).flatMap(playerIdsInRaid)
  );
  if ([...sourcePlayers].some((id) => targetPlayers.has(id))) {
    return { ok: false, error: "One or more players already exist on the target board" };
  }
  const id = op.raidIdCopy?.trim() || createId();
  if (state.raids.some((raid) => raid.id === id)) return { ok: false, error: "Raid id already exists" };
  const copy: DomainRaid = {
    ...source,
    id,
    name: `${source.name} (copy)`,
    tier: op.targetBoardId,
    tanks: [...source.tanks],
    damagers: [...source.damagers],
    healers: [...source.healers]
  };
  return finalizeState(state, { ...state, raids: [...state.raids, copy] }, [op.targetBoardId], { raidIdCopy: id });
}

function raidOrdinal(raid: DomainRaid): number {
  return Number.parseInt(raid.name.replace(/\D/g, "") || "0", 10);
}

function applyPlaceAccount(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "PLACE_ACCOUNT_AS_ROLE" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (board.kind === "party") return { ok: false, error: "Party boards use manual placement" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  const accountPlayers = state.players.filter((player) =>
    player.accountId === op.accountId && playerGame(player) === boardGame(board));
  if (accountPlayers.length === 0) return { ok: false, error: "Account has no players" };
  const boardRaids = state.raids.filter((raid) => raid.tier === op.boardId).slice().sort((a, b) => raidOrdinal(a) - raidOrdinal(b));
  if (boardRaids.length === 0) return { ok: false, error: "Board has no raids" };
  const playerIds = accountPlayers.map((player) => player.id);
  let raids = state.raids.map((raid) =>
    raid.tier === op.boardId
      ? playerIds.reduce((next, playerId) => removePlayerFromRaid(next, playerId), raid)
      : raid
  );
  for (let index = 0; index < Math.min(playerIds.length, boardRaids.length); index += 1) {
    const raidIndex = raids.findIndex((raid) => raid.id === boardRaids[index].id);
    const raid = raids[raidIndex];
    const capacity = getBoardGroupCapacity(board);
    if (capacity != null && playerIdsInRaid(raid).length >= capacity) continue;
    const slots = addPlayerToSlots(raid[op.role], playerIds[index], raid[op.role].length, getBoardSlotLimits(board)[op.role]);
    if (slots) raids = replaceAt(raids, raidIndex, { ...raid, [op.role]: slots });
  }
  return finalizeState(state, { ...state, raids }, [op.boardId]);
}

function applyReplaceBoardRaids(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "REPLACE_BOARD_RAIDS" }>
): ApplyBoardOperationResult {
  const board = state.boards.find((item) => item.id === op.boardId);
  if (!board) return { ok: false, error: "Board not found" };
  if (board.kind === "party") return { ok: false, error: "Party boards cannot be optimized" };
  if (isBoardLocked(state, op.boardId)) return { ok: false, error: "Board is locked" };
  const normalized = op.raids.map(normalizeRaid);
  if (normalized.some((raid) => raid === null)) return { ok: false, error: "Invalid raid payload" };
  const boardRaids = normalized.filter((raid): raid is DomainRaid => raid !== null);
  if (boardRaids.some((raid) => raid.tier !== op.boardId)) return { ok: false, error: "Raid belongs to another board" };
  const otherRaids = state.raids.filter((raid) => raid.tier !== op.boardId);
  return finalizeState(state, { ...state, raids: [...otherRaids, ...boardRaids] }, [op.boardId]);
}

function applyAddPlayer(state: DomainLayoutState, op: Extract<BoardOperation, { type: "ADD_PLAYER" }>): ApplyBoardOperationResult {
  const requestedAccountId = asString(op.account?.id ?? op.player.accountId).trim();
  const accountId = requestedAccountId || createId();
  const playerId = asString(op.player.id).trim() || createId();
  if (state.players.some((player) => player.id === playerId)) return { ok: false, error: "Player id already exists" };
  let accounts = state.accounts;
  let account = accounts.find((item) => item.id === accountId);
  if (!account) {
    account = {
      ...(op.account ?? {}),
      id: accountId,
      nickname: asString(op.account?.nickname, "Unnamed").trim() || "Unnamed",
      server: asString(op.account?.server).trim()
    } as DomainAccount;
    accounts = [...accounts, account];
  }
  const player = normalizePlayer({
    ...op.player,
    id: playerId,
    accountId,
    name: op.player.name,
    realm: op.player.realm ?? "",
    class: op.player.class ?? "",
    color: op.player.color ?? "#888888",
    tierToken: op.player.tierToken ?? null,
    ...(Object.prototype.hasOwnProperty.call(op.player, "lootPriority")
      ? { lootPriority: op.player.lootPriority }
      : {}),
    notes: op.player.notes ?? "",
    averageItemLevel: op.player.averageItemLevel ?? null,
    maximumItemLevel: op.player.maximumItemLevel ?? null,
    tierPieces: op.player.tierPieces ?? null
  });
  if (!player) return { ok: false, error: "Invalid player payload" };
  const rosterOrder = [...state.rosterOrder, playerId];
  return finalizeState(
    state,
    { ...state, accounts, players: [...state.players, player], rosterOrder, bench: rosterOrder },
    [],
    { playerId, accountId, player, account },
    true
  );
}

const PLAYER_UPDATE_FIELDS = new Set([
  "name",
  "realm",
  "surname",
  "class",
  "color",
  "lootPriority",
  "tierToken",
  "notes",
  "averageItemLevel",
  "maximumItemLevel",
  "tierPieces",
  "cachedGear",
  "characterLevel",
  "guildName",
  "lastLoginAt",
  "armoryUpdatedAt",
  "profileUpdatedAt",
  "isGeared",
  "lockoutStatus",
  "raidLockouts",
  "lockoutUpdatedAt",
  "mythicPlusProfile",
  "lootProfile",
  "specialization",
  "lootProfileLocked"
]);

function applyUpdatePlayer(state: DomainLayoutState, op: Extract<BoardOperation, { type: "UPDATE_PLAYER" }>): ApplyBoardOperationResult {
  const player = state.players.find((item) => item.id === op.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const updates = Object.fromEntries(Object.entries(op.updates).filter(([key]) => PLAYER_UPDATE_FIELDS.has(key)));
  if ("tierToken" in updates && !("lootPriority" in updates)) {
    const token = updates.tierToken == null ? "" : String(updates.tierToken);
    updates.lootPriority = /^[MDVZ][1-8]$/.test(token) ? Number.parseInt(token.slice(1), 10) : null;
  }
  if (Object.keys(updates).length === 0) return { ok: false, error: "No allowed player fields to update" };
  const players = state.players.map((item) => (item.id === player.id ? { ...item, ...updates, id: item.id, accountId: item.accountId } : item));
  return finalizeState(state, { ...state, players }, [], {}, true);
}

function applySetPlayerLootObtained(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_PLAYER_LOOT_OBTAINED" }>
): ApplyBoardOperationResult {
  const player = state.players.find((item) => item.id === op.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const seasonId = asString(op.seasonId, LEGACY_PLAYER_PROGRESS_CATALOG_ID).trim().slice(0, 120);
  if (!seasonId || seasonId === "__proto__" || seasonId === "constructor" || seasonId === "prototype") {
    return { ok: false, error: "Valid season id is required" };
  }
  const itemId = asString(op.itemId).trim().slice(0, 120);
  if (!itemId) return { ok: false, error: "Valid item id is required" };
  const existingProgress = player.seasonProgress?.[seasonId];
  const obtainedLootDifficulties = { ...(
    existingProgress?.obtainedLootDifficulties
      ?? (seasonId === LEGACY_PLAYER_PROGRESS_CATALOG_ID ? player.obtainedLootDifficulties : {})
  ) };
  if (op.obtained) obtainedLootDifficulties[itemId] = asEnum(op.difficulty, LOOT_DIFFICULTIES, "Heroic");
  else delete obtainedLootDifficulties[itemId];
  const previousEntries = Object.entries(existingProgress?.obtainedLootDifficulties ?? {}).sort();
  const nextEntries = Object.entries(obtainedLootDifficulties).sort();
  if (JSON.stringify(previousEntries) === JSON.stringify(nextEntries)) {
    return { ok: true, state, broadcast: {}, touchedBoardIds: [], touchedRoster: false };
  }
  const progress = {
    isGeared: existingProgress?.isGeared
      ?? (seasonId === LEGACY_PLAYER_PROGRESS_CATALOG_ID ? player.isGeared : false),
    obtainedLootDifficulties
  };
  const seasonProgress = { ...(player.seasonProgress ?? {}), [seasonId]: progress };
  const players = state.players.map((item) => item.id === player.id
    ? {
        ...item,
        seasonProgress,
        ...(seasonId === LEGACY_PLAYER_PROGRESS_CATALOG_ID
          ? { obtainedLootItemIds: Object.keys(obtainedLootDifficulties).slice(0, 1_000), obtainedLootDifficulties }
          : {})
      }
    : item);
  return finalizeState(state, { ...state, players }, [], {}, true);
}

function applySetPlayerSeasonGeared(
  state: DomainLayoutState,
  op: Extract<BoardOperation, { type: "SET_PLAYER_SEASON_GEARED" }>
): ApplyBoardOperationResult {
  const player = state.players.find((item) => item.id === op.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const seasonId = asString(op.seasonId).trim().slice(0, 120);
  if (!seasonId || seasonId === "__proto__" || seasonId === "constructor" || seasonId === "prototype") {
    return { ok: false, error: "Valid season id is required" };
  }
  const existingProgress = player.seasonProgress?.[seasonId];
  const previousIsGeared = existingProgress?.isGeared
    ?? (seasonId === LEGACY_PLAYER_PROGRESS_CATALOG_ID ? player.isGeared : false);
  if (previousIsGeared === op.isGeared) {
    return { ok: true, state, broadcast: {}, touchedBoardIds: [], touchedRoster: false };
  }
  const seasonProgress = {
    ...(player.seasonProgress ?? {}),
    [seasonId]: {
      isGeared: op.isGeared === true,
      obtainedLootDifficulties: { ...(existingProgress?.obtainedLootDifficulties ?? {}) }
    }
  };
  const players = state.players.map((item) => item.id === player.id
    ? {
        ...item,
        seasonProgress,
        ...(seasonId === LEGACY_PLAYER_PROGRESS_CATALOG_ID ? { isGeared: op.isGeared === true } : {})
      }
    : item);
  return finalizeState(state, { ...state, players }, [], {}, true);
}

function applyUpdateAccount(state: DomainLayoutState, op: Extract<BoardOperation, { type: "UPDATE_ACCOUNT" }>): ApplyBoardOperationResult {
  const account = state.accounts.find((item) => item.id === op.accountId);
  if (!account) return { ok: false, error: "Account not found" };
  const updates: Partial<DomainAccount> = {};
  if (typeof op.updates.nickname === "string") updates.nickname = op.updates.nickname.trim() || account.nickname;
  if (typeof op.updates.server === "string") updates.server = op.updates.server.trim();
  if (Object.keys(updates).length === 0) return { ok: false, error: "No allowed account fields to update" };
  const accounts = state.accounts.map((item) => (item.id === account.id ? { ...item, ...updates } : item));
  return finalizeState(state, { ...state, accounts }, [], {}, true);
}

function applyDeletePlayer(state: DomainLayoutState, op: Extract<BoardOperation, { type: "DELETE_PLAYER" }>): ApplyBoardOperationResult {
  const player = state.players.find((item) => item.id === op.playerId);
  if (!player) return { ok: false, error: "Player not found" };
  const players = state.players.filter((item) => item.id !== player.id);
  const rosterOrder = state.rosterOrder.filter((id) => id !== player.id);
  const raids = state.raids.map((raid) => removePlayerFromRaid(raid, player.id));
  const accounts = players.some((item) => item.accountId === player.accountId)
    ? state.accounts
    : state.accounts.filter((account) => account.id !== player.accountId);
  const touched = uniqueStrings(state.raids.filter((raid) => playerIdsInRaid(raid).includes(player.id)).map((raid) => raid.tier));
  return finalizeState(state, { ...state, accounts, players, raids, rosterOrder, bench: rosterOrder }, touched, {}, true);
}

function applyDeleteAccount(state: DomainLayoutState, op: Extract<BoardOperation, { type: "DELETE_ACCOUNT" }>): ApplyBoardOperationResult {
  if (!state.accounts.some((account) => account.id === op.accountId)) return { ok: false, error: "Account not found" };
  const playerIds = state.players.filter((player) => player.accountId === op.accountId).map((player) => player.id);
  if (playerIds.some((id) => playerIsOnLockedBoard(state, id))) return { ok: false, error: "Account has players on a locked board" };
  const idSet = new Set(playerIds);
  const touched = uniqueStrings(
    state.raids.filter((raid) => playerIdsInRaid(raid).some((id) => idSet.has(id))).map((raid) => raid.tier)
  );
  const accounts = state.accounts.filter((account) => account.id !== op.accountId);
  const players = state.players.filter((player) => player.accountId !== op.accountId);
  const rosterOrder = state.rosterOrder.filter((id) => !idSet.has(id));
  const raids = state.raids.map((raid) => playerIds.reduce((next, id) => removePlayerFromRaid(next, id), raid));
  return finalizeState(state, { ...state, accounts, players, raids, rosterOrder, bench: rosterOrder }, touched, {}, true);
}

export function validateLayout(input: unknown): DomainIssue[] {
  const state = normalizeLayout(input);
  const issues: DomainIssue[] = [];
  const duplicateIssues = (values: string[], code: string, path: string) => {
    const seen = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) issues.push({ code, path, message: `Duplicate id: ${value}` });
      seen.add(value);
    }
  };
  duplicateIssues(state.accounts.map((item) => item.id), "duplicate_account", "accounts");
  duplicateIssues(state.players.map((item) => item.id), "duplicate_player", "players");
  duplicateIssues(state.boards.map((item) => item.id), "duplicate_board", "boards");
  duplicateIssues(state.raids.map((item) => item.id), "duplicate_raid", "raids");

  const accountIds = new Set(state.accounts.map((item) => item.id));
  const playersById = new Map(state.players.map((item) => [item.id, item]));
  const boardsById = new Map(state.boards.map((item) => [item.id, item]));
  const boardIds = new Set(boardsById.keys());
  for (const player of state.players) {
    if (!accountIds.has(player.accountId)) {
      issues.push({ code: "orphan_player_account", path: `players.${player.id}`, message: "Player account does not exist" });
    }
  }

  const placedByBoard = new Map<string, Set<string>>();
  for (const raid of state.raids) {
    if (!boardIds.has(raid.tier)) {
      issues.push({ code: "orphan_raid_board", path: `raids.${raid.id}`, message: "Raid board does not exist" });
    }
    const board = boardsById.get(raid.tier);
    const playerSeen = new Set<string>();
    const accountSeen = new Set<string>();
    const slotLimits = getBoardSlotLimits(board);
    const groupCapacity = getBoardGroupCapacity(board);
    if (groupCapacity != null && playerIdsInRaid(raid).length > groupCapacity) {
      issues.push({ code: "group_capacity", path: `raids.${raid.id}`, message: board?.kind === "party" ? "Party group capacity exceeded" : "Raid capacity exceeded" });
    }
    for (const role of Object.keys(RAID_SLOTS) as RaidRole[]) {
      const filled = raid[role].filter((id) => id !== EMPTY_SLOT);
      if (board?.kind !== "party" && filled.length > slotLimits[role]) {
        issues.push({ code: "role_capacity", path: `raids.${raid.id}.${role}`, message: "Role capacity exceeded" });
      }
      for (const playerId of filled) {
        const player = playersById.get(playerId);
        if (!player) {
          issues.push({ code: "orphan_raid_player", path: `raids.${raid.id}.${role}`, message: `Player does not exist: ${playerId}` });
          continue;
        }
        if (playerSeen.has(playerId)) {
          issues.push({ code: "duplicate_player_in_raid", path: `raids.${raid.id}`, message: `Player appears twice: ${playerId}` });
        }
        if (board && playerGame(player) !== boardGame(board)) {
          issues.push({ code: "player_game_mismatch", path: `raids.${raid.id}.${role}`, message: `Character belongs to another game: ${playerId}` });
        }
        playerSeen.add(playerId);
        if (accountSeen.has(player.accountId)) {
          issues.push({ code: "duplicate_account_in_raid", path: `raids.${raid.id}`, message: `Account appears twice: ${player.accountId}` });
        }
        accountSeen.add(player.accountId);
        let boardPlayers = placedByBoard.get(raid.tier);
        if (!boardPlayers) {
          boardPlayers = new Set<string>();
          placedByBoard.set(raid.tier, boardPlayers);
        }
        if (boardPlayers.has(playerId)) {
          issues.push({ code: "duplicate_player_on_board", path: `boards.${raid.tier}`, message: `Player appears in multiple raids: ${playerId}` });
        }
        boardPlayers.add(playerId);
      }
    }
  }

  const rosterSet = new Set(state.rosterOrder);
  if (rosterSet.size !== state.rosterOrder.length) {
    issues.push({ code: "duplicate_roster_order", path: "rosterOrder", message: "Roster order contains duplicate ids" });
  }
  for (const player of state.players) {
    if (!rosterSet.has(player.id)) {
      issues.push({ code: "missing_roster_player", path: "rosterOrder", message: `Player is missing from roster order: ${player.id}` });
    }
  }
  for (const id of state.rosterOrder) {
    if (!playersById.has(id)) {
      issues.push({ code: "orphan_roster_player", path: "rosterOrder", message: `Roster player does not exist: ${id}` });
    }
  }
  return issues;
}

export function parseBoardOperation(value: unknown): { ok: true; operation: BoardOperationReceived } | { ok: false; error: string } {
  if (!isRecord(value) || typeof value.type !== "string") return { ok: false, error: "Operation must be an object with a type" };
  const knownTypes = new Set<string>([
    "MOVE_PLAYER", "REMOVE_PLAYER", "REORDER", "REORDER_ACCOUNT_PLAYERS", "CREATE_RAID", "DELETE_RAID",
    "RENAME_RAID", "REORDER_RAID", "SWAP_PLAYERS", "ADD_BOARD", "RENAME_BOARD", "DELETE_BOARD", "SET_BOARD_LOCKED",
    "SET_BOARD_ALIGN", "SET_BOARD_LOOT_CATALOG", "SET_BOARD_OPTIMIZATION_MODE", "SET_BOARD_LOOT_PRIORITY_LIMIT", "SET_BOARD_LOOT_TARGETS", "SET_BOARD_SAVE_FILTERS", "COMPACT_BOARD", "COPY_RAID_TO_BOARD", "PLACE_ACCOUNT_AS_ROLE", "REPLACE_BOARD_RAIDS",
    "ADD_PLAYER", "UPDATE_PLAYER", "SET_PLAYER_LOOT_OBTAINED", "SET_PLAYER_SEASON_GEARED", "UPDATE_ACCOUNT", "DELETE_PLAYER", "DELETE_ACCOUNT"
  ]);
  if (!knownTypes.has(value.type)) return { ok: false, error: `Unknown operation type: ${value.type}` };
  return { ok: true, operation: value as unknown as BoardOperationReceived };
}

export interface OperationScope {
  boardIds: string[];
  roster: boolean;
}

export interface OperationVersionConflict {
  scope: OperationScope;
  mismatchedBoardIds: string[];
  rosterMismatch: boolean;
  currentVersion: number;
  currentBoardVersions: Record<string, number>;
  currentRosterVersion: number;
}

export function getOperationScope(stateInput: unknown, operationInput: unknown): OperationScope {
  const state = normalizeLayout(stateInput);
  const parsed = parseBoardOperation(operationInput);
  if (!parsed.ok) return { boardIds: [], roster: false };
  const op = parsed.operation;
  const boardIds: string[] = [];
  let roster = false;
  const addBoard = (boardId: string | null | undefined) => {
    if (boardId) boardIds.push(boardId);
  };
  const boardForRaid = (raidId: string) => state.raids.find((raid) => raid.id === raidId)?.tier;

  switch (op.type) {
    case "MOVE_PLAYER":
      addBoard(
        op.toContainerId === "bench" || op.toContainerId === "roster"
          ? boardIdForContainer(state, op.fromContainerId)
          : boardIdForContainer(state, op.toContainerId) ?? op.boardId
      );
      break;
    case "REMOVE_PLAYER":
      addBoard(boardForRaid(op.raidId));
      break;
    case "REORDER":
      if (op.containerId === "bench" || op.containerId === "roster") roster = true;
      else addBoard(boardIdForContainer(state, op.containerId));
      break;
    case "REORDER_ACCOUNT_PLAYERS":
      roster = true;
      break;
    case "CREATE_RAID":
      addBoard(op.boardId);
      break;
    case "DELETE_RAID":
    case "RENAME_RAID":
      addBoard(boardForRaid(op.raidId));
      break;
    case "REORDER_RAID":
      addBoard(op.boardId);
      break;
    case "SWAP_PLAYERS":
    case "RENAME_BOARD":
    case "DELETE_BOARD":
    case "SET_BOARD_LOCKED":
    case "SET_BOARD_ALIGN":
    case "SET_BOARD_LOOT_CATALOG":
    case "SET_BOARD_OPTIMIZATION_MODE":
    case "SET_BOARD_LOOT_PRIORITY_LIMIT":
    case "SET_BOARD_LOOT_TARGETS":
    case "SET_BOARD_SAVE_FILTERS":
    case "COMPACT_BOARD":
    case "REPLACE_BOARD_RAIDS":
      addBoard(op.boardId);
      break;
    case "ADD_BOARD":
      addBoard(op.boardId);
      break;
    case "COPY_RAID_TO_BOARD":
      addBoard(op.targetBoardId);
      break;
    case "PLACE_ACCOUNT_AS_ROLE":
      addBoard(op.boardId);
      roster = true;
      break;
    case "ADD_PLAYER":
    case "UPDATE_PLAYER":
    case "SET_PLAYER_LOOT_OBTAINED":
    case "SET_PLAYER_SEASON_GEARED":
    case "UPDATE_ACCOUNT":
      roster = true;
      break;
    case "DELETE_PLAYER":
      roster = true;
      for (const raid of state.raids) {
        if (playerIdsInRaid(raid).includes(op.playerId)) addBoard(raid.tier);
      }
      break;
    case "DELETE_ACCOUNT": {
      roster = true;
      const playerIds = new Set(
        state.players.filter((player) => player.accountId === op.accountId).map((player) => player.id)
      );
      for (const raid of state.raids) {
        if (playerIdsInRaid(raid).some((playerId) => playerIds.has(playerId))) addBoard(raid.tier);
      }
      break;
    }
  }

  if (Array.isArray(op.scopeBoardIds)) {
    for (const boardId of op.scopeBoardIds) addBoard(typeof boardId === "string" ? boardId : null);
  }
  return { boardIds: uniqueStrings(boardIds), roster };
}

export function getOperationPreconditions(
  stateInput: unknown,
  operationInput: unknown
): Pick<OperationMetadata, "concurrencyMode" | "baseBoardVersions" | "baseRosterVersion"> {
  const state = normalizeLayout(stateInput);
  const scope = getOperationScope(state, operationInput);
  return {
    concurrencyMode: "scoped",
    baseBoardVersions: Object.fromEntries(
      scope.boardIds.map((boardId) => [boardId, state.boardVersions[boardId] ?? 1])
    ),
    baseRosterVersion: scope.roster ? state.rosterVersion : undefined
  };
}

export function getOperationVersionConflict(
  stateInput: unknown,
  operationInput: unknown
): OperationVersionConflict | null {
  const state = normalizeLayout(stateInput);
  const parsed = parseBoardOperation(operationInput);
  if (!parsed.ok) return null;
  const op = parsed.operation;
  const scope = getOperationScope(state, op);
  const usesScopedConcurrency = op.concurrencyMode === "scoped";

  if (!usesScopedConcurrency) {
    if (typeof op.baseVersion !== "number" || op.baseVersion === state.version) return null;
    return {
      scope,
      mismatchedBoardIds: scope.boardIds,
      rosterMismatch: scope.roster,
      currentVersion: state.version,
      currentBoardVersions: Object.fromEntries(
        scope.boardIds.map((boardId) => [boardId, state.boardVersions[boardId] ?? 1])
      ),
      currentRosterVersion: state.rosterVersion
    };
  }

  const baseBoardVersions = isRecord(op.baseBoardVersions) ? op.baseBoardVersions : {};
  const currentBoardVersions = Object.fromEntries(
    scope.boardIds.map((boardId) => [boardId, state.boardVersions[boardId] ?? 1])
  );
  const mismatchedBoardIds = scope.boardIds.filter((boardId) => {
    const expected = baseBoardVersions[boardId];
    return typeof expected !== "number" || !Number.isFinite(expected) || expected !== currentBoardVersions[boardId];
  });
  const rosterMismatch = scope.roster &&
    (typeof op.baseRosterVersion !== "number" || op.baseRosterVersion !== state.rosterVersion);
  if (mismatchedBoardIds.length === 0 && !rosterMismatch) return null;
  return {
    scope,
    mismatchedBoardIds,
    rosterMismatch,
    currentVersion: state.version,
    currentBoardVersions,
    currentRosterVersion: state.rosterVersion
  };
}

export function isOperationRetrySafe(operationInput: unknown): boolean {
  const parsed = parseBoardOperation(operationInput);
  if (!parsed.ok) return false;
  const op = parsed.operation;
  if (op.type === "REPLACE_BOARD_RAIDS") return false;
  if (op.type === "REORDER" || op.type === "REORDER_ACCOUNT_PLAYERS") return Boolean(op.playerId);
  return true;
}

export function operationMutatesRoster(operationInput: unknown): boolean {
  const parsed = parseBoardOperation(operationInput);
  if (!parsed.ok) return false;
  const op = parsed.operation;
  if (op.type === "REORDER") return op.containerId === "bench" || op.containerId === "roster";
  return [
    "REORDER_ACCOUNT_PLAYERS",
    "ADD_PLAYER",
    "UPDATE_PLAYER",
    "SET_PLAYER_LOOT_OBTAINED",
    "SET_PLAYER_SEASON_GEARED",
    "UPDATE_ACCOUNT",
    "DELETE_PLAYER",
    "DELETE_ACCOUNT"
  ].includes(op.type);
}

export function applyBoardOperation(stateInput: unknown, operationInput: unknown): ApplyBoardOperationResult {
  const state = normalizeLayout(stateInput);
  const parsed = parseBoardOperation(operationInput);
  if (!parsed.ok) return parsed;
  const op = parsed.operation;
  switch (op.type) {
    case "MOVE_PLAYER": return applyMovePlayer(state, op);
    case "REMOVE_PLAYER": return applyRemovePlayer(state, op);
    case "REORDER": return applyReorder(state, op);
    case "REORDER_ACCOUNT_PLAYERS": return applyReorderAccountPlayers(state, op);
    case "CREATE_RAID": return applyCreateRaid(state, op);
    case "DELETE_RAID": return applyDeleteRaid(state, op);
    case "RENAME_RAID": return applyRenameRaid(state, op);
    case "REORDER_RAID": return applyReorderRaid(state, op);
    case "SWAP_PLAYERS": return applySwapPlayers(state, op);
    case "ADD_BOARD": return applyAddBoard(state, op);
    case "RENAME_BOARD": return applyRenameBoard(state, op);
    case "DELETE_BOARD": return applyDeleteBoard(state, op);
    case "SET_BOARD_LOCKED": return applySetBoardLocked(state, op);
    case "SET_BOARD_ALIGN": return applySetBoardAlign(state, op);
    case "SET_BOARD_LOOT_CATALOG": return applySetBoardLootCatalog(state, op);
    case "SET_BOARD_OPTIMIZATION_MODE": return applySetBoardOptimizationMode(state, op);
    case "SET_BOARD_LOOT_PRIORITY_LIMIT": return applySetBoardLootPriorityLimit(state, op);
    case "SET_BOARD_LOOT_TARGETS": return applySetBoardLootTargets(state, op);
    case "SET_BOARD_SAVE_FILTERS": return applySetBoardSaveFilters(state, op);
    case "COMPACT_BOARD": return applyCompactBoard(state, op);
    case "COPY_RAID_TO_BOARD": return applyCopyRaid(state, op);
    case "PLACE_ACCOUNT_AS_ROLE": return applyPlaceAccount(state, op);
    case "REPLACE_BOARD_RAIDS": return applyReplaceBoardRaids(state, op);
    case "ADD_PLAYER": return applyAddPlayer(state, op);
    case "UPDATE_PLAYER": return applyUpdatePlayer(state, op);
    case "SET_PLAYER_LOOT_OBTAINED": return applySetPlayerLootObtained(state, op);
    case "SET_PLAYER_SEASON_GEARED": return applySetPlayerSeasonGeared(state, op);
    case "UPDATE_ACCOUNT": return applyUpdateAccount(state, op);
    case "DELETE_PLAYER": return applyDeletePlayer(state, op);
    case "DELETE_ACCOUNT": return applyDeleteAccount(state, op);
  }
}

/** Compatibility adapter for the existing server service. */
export function applyOperation(
  stateInput: unknown,
  operationInput: unknown
): { state: DomainLayoutState; broadcast: Record<string, unknown> } | null {
  const result = applyBoardOperation(stateInput, operationInput);
  return result.ok ? { state: result.state, broadcast: result.broadcast } : null;
}

export function ensureState(stateInput: unknown): DomainLayoutState {
  return normalizeLayout(stateInput);
}

export { createId };
