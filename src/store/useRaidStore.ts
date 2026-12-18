import { create } from "zustand";
import { WowClass, TierToken, CLASS_COLORS, EMPTY_CLASS_COLOR, type TierPriority } from "../utils/classColors";
import type { BoardOperation, BoardOperationReceived } from "../types/boardOps";
import {
  applyBoardOperation,
  getBoardSlotLimits,
  LAYOUT_SCHEMA_VERSION,
  PARTY_GROUP_SIZE as DOMAIN_PARTY_GROUP_SIZE,
  PARTY_SLOTS as DOMAIN_PARTY_SLOTS,
  RAID_SLOTS as DOMAIN_RAID_SLOTS,
  type BoardKind,
  type BoardOptimizationMode,
  type ForeverRaidSize,
  type GameId,
  type BoardSaveFilter,
  type DomainMythicPlusProfile,
  type DomainRaidLockout,
  type DomainPlayerSeasonProgress,
  type DomainPlayer,
  type LockoutStatus,
  type LootDifficulty,
  type LootProfile
} from "../../shared/domain";
import { dedupeMidnightRaidLockouts, midnightRaidsForCatalogId, normalizeMidnightSaveFilter } from "../../shared/midnightRaids";
import type { ArmoryItem, ArmorySetBonus } from "../../shared/armory";

export type { BoardKind, BoardOptimizationMode, ForeverRaidSize, GameId, LockoutStatus, LootProfile } from "../../shared/domain";
export { boardGame, getBoardGroupCapacity, playerGame } from "../../shared/domain";
export type { LootDifficulty } from "../../shared/domain";
export type { BoardSaveFilter } from "../../shared/domain";
export { orderedRaidsForBoard } from "../../shared/domain";

export interface Account {
  id: string;
  nickname: string;
  server: string;
}

/** Кэш гира с сервера/Армори — чтобы юзер видел гир после загрузки layout */
export interface PlayerCachedGear {
  averageItemLevel: number;
  maximumItemLevel?: number;
  tierPieces: number;
  items: ArmoryItem[];
  setBonuses?: ArmorySetBonus[];
  fetchedAt?: number;
}

export type RaidLockout = DomainRaidLockout;

export interface Player {
  id: string;
  accountId: string;
  /** Игра персонажа: retail (по умолчанию) или WoW: Forever. Задаётся при создании. */
  game?: GameId;
  name: string;
  /** Сервер персонажа (у каждого свой, не привязан к аккаунту). */
  realm: string;
  /** WoW: Forever: фамилия вместо сервера (персонаж = имя + фамилия). */
  surname?: string;
  class: WowClass | "";
  color: string;
  /** Independent gearing order; tier family is derived from class. */
  lootPriority: TierPriority | null;
  /** Legacy combined display value, synchronized by the shared domain. */
  tierToken: TierToken;
  notes: string;
  averageItemLevel: number | null;
  /** Максимальный средний ilvl из профиля, включая доступную экипировку вне активного комплекта. */
  maximumItemLevel: number | null;
  /** Количество тир-штук из Армори (0–4), null если не подтягивали */
  tierPieces: number | null;
  /** Гир из Армори (сохраняется на сервер, чтобы юзер видел по клику на ilvl) */
  cachedGear?: PlayerCachedGear | null;
  characterLevel: number | null;
  guildName: string | null;
  lastLoginAt: number | null;
  armoryUpdatedAt: number | null;
  profileUpdatedAt: number | null;
  /** Одетый персонаж участвует только в расчете состава и не считается целью для лута. */
  isGeared: boolean;
  /** Общий статус недельного прогресса, рассчитанный из Blizzard API. */
  lockoutStatus: LockoutStatus;
  raidLockouts: RaidLockout[];
  lockoutUpdatedAt: number | null;
  mythicPlusProfile: DomainMythicPlusProfile | null;
  /** Тип оружия/тринкетов для распределения лута. Не выводится из класса для гибридов. */
  lootProfile: LootProfile;
  /** Активная специализация из Blizzard Armory. */
  specialization: string | null;
  /** Ручной профиль защищён от автоматической замены при обновлении Armory. */
  lootProfileLocked: boolean;
  /** Предметы сезонного каталога, вручную отмеченные как уже полученные. */
  obtainedLootItemIds: string[];
  /** Максимальная вручную подтверждённая сложность предмета. */
  obtainedLootDifficulties: Record<string, LootDifficulty>;
  /** Loot progress isolated by season catalog id. */
  seasonProgress: Record<string, DomainPlayerSeasonProgress>;
}

export type RaidTier = "heroic" | "normal" | "mythic";

