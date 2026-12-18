import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  DndContext,
  DragOverlay
} from "@dnd-kit/core";
import { snapCenterToCursor } from "@dnd-kit/modifiers";
import { Toolbar } from "../components/Toolbar";
import { Roster } from "../components/Roster";
import { RaidBoard } from "../components/RaidBoard";
import { PlayerModal } from "../components/PlayerModal";
import { NotesModal } from "../components/NotesModal";
import { ApiSettingsModal } from "../components/ApiSettingsModal";
import { ApiLogsModal } from "../components/ApiLogsModal";
import { ScheduleModal } from "../components/ScheduleModal";
import { CharacterGearModal } from "../components/CharacterGearModal";
import { AssignPlayerModal } from "../components/AssignPlayerModal";
import { ConfirmActionModal } from "../components/ConfirmActionModal";
import { MyRaidsModal } from "../components/MyRaidsModal";
import { ForeverCharacterModal, type ForeverCharacterPayload } from "../components/ForeverCharacterModal";
import { ForeverGuildImportModal, type ForeverGuildImportRow } from "../components/ForeverGuildImportModal";
import { ACTIVE_GAME_STORAGE_KEY, gameOfBoard, gameOfPlayer, isForeverPlayer } from "../utils/foreverGame";
import { UserManagementModal } from "../components/UserManagementModal";
import { BoardSaveFilterMenu } from "../components/BoardSaveFilterMenu";
import { BoardLootTargetsMenu } from "../components/BoardLootTargetsMenu";
import { TrinketCandidatesModal } from "../components/TrinketCandidatesModal";
import { TrinketBisReferenceModal } from "../components/TrinketBisReferenceModal";
import { ImportantLootRecipientsModal } from "../components/ImportantLootRecipientsModal";
import { RaidTacticsPage } from "../components/RaidTacticsPage";
import {
  OptimizationModal,
  type ExplainedOptimizationSolution
} from "../components/OptimizationModal";
import { BookOpen, CalendarDays, Gem, History, Map as MapIcon, PackageSearch, Shuffle, Undo2, UserPlus, UsersRound, WandSparkles } from "lucide-react";
import { getUndoLabel, startUndoHistory, subscribeUndoHistory, undoLastChange } from "../services/undoHistory";
import { russianPlural } from "../utils/optimizationSummary";
import {
  ImportPlayersModal,
  DEFAULT_IMPORT_CLASS,
  DEFAULT_IMPORT_TIER,
  type ParsedBlock
} from "../components/ImportPlayersModal";
import { getCachedGear } from "../utils/gearCache";
import { useAuthStore } from "../store/useAuthStore";
import {
  Player,
  useRaidStore,
  getBoardSlotLimits,
  PARTY_GROUP_SIZE,
  type BoardKind,
  type BoardOptimizationMode,
  type BoardSaveFilter,
  type ForeverRaidSize,
  type GameId,
  type Raid,
  type RaidSlotType,
  isBoardLocked,
  orderedRaidsForBoard
} from "../store/useRaidStore";
import { PlayerCardOverlay, type PlayerCardDensity } from "../components/PlayerCard";
import { TIER_PRIORITIES, type TierPriority, type WowClass } from "../utils/classColors";
import { saveToStorage } from "../utils/storage";
import { describeScheduleBlock, groupScheduleDay } from "../utils/schedule";
import {
  fetchLayout,
  fetchActiveLootCatalog,
  fetchLootCatalogVersions,
  fetchLootCatalogVersion,
  fetchLatestOptimization,
  rollbackLayout,
  saveLatestOptimization,
  fetchSchedule,
  getScheduleDayIndex,
  SCHEDULE_DAY_NAMES,
  publishRaidToDiscord,
  type WeekSchedule
} from "../utils/api";
import { getBackups, saveBackup } from "../utils/backup";
import { OptimizationCancelledError, buildRaidsInWorker, optimizeLayoutsInWorker, type OptimizationResult } from "../services/optimizerWorker";
import {
  BOARD_SYNC_NOTICE_EVENT,
  LOOT_CATALOG_CHANGED_EVENT,
  OPTIMIZATION_RESULT_EVENT,
  emitOperation,
  flushBoardSync,
  type BoardSyncNotice
} from "../services/boardSync";
import { applyRaidLayout, snapshotRaidLayout, useLayoutSync } from "../hooks/useLayoutSync";
import { usePlannerDnd } from "../hooks/usePlannerDnd";
import { useArmoryRefresh } from "../hooks/useArmoryRefresh";
import { compareOptimizationScoreVectors, getTotalDeviationSA } from "../utils/splitOptimizer";
import {
  createOptimizationReport,
  getBoardSignature,
  refreshOptimizationReportDetails
} from "../utils/optimizationReport";
import { countPlayersWithBoardSave, filterBoardSaveFiltersForCatalog, getAvailableBoardSaveFilters } from "../utils/boardSaves";
import type { LatestOptimizationResult } from "../types/optimization";
import { MIDNIGHT_WOW_ITEM_IDS_BY_NAME } from "../../shared/midnightLootCatalog";
import { MIDNIGHT_SEASON_2_LOOT_CATALOG } from "../../shared/midnightSeason2PtrLootCatalog";
import type { CatalogDifficulty } from "../../shared/lootCatalog";
import { scopePlayersToLootSeason } from "../utils/playerSeasonProgress";

/** Глобальный счётчик запусков оптимизатора; гарантирует разные семена при каждом клике (в т.ч. в production). */
let optimizerRunCounter = 0;

function formatBoardGroupCount(count: number, kind: BoardKind) {
  const mod100 = count % 100;
  const mod10 = count % 10;
  const forms = kind === "party"
    ? ["группа", "группы", "групп"]
    : ["рейд", "рейда", "рейдов"];
  const form = mod100 >= 11 && mod100 <= 14
    ? forms[2]
    : mod10 === 1
      ? forms[0]
      : mod10 >= 2 && mod10 <= 4
        ? forms[1]
        : forms[2];

  return `${count} ${form}`;
}