/** Board = вкладка в Raid Board (Heroic, Normal, Mythic или пользовательская). */
export interface RaidBoardTab {
  id: string;
  name: string;
  kind: BoardKind;
  /** Игра доски: retail (по умолчанию) или WoW: Forever. */
  game?: GameId;
  /** WoW: Forever: размер рейда (40 или 20). */
  raidSize?: ForeverRaidSize;
  /** true = keep rows aligned by account, false = show compact custom raids */
  alignByAccount?: boolean;
  /** true = состав рейдов на доске нельзя менять (DnD, оптимизация, копирование и т.д.) */
  locked?: boolean;
  /** Сезонный каталог лута этой доски. */
  lootCatalogId: string;
  /** Сохранённый профиль требований к составу этой доски. */
  optimizationMode: BoardOptimizationMode;
  /** Активная волна экипировки P1–P8 для этой доски. */
  lootPriorityLimit: TierPriority;
  /** Боссы, весь лут которых является целью этой доски. */
  lootTargetBossIds: string[];
  /** Отдельные предметы-цели, дополняющие выбранных боссов. */
  lootTargetItemIds: string[];
  /** Сейвы инстансов и сложностей, которые учитываются только на этой доске. */
  saveFilters: BoardSaveFilter[];
  /** Пользовательский порядок целых рейдов/групп на доске. */
  raidOrder?: string[];
}

export const RAID_SLOTS = DOMAIN_RAID_SLOTS;
export const PARTY_GROUP_SIZE = DOMAIN_PARTY_GROUP_SIZE;
export const PARTY_SLOTS = DOMAIN_PARTY_SLOTS;
export { getBoardSlotLimits };
export type RaidSlotType = keyof typeof RAID_SLOTS;

export interface Raid {
  id: string;
  name: string;
  /** id вкладки (board), к которой привязан рейд */
  tier: string;
  tanks: string[];
  damagers: string[];
  healers: string[];
}

export const DEFAULT_BOARD_TABS: RaidBoardTab[] = [
  { id: "heroic", name: "HEROIC RAIDS", kind: "raid", alignByAccount: true, lootCatalogId: "", optimizationMode: "heroic-split", lootPriorityLimit: 1, lootTargetBossIds: [], lootTargetItemIds: [], saveFilters: [], raidOrder: [] },
  { id: "normal", name: "NORMAL RAIDS", kind: "raid", alignByAccount: true, lootCatalogId: "", optimizationMode: "normal-split", lootPriorityLimit: 1, lootTargetBossIds: [], lootTargetItemIds: [], saveFilters: [], raidOrder: [] },
  { id: "mythic", name: "MYTHIC RAIDS", kind: "raid", alignByAccount: true, lootCatalogId: "", optimizationMode: "mythic-progression", lootPriorityLimit: 1, lootTargetBossIds: [], lootTargetItemIds: [], saveFilters: [], raidOrder: [] }
];

export interface RaidLayoutState {
  schemaVersion?: number;
  accounts: Account[];
  players: Player[];
  boards: RaidBoardTab[];
  raids: Raid[];
  bench: string[];
  rosterOrder?: string[];
  boardVersions?: Record<string, number>;
  rosterVersion?: number;
  /** Версия с сервера для оптимистичной блокировки (несколько админов). */
  version?: number;
}

export interface RaidStore extends RaidLayoutState {
  /** Версия layout с сервера; обновляется при importLayout. */
  layoutVersion: number | null;
  boardVersions: Record<string, number>;
  rosterVersion: number;
  addPlayer: (payload: {
    nickname: string;
    server: string;
    name: string;
    class: WowClass | "";
    lootPriority?: TierPriority | null;
    tierToken?: TierToken;
    notes?: string;
    game?: GameId;
    surname?: string;
    lootProfile?: LootProfile;
  }) => { player: Player; account: Account };
  addCharacter: (accountId: string, payload: {
    name: string;
    realm: string;
    class: WowClass | "";
    lootPriority?: TierPriority | null;
    tierToken?: TierToken;
    notes?: string;
    game?: GameId;
    surname?: string;
    lootProfile?: LootProfile;
  }) => Player;
  addPlayerWithCharacters: (payload: {
    nickname: string;
    characters: Array<{ name: string; realm: string; class: WowClass | ""; lootPriority?: TierPriority | null; tierToken?: TierToken; notes?: string }>;
  }) => { account: Account; players: Player[] };
  updatePlayer: (id: string, updates: Partial<Omit<Player, "id" | "accountId" | "class" | "color">> & { class?: WowClass | "" }) => void;
  setPlayerLootObtained: (playerId: string, seasonId: string, itemId: string, difficulty: LootDifficulty | null) => void;
  setPlayerSeasonGeared: (playerId: string, seasonId: string, isGeared: boolean) => void;
  updateAccount: (id: string, updates: { nickname?: string; server?: string }) => void;
  deletePlayer: (id: string) => void;
  deleteAccount: (id: string) => void;
  reorderPlayersWithinAccount: (accountId: string, fromIndex: number, toIndex: number) => void;

  addRaid: (boardId: string) => void;
  renameRaid: (id: string, name: string) => void;
  deleteRaid: (id: string) => void;
  reorderRaid: (boardId: string, raidId: string, targetRaidId: string | null) => void;

  boards: RaidBoardTab[];
  addBoard: (name: string, kind?: BoardKind, options?: { game?: GameId; raidSize?: ForeverRaidSize }) => RaidBoardTab;
  renameBoard: (id: string, name: string) => void;
  deleteBoard: (id: string) => void;
  setBoardLocked: (id: string, locked: boolean) => void;
  setBoardAlignByAccount: (id: string, enabled: boolean) => void;
  setBoardLootCatalog: (id: string, catalogId: string) => void;
  setBoardOptimizationMode: (id: string, mode: BoardOptimizationMode) => void;
  setBoardLootPriorityLimit: (id: string, limit: TierPriority) => void;
  setBoardLootTargets: (id: string, bossIds: string[], itemIds: string[]) => void;
  setBoardSaveFilters: (id: string, filters: BoardSaveFilter[]) => void;
  copyRaidToBoard: (raidId: string, targetBoardId: string) => Raid | null;
  compactBoardRaids: (boardId: string) => void;

  /** Перемещает игрока из контейнера-источника в целевой. Только для перетаскивания — один игрок, один контейнер. */
  movePlayerToContainer: (playerId: string, fromContainerId: string, toContainerId: string, index?: number) => void;
  /** Вспомогательная: расставить всех персонажей аккаунта по рейдам 1,2,3… на доске (один в роль). Не связана с перетаскиванием. */
  placeAccountCharsInRaids: (boardId: string, accountId: string, role: "tanks" | "healers" | "damagers") => void;
  /** Убрать персонажа только из указанного рейда (переместить в bench). */
  removePlayerFromRaid: (playerId: string, raidId: string) => void;
  reorderWithinContainer: (containerId: string, fromIndex: number, toIndex: number) => void;
  /** Swap positions of two players (e.g. same-account chars between raids). */
  swapPlayers: (playerAId: string, playerBId: string, scopeBoardId?: string | null) => void;
  importLayout: (layout: RaidLayoutState) => void;
  /** Apply a broadcasted operation from server (real-time sync). */
  applyOperation: (op: BoardOperationReceived) => void;
}

/** Подписка на одного игрока по id — карточка обновляется при изменении ilvl/tier/гира из Армори. */
export function usePlayer(playerId: string | undefined): Player | undefined {
  return useRaidStore((state) =>
    playerId ? state.players.find((p) => p.id === playerId) : undefined
  );
}

function createId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Пустой слот в рейде — остальные игроки не сдвигаются. */
export const EMPTY_SLOT = "";

export function isBoardLocked(boards: RaidBoardTab[], boardId: string | null | undefined): boolean {
  if (!boardId) return false;
  return boards.some((b) => b.id === boardId && b.locked === true);
}

function raidTierForContainerId(raids: Raid[], containerId: string | undefined | null): string | null {
  if (!containerId || containerId === "bench") return null;
  if (containerId.includes("::")) {
    const raidId = containerId.split("::")[0];
    return raids.find((r) => r.id === raidId)?.tier ?? null;
  }
  return raids.find((r) => r.id === containerId)?.tier ?? null;
}

/** DnD / MOVE затрагивает залоченную доску (источник или цель в рейде). */
export function moveAffectsLockedBoard(boards: RaidBoardTab[], raids: Raid[], fromContainerId: string, toContainerId: string): boolean {
  const tiers = new Set<string>();
  const a = raidTierForContainerId(raids, fromContainerId);
  const b = raidTierForContainerId(raids, toContainerId);
  if (a) tiers.add(a);
  if (b) tiers.add(b);
  for (const t of tiers) {
    if (isBoardLocked(boards, t)) return true;
  }
  return false;
}

/**
 * Блок свапа: если передан scopeBoardId — только залоченная эта доска (свап делается только на ней).
 * Без scopeBoardId — legacy: свап меняет любой залоченный рейд.
 */
export function swapAffectsLockedBoard(
  boards: RaidBoardTab[],
  raids: Raid[],
  playerAId: string,
  playerBId: string,
  scopeBoardId?: string | null
): boolean {
  if (!playerAId || !playerBId || playerAId === playerBId) return false;
  if (scopeBoardId != null && scopeBoardId !== "") {
    return isBoardLocked(boards, scopeBoardId);
  }
  const swap = (id: string) =>
    id === playerAId ? playerBId : id === playerBId ? playerAId : id;
  for (const r of raids) {
    if (!isBoardLocked(boards, r.tier)) continue;
    for (const key of ["tanks", "damagers", "healers"] as const) {
      const arr = r[key];
      for (let i = 0; i < arr.length; i++) {
        if (swap(arr[i]) !== arr[i]) return true;
      }
    }
  }
  return false;
}