export function Planner() {
  const [search, setSearch] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const onboardingShownFor = useRef<string | null>(null);

  const [playerModalOpen, setPlayerModalOpen] = useState(false);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [addToAccountId, setAddToAccountId] = useState<string | null>(null);
  /** Retail (Midnight) or WoW: Forever: each has its own boards and roster. */
  const [activeGame, setActiveGame] = useState<GameId>(() =>
    typeof window !== "undefined" && window.localStorage.getItem(ACTIVE_GAME_STORAGE_KEY) === "forever" ? "forever" : "retail");
  const isForeverGame = activeGame === "forever";
  const [foreverModal, setForeverModal] = useState<{ player?: Player | null; accountId?: string | null } | null>(null);
  const [foreverGuildImportOpen, setForeverGuildImportOpen] = useState(false);

  const [notesModalOpen, setNotesModalOpen] = useState(false);
  const [notesPlayer, setNotesPlayer] = useState<Player | null>(null);

  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [apiLogsOpen, setApiLogsOpen] = useState(false);
  const [userManagementOpen, setUserManagementOpen] = useState(false);
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [gearModalPlayer, setGearModalPlayer] = useState<Player | null>(null);
  const [assignmentRequest, setAssignmentRequest] = useState<{
    accountId: string;
    initialPlayerId?: string;
    initialRaidId?: string;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: "player" | "raid" | "board";
    id: string;
    title: string;
    description: string;
    confirmLabel: string;
  } | null>(null);
  const [rollbackLoading, setRollbackLoading] = useState(false);
  const [optimizationModalOpen, setOptimizationModalOpen] = useState(false);
  const [optimizationSolutions, setOptimizationSolutions] = useState<ExplainedOptimizationSolution[] | null>(null);
  const [hiddenOptimizationDuplicates, setHiddenOptimizationDuplicates] = useState(0);
  const [optimizationLoading, setOptimizationLoading] = useState(false);
  const optimizationAbortRef = useRef<AbortController | null>(null);
  const [optimizationReadOnly, setOptimizationReadOnly] = useState(false);
  const [latestOptimization, setLatestOptimization] = useState<LatestOptimizationResult | null>(null);
  const [latestOptimizationLoading, setLatestOptimizationLoading] = useState(false);
  const [optimizationSnapshotOutdated, setOptimizationSnapshotOutdated] = useState(false);
  const [trinketCandidatesOpen, setTrinketCandidatesOpen] = useState(false);
  const [trinketBisReferenceOpen, setTrinketBisReferenceOpen] = useState(false);
  const [importantLootOpen, setImportantLootOpen] = useState(false);
  const [raidTacticsOpen, setRaidTacticsOpen] = useState(false);
  const [activeLootCatalog, setActiveLootCatalog] = useState(MIDNIGHT_SEASON_2_LOOT_CATALOG);
  const [lootCatalog, setLootCatalog] = useState(MIDNIGHT_SEASON_2_LOOT_CATALOG);
  const [lootCatalogVersions, setLootCatalogVersions] = useState<Awaited<ReturnType<typeof fetchLootCatalogVersions>>>([]);
  const [lootCatalogLoading, setLootCatalogLoading] = useState(false);

  const [, setBackups] = useState(() => getBackups());
  const [schedule, setSchedule] = useState<WeekSchedule | null>(null);
  const [activeBoardId, setActiveBoardId] = useState<string>("");
  const [cardDensity, setCardDensity] = useState<PlayerCardDensity>(() => {
    return typeof window !== "undefined" && window.localStorage.getItem("wow-board-card-density") === "compact"
      ? "compact"
      : "full";
  });
  const [rosterCollapsed, setRosterCollapsed] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches
  );
  const [optimizeMessage, setOptimizeMessage] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const isAdmin = useAuthStore((s) => s.role === "admin");
  const role = useAuthStore((s) => s.role);
  const currentUsername = useAuthStore((s) => s.username);
  const rosterAccountId = useAuthStore((s) => s.rosterAccountId);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const canEditAccount = useAuthStore((s) => s.canEditAccount);
  useLayoutSync(role ?? "user");
  const onBackupsChanged = useCallback(() => setBackups(getBackups()), []);
  const {
    armoryRefreshLoading,
    refreshingAccountId,
    refreshingPlayerId,
    playerRefreshNextAllowedAt,
    manualRefreshNow,
    refreshAll: refreshArmory,
    refreshAccount: refreshArmoryAccount,
    refreshPlayer: refreshArmoryPlayer
  } = useArmoryRefresh(onBackupsChanged);

  useEffect(() => {
    fetchSchedule().then(setSchedule);
  }, []);

  // На телефоне игрок сразу видит свои рейды; доска открывается по кнопке «Закрыть».
  const [myRaidsOpen, setMyRaidsOpen] = useState(() =>
    typeof window !== "undefined"
    && window.matchMedia("(max-width: 767px)").matches
    && window.sessionStorage.getItem("wow-my-raids-shown") !== "1"
  );
  useEffect(() => {
    if (myRaidsOpen) window.sessionStorage.setItem("wow-my-raids-shown", "1");
  }, [myRaidsOpen]);

  const [undoLabel, setUndoLabel] = useState<string | null>(() => getUndoLabel());
  useEffect(() => {
    startUndoHistory();
    return subscribeUndoHistory(() => setUndoLabel(getUndoLabel()));
  }, []);

  const showTransientMessage = useCallback((message: string, durationMs = 4000) => {
    setOptimizeMessage(message);
    window.setTimeout(() => setOptimizeMessage((current) => (current === message ? null : current)), durationMs);
  }, []);

  const handleUndo = useCallback(() => {
    if (!isAdmin) return;
    let result = undoLastChange(emitOperation);
    if (!result.ok && result.reason === "changed-elsewhere") {
      const confirmed = window.confirm(
        `После действия «${result.label}» доску уже меняли (другой админ или синхронизация). Всё равно вернуть состав, который был до него?`
      );
      if (!confirmed) return;
      result = undoLastChange(emitOperation, { force: true });
    }
    if (result.ok) {
      const otherBoardNames = result.boardIds
        .filter((boardId) => boardId !== activeBoardId)
        .map((boardId) => useRaidStore.getState().boards.find((board) => board.id === boardId)?.name)
        .filter(Boolean);
      showTransientMessage(`Отменено: ${result.label}${otherBoardNames.length ? ` (доска «${otherBoardNames.join("», «")}»)` : ""}`);
    }
    else if (result.reason === "board-locked") showTransientMessage("Доска заблокирована — снимите лок, чтобы отменить действие.", 6000);
    else if (result.reason === "board-missing") showTransientMessage("Доска, на которой было действие, уже удалена.", 6000);
  }, [activeBoardId, isAdmin, showTransientMessage]);

  useEffect(() => {
    if (!isAdmin) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      handleUndo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, isAdmin]);

  useEffect(() => {
    window.localStorage.setItem("wow-board-card-density", cardDensity);
  }, [cardDensity]);

  useEffect(() => {
    let timeout: number | null = null;
    const onNotice = (event: Event) => {
      const notice = (event as CustomEvent<BoardSyncNotice>).detail;
      if (!notice?.message) return;
      setSyncNotice(notice.message);
      if (timeout != null) window.clearTimeout(timeout);
      timeout = window.setTimeout(() => setSyncNotice(null), 6000);
    };
    window.addEventListener(BOARD_SYNC_NOTICE_EVENT, onNotice);
    return () => {
      window.removeEventListener(BOARD_SYNC_NOTICE_EVENT, onNotice);
      if (timeout != null) window.clearTimeout(timeout);
    };
  }, []);

  const getLayoutState = snapshotRaidLayout;
  const applyLayout = applyRaidLayout;

  const {
    accounts,
    players,
    raids,
    bench,
    addPlayer,
    addCharacter,
    addPlayerWithCharacters,
    updatePlayer,
    setPlayerLootObtained,
    setPlayerSeasonGeared,
    deletePlayer,
    reorderPlayersWithinAccount,
    renameRaid,
    deleteRaid,
    reorderRaid,
    addRaid,
    boards,
    addBoard,
    renameBoard,
    deleteBoard,
    setBoardLocked,
    setBoardAlignByAccount,
    setBoardLootCatalog,
    setBoardOptimizationMode,
    setBoardLootPriorityLimit,
    setBoardLootTargets,
    setBoardSaveFilters,
    copyRaidToBoard,
    compactBoardRaids,
    movePlayerToContainer,
    placeAccountCharsInRaids,
    removePlayerFromRaid,
    reorderWithinContainer,
    swapPlayers,
    importLayout
  } = useRaidStore(
    useShallow((state) => ({
      accounts: state.accounts,
      players: state.players,
      raids: state.raids,
      bench: state.bench,
      addPlayer: state.addPlayer,
      addCharacter: state.addCharacter,
      addPlayerWithCharacters: state.addPlayerWithCharacters,
      updatePlayer: state.updatePlayer,
      setPlayerLootObtained: state.setPlayerLootObtained,
      setPlayerSeasonGeared: state.setPlayerSeasonGeared,
      deletePlayer: state.deletePlayer,
      reorderPlayersWithinAccount: state.reorderPlayersWithinAccount,
      renameRaid: state.renameRaid,
      deleteRaid: state.deleteRaid,
      reorderRaid: state.reorderRaid,
      addRaid: state.addRaid,
      boards: state.boards,
      addBoard: state.addBoard,
      renameBoard: state.renameBoard,
      deleteBoard: state.deleteBoard,
      setBoardLocked: state.setBoardLocked,
      setBoardAlignByAccount: state.setBoardAlignByAccount,
      setBoardLootCatalog: state.setBoardLootCatalog,
      setBoardOptimizationMode: state.setBoardOptimizationMode,
      setBoardLootPriorityLimit: state.setBoardLootPriorityLimit,
      setBoardLootTargets: state.setBoardLootTargets,
      setBoardSaveFilters: state.setBoardSaveFilters,
      copyRaidToBoard: state.copyRaidToBoard,
      compactBoardRaids: state.compactBoardRaids,
      movePlayerToContainer: state.movePlayerToContainer,
      placeAccountCharsInRaids: state.placeAccountCharsInRaids,
      removePlayerFromRaid: state.removePlayerFromRaid,
      reorderWithinContainer: state.reorderWithinContainer,
      swapPlayers: state.swapPlayers,
      importLayout: state.importLayout
    }))
  );

  useEffect(() => {
    if (role !== "user" || !currentUsername || rosterAccountId) return;
    if (accounts.some((account) => canEditAccount(account.id, account.nickname))) return;
    if (onboardingShownFor.current === currentUsername) return;
    onboardingShownFor.current = currentUsername;
    setEditingPlayer(null);
    setAddToAccountId(null);
    setPlayerModalOpen(true);
  }, [accounts, canEditAccount, currentUsername, role, rosterAccountId]);

  useEffect(() => {
    window.localStorage.setItem(ACTIVE_GAME_STORAGE_KEY, activeGame);
  }, [activeGame]);

  const gameBoards = useMemo(
    () => boards.filter((board) => gameOfBoard(board) === activeGame),
    [boards, activeGame]
  );
  const lastBoardByGame = useRef<Partial<Record<GameId, string>>>({});
  useEffect(() => {
    if (gameBoards.some((board) => board.id === activeBoardId)) {
      lastBoardByGame.current[activeGame] = activeBoardId;
      return;
    }
    const remembered = lastBoardByGame.current[activeGame];
    setActiveBoardId(gameBoards.some((board) => board.id === remembered) ? remembered! : gameBoards[0]?.id ?? "");
  }, [gameBoards, activeBoardId, activeGame]);

  useEffect(() => {
    if (!activeBoardId) return;
    let cancelled = false;
    setLatestOptimization(null);
    void fetchLatestOptimization(activeBoardId).then((result) => {
      if (!cancelled) setLatestOptimization(result);
    });
    return () => { cancelled = true; };
  }, [activeBoardId]);

  useEffect(() => {
    const onOptimizationResult = (event: Event) => {
      const result = (event as CustomEvent<LatestOptimizationResult>).detail;
      if (result?.boardId === activeBoardId) setLatestOptimization(result);
    };
    window.addEventListener(OPTIMIZATION_RESULT_EVENT, onOptimizationResult);
    return () => window.removeEventListener(OPTIMIZATION_RESULT_EVENT, onOptimizationResult);
  }, [activeBoardId]);

  useEffect(() => {
    let cancelled = false;
    const refreshCatalog = () => {
      void Promise.all([fetchActiveLootCatalog(), fetchLootCatalogVersions()]).then(([catalog, versions]) => {
        if (cancelled) return;
        if (catalog) setActiveLootCatalog(catalog);
        setLootCatalogVersions(versions);
      });
    };
    refreshCatalog();
    window.addEventListener(LOOT_CATALOG_CHANGED_EVENT, refreshCatalog);
    return () => {
      cancelled = true;
      window.removeEventListener(LOOT_CATALOG_CHANGED_EVENT, refreshCatalog);
    };
  }, []);

  const seasonPlayers = useMemo(
    () => scopePlayersToLootSeason(players, lootCatalog),
    [players, lootCatalog]
  );
  const playersById = useMemo(
    () => new Map(seasonPlayers.map((p) => [p.id, p] as const)),
    [seasonPlayers]
  );
  const gamePlayers = useMemo(
    () => seasonPlayers.filter((player) => gameOfPlayer(player) === activeGame),
    [seasonPlayers, activeGame]
  );
  /** Accounts with characters in the active game; empty accounts stay with Retail. */
  const gameAccounts = useMemo(() => {
    const withGameCharacters = new Set(gamePlayers.map((player) => player.accountId));
    const withAnyCharacters = new Set(players.map((player) => player.accountId));
    return accounts.filter((account) => withGameCharacters.has(account.id)
      || (activeGame === "retail" && !withAnyCharacters.has(account.id)));
  }, [accounts, gamePlayers, players, activeGame]);
  const { lootItemIconUrls, lootItemWowIds } = useMemo(() => {
    const iconsByItemId = new Map<number, string>();
    const iconsByName = new Map<string, string>();
    const itemIdsByName = new Map<string, number>();
    for (const player of players) {
      const gear = player.cachedGear ?? getCachedGear(player.id);
      for (const equipped of gear?.items ?? []) {
        const normalizedName = equipped.name.trim().toLocaleLowerCase("en");
        if (equipped.itemId != null) itemIdsByName.set(normalizedName, equipped.itemId);
        if (equipped.icon?.startsWith("http")) {
          if (equipped.itemId != null) iconsByItemId.set(equipped.itemId, equipped.icon);
          iconsByName.set(normalizedName, equipped.icon);
        }
      }
    }
    const resolvedIcons = new Map<string, string>();
    const resolvedWowIds = new Map<string, number>();
    for (const boss of lootCatalog.bosses) {
      for (const item of boss.items) {
        const nameCandidates = item.name.split("/").map((name) => name.trim().toLocaleLowerCase("en"));
        const wowItemId = item.wowItemId
          ?? MIDNIGHT_WOW_ITEM_IDS_BY_NAME[item.name]
          ?? nameCandidates.map((name) => itemIdsByName.get(name)).find((value): value is number => value != null);
        const icon = item.iconUrl
          ?? (wowItemId != null ? iconsByItemId.get(wowItemId) : undefined)
          ?? nameCandidates.map((name) => iconsByName.get(name)).find(Boolean);
        if (wowItemId != null) resolvedWowIds.set(item.id, wowItemId);
        if (icon) resolvedIcons.set(item.id, icon);
      }
    }
    return { lootItemIconUrls: resolvedIcons, lootItemWowIds: resolvedWowIds };
  }, [lootCatalog, players]);
  const activeBoard = useMemo(
    () => boards.find((board) => board.id === activeBoardId) ?? null,
    [boards, activeBoardId]
  );
  const activeBoardRaids = useMemo(
    () => orderedRaidsForBoard(raids, activeBoard),
    [raids, activeBoard]
  );
  const activeBoardPlayerIds = useMemo(
    () => new Set(activeBoardRaids.flatMap((raid) => [...raid.tanks, ...raid.damagers, ...raid.healers]).filter(Boolean)),
    [activeBoardRaids]
  );
  const isPartyBoard = activeBoard?.kind === "party";
  const lootPriorityLimit = activeBoard?.lootPriorityLimit ?? 1;
  const lootCatalogOptions = useMemo(() => {
    const latestById = new Map<string, (typeof lootCatalogVersions)[number]>();
    for (const version of lootCatalogVersions) {
      if (!latestById.has(version.catalogId)) latestById.set(version.catalogId, version);
    }
    if (!latestById.has(activeLootCatalog.id)) {
      latestById.set(activeLootCatalog.id, {
        catalogId: activeLootCatalog.id,
        version: activeLootCatalog.version,
        name: activeLootCatalog.name,
        season: activeLootCatalog.season,
        bosses: activeLootCatalog.bosses.length,
        items: activeLootCatalog.bosses.reduce((sum, boss) => sum + boss.items.length, 0),
        bisRules: activeLootCatalog.bisRules.length,
        createdAt: 0,
        createdBy: "active"
      });
    }
    return [...latestById.values()];
  }, [activeLootCatalog, lootCatalogVersions]);

  useEffect(() => {
    const requestedCatalogId = activeBoard?.lootCatalogId || activeLootCatalog.id;
    if (requestedCatalogId === activeLootCatalog.id) {
      setLootCatalog(activeLootCatalog);
      setLootCatalogLoading(false);
      return;
    }
    const selectedVersion = lootCatalogOptions.find((option) => option.catalogId === requestedCatalogId);
    if (!selectedVersion) {
      setLootCatalog(activeLootCatalog);
      setLootCatalogLoading(false);
      return;
    }
    let cancelled = false;
    setLootCatalogLoading(true);
    void fetchLootCatalogVersion(selectedVersion.catalogId, selectedVersion.version).then((catalog) => {
      if (cancelled) return;
      setLootCatalog(catalog ?? activeLootCatalog);
      setLootCatalogLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activeBoard?.lootCatalogId, activeLootCatalog, lootCatalogOptions]);

  const activeBoardSaveFilters = useMemo(
    () => filterBoardSaveFiltersForCatalog(activeBoard?.saveFilters ?? [], lootCatalog),
    [activeBoard?.saveFilters, lootCatalog]
  );
  const availableBoardSaveFilters = useMemo(
    () => getAvailableBoardSaveFilters(players, activeBoardSaveFilters, lootCatalog),
    [players, activeBoardSaveFilters, lootCatalog]
  );
  const activeBoardSavedPlayers = useMemo(
    () => countPlayersWithBoardSave(players, activeBoardPlayerIds, activeBoardSaveFilters),
    [players, activeBoardPlayerIds, activeBoardSaveFilters]
  );
  const activeBoardGearTargets = useMemo(
    () => seasonPlayers.filter((player) => activeBoardPlayerIds.has(player.id) && !player.isGeared).length,
    [seasonPlayers, activeBoardPlayerIds]
  );
  const canEditPlayer = useCallback((player: Player | null | undefined) => {
    if (!player) return false;
    const account = accounts.find((item) => item.id === player.accountId);
    return Boolean(account && canEditAccount(account.id, account.nickname || ""));
  }, [accounts, canEditAccount]);
  const {
    sensors,
    collisionDetection,
    handleDragStart,
    handleDragEnd,
    activePlayer
  } = usePlannerDnd({
    activeBoardId,
    canEditPlayer,
    players,
    playersById,
    raids,
    boards,
    bench,
    reorderPlayersWithinAccount,
    reorderWithinContainer,
    movePlayerToContainer,
    swapPlayers
  });

  const handleImportPlayers = async (blocks: ParsedBlock[]) => {
    if (!isAdmin) return;
    for (const block of blocks) {
      const characters = block.characters
        .filter((c) => c.name.trim())
        .map((c) => ({
          name: c.name.trim(),
          realm: c.realm.trim(),
          class: DEFAULT_IMPORT_CLASS,
          tierToken: DEFAULT_IMPORT_TIER,
          notes: ""
        }));
      if (characters.length === 0) continue;
      const nick = block.nickname.trim() || "Unnamed";
      const existing = accounts.find((a) => a.nickname.trim().toLowerCase() === nick.toLowerCase());
      if (existing) {
        for (const c of characters) {
          const newPlayer = addCharacter(existing.id, {
            name: c.name,
            realm: c.realm,
            class: c.class,
            tierToken: c.tierToken,
            notes: c.notes
          });
          emitAddPlayerOp(newPlayer, existing);
        }
      } else {
        const { account, players: newPlayers } = addPlayerWithCharacters({
          nickname: nick,
          characters
        });
        newPlayers.forEach((p) => emitAddPlayerOp(p, account));
      }
    }
    const state = getLayoutState();
    saveToStorage(state);
    await flushBoardSync();
    saveBackup(state);
    setBackups(getBackups());
  };

  const handleSave = async () => {
    await flushBoardSync();
    const fromServer = await fetchLayout();
    if (fromServer) applyLayout(fromServer);
    const state = fromServer ?? getLayoutState();
    saveToStorage(state);
    saveBackup(state);
    setBackups(getBackups());
  };

  const handleRollback = async (minutes: 1 | 5 | 15) => {
    setRollbackLoading(true);
    try {
      const result = await rollbackLayout(minutes);
      if (result.ok) {
        importLayout(result.layout);
        saveToStorage(result.layout);
        setBackups(getBackups());
      } else {
        alert(result.error || "Не удалось откатить");
      }
    } finally {
      setRollbackLoading(false);
    }
  };

  const handleOpenAddPlayer = () => {
    if (isForeverGame) {
      const ownedAccount = !isAdmin
        ? accounts.find((account) => canEditAccount(account.id, account.nickname || ""))
        : undefined;
      setForeverModal({ accountId: ownedAccount?.id ?? null });
      return;
    }
    if (!isAdmin && currentUsername) {
      const ownedAccount = accounts.find((account) => canEditAccount(account.id, account.nickname || ""));
      if (ownedAccount) {
        setEditingPlayer(null);
        setAddToAccountId(ownedAccount.id);
        setPlayerModalOpen(true);
        return;
      }
    }
    setEditingPlayer(null);
    setAddToAccountId(null);
    setPlayerModalOpen(true);
  };

  const handleAddCharacter = (accountId: string) => {
    const account = accounts.find((item) => item.id === accountId);
    if (!account || !canEditAccount(account.id, account.nickname || "")) return;
    if (isForeverGame) {
      setForeverModal({ accountId });
      return;
    }
    setEditingPlayer(null);
    setAddToAccountId(accountId);
    setPlayerModalOpen(true);
  };

  /** Вспомогательная: расставить персонажей аккаунта по рейдам 1,2,3… (только по кнопке в Roster, не от перетаскивания). */
  const handleAddAccountAsRole = (accountId: string, role: "tanks" | "healers" | "damagers") => {
    if (!isAdmin) return;
    if (!activeBoardId) return;
    if (isBoardLocked(boards, activeBoardId)) return;
    placeAccountCharsInRaids(activeBoardId, accountId, role);
    if (isAdmin) {
      void emitOperation({ type: "PLACE_ACCOUNT_AS_ROLE", boardId: activeBoardId, accountId, role });
    }
  };

  const findAccountByNickname = (nickname: string) =>
    accounts.find((a) => a.nickname.trim().toLowerCase() === (nickname ?? "").trim().toLowerCase());

  const emitAddPlayerOp = useCallback(
    (player: Player, account?: { id: string; nickname: string; server: string } | null) => {
      void emitOperation({
        type: "ADD_PLAYER",
        account: account ? { id: account.id, nickname: account.nickname, server: account.server } : undefined,
        player: {
          id: player.id,
          accountId: player.accountId,
          ...(isForeverPlayer(player) ? { game: "forever" as const, surname: player.surname ?? "" } : {}),
          name: player.name,
          realm: player.realm,
          class: player.class,
          color: player.color,
          lootPriority: player.lootPriority,
          tierToken: player.tierToken,
          notes: player.notes,
          averageItemLevel: player.averageItemLevel,
          tierPieces: player.tierPieces,
          isGeared: player.isGeared,
          lockoutStatus: player.lockoutStatus,
          raidLockouts: player.raidLockouts,
          lockoutUpdatedAt: player.lockoutUpdatedAt,
          lootProfile: player.lootProfile,
          specialization: player.specialization,
          lootProfileLocked: player.lootProfileLocked
        }
      });
    },
    []
  );

  const handleSavePlayer = async (payload: {
    id?: string;
    accountId?: string;
    nickname?: string;
    server?: string;
    name?: string;
    realm?: string;
    class?: Player["class"];
    lootPriority?: Player["lootPriority"];
    notes?: string;
    characters?: Array<{ name: string; realm?: string; class: WowClass | ""; lootPriority: TierPriority | null; notes?: string }>;
  }) => {
    if (!isAdmin) {
      if (!currentUsername) return;
      if (payload.id) {
        const target = players.find((player) => player.id === payload.id);
        if (!canEditPlayer(target)) return;
      } else if (payload.accountId) {
        const account = accounts.find((item) => item.id === payload.accountId);
        if (!account || !canEditAccount(account.id, account.nickname || "")) return;
      } else {
        payload.nickname = currentUsername;
      }
    }
    let addedAccountIds: string[] = [];
    if (payload.characters && payload.characters.length > 0) {
      const nick = (payload.nickname ?? "").trim() || "Unnamed";
      const existing = findAccountByNickname(nick);
      if (existing) {
        for (const c of payload.characters) {
          const newPlayer = addCharacter(existing.id, {
            name: c.name.trim(),
            realm: (c as { realm?: string }).realm?.trim() ?? "",
            class: c.class,
            lootPriority: c.lootPriority ?? null,
            notes: c.notes ?? ""
          });
          emitAddPlayerOp(newPlayer, existing);
        }
        addedAccountIds = [existing.id];
      } else {
        const { account, players: newPlayers } = addPlayerWithCharacters({
          nickname: nick,
          characters: payload.characters.map((c) => ({
            name: c.name,
            realm: (c as { realm?: string }).realm ?? "",
            class: c.class,
            lootPriority: c.lootPriority ?? null,
            notes: c.notes
          }))
        });
        newPlayers.forEach((p) => emitAddPlayerOp(p, account));
        addedAccountIds = [account.id];
      }
    } else if (payload.id && payload.name != null) {
      updatePlayer(payload.id, {
        name: payload.name,
        realm: payload.realm ?? "",
        class: payload.class!,
        lootPriority: payload.lootPriority ?? null,
        notes: payload.notes ?? ""
      });
      void emitOperation({
          type: "UPDATE_PLAYER",
          playerId: payload.id,
          updates: {
            name: payload.name,
            realm: payload.realm ?? "",
            class: payload.class!,
            lootPriority: payload.lootPriority ?? null,
            notes: payload.notes ?? ""
          }
        });
      setPlayerModalOpen(false);
      setAddToAccountId(null);
      return;
    } else if (payload.accountId && payload.name != null) {
      const realmStr = (payload.realm ?? payload.server ?? "").trim();
      const newPlayer = addCharacter(payload.accountId, {
        name: payload.name.trim(),
        realm: realmStr,
        class: payload.class!,
        lootPriority: payload.lootPriority ?? null,
        notes: payload.notes ?? ""
      });
      const acc = accounts.find((a) => a.id === newPlayer.accountId);
      emitAddPlayerOp(newPlayer, acc ?? null);
      await flushBoardSync();
      if (!isAdmin && !rosterAccountId) await hydrateAuth();
      if (isAdmin) void refreshArmoryAccount(payload.accountId);
      setPlayerModalOpen(false);
      setAddToAccountId(null);
      return;
    } else if (payload.name != null) {
      const nick = (payload.nickname ?? "").trim() || "Unnamed";
      const existing = findAccountByNickname(nick);
      if (existing) {
        const realmStr = (payload.realm ?? payload.server ?? "").trim();
        const newPlayer = addCharacter(existing.id, {
          name: payload.name.trim(),
          realm: realmStr,
          class: payload.class!,
          lootPriority: payload.lootPriority ?? null,
          notes: payload.notes ?? ""
        });
        emitAddPlayerOp(newPlayer, existing);
        addedAccountIds = [existing.id];
      } else {
        const realmStr = (payload.realm ?? payload.server ?? "").trim();
        const { player, account } = addPlayer({
          nickname: nick,
          server: realmStr,
          name: payload.name.trim(),
          class: payload.class!,
          lootPriority: payload.lootPriority ?? null,
          notes: payload.notes ?? ""
        });
        emitAddPlayerOp(player, account);
        addedAccountIds = [account.id];
      }
    } else {
      setPlayerModalOpen(false);
      setAddToAccountId(null);
      return;
    }
    await flushBoardSync();
    if (!isAdmin && !rosterAccountId) await hydrateAuth();
    for (const accountId of addedAccountIds) {
      if (isAdmin) void refreshArmoryAccount(accountId);
    }
    setPlayerModalOpen(false);
    setAddToAccountId(null);
  };

  const handleSaveForeverCharacter = async (payload: ForeverCharacterPayload) => {
    const lootProfileLocked = payload.lootProfile !== "unassigned";
    if (payload.id) {
      const target = players.find((player) => player.id === payload.id);
      if (!canEditPlayer(target)) return;
      const updates = {
        name: payload.name,
        surname: payload.surname,
        class: payload.class,
        lootProfile: payload.lootProfile,
        lootProfileLocked,
        notes: payload.notes
      };
      updatePlayer(payload.id, updates);
      void emitOperation({ type: "UPDATE_PLAYER", playerId: payload.id, updates });
      setForeverModal(null);
      return;
    }
    const character = {
      name: payload.name,
      realm: "",
      class: payload.class,
      lootPriority: null,
      notes: payload.notes,
      game: "forever" as const,
      surname: payload.surname,
      lootProfile: payload.lootProfile
    };
    let added: Player;
    const targetAccount = payload.accountId
      ? accounts.find((account) => account.id === payload.accountId)
      : findAccountByNickname(isAdmin ? payload.nickname ?? "" : currentUsername ?? "");
    if (targetAccount) {
      if (!canEditAccount(targetAccount.id, targetAccount.nickname || "")) return;
      added = addCharacter(targetAccount.id, character);
      emitAddPlayerOp(added, targetAccount);
    } else {
      const nickname = (isAdmin ? payload.nickname ?? "" : currentUsername ?? "").trim();
      if (!nickname) return;
      const created = addPlayer({ nickname, server: "", ...character });
      added = created.player;
      emitAddPlayerOp(created.player, created.account);
    }
    if (lootProfileLocked) {
      updatePlayer(added.id, { lootProfileLocked: true });
      void emitOperation({ type: "UPDATE_PLAYER", playerId: added.id, updates: { lootProfileLocked: true } });
    }
    setForeverModal(null);
    await flushBoardSync();
    if (!isAdmin && !rosterAccountId) await hydrateAuth();
    // Pull gear right away only for a character the Armory has just confirmed;
    // otherwise saving would pop a "not found" alert for private profiles.
    if (payload.armoryFound) void refreshArmoryPlayer(added.id);
  };

  const handleImportForeverGuild = async (rows: ForeverGuildImportRow[]) => {
    if (!isAdmin) return;
    const createdAccounts = new Map<string, ReturnType<typeof addPlayer>["account"]>();
    for (const { member, accountId } of rows) {
      const wowClass = (member.className || "") as WowClass | "";
      const character = {
        name: member.name,
        realm: "",
        class: wowClass,
        lootPriority: null,
        notes: "",
        game: "forever" as const,
        surname: member.surname
      };
      const existing = accountId ? accounts.find((account) => account.id === accountId) : undefined;
      if (existing) {
        emitAddPlayerOp(addCharacter(existing.id, character), existing);
        continue;
      }
      // Several characters of a new player share one account named after the first of them.
      const reused = createdAccounts.get(member.name.toLowerCase());
      if (reused) {
        emitAddPlayerOp(addCharacter(reused.id, character), reused);
        continue;
      }
      const created = addPlayer({ nickname: member.name, server: "", ...character });
      createdAccounts.set(member.name.toLowerCase(), created.account);
      emitAddPlayerOp(created.player, created.account);
    }
    setForeverGuildImportOpen(false);
    await flushBoardSync();
    showTransientMessage(`Импортировано из гильдии: ${rows.length}. Экипировку подтянет «Обновить из Армори».`, 6000);
  };

  const handleEditPlayer = (player: Player) => {
    if (!canEditPlayer(player)) return;
    if (isForeverPlayer(player)) {
      setForeverModal({ player });
      return;
    }
    setEditingPlayer(player);
    setAddToAccountId(null);
    setPlayerModalOpen(true);
  };

  const handleOpenNotes = (player: Player) => {
    setNotesPlayer(player);
    setNotesModalOpen(true);
  };

  const handleAddRaid = useCallback(
    (boardId: string) => {
      if (!isAdmin) return;
      if (isBoardLocked(boards, boardId)) return;
      addRaid(boardId);
      if (isAdmin) {
        const raidsNow = useRaidStore.getState().raids.filter((r) => r.tier === boardId);
        const newRaid = raidsNow[raidsNow.length - 1];
        if (newRaid) void emitOperation({ type: "CREATE_RAID", boardId, name: newRaid.name, raidId: newRaid.id });
      }
    },
    [addRaid, isAdmin, boards]
  );

  const handleRenameRaid = useCallback(
    (id: string, name: string) => {
      if (!isAdmin) return;
      renameRaid(id, name);
      if (isAdmin) void emitOperation({ type: "RENAME_RAID", raidId: id, name });
    },
    [renameRaid, isAdmin]
  );

  const handleReorderRaid = useCallback(
    (boardId: string, raidId: string, targetRaidId: string | null) => {
      if (!isAdmin || isBoardLocked(boards, boardId)) return;
      reorderRaid(boardId, raidId, targetRaidId);
      void emitOperation({ type: "REORDER_RAID", boardId, raidId, targetRaidId });
    },
    [boards, isAdmin, reorderRaid]
  );

  const executeDeleteRaid = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      const r = raids.find((x) => x.id === id);
      if (r && isBoardLocked(boards, r.tier)) return;
      deleteRaid(id);
      if (isAdmin) void emitOperation(
        { type: "DELETE_RAID", raidId: id },
        { boardIds: r ? [r.tier] : [] }
      );
    },
    [deleteRaid, isAdmin, raids, boards]
  );

  const handleDeleteRaid = useCallback((id: string) => {
    if (!isAdmin) return;
    const raid = raids.find((item) => item.id === id);
    if (!raid || isBoardLocked(boards, raid.tier)) return;
    const isParty = boards.find((board) => board.id === raid.tier)?.kind === "party";
    const count = [...raid.tanks, ...raid.damagers, ...raid.healers].filter(Boolean).length;
    setPendingDelete({
      kind: "raid",
      id,
      title: `Удалить ${isParty ? "группу" : "рейд"} «${raid.name}»?`,
      description: `Будет удален только ${isParty ? "этот состав" : "этот рейд"} и ${count} назначений. Персонажи останутся в ростере и на других досках.`,
      confirmLabel: `Удалить ${isParty ? "группу" : "рейд"}`
    });
  }, [raids, boards, isAdmin]);

  const handleRemoveFromRaid = useCallback(
    (player: Player, raidId: string) => {
      if (!canEditPlayer(player)) return;
      const r = raids.find((x) => x.id === raidId);
      if (r && isBoardLocked(boards, r.tier)) return;
      removePlayerFromRaid(player.id, raidId);
      void emitOperation({ type: "REMOVE_PLAYER", playerId: player.id, raidId });
    },
    [removePlayerFromRaid, canEditPlayer, raids, boards]
  );

  const handleAddBoard = useCallback(
    (name: string, kind: BoardKind, options?: { raidSize?: ForeverRaidSize }) => {
      if (!isAdmin) return;
      const tab = addBoard(name, kind, { game: activeGame, raidSize: options?.raidSize });
      void emitOperation({
        type: "ADD_BOARD",
        name: tab.name,
        kind: tab.kind,
        game: tab.game ?? "retail",
        ...(tab.raidSize ? { raidSize: tab.raidSize } : {}),
        boardId: tab.id
      });
      setActiveBoardId(tab.id);
    },
    [addBoard, isAdmin, activeGame]
  );

  const handleRenameBoard = useCallback(
    (id: string, name: string) => {
      if (!isAdmin) return;
      renameBoard(id, name);
      if (isAdmin) void emitOperation({ type: "RENAME_BOARD", boardId: id, name });
    },
    [renameBoard, isAdmin]
  );

  const executeDeleteBoard = useCallback(
    (id: string) => {
      if (!isAdmin) return;
      if (isBoardLocked(boards, id)) return;
      deleteBoard(id);
      if (isAdmin) void emitOperation({ type: "DELETE_BOARD", boardId: id });
    },
    [deleteBoard, isAdmin, boards]
  );

  const handleDeleteBoard = useCallback((id: string) => {
    if (!isAdmin) return;
    const board = boards.find((item) => item.id === id);
    if (!board || isBoardLocked(boards, id)) return;
    const boardRaids = raids.filter((raid) => raid.tier === id);
    setPendingDelete({
      kind: "board",
      id,
      title: `Удалить доску «${board.name}»?`,
      description: `Будут удалены только эта доска и ее ${board.kind === "party" ? "группы" : "рейды"} (${boardRaids.length}). Ростер и все остальные доски останутся без изменений.`,
      confirmLabel: "Удалить доску"
    });
  }, [boards, raids, isAdmin]);

  const handleSetBoardLocked = useCallback(
    (id: string, locked: boolean) => {
      if (!isAdmin) return;
      setBoardLocked(id, locked);
      if (isAdmin) void emitOperation({ type: "SET_BOARD_LOCKED", boardId: id, locked });
    },
    [setBoardLocked, isAdmin]
  );

  const handleSetBoardAlignByAccount = useCallback(
    (boardId: string, enabled: boolean) => {
      if (!isAdmin) return;
      setBoardAlignByAccount(boardId, enabled);
      if (isAdmin) void emitOperation({ type: "SET_BOARD_ALIGN", boardId, enabled });
    },
    [setBoardAlignByAccount, isAdmin]
  );

  const handleSetBoardSaveFilters = useCallback(
    (filters: BoardSaveFilter[]) => {
      if (!isAdmin || !activeBoardId) return;
      setBoardSaveFilters(activeBoardId, filters);
      void emitOperation({ type: "SET_BOARD_SAVE_FILTERS", boardId: activeBoardId, filters });
    },
    [activeBoardId, isAdmin, setBoardSaveFilters]
  );

  const handleSetBoardOptimizationMode = useCallback(
    (mode: BoardOptimizationMode) => {
      if (!isAdmin || !activeBoardId || activeBoard?.optimizationMode === mode) return;
      setBoardOptimizationMode(activeBoardId, mode);
      void emitOperation({ type: "SET_BOARD_OPTIMIZATION_MODE", boardId: activeBoardId, mode });
    },
    [activeBoard?.optimizationMode, activeBoardId, isAdmin, setBoardOptimizationMode]
  );

  const handleSetBoardLootPriorityLimit = useCallback(
    (limit: TierPriority) => {
      if (!isAdmin || !activeBoardId || activeBoard?.lootPriorityLimit === limit) return;
      setBoardLootPriorityLimit(activeBoardId, limit);
      void emitOperation({ type: "SET_BOARD_LOOT_PRIORITY_LIMIT", boardId: activeBoardId, limit });
    },
    [activeBoard?.lootPriorityLimit, activeBoardId, isAdmin, setBoardLootPriorityLimit]
  );

  const handleSetBoardLootCatalog = useCallback(
    (catalogId: string) => {
      if (!isAdmin || !activeBoardId || !catalogId || activeBoard?.lootCatalogId === catalogId) return;
      setBoardLootCatalog(activeBoardId, catalogId);
      void emitOperation({ type: "SET_BOARD_LOOT_CATALOG", boardId: activeBoardId, catalogId });
    },
    [activeBoard?.lootCatalogId, activeBoardId, isAdmin, setBoardLootCatalog]
  );

  const handleSetBoardLootTargets = useCallback(
    (bossIds: string[], itemIds: string[]) => {
      if (!isAdmin || !activeBoardId) return;
      setBoardLootTargets(activeBoardId, bossIds, itemIds);
      void emitOperation({ type: "SET_BOARD_LOOT_TARGETS", boardId: activeBoardId, bossIds, itemIds });
    },
    [activeBoardId, isAdmin, setBoardLootTargets]
  );

  const handleCompressBoardRaids = useCallback(
    (boardId: string) => {
      if (!isAdmin) return;
      if (isBoardLocked(boards, boardId)) return;
      compactBoardRaids(boardId);
      setBoardAlignByAccount(boardId, false);
      if (isAdmin) void emitOperation({ type: "COMPACT_BOARD", boardId });
    },
    [compactBoardRaids, setBoardAlignByAccount, boards, isAdmin]
  );

  const handleCopyRaidToBoard = useCallback(
    (raidId: string, targetBoardId: string) => {
      if (!isAdmin) return;
      const copy = copyRaidToBoard(raidId, targetBoardId);
      if (copy && isAdmin)
        void emitOperation({ type: "COPY_RAID_TO_BOARD", raidId, targetBoardId, raidIdCopy: copy.id });
    },
    [copyRaidToBoard, isAdmin]
  );

  const handleOpenGear = (player: Player) => {
    setGearModalPlayer(player);
  };

  const handleRefreshFromArmory = () => {
    if (!isAdmin) return;
    void refreshArmory(false, (player) => gameOfPlayer(player) === activeGame);
  };

  const handleSaveNotes = (id: string, notes: string) => {
    const player = players.find((item) => item.id === id);
    if (!canEditPlayer(player)) return;
    updatePlayer(id, { notes });
    void emitOperation({ type: "UPDATE_PLAYER", playerId: id, updates: { notes } });
  };

  const executeDeletePlayer = (id: string) => {
    const player = players.find((item) => item.id === id);
    if (!canEditPlayer(player) || !player) return;
    const affectedBoardIds = [...new Set(
      raids
        .filter((raid) => [...raid.tanks, ...raid.damagers, ...raid.healers].includes(id))
        .map((raid) => raid.tier)
    )];
    deletePlayer(id);
    void emitOperation({ type: "DELETE_PLAYER", playerId: id }, { boardIds: affectedBoardIds });
    const layout = getLayoutState();
    saveToStorage(layout);
  };

  const handleDeletePlayer = (id: string) => {
    const player = players.find((item) => item.id === id);
    if (!player || !canEditPlayer(player)) return;
    const placements = raids.filter((raid) => [...raid.tanks, ...raid.damagers, ...raid.healers].includes(id));
    setPendingDelete({
      kind: "player",
      id,
      title: `Удалить ${player.name} из ростера?`,
      description: `Персонаж будет удален из общего ростера и со всех досок (${placements.length} назначений). Другие персонажи аккаунта останутся.`,
      confirmLabel: "Удалить из всего ростера"
    });
  };

  const confirmPendingDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "player") executeDeletePlayer(pendingDelete.id);
    else if (pendingDelete.kind === "raid") executeDeleteRaid(pendingDelete.id);
    else executeDeleteBoard(pendingDelete.id);
    setPendingDelete(null);
  };

  const openAssignmentForPlayer = (player: Player) => {
    if (!canEditPlayer(player)) return;
    setAssignmentRequest({ accountId: player.accountId, initialPlayerId: player.id });
  };

  const openAssignmentForAccount = (accountId: string, raidId: string, initialPlayerId?: string) => {
    const account = accounts.find((item) => item.id === accountId);
    if (!account || !canEditAccount(account.id, account.nickname)) return;
    setAssignmentRequest({ accountId, initialPlayerId, initialRaidId: raidId });
  };

  const handleAssignPlayer = (playerId: string, raidId: string, targetRole: RaidSlotType): string | null => {
    const player = playersById.get(playerId);
    if (!canEditPlayer(player)) return "Можно перемещать только своих персонажей.";
    const targetRaid = raids.find((raid) => raid.id === raidId && raid.tier === activeBoardId);
    if (!player || !targetRaid) return "Персонаж или рейд больше не существует.";
    if (isBoardLocked(boards, activeBoardId)) return "Доска заблокирована. Сначала снимите лок.";

    const targetIds = [...targetRaid.tanks, ...targetRaid.damagers, ...targetRaid.healers].filter(Boolean);
    const conflictingPlayer = targetIds
      .map((id) => playersById.get(id))
      .find((candidate) => candidate && candidate.accountId === player.accountId && candidate.id !== player.id);
    if (conflictingPlayer) {
      if (!canEditPlayer(conflictingPlayer)) return "Можно менять местами только своих персонажей.";
      if (!targetRaid[targetRole].includes(conflictingPlayer.id)) {
        return `${conflictingPlayer.name} уже назначен в другую роль. Для замены выберите его роль.`;
      }
      swapPlayers(player.id, conflictingPlayer.id, activeBoardId);
      void emitOperation({
        type: "SWAP_PLAYERS",
        playerAId: player.id,
        playerBId: conflictingPlayer.id,
        boardId: activeBoardId
      });
      return null;
    }

    let fromContainer = "roster";
    for (const raid of activeBoardRaids) {
      for (const role of ["tanks", "damagers", "healers"] as const) {
        if (raid[role].includes(playerId)) fromContainer = `${raid.id}::${role}`;
      }
    }
    const toContainer = `${raidId}::${targetRole}`;
    if (fromContainer === toContainer) return `Персонаж уже назначен в ${isPartyBoard ? "эту группу" : "этот рейд"} и роль.`;
    const occupied = targetRaid[targetRole].filter(Boolean).length;
    const alreadyInTargetRole = targetRaid[targetRole].includes(playerId);
    const alreadyInTargetRaid = targetIds.includes(playerId);
    if (isPartyBoard) {
      if (!alreadyInTargetRaid && targetIds.length >= PARTY_GROUP_SIZE) return "В группе уже 5 персонажей.";
    } else {
      const slotLimits = getBoardSlotLimits(activeBoard);
      if (!alreadyInTargetRole && occupied >= slotLimits[targetRole]) return "В выбранной роли нет свободных мест.";
    }

    movePlayerToContainer(playerId, fromContainer, toContainer);
    void emitOperation({
      type: "MOVE_PLAYER",
      playerId,
      fromContainerId: fromContainer,
      toContainerId: toContainer,
      boardId: activeBoardId
    });
    return null;
  };

  const handleUpdatePlayerProfile = (
    playerId: string,
    updates: Partial<Pick<Player, "lootPriority" | "isGeared" | "lootProfile" | "lootProfileLocked">>
  ) => {
    const player = players.find((item) => item.id === playerId);
    if (!canEditPlayer(player)) return;
    const { isGeared, ...profileUpdates } = updates;
    if (Object.keys(profileUpdates).length > 0) {
      updatePlayer(playerId, profileUpdates);
      void emitOperation({ type: "UPDATE_PLAYER", playerId, updates: profileUpdates });
    }
    if (typeof isGeared === "boolean") {
      setPlayerSeasonGeared(playerId, lootCatalog.id, isGeared);
      void emitOperation({
        type: "SET_PLAYER_SEASON_GEARED",
        playerId,
        seasonId: lootCatalog.id,
        isGeared
      });
    }
  };

  const handleSavePlayerProfile = (
    playerId: string,
    updates: Pick<Player, "lootPriority" | "isGeared" | "lootProfile" | "lootProfileLocked">
  ) => handleUpdatePlayerProfile(playerId, updates);

  const handleSetLootObtainedDifficulty = useCallback((playerId: string, itemId: string, difficulty: CatalogDifficulty | null) => {
    const player = players.find((item) => item.id === playerId);
    if (!canEditPlayer(player)) return;
    setPlayerLootObtained(playerId, lootCatalog.id, itemId, difficulty);
    void emitOperation({
      type: "SET_PLAYER_LOOT_OBTAINED",
      playerId,
      seasonId: lootCatalog.id,
      itemId,
      obtained: difficulty !== null,
      ...(difficulty ? { difficulty } : {})
    });
  }, [canEditPlayer, lootCatalog.id, players, setPlayerLootObtained]);

  const handleTierChange = (playerId: string, tierToken: Player["tierToken"]) => {
    const player = players.find((item) => item.id === playerId);
    if (!canEditPlayer(player)) return;
    updatePlayer(playerId, { tierToken });
    void emitOperation({ type: "UPDATE_PLAYER", playerId, updates: { tierToken } });
  };

  const activeBoardMode = activeBoard?.optimizationMode ?? "heroic-split";
  const activeBoardLocked = useMemo(
    () => isBoardLocked(boards, activeBoardId || boards[0]?.id),
    [boards, activeBoardId]
  );

  useEffect(() => {
    const compactViewport = window.matchMedia("(max-width: 767px)");
    const collapseRoster = (event: MediaQueryListEvent) => {
      if (event.matches) setRosterCollapsed(true);
    };
    compactViewport.addEventListener("change", collapseRoster);
    return () => compactViewport.removeEventListener("change", collapseRoster);
  }, []);

  const now = new Date();
  const scheduleDayIndex = getScheduleDayIndex(now);
  const todayDayName = SCHEDULE_DAY_NAMES[scheduleDayIndex];
  const todayDateStr = now.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
  const todaySlots = groupScheduleDay(schedule?.cells?.[scheduleDayIndex] ?? []).map((block) => {
    const blockRaids = block.raidIds.map((raidId) => raids.find((item) => item.id === raidId)).filter(Boolean) as Raid[];
    const oneBoard = new Set(blockRaids.map((raid) => raid.tier)).size <= 1;
    return describeScheduleBlock(block, (raidId) => {
      const raid = blockRaids.find((item) => item.id === raidId);
      if (!raid) return null;
      return oneBoard ? raid.name : `${boards.find((item) => item.id === raid.tier)?.name ?? "Доска"} / ${raid.name}`;
    });
  });

  const handleOptimize = async (strategy: "local" | "scratch" = "local") => {
    if (!isAdmin || isForeverGame) return;
    const boardId = activeBoardId || boards[0]?.id || "";
    if (!boardId) {
      setOptimizeMessage("Сначала создайте доску.");
      window.setTimeout(() => setOptimizeMessage(null), 4000);
      return;
    }
    if (boards.find((board) => board.id === boardId)?.kind === "party") {
      setOptimizeMessage("5-player доски собираются вручную и не используют оптимизатор.");
      window.setTimeout(() => setOptimizeMessage(null), 5000);
      return;
    }
    if (isBoardLocked(boards, boardId)) {
      setOptimizeMessage("Доска заблокирована. Снимите лок для оптимизации.");
      window.setTimeout(() => setOptimizeMessage(null), 5000);
      return;
    }
    const boardIsEmpty = !getLayoutState().raids.some((raid) =>
      raid.tier === boardId && raid.tanks.length + raid.damagers.length + raid.healers.length > 0);
    if (boardIsEmpty && strategy === "local") {
      setOptimizeMessage("Доска пустая — переставлять некого. Нажмите «Собрать с нуля», чтобы набрать рейды из ростера.");
      window.setTimeout(() => setOptimizeMessage(null), 6000);
      return;
    }

    setOptimizationReadOnly(false);
    setOptimizationLoading(true);
    setOptimizeMessage(strategy === "scratch" ? "Собираю рейды с нуля..." : "Подбираю варианты...");
    await new Promise((resolve) => window.setTimeout(resolve, 120));
    try {
      optimizerRunCounter += 1;
      const cryptoEntropy = typeof crypto !== "undefined" && crypto.getRandomValues
        ? crypto.getRandomValues(new Uint32Array(1))[0]
        : 0;
      const baseSeed = optimizerRunCounter * 1000003 + Math.floor(Math.random() * 1000000000) + cryptoEntropy;
      const currentLayout = getLayoutState();
      const currentPlayersById = new Map(currentLayout.players.map((player) => [player.id, player]));
      const currentBoard = currentLayout.boards.find((board) => board.id === boardId);
      const optimizationContext = {
        saveFilters: currentBoard?.saveFilters ?? [],
        boardName: currentBoard?.name ?? "",
        mode: currentBoard?.optimizationMode,
        catalog: lootCatalog,
        targetBossIds: currentBoard?.lootTargetBossIds ?? [],
        targetItemIds: currentBoard?.lootTargetItemIds ?? []
      };
      const currentScore = getTotalDeviationSA(
        currentLayout.raids.filter((raid) => raid.tier === boardId),
        currentPlayersById,
        lootPriorityLimit,
        optimizationContext
      );
      const abort = new AbortController();
      optimizationAbortRef.current = abort;
      // An empty board has nothing for the local search to move.
      const localRun = boardIsEmpty
        ? Promise.resolve([])
        : optimizeLayoutsInWorker(
          currentLayout,
          boardId,
          Array.from({ length: strategy === "scratch" ? 2 : 4 }, (_, index) => baseSeed + index + 1),
          8,
          lootPriorityLimit,
          lootCatalog,
          {
            signal: abort.signal,
            onProgress: strategy === "scratch"
              ? undefined
              : (done, total) => setOptimizeMessage(`Подбираю варианты... ${done}/${total}`)
          }
        );
      const scratchRun: Promise<OptimizationResult | null> = strategy === "scratch"
        ? buildRaidsInWorker(currentLayout, boardId, lootPriorityLimit, lootCatalog, {
            includeBench: false,
            seed: baseSeed,
            signal: abort.signal,
            onStage: (stage) => setOptimizeMessage(stage)
          })
        : Promise.resolve(null);
      const [localSolutions, scratchSolution] = await Promise.all([localRun, scratchRun]);
      const workerSolutions = [
        ...(scratchSolution ? [{ ...scratchSolution, fromScratch: true }] : []),
        ...localSolutions.map((solution) => ({ ...solution, fromScratch: false }))
      ];
      const explained = workerSolutions
        .map(({ fromScratch, ...solution }) => ({
          ...solution,
          fromScratch,
          label: "",
          report: createOptimizationReport(
            currentLayout,
            solution.layout,
            boardId,
            currentScore,
            solution.deviation,
            lootPriorityLimit,
            lootCatalog
          )
        }))
        .sort((left, right) => compareOptimizationScoreVectors(left.scoreVector, right.scoreVector));
      const unique = Array.from(new Map(explained.map((solution) => [solution.report.signature, solution])).values())
        .map(({ fromScratch, ...solution }, index) => ({
          ...solution,
          label: fromScratch ? `Вариант ${index + 1} · сборка с нуля` : `Вариант ${index + 1}`
        }));
      setHiddenOptimizationDuplicates(explained.length - unique.length);
      setOptimizationSolutions(unique);
      setOptimizationModalOpen(true);
      setOptimizeMessage(null);
    } catch (error) {
      if (error instanceof OptimizationCancelledError) {
        setOptimizeMessage("Оптимизация отменена.");
        window.setTimeout(() => setOptimizeMessage(null), 3000);
      } else {
        setOptimizeMessage(`Ошибка оптимизации: ${error instanceof Error ? error.message : String(error)}`);
        window.setTimeout(() => setOptimizeMessage(null), 6000);
      }
    } finally {
      optimizationAbortRef.current = null;
      setOptimizationLoading(false);
    }
  };

  const openLatestOptimization = async () => {
    const boardId = activeBoardId || boards[0]?.id || "";
    if (!boardId) return;
    setLatestOptimizationLoading(true);
    try {
      const fetched = await fetchLatestOptimization(boardId);
      const result = fetched ?? (latestOptimization?.boardId === boardId ? latestOptimization : null);
      if (!result) {
        setOptimizeMessage("Для этой доски ещё нет применённой оптимизации.");
        window.setTimeout(() => setOptimizeMessage(null), 5000);
        return;
      }
      setLatestOptimization(result);
      const currentLayout = getLayoutState();
      const resultLayout = {
        ...currentLayout,
        raids: [
          ...currentLayout.raids.filter((raid) => raid.tier !== boardId),
          ...result.boardRaids
        ]
      };
      const reportCatalogId = result.report.optimizationAfter?.itemLoot?.catalogId;
      const reportCatalogVersion = result.report.optimizationAfter?.itemLoot?.catalogVersion;
      const reportCatalog = reportCatalogId && reportCatalogVersion
        ? await fetchLootCatalogVersion(reportCatalogId, reportCatalogVersion) ?? lootCatalog
        : lootCatalog;
      const refreshedReport = refreshOptimizationReportDetails(
        result.report,
        resultLayout,
        boardId,
        reportCatalog
      );
      setOptimizationReadOnly(true);
      setOptimizationSnapshotOutdated(getBoardSignature(currentLayout, boardId, lootCatalog) !== result.report.signature);
      setHiddenOptimizationDuplicates(0);
      setOptimizationSolutions([{
        label: "Применённый результат",
        layout: resultLayout,
        deviation: result.deviation,
        scoreVector: result.scoreVector,
        report: refreshedReport
      }]);
      setOptimizationModalOpen(true);
    } finally {
      setLatestOptimizationLoading(false);
    }
  };

  const applyOptimization = async (solution: ExplainedOptimizationSolution) => {
    const boardId = activeBoardId || boards[0]?.id || "";
    if (!boardId || !isAdmin) return;
    const currentRaids = useRaidStore.getState().raids;
    const raidsActiveBoard = solution.layout.raids.filter((raid) => raid.tier === boardId);
    importLayout({
      ...solution.layout,
      raids: [...currentRaids.filter((raid) => raid.tier !== boardId), ...raidsActiveBoard]
    });
    const applied = await emitOperation({ type: "REPLACE_BOARD_RAIDS", boardId, raids: raidsActiveBoard });
    if (!applied) {
      setOptimizeMessage("Не удалось применить оптимизацию. Доска будет пересинхронизирована.");
      window.setTimeout(() => setOptimizeMessage(null), 6000);
      return;
    }
    const saved = await saveLatestOptimization({
      boardId,
      report: solution.report,
      scoreVector: solution.scoreVector,
      deviation: solution.deviation
    });
    if (saved) {
      setLatestOptimization(saved);
    } else {
      setOptimizeMessage("Состав применён, но отчёт последней оптимизации сохранить не удалось.");
      window.setTimeout(() => setOptimizeMessage(null), 6000);
    }
    setOptimizationModalOpen(false);
    setOptimizationSolutions(null);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex h-screen flex-col bg-background text-gray-100">
        <Toolbar
          onAddPlayer={handleOpenAddPlayer}
          onSave={handleSave}
          onRollback={handleRollback}
          onOpenImport={isAdmin ? () => setImportModalOpen(true) : undefined}
          onRefreshArmory={handleRefreshFromArmory}
          onOpenApiSettings={isAdmin ? () => setApiSettingsOpen(true) : undefined}
          onOpenApiLogs={isAdmin ? () => setApiLogsOpen(true) : undefined}
          onOpenUsers={isAdmin ? () => setUserManagementOpen(true) : undefined}
          onOpenMyRaids={() => setMyRaidsOpen(true)}
          armoryLoading={armoryRefreshLoading}
          rollbackLoading={rollbackLoading}
          todayDayName={todayDayName}
          todayDate={todayDateStr}
          todaySchedule={todaySlots}
          addPlayerLabel={isAdmin ? "Добавить игрока" : "Добавить персонажа"}
          activeGame={activeGame}
          onGameChange={setActiveGame}
        />

        <main className="relative flex w-full max-w-full flex-1 min-h-0 gap-0 overflow-hidden px-3 py-3">
          <div
            className={`flex shrink-0 flex-col overflow-hidden transition-[width] duration-200 ease-in-out max-md:absolute max-md:inset-y-3 max-md:left-3 max-md:z-30 max-md:shadow-2xl ${
              rosterCollapsed ? "w-0 min-w-0" : "w-[280px] max-md:w-[calc(100%-3rem)]"
            }`}
          >
            <Roster
              accounts={gameAccounts}
              players={gamePlayers}
              search={search}
              onSearchChange={setSearch}
              searchRef={searchRef}
              onNotesPlayer={handleOpenNotes}
              onDeletePlayer={handleDeletePlayer}
              onTierChange={handleTierChange}
              onUpdatePlayerProfile={handleUpdatePlayerProfile}
              onOpenGear={handleOpenGear}
              onEditPlayer={handleEditPlayer}
              onAssignPlayer={openAssignmentForPlayer}
              onEditStatus={handleOpenGear}
              activeBoardRaids={activeBoardRaids}
              onAddCharacter={handleAddCharacter}
              onAddAccountAsRole={isAdmin && !isPartyBoard ? handleAddAccountAsRole : undefined}
              onRefreshAccountFromArmory={isAdmin ? refreshArmoryAccount : undefined}
              refreshingAccountId={refreshingAccountId}
              onRefreshPlayerFromArmory={refreshArmoryPlayer}
              refreshingPlayerId={refreshingPlayerId}
              playerRefreshNextAllowedAt={playerRefreshNextAllowedAt}
              armoryRefreshNow={manualRefreshNow}
            />
          </div>
          <button
            type="button"
            onClick={() => setRosterCollapsed((c) => !c)}
            className={`z-40 flex shrink-0 items-center justify-center self-center rounded-r border border-neutral-700 bg-neutral-800 py-3 px-1.5 text-neutral-400 transition-colors hover:bg-neutral-700 hover:text-gray-200 max-md:absolute max-md:top-1/2 max-md:-translate-y-1/2 ${
              rosterCollapsed ? "max-md:left-0" : "max-md:right-3"
            }`}
            title={rosterCollapsed ? "Показать ростер" : "Скрыть ростер"}
            aria-label={rosterCollapsed ? "Показать ростер" : "Скрыть ростер"}
          >
            {rosterCollapsed ? "▶" : "◀"}
          </button>

          <section className="flex w-0 min-w-0 flex-1 flex-col rounded-lg bg-surface/80 border border-neutral-800 shadow-soft-lg">
            <div className="space-y-2 border-b border-neutral-800 px-3 py-2 text-xs text-gray-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {isForeverGame ? (
                <span className="rounded border border-orange-400/40 bg-orange-500/10 px-2 py-1 text-[11px] font-semibold text-orange-100">
                  WoW Forever · {activeBoard ? (isPartyBoard ? "группы на 5" : `рейд на ${activeBoard.raidSize ?? 40}`) : "нет досок"} · без оптимизатора
                </span>
              ) : !isPartyBoard ? <>
              <select
                value={activeBoard?.lootCatalogId || activeLootCatalog.id}
                onChange={(event) => handleSetBoardLootCatalog(event.target.value)}
                disabled={!isAdmin || lootCatalogLoading}
                aria-label="Сезон доски"
                title={`${lootCatalog.name} · ${lootCatalog.id}@${lootCatalog.version}`}
                className={`h-8 max-w-[190px] rounded-md border px-2 text-[12px] font-semibold outline-none disabled:cursor-default ${
                  lootCatalog.id === "midnight-s2"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-100"
                    : "border-neutral-600 bg-neutral-800 text-gray-200"
                }`}
              >
                {lootCatalogOptions.map((option) => (
                  <option key={`${option.catalogId}@${option.version}`} value={option.catalogId}>
                    {option.season} · {option.items}
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center gap-1.5">
                <span className="text-[11px] text-gray-400">Режим</span>
                <div
                  role="radiogroup"
                  aria-label="Профиль оптимизации доски"
                  className="flex h-8 shrink-0 overflow-hidden rounded-md border border-neutral-700 bg-neutral-900"
                >
                  {([
                    { mode: "normal-split", label: "Normal", activeClass: "bg-sky-500/20 text-sky-100" },
                    { mode: "heroic-split", label: "Heroic", activeClass: "bg-amber-500/20 text-amber-100" },
                    { mode: "mythic-progression", label: "Mythic", activeClass: "bg-fuchsia-500/20 text-fuchsia-100" }
                  ] as const).map((option) => {
                    const active = (activeBoard?.optimizationMode ?? "heroic-split") === option.mode;
                    return (
                      <button
                        key={option.mode}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={!isAdmin || optimizationLoading}
                        onClick={() => handleSetBoardOptimizationMode(option.mode)}
                        title={option.mode === "mythic-progression"
                          ? "Mythic: приоритет — состав, баффы и утилиты; гир вторичен"
                          : `${option.label}: приоритет — одеть первую волну`}
                        className={`min-w-[64px] border-r border-neutral-700 px-2 text-[12px] font-semibold transition-colors last:border-r-0 disabled:cursor-default ${
                          active
                            ? option.activeClass
                            : "text-gray-400 hover:bg-neutral-800 hover:text-gray-200"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-400" title="Цветом в рейдах выделяются персонажи активной волны экипировки">
                <span>Первая волна</span>
                <select
                  value={lootPriorityLimit}
                  onChange={(event) => handleSetBoardLootPriorityLimit(Number(event.target.value) as TierPriority)}
                  disabled={!isAdmin || optimizationLoading}
                  aria-label="Активные приоритеты экипировки"
                  className="h-8 rounded-md border border-neutral-700 bg-neutral-900 px-2 text-[12px] text-gray-200 outline-none hover:border-neutral-600 focus:border-amber-500/60 disabled:cursor-default disabled:opacity-70"
                >
                  {TIER_PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>{priority === 1 ? "P1" : `P1–P${priority}`}</option>
                  ))}
                </select>
              </label>
              <BoardSaveFilterMenu
                options={availableBoardSaveFilters}
                selected={activeBoardSaveFilters}
                savedPlayers={activeBoardSavedPlayers}
                seasonLabel={lootCatalog.season}
                canEdit={isAdmin}
                onChange={handleSetBoardSaveFilters}
              />
              <BoardLootTargetsMenu
                catalog={lootCatalog}
                itemIconUrls={lootItemIconUrls}
                itemWowIds={lootItemWowIds}
                bossIds={activeBoard?.lootTargetBossIds ?? []}
                itemIds={activeBoard?.lootTargetItemIds ?? []}
                canEdit={isAdmin}
                onChange={handleSetBoardLootTargets}
              />
              </> : (
                <span className="rounded border border-sky-500/35 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200">
                  5-player · 1 танк · 3 бойца · 1 лекарь
                </span>
              )}
              <span className="ml-auto whitespace-nowrap text-[11px] text-gray-400">
                {formatBoardGroupCount(activeBoardRaids.length, activeBoard?.kind || "raid")}
                {" · "}{activeBoardPlayerIds.size} {russianPlural(activeBoardPlayerIds.size, "назначение", "назначения", "назначений")}
                {!isPartyBoard && !isForeverGame && <>{" · "}<span className="text-sky-300">{activeBoardGearTargets} на гир</span></>}
              </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isForeverGame ? (
                <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-neutral-700 bg-neutral-800/80" role="group" aria-label="Ростер WoW Forever">
                  <button type="button" onClick={handleOpenAddPlayer} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Добавить персонажа WoW Forever по имени и фамилии">
                    <UserPlus size={14} className="text-orange-300" /> Персонаж Forever
                  </button>
                  {isAdmin && <button type="button" onClick={() => setForeverGuildImportOpen(true)} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Загрузить ростер гильдии WoW Forever из Армори">
                    <UsersRound size={14} className="text-orange-300" /> Импорт гильдии
                  </button>}
                  <button type="button" onClick={() => setScheduleModalOpen(true)} className="inline-flex h-8 items-center gap-1.5 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Расписание рейдов на неделю">
                    <CalendarDays size={14} className="text-gray-400" /> Расписание
                  </button>
                </div>
                ) : (
                <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-neutral-700 bg-neutral-800/80" role="group" aria-label="Справочники">
                  <button type="button" onClick={() => setRaidTacticsOpen(true)} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Краткие тактики героической Отравленной Бездны">
                    <MapIcon size={14} className="text-amber-300" /> Тактики S2
                  </button>
                  <button type="button" onClick={() => setTrinketBisReferenceOpen(true)} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="BiS-тринкеты всех классов и специализаций">
                    <BookOpen size={14} className="text-fuchsia-300" /> BiS-лист
                  </button>
                  {!isPartyBoard && <button type="button" onClick={() => setTrinketCandidatesOpen(true)} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Кандидаты на BiS-тринкеты по сплитам">
                    <Gem size={14} className="text-fuchsia-300" /> Тринки
                  </button>}
                  {!isPartyBoard && <button type="button" onClick={() => setImportantLootOpen(true)} className="inline-flex h-8 items-center gap-1.5 border-r border-neutral-700 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Получатели выбранного важного лута по рейдам">
                    <PackageSearch size={14} className="text-cyan-300" /> Получатели
                  </button>}
                  <button type="button" onClick={() => setScheduleModalOpen(true)} className="inline-flex h-8 items-center gap-1.5 px-3 text-[12px] text-gray-200 hover:bg-neutral-700" title="Расписание рейдов на неделю">
                    <CalendarDays size={14} className="text-gray-400" /> Расписание
                  </button>
                </div>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                {optimizeMessage && <span className="text-[12px] text-amber-200" role="status">{optimizeMessage}</span>}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={!undoLabel}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-800 px-3 text-[12px] text-gray-200 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40"
                    title={undoLabel ? `Отменить: ${undoLabel} (Ctrl+Z / ⌘Z)` : "Нечего отменять"}
                    aria-label={undoLabel ? `Отменить: ${undoLabel}` : "Нечего отменять"}
                  >
                    <Undo2 size={14} /> Отменить
                  </button>
                )}
                {!isPartyBoard && !isForeverGame && <>
                {isAdmin ? (
                  <>
                    {latestOptimization && (
                      <button type="button" onClick={() => void openLatestOptimization()} className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-neutral-700 bg-neutral-800 text-gray-400 hover:bg-neutral-700 hover:text-gray-100" title="Последняя опубликованная оптимизация" aria-label="Последняя опубликованная оптимизация">
                        <History size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={optimizationLoading || activeBoardLocked || activeBoardRaids.length < 2}
                      onClick={() => void handleOptimize()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/15 px-3 text-[12px] font-semibold text-amber-100 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                      title={activeBoardLocked ? "Сначала снимите лок с доски" : "Подобрать сбалансированные перестановки только для текущей доски"}
                    >
                      <WandSparkles size={14} /> {optimizationLoading ? "Оптимизация..." : "Оптимизировать доску"}
                    </button>
                    {!optimizationLoading && (
                      <button
                        type="button"
                        disabled={activeBoardLocked || activeBoardRaids.length < 2}
                        onClick={() => void handleOptimize("scratch")}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-500/45 bg-emerald-500/15 px-3 text-[12px] font-semibold text-emerald-100 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        title={activeBoardMode === "mythic-progression"
                          ? "Пересобрать рейды целиком: в мифике приоритет — состав, баффы и утилиты, лут вторичен"
                          : "Пересобрать рейды целиком: кто из аккаунта в какой рейд идёт и в какой роли, чтобы одеть первую волну"}
                      >
                        <Shuffle size={14} /> Собрать с нуля
                      </button>
                    )}
                    {optimizationLoading && (
                      <button
                        type="button"
                        onClick={() => optimizationAbortRef.current?.abort()}
                        className="h-8 rounded-md border border-neutral-700 bg-neutral-800 px-3 text-[12px] text-gray-200 hover:bg-neutral-700"
                        title="Остановить подбор вариантов"
                      >
                        Отмена
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={latestOptimizationLoading || activeBoardRaids.length === 0}
                    onClick={() => void openLatestOptimization()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-3 text-[12px] text-sky-200 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                    title={latestOptimization ? "Показать последнюю применённую оптимизацию" : "Проверить последний результат оптимизации"}
                  >
                    <History size={14} /> {latestOptimizationLoading ? "Загрузка..." : "Последняя оптимизация"}
                    {latestOptimization && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-label="Результат доступен" />}
                  </button>
                )}
                </>}
                </div>
              </div>
            </div>

            <RaidBoard
              boards={gameBoards}
              game={activeGame}
              raids={raids}
              players={gamePlayers}
              playersById={playersById}
              accounts={gameAccounts}
              activeTab={activeBoardId || undefined}
              onTabChange={setActiveBoardId}
              addRaid={handleAddRaid}
              addBoard={handleAddBoard}
              renameBoard={handleRenameBoard}
              deleteBoard={handleDeleteBoard}
              onSetBoardLocked={isAdmin ? handleSetBoardLocked : undefined}
              onSetBoardAlignByAccount={handleSetBoardAlignByAccount}
              onCompressBoardRaids={handleCompressBoardRaids}
              copyRaidToBoard={handleCopyRaidToBoard}
              onRenameRaid={handleRenameRaid}
              onReorderRaid={handleReorderRaid}
              onDeleteRaid={handleDeleteRaid}
              onNotesPlayer={handleOpenNotes}
              onDeletePlayer={handleDeletePlayer}
              onOpenGear={handleOpenGear}
              onRemoveFromRaid={handleRemoveFromRaid}
              onAssignPlayer={openAssignmentForPlayer}
              getCanMovePlayer={canEditPlayer}
              onEditStatus={handleOpenGear}
              onAssignAccount={openAssignmentForAccount}
              onTierChange={handleTierChange}
              getCanChangeTier={(player) => {
                const acc = accounts.find((a) => a.id === player.accountId);
                return acc ? canEditAccount(acc.id, acc.nickname || "") : false;
              }}
              cardDensity={cardDensity}
              onCardDensityChange={setCardDensity}
              onPublishRaidToDiscord={publishRaidToDiscord}
            />
          </section>
        </main>

        <DragOverlay dropAnimation={null} modifiers={[snapCenterToCursor]}>
          {activePlayer ? <PlayerCardOverlay player={playersById.get(activePlayer.id) ?? activePlayer} density={cardDensity} /> : null}
        </DragOverlay>

        {syncNotice && (
          <div
            className="fixed bottom-4 left-1/2 z-[70] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-md border border-red-500/60 bg-red-950 px-4 py-2 text-sm text-red-100 shadow-xl"
            role="status"
            aria-live="polite"
          >
            {syncNotice}
          </div>
        )}

        <RaidTacticsPage open={raidTacticsOpen} onClose={() => setRaidTacticsOpen(false)} />

        <PlayerModal
          open={playerModalOpen}
          initialPlayer={editingPlayer}
          accountId={addToAccountId}
          initialServer={addToAccountId ? (players.find((p) => p.accountId === addToAccountId)?.realm ?? "") : ""}
          initialNickname={!isAdmin ? (currentUsername ?? "") : ""}
          nicknameReadOnly={!isAdmin}
          onboarding={!isAdmin && !rosterAccountId && !addToAccountId && !editingPlayer}
          onClose={() => {
            setPlayerModalOpen(false);
            setAddToAccountId(null);
          }}
          onSave={handleSavePlayer}
        />

        <NotesModal
          open={notesModalOpen}
          player={notesPlayer}
          onClose={() => setNotesModalOpen(false)}
          onSave={handleSaveNotes}
          readOnly={!canEditPlayer(notesPlayer)}
        />

        <ImportPlayersModal
          open={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          onImport={handleImportPlayers}
        />

        <ApiSettingsModal
          open={apiSettingsOpen}
          onClose={() => setApiSettingsOpen(false)}
        />

        <ApiLogsModal
          open={apiLogsOpen}
          onClose={() => setApiLogsOpen(false)}
        />

        <UserManagementModal
          open={userManagementOpen}
          accounts={accounts.map((account) => ({ id: account.id, nickname: account.nickname }))}
          onClose={() => setUserManagementOpen(false)}
        />

        <ScheduleModal
          open={scheduleModalOpen}
          onClose={() => {
            setScheduleModalOpen(false);
            fetchSchedule().then(setSchedule);
          }}
          readOnly={!isAdmin}
          boards={boards}
          raids={raids}
        />

        <TrinketCandidatesModal
          open={trinketCandidatesOpen}
          catalog={lootCatalog}
          raids={activeBoardRaids}
          players={seasonPlayers}
          saveFilters={activeBoardSaveFilters}
          targetBossIds={activeBoard?.lootTargetBossIds ?? []}
          targetItemIds={activeBoard?.lootTargetItemIds ?? []}
          itemIconUrls={lootItemIconUrls}
          mode={activeBoard?.optimizationMode ?? "heroic-split"}
          canEditPlayer={(playerId) => canEditPlayer(playersById.get(playerId))}
          onSetObtainedDifficulty={handleSetLootObtainedDifficulty}
          onClose={() => setTrinketCandidatesOpen(false)}
        />

        <TrinketBisReferenceModal
          open={trinketBisReferenceOpen}
          catalog={lootCatalog}
          itemIconUrls={lootItemIconUrls}
          onClose={() => setTrinketBisReferenceOpen(false)}
        />

        <ImportantLootRecipientsModal
          open={importantLootOpen}
          catalog={lootCatalog}
          raids={activeBoardRaids}
          players={seasonPlayers}
          saveFilters={activeBoardSaveFilters}
          targetBossIds={activeBoard?.lootTargetBossIds ?? []}
          targetItemIds={activeBoard?.lootTargetItemIds ?? []}
          itemIconUrls={lootItemIconUrls}
          mode={activeBoard?.optimizationMode ?? "heroic-split"}
          lootPriorityLimit={lootPriorityLimit}
          onClose={() => setImportantLootOpen(false)}
        />

        <OptimizationModal
          open={optimizationModalOpen}
          boardName={optimizationReadOnly && latestOptimization ? latestOptimization.boardName : (boards.find((board) => board.id === activeBoardId)?.name ?? "Текущая доска")}
          solutions={optimizationSolutions ?? []}
          hiddenDuplicateCount={hiddenOptimizationDuplicates}
          readOnly={optimizationReadOnly}
          appliedAt={optimizationReadOnly ? latestOptimization?.appliedAt : null}
          appliedBy={optimizationReadOnly ? latestOptimization?.appliedBy : null}
          snapshotOutdated={optimizationReadOnly && optimizationSnapshotOutdated}
          onClose={() => {
            setOptimizationModalOpen(false);
            setOptimizationSolutions(null);
            setOptimizationReadOnly(false);
          }}
          onApply={!optimizationReadOnly && isAdmin ? (solution) => void applyOptimization(solution) : undefined}
        />

        <AssignPlayerModal
          open={!!assignmentRequest}
          accountName={accounts.find((account) => account.id === assignmentRequest?.accountId)?.nickname ?? "Без имени"}
          accountPlayers={seasonPlayers.filter((player) => player.accountId === assignmentRequest?.accountId && gameOfPlayer(player) === activeGame)}
          raids={activeBoardRaids}
          boardKind={activeBoard?.kind ?? "raid"}
          initialPlayerId={assignmentRequest?.initialPlayerId}
          initialRaidId={assignmentRequest?.initialRaidId}
          onClose={() => setAssignmentRequest(null)}
          onAssign={handleAssignPlayer}
        />

        <ForeverCharacterModal
          open={foreverModal != null}
          initialPlayer={foreverModal?.player ?? null}
          accountId={foreverModal?.accountId ?? null}
          accounts={accounts}
          isAdmin={isAdmin}
          ownNickname={currentUsername ?? ""}
          onClose={() => setForeverModal(null)}
          onSave={(payload) => void handleSaveForeverCharacter(payload)}
        />

        <ForeverGuildImportModal
          open={foreverGuildImportOpen}
          accounts={accounts}
          players={players}
          onClose={() => setForeverGuildImportOpen(false)}
          onImport={(rows) => void handleImportForeverGuild(rows)}
        />

        <MyRaidsModal
          open={myRaidsOpen}
          onClose={() => setMyRaidsOpen(false)}
          accounts={accounts}
          players={seasonPlayers}
          raids={raids}
          boards={boards}
          schedule={schedule}
          scheduleDayIndex={scheduleDayIndex}
          ownAccountId={rosterAccountId ?? null}
          canPickAccount={isAdmin}
        />
        <ConfirmActionModal
          open={!!pendingDelete}
          title={pendingDelete?.title ?? "Подтвердите действие"}
          description={pendingDelete?.description ?? ""}
          confirmLabel={pendingDelete?.confirmLabel ?? "Удалить"}
          onClose={() => setPendingDelete(null)}
          onConfirm={confirmPendingDelete}
        />

        <CharacterGearModal
          open={!!gearModalPlayer}
          player={gearModalPlayer ? (playersById.get(gearModalPlayer.id) ?? gearModalPlayer) : null}
          realm={gearModalPlayer
            ? isForeverPlayer(gearModalPlayer)
              ? (gearModalPlayer.surname?.trim() ? `WoW Forever · ${gearModalPlayer.surname.trim()}` : null)
              : ((playersById.get(gearModalPlayer.id)?.realm ?? gearModalPlayer.realm)?.trim() || null)
            : null}
          gear={gearModalPlayer ? ((playersById.get(gearModalPlayer.id) ?? gearModalPlayer).cachedGear ?? getCachedGear(gearModalPlayer.id)) : null}
          accountName={accounts.find((account) => account.id === gearModalPlayer?.accountId)?.nickname}
          seasonName={lootCatalog.season}
          canEdit={canEditPlayer(gearModalPlayer ? (playersById.get(gearModalPlayer.id) ?? gearModalPlayer) : null)}
          onSaveProfile={handleSavePlayerProfile}
          onEditCharacter={(player) => {
            setGearModalPlayer(null);
            handleEditPlayer(player);
          }}
          onEditNotes={(player) => {
            setGearModalPlayer(null);
            handleOpenNotes(player);
          }}
          onRefreshArmory={refreshArmoryPlayer}
          armoryRefreshLoading={refreshingPlayerId === gearModalPlayer?.id}
          armoryRefreshNextAllowedAt={gearModalPlayer ? playerRefreshNextAllowedAt[gearModalPlayer.id] : undefined}
          armoryRefreshNow={manualRefreshNow}
          onClose={() => setGearModalPlayer(null)}
        />
      </div>
    </DndContext>
  );
}