/** Определить доску для свапа по позициям A/B (и бенчу). */
function inferSwapBoardId(state: { raids: Raid[]; bench: string[] }, playerAId: string, playerBId: string): string | null {
  const tiersWithPid = (pid: string) => {
    const s = new Set<string>();
    for (const r of state.raids) {
      for (const id of [...r.tanks, ...r.damagers, ...r.healers]) {
        if (id === pid) s.add(r.tier);
      }
    }
    return s;
  };
  const ta = tiersWithPid(playerAId);
  const tb = tiersWithPid(playerBId);
  const inter = [...ta].filter((t) => tb.has(t));
  if (inter.length === 1) return inter[0];
  if (inter.length > 1) return [...inter].sort()[0];
  if (ta.size === 1 && tb.size === 0 && state.bench.includes(playerBId)) return [...ta][0];
  if (tb.size === 1 && ta.size === 0 && state.bench.includes(playerAId)) return [...tb][0];
  if (ta.size === 0 && tb.size === 0 && state.bench.includes(playerAId) && state.bench.includes(playerBId)) return null;
  return null;
}

export function reorderAffectsLockedBoard(boards: RaidBoardTab[], raids: Raid[], containerId: string): boolean {
  if (containerId === "bench") return false;
  return isBoardLocked(boards, raidTierForContainerId(raids, containerId));
}

export function playerOnLockedRaid(boards: RaidBoardTab[], raids: Raid[], playerId: string): boolean {
  for (const r of raids) {
    const ids = [...r.tanks, ...r.damagers, ...r.healers];
    if (ids.includes(playerId) && isBoardLocked(boards, r.tier)) return true;
  }
  return false;
}

function normalizeDomainPlayers(rows: DomainPlayer[]): Player[] {
  return rows.map((row) => {
    const normalizedClass: WowClass | "" =
      typeof row.class === "string" && row.class.trim() !== ""
        ? ((Object.keys(CLASS_COLORS) as WowClass[]).find(
            (candidate) => candidate.toLowerCase() === row.class!.toLowerCase()
          ) ?? "")
        : "";
    return {
      ...row,
      class: normalizedClass,
      color: normalizedClass === "" ? EMPTY_CLASS_COLOR : CLASS_COLORS[normalizedClass]
    } as Player;
  });
}

interface ConfirmedVersionPatch {
  layoutVersion?: number | null;
  boardVersions?: Record<string, number>;
  removedBoardIds?: string[];
  rosterVersion?: number;
}

function applyDomainCommandToStore(
  state: RaidStore,
  operation: BoardOperation | BoardOperationReceived,
  confirmed: ConfirmedVersionPatch = {}
): RaidStore {
  const result = applyBoardOperation(
    {
      schemaVersion: LAYOUT_SCHEMA_VERSION,
      version: state.layoutVersion ?? 1,
      accounts: state.accounts,
      players: state.players,
      boards: state.boards,
      raids: state.raids,
      bench: state.bench,
      rosterOrder: state.bench,
      boardVersions: state.boardVersions,
      rosterVersion: state.rosterVersion
    },
    operation
  );
  if (!result.ok) return state;
  const boardIds = new Set(result.state.boards.map((board) => board.id));
  const boardVersions = { ...state.boardVersions };
  for (const boardId of boardIds) boardVersions[boardId] ??= 1;
  for (const [boardId, version] of Object.entries(confirmed.boardVersions ?? {})) {
    if (!boardIds.has(boardId) || !Number.isFinite(version)) continue;
    boardVersions[boardId] = Math.max(boardVersions[boardId] ?? 1, version);
  }
  for (const boardId of confirmed.removedBoardIds ?? []) delete boardVersions[boardId];
  const confirmedLayoutVersion = confirmed.layoutVersion;
  const layoutVersion = confirmedLayoutVersion == null
    ? state.layoutVersion
    : Math.max(state.layoutVersion ?? 1, confirmedLayoutVersion);
  const rosterVersion = confirmed.rosterVersion == null
    ? state.rosterVersion
    : Math.max(state.rosterVersion, confirmed.rosterVersion);
  return {
    ...state,
    accounts: result.state.accounts as Account[],
    players: normalizeDomainPlayers(result.state.players),
    boards: result.state.boards as RaidBoardTab[],
    raids: result.state.raids as Raid[],
    bench: result.state.rosterOrder,
    layoutVersion,
    boardVersions,
    rosterVersion
  };
}

export const useRaidStore = create<RaidStore>((set, get) => ({
  accounts: [],
  players: [],
  boards: [...DEFAULT_BOARD_TABS],
  raids: [],
  bench: [],
  layoutVersion: null,
  boardVersions: Object.fromEntries(DEFAULT_BOARD_TABS.map((board) => [board.id, 1])),
  rosterVersion: 1,

  addPlayer: ({ nickname, server, name, class: playerClass, lootPriority, tierToken, notes, game, surname, lootProfile }) => {
    const accountId = createId();
    const playerId = createId();
    const serverValue = typeof server === "string" ? server.trim() : "";
    const account: Account = {
      id: accountId,
      nickname: nickname.trim() || "Unnamed",
      server: serverValue
    };
    const isForever = game === "forever";
    const player: Player = {
      id: playerId,
      accountId,
      ...(isForever ? { game, surname: (surname ?? "").trim() } : {}),
      name: name.trim() || "Unnamed",
      realm: isForever ? "" : serverValue,
      class: playerClass,
      color: playerClass === "" ? EMPTY_CLASS_COLOR : CLASS_COLORS[playerClass],
      lootPriority: lootPriority !== undefined ? lootPriority : tierToken ? Number.parseInt(tierToken.slice(1), 10) as TierPriority : null,
      tierToken: tierToken ?? null,
      notes: notes ?? "",
      averageItemLevel: null,
      maximumItemLevel: null,
      tierPieces: null,
      characterLevel: null,
      guildName: null,
      lastLoginAt: null,
      armoryUpdatedAt: null,
      profileUpdatedAt: null,
      isGeared: false,
      lockoutStatus: "clear",
      raidLockouts: [],
      lockoutUpdatedAt: null,
      mythicPlusProfile: null,
      lootProfile: lootProfile ?? "unassigned",
      specialization: null,
      lootProfileLocked: false,
      obtainedLootItemIds: [],
      obtainedLootDifficulties: {},
      seasonProgress: {}
    };
    set((state) => applyDomainCommandToStore(state, { type: "ADD_PLAYER", account, player }));
    return { player, account };
  },

  addCharacter: (accountId, { name, realm, class: playerClass, lootPriority, tierToken, notes, game, surname, lootProfile }) => {
    const id = createId();
    const isForever = game === "forever";
    const player: Player = {
      id,
      accountId,
      ...(isForever ? { game, surname: (surname ?? "").trim() } : {}),
      name: name.trim() || "Unnamed",
      realm: isForever ? "" : (realm ?? "").trim(),
      class: playerClass,
      color: playerClass === "" ? EMPTY_CLASS_COLOR : CLASS_COLORS[playerClass],
      lootPriority: lootPriority !== undefined ? lootPriority : tierToken ? Number.parseInt(tierToken.slice(1), 10) as TierPriority : null,
      tierToken: tierToken ?? null,
      notes: notes ?? "",
      averageItemLevel: null,
      maximumItemLevel: null,
      tierPieces: null,
      characterLevel: null,
      guildName: null,
      lastLoginAt: null,
      armoryUpdatedAt: null,
      profileUpdatedAt: null,
      isGeared: false,
      lockoutStatus: "clear",
      raidLockouts: [],
      lockoutUpdatedAt: null,
      mythicPlusProfile: null,
      lootProfile: lootProfile ?? "unassigned",
      specialization: null,
      lootProfileLocked: false,
      obtainedLootItemIds: [],
      obtainedLootDifficulties: {},
      seasonProgress: {}
    };
    const account = get().accounts.find((item) => item.id === accountId);
    if (account) {
      set((state) => applyDomainCommandToStore(state, { type: "ADD_PLAYER", account, player }));
    }
    return player;
  },

  addPlayerWithCharacters: ({ nickname, characters }) => {
    const account: Account = {
      id: createId(),
      nickname: nickname.trim() || "Unnamed",
      server: characters[0]?.realm?.trim() || ""
    };
    const players: Player[] = characters.map((character) => ({
      id: createId(),
      accountId: account.id,
      name: character.name.trim() || "Unnamed",
      realm: character.realm.trim(),
      class: character.class,
      color: character.class === "" ? EMPTY_CLASS_COLOR : CLASS_COLORS[character.class],
      lootPriority: character.lootPriority !== undefined
        ? character.lootPriority
        : character.tierToken ? Number.parseInt(character.tierToken.slice(1), 10) as TierPriority : null,
      tierToken: character.tierToken ?? null,
      notes: character.notes ?? "",
      averageItemLevel: null,
      maximumItemLevel: null,
      tierPieces: null,
      characterLevel: null,
      guildName: null,
      lastLoginAt: null,
      armoryUpdatedAt: null,
      profileUpdatedAt: null,
      isGeared: false,
      lockoutStatus: "clear",
      raidLockouts: [],
      lockoutUpdatedAt: null,
      mythicPlusProfile: null,
      lootProfile: "unassigned",
      specialization: null,
      lootProfileLocked: false,
      obtainedLootItemIds: [],
      obtainedLootDifficulties: {},
      seasonProgress: {}
    }));
    set((state) =>
      players.reduce(
        (next, player) => applyDomainCommandToStore(next, { type: "ADD_PLAYER", account, player }),
        state
      )
    );
    return { account, players };
  },

  updatePlayer: (id, updates) =>
    set((state) => {
      const domainUpdates: Record<string, unknown> = { ...updates };
      if ("class" in updates) {
        const playerClass = updates.class ?? "";
        domainUpdates.color = playerClass === "" ? EMPTY_CLASS_COLOR : CLASS_COLORS[playerClass];
      }
      return applyDomainCommandToStore(state, { type: "UPDATE_PLAYER", playerId: id, updates: domainUpdates });
    }),

  setPlayerLootObtained: (playerId, seasonId, itemId, difficulty) =>
    set((state) => applyDomainCommandToStore(state, {
      type: "SET_PLAYER_LOOT_OBTAINED",
      playerId,
      seasonId,
      itemId,
      obtained: difficulty !== null,
      ...(difficulty ? { difficulty } : {})
    })),

  setPlayerSeasonGeared: (playerId, seasonId, isGeared) =>
    set((state) => applyDomainCommandToStore(state, {
      type: "SET_PLAYER_SEASON_GEARED",
      playerId,
      seasonId,
      isGeared
    })),

  updateAccount: (id, updates) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "UPDATE_ACCOUNT", accountId: id, updates })
    ),

  deletePlayer: (id) =>
    set((state) => applyDomainCommandToStore(state, { type: "DELETE_PLAYER", playerId: id })),

  deleteAccount: (id) =>
    set((state) => applyDomainCommandToStore(state, { type: "DELETE_ACCOUNT", accountId: id })),

  reorderPlayersWithinAccount: (accountId, fromIndex, toIndex) =>
    set((state) =>
      applyDomainCommandToStore(state, {
        type: "REORDER_ACCOUNT_PLAYERS",
        accountId,
        fromIndex,
        toIndex
      })
    ),

  addRaid: (boardId) => {
    const id = createId();
    const current = get();
    const nextIndex = current.raids.filter((raid) => raid.tier === boardId).length + 1;
    const kind = current.boards.find((board) => board.id === boardId)?.kind ?? "raid";
    set((state) =>
      applyDomainCommandToStore(state, {
        type: "CREATE_RAID",
        boardId,
        raidId: id,
        name: `${kind === "party" ? "Group" : "Raid"} ${nextIndex}`
      })
    );
  },

  renameRaid: (id, name) =>
    set((state) => applyDomainCommandToStore(state, { type: "RENAME_RAID", raidId: id, name })),

  deleteRaid: (id) =>
    set((state) => applyDomainCommandToStore(state, { type: "DELETE_RAID", raidId: id })),

  reorderRaid: (boardId, raidId, targetRaidId) =>
    set((state) => applyDomainCommandToStore(state, {
      type: "REORDER_RAID",
      boardId,
      raidId,
      targetRaidId
    })),

  addBoard: (name, kind = "raid", options = {}) => {
    const game = options.game ?? "retail";
    const raidSize = game === "forever" && kind === "raid" ? options.raidSize ?? 40 : undefined;
    const board: RaidBoardTab = {
      id: createId(),
      name: name.trim() || "New Board",
      kind,
      game,
      ...(raidSize ? { raidSize } : {}),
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
    set((state) =>
      applyDomainCommandToStore(state, { type: "ADD_BOARD", boardId: board.id, name: board.name, kind, game, ...(raidSize ? { raidSize } : {}) })
    );
    return board;
  },

  renameBoard: (id, name) =>
    set((state) => applyDomainCommandToStore(state, { type: "RENAME_BOARD", boardId: id, name })),

  deleteBoard: (id) =>
    set((state) => applyDomainCommandToStore(state, { type: "DELETE_BOARD", boardId: id })),

  setBoardLocked: (id, locked) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_LOCKED", boardId: id, locked })
    ),

  setBoardAlignByAccount: (id, enabled) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_ALIGN", boardId: id, enabled })
    ),

  setBoardLootCatalog: (id, catalogId) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_LOOT_CATALOG", boardId: id, catalogId })
    ),

  setBoardOptimizationMode: (id, mode) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_OPTIMIZATION_MODE", boardId: id, mode })
    ),

  setBoardLootPriorityLimit: (id, limit) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_LOOT_PRIORITY_LIMIT", boardId: id, limit })
    ),

  setBoardLootTargets: (id, bossIds, itemIds) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_LOOT_TARGETS", boardId: id, bossIds, itemIds })
    ),

  setBoardSaveFilters: (id, filters) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "SET_BOARD_SAVE_FILTERS", boardId: id, filters })
    ),

  compactBoardRaids: (boardId) =>
    set((state) => applyDomainCommandToStore(state, { type: "COMPACT_BOARD", boardId })),

  copyRaidToBoard: (raidId, targetBoardId) => {
    const state = get();
    const source = state.raids.find((raid) => raid.id === raidId);
    const sourceBoard = source ? state.boards.find((board) => board.id === source.tier) : null;
    const targetBoard = state.boards.find((board) => board.id === targetBoardId);
    if (!source || !sourceBoard || !targetBoard || sourceBoard.kind !== targetBoard.kind ||
      isBoardLocked(state.boards, source.tier) || isBoardLocked(state.boards, targetBoardId)) {
      return null;
    }
    const copy: Raid = {
      ...source,
      id: createId(),
      name: `${source.name} (copy)`,
      tier: targetBoardId,
      tanks: [...source.tanks],
      damagers: [...source.damagers],
      healers: [...source.healers]
    };
    set((current) =>
      applyDomainCommandToStore(current, {
        type: "COPY_RAID_TO_BOARD",
        raidId,
        targetBoardId,
        raidIdCopy: copy.id
      })
    );
    return copy;
  },

  movePlayerToContainer: (playerId, fromContainerId, toContainerId, index) =>
    set((state) =>
      applyDomainCommandToStore(state, {
        type: "MOVE_PLAYER",
        playerId,
        fromContainerId,
        toContainerId,
        index
      })
    ),

  placeAccountCharsInRaids: (boardId, accountId, role) =>
    set((state) =>
      applyDomainCommandToStore(state, {
        type: "PLACE_ACCOUNT_AS_ROLE",
        boardId,
        accountId,
        role
      })
    ),

  removePlayerFromRaid: (playerId, raidId) =>
    set((state) =>
      applyDomainCommandToStore(state, { type: "REMOVE_PLAYER", playerId, raidId })
    ),

  reorderWithinContainer: (containerId, fromIndex, toIndex) =>
    set((state) =>
      applyDomainCommandToStore(state, {
        type: "REORDER",
        containerId,
        fromIndex,
        toIndex
      })
    ),

  swapPlayers: (playerAId, playerBId, scopeBoardId) =>
    set((state) => {
      const boardId = scopeBoardId || inferSwapBoardId(state, playerAId, playerBId);
      if (!boardId) return state;
      return applyDomainCommandToStore(state, {
        type: "SWAP_PLAYERS",
        playerAId,
        playerBId,
        boardId
      });
    }),

  importLayout: (layout) =>
    set(() => {
      const layoutVersion = typeof (layout as RaidLayoutState & { version?: number }).version === "number"
        ? (layout as RaidLayoutState & { version: number }).version
        : null;
      const rawBoards = (layout as RaidLayoutState).boards;
      const boards: RaidBoardTab[] = Array.isArray(rawBoards)
        ? rawBoards.map((b: unknown) => {
            const row = b as RaidBoardTab;
            const kind: BoardKind = row?.kind === "party" ? "party" : "raid";
            const lootCatalogId = typeof row?.lootCatalogId === "string"
              ? row.lootCatalogId.trim().slice(0, 120)
              : "";
            const catalogRaids = midnightRaidsForCatalogId(lootCatalogId);
            const allowedSaveInstances = catalogRaids
              ? new Set(catalogRaids.map((raid) => raid.toLowerCase()))
              : null;
            const game: GameId = row?.game === "forever" ? "forever" : "retail";
            return {
              id: String(row?.id ?? createId()),
              name: String(row?.name ?? "Board"),
              kind,
              game,
              ...(game === "forever" && kind === "raid"
                ? { raidSize: (row?.raidSize === 20 ? 20 : 40) as ForeverRaidSize }
                : {}),
              alignByAccount: kind === "raid" && row?.alignByAccount !== false,
              locked: row?.locked === true,
              lootCatalogId,
              optimizationMode: row?.optimizationMode === "mythic-progression" || (
                row?.optimizationMode !== "heroic-split" && row?.optimizationMode !== "normal-split" &&
                (`${row?.id ?? ""} ${row?.name ?? ""}`.toLowerCase().includes("mythic") ||
                  row?.saveFilters?.some((filter) => filter.difficulty?.toLowerCase() === "mythic"))
              )
                ? "mythic-progression"
                : row?.optimizationMode === "normal-split" ||
                  (`${row?.id ?? ""} ${row?.name ?? ""}`.toLowerCase().includes("normal") ||
                    row?.saveFilters?.some((filter) => filter.difficulty?.toLowerCase() === "normal"))
                  ? "normal-split"
                  : "heroic-split",
              lootPriorityLimit: typeof row?.lootPriorityLimit === "number" &&
                Number.isInteger(row.lootPriorityLimit) &&
                row.lootPriorityLimit >= 1 &&
                row.lootPriorityLimit <= 8
                ? row.lootPriorityLimit as TierPriority
                : 1,
              lootTargetBossIds: Array.isArray(row?.lootTargetBossIds)
                ? [...new Set(row.lootTargetBossIds.map(String).map((id) => id.trim()).filter(Boolean))]
                : [],
              lootTargetItemIds: Array.isArray(row?.lootTargetItemIds)
                ? [...new Set(row.lootTargetItemIds.map(String).map((id) => id.trim()).filter(Boolean))]
                : [],
              raidOrder: Array.isArray(row?.raidOrder)
                ? [...new Set(row.raidOrder.map(String).map((id) => id.trim()).filter(Boolean))]
                : [],
              saveFilters: Array.isArray(row?.saveFilters)
                ? row.saveFilters.flatMap((filter) => {
                  const normalized = normalizeMidnightSaveFilter(filter.instance, filter.difficulty);
                    return normalized && (!allowedSaveInstances || allowedSaveInstances.has(normalized.instance.toLowerCase()))
                      ? [normalized]
                      : [];
                  })
                : []
            };
          })
        : DEFAULT_BOARD_TABS;
      const rawBoardVersions = layout.boardVersions ?? {};
      const boardVersions = Object.fromEntries(
        boards.map((board) => {
          const candidate = rawBoardVersions[board.id];
          return [board.id, typeof candidate === "number" && Number.isFinite(candidate) ? candidate : 1];
        })
      );
      const rosterVersion = typeof layout.rosterVersion === "number" && Number.isFinite(layout.rosterVersion)
        ? layout.rosterVersion
        : 1;
      const normalizePlayer = (p: unknown) => {
        const row = p as Player & { averageItemLevel?: number | null; cachedGear?: PlayerCachedGear | null; realm?: string };
        if (!row || !row.id) return null;
        // Важно: serverLayout может прислать устаревший `color`, поэтому всегда пересчитываем цвет из `class`.
        const rawClass = row.class;
        const normalizedClass: WowClass | "" =
          typeof rawClass === "string" && rawClass.trim() !== ""
            ? ((Object.keys(CLASS_COLORS) as WowClass[]).find((c) => c.toLowerCase() === rawClass.toLowerCase()) ?? ("" as WowClass))
            : ("" as WowClass);
        const color = normalizedClass === ("" as WowClass) ? EMPTY_CLASS_COLOR : CLASS_COLORS[normalizedClass];
        return {
          ...row,
          lootPriority: row.lootPriority ?? (row.tierToken ? Number.parseInt(row.tierToken.slice(1), 10) as TierPriority : null),
          realm: row.realm ?? "",
          averageItemLevel: row.averageItemLevel ?? null,
          maximumItemLevel: row.maximumItemLevel ?? null,
          tierPieces: row.tierPieces ?? null,
          cachedGear: row.cachedGear ?? undefined,
          characterLevel: row.characterLevel ?? null,
          guildName: row.guildName ?? null,
          lastLoginAt: row.lastLoginAt ?? null,
          armoryUpdatedAt: row.armoryUpdatedAt ?? null,
          profileUpdatedAt: row.profileUpdatedAt ?? null,
          mythicPlusProfile: row.mythicPlusProfile ?? null,
          obtainedLootItemIds: Array.isArray(row.obtainedLootItemIds)
            ? [...new Set(row.obtainedLootItemIds
                .filter((itemId): itemId is string => typeof itemId === "string" && Boolean(itemId.trim()))
                .map((itemId) => itemId.trim()))]
            : [],
          obtainedLootDifficulties: row.obtainedLootDifficulties && typeof row.obtainedLootDifficulties === "object"
            ? { ...row.obtainedLootDifficulties }
            : Object.fromEntries((row.obtainedLootItemIds ?? []).map((itemId) => [itemId, "Heroic" as const])),
          seasonProgress: row.seasonProgress && typeof row.seasonProgress === "object"
            ? { ...row.seasonProgress }
            : {},
          raidLockouts: dedupeMidnightRaidLockouts(row.raidLockouts ?? []),
          class: normalizedClass,
          color
        };
      };
      const players = (layout.players ?? []).map(normalizePlayer).filter(Boolean) as Player[];
      const raids = (layout.raids ?? []).map((r: unknown) => {
        const row = r as Raid & { players?: string[] };
        const tier = row.tier != null ? String(row.tier) : "normal";
        if (row.tanks && row.damagers && row.healers) {
          return {
            id: row.id,
            name: row.name,
            tier,
            tanks: Array.isArray(row.tanks) ? row.tanks : [],
            damagers: Array.isArray(row.damagers) ? row.damagers : [],
            healers: Array.isArray(row.healers) ? row.healers : []
          };
        }
        const legacy = Array.isArray(row.players) ? row.players : [];
        return {
          id: row.id,
          name: row.name,
          tier,
          tanks: [],
          damagers: legacy,
          healers: []
        };
      });
      return {
        accounts: layout.accounts ?? [],
        players,
        boards,
        raids,
        bench: layout.rosterOrder ?? layout.bench ?? [],
        layoutVersion,
        boardVersions,
        rosterVersion
      };
    }),

  applyOperation: (op) =>
    set((state) =>
      applyDomainCommandToStore(state, op, {
        layoutVersion: op.layoutVersion ?? op.boardVersion ?? state.layoutVersion,
        boardVersions: op.boardVersions,
        removedBoardIds: op.removedBoardIds,
        rosterVersion: op.rosterVersion
      })
    )
}));
