import { useMemo, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Columns3, Grid3X3, ListCollapse, LockKeyhole, PanelTopOpen, Plus, Rows3, Swords, Trash2, UnlockKeyhole, UsersRound, X } from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { Account, Player, Raid, RaidBoardTab, orderedRaidsForBoard, type BoardKind, type ForeverRaidSize, type GameId } from "../store/useRaidStore";
import type { WowClass } from "../utils/classColors";
import { RaidColumn, type RowAccountIdsByRole } from "./RaidColumn";
import { RaidMatrix } from "./RaidMatrix";
import type { PlayerCardDensity } from "./PlayerCard";

type BoardViewMode = "columns" | "matrix" | "detail";

interface RaidBoardProps {
  boards: RaidBoardTab[];
  raids: Raid[];
  players: Player[];
  playersById: Map<string, Player>;
  accounts: Account[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  addRaid: (boardId: string) => void;
  addBoard: (name: string, kind: BoardKind, options?: { raidSize?: ForeverRaidSize }) => void;
  /** Game of the boards shown here; new boards are created in it. */
  game?: GameId;
  renameBoard: (id: string, name: string) => void;
  deleteBoard: (id: string) => void;
  onSetBoardLocked?: (boardId: string, locked: boolean) => void;
  onSetBoardAlignByAccount?: (boardId: string, enabled: boolean) => void;
  onCompressBoardRaids?: (boardId: string) => void;
  copyRaidToBoard: (raidId: string, targetBoardId: string) => void;
  onRenameRaid: (id: string, name: string) => void;
  onReorderRaid: (boardId: string, raidId: string, targetRaidId: string | null) => void;
  onDeleteRaid: (id: string) => void;
  onNotesPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onOpenGear?: (player: Player) => void;
  onRemoveFromRaid?: (player: Player, raidId: string) => void;
  onAssignPlayer?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  onAssignAccount?: (accountId: string, raidId: string, initialPlayerId?: string) => void;
  onTierChange?: (playerId: string, tierToken: import("../utils/classColors").TierToken | null) => void;
  getCanChangeTier?: (player: Player) => boolean;
  getCanMovePlayer: (player: Player) => boolean;
  cardDensity: PlayerCardDensity;
  onCardDensityChange: (density: PlayerCardDensity) => void;
  onPublishRaidToDiscord?: (boardId: string, raidId: string) => Promise<{ ok: true; sentAt: number } | { ok: false; error: string }>;
}

export function RaidBoard({
  boards,
  raids,
  players,
  playersById,
  accounts,
  activeTab: controlledActiveTab,
  onTabChange,
  addRaid,
  addBoard,
  renameBoard,
  deleteBoard,
  onSetBoardLocked,
  onSetBoardAlignByAccount,
  onCompressBoardRaids,
  copyRaidToBoard,
  onRenameRaid,
  onReorderRaid,
  onDeleteRaid,
  onNotesPlayer,
  onDeletePlayer,
  onOpenGear,
  onRemoveFromRaid,
  onAssignPlayer,
  onEditStatus,
  onAssignAccount,
  onTierChange,
  getCanChangeTier,
  getCanMovePlayer,
  cardDensity,
  onCardDensityChange,
  onPublishRaidToDiscord,
  game = "retail"
}: RaidBoardProps) {
  const isForever = game === "forever";
  const rosterClasses = useMemo(() => players.map((p) => p.class) as WowClass[], [players]);
  const [internalTab, setInternalTab] = useState<string>(boards[0]?.id ?? "");
  const activeTab = controlledActiveTab ?? internalTab;
  const setActiveTab = onTabChange ?? setInternalTab;
  const [editingTabId, setEditingTabId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [addBoardOpen, setAddBoardOpen] = useState(false);
  const [newBoardName, setNewBoardName] = useState("");
  const [newBoardKind, setNewBoardKind] = useState<BoardKind>("raid");
  const [newBoardRaidSize, setNewBoardRaidSize] = useState<ForeverRaidSize>(40);
  const [viewMode, setViewMode] = useState<BoardViewMode>(() => {
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("wow-board-view") : null;
    return stored === "matrix" || stored === "detail" ? stored : "columns";
  });
  const [selectedRaidId, setSelectedRaidId] = useState<string>("");
  const isAdmin = useAuthStore((s) => s.role === "admin");

  useEffect(() => {
    if (boards.length === 0) {
      if (!onTabChange) setInternalTab("");
    } else if (!boards.some((b) => b.id === activeTab)) {
      if (onTabChange) onTabChange(boards[0].id);
      else setInternalTab(boards[0].id);
    }
  }, [boards, activeTab, onTabChange]);

  const activeBoard = boards.find((b) => b.id === activeTab);
  const tierRaids = useMemo(() => orderedRaidsForBoard(raids, activeBoard), [raids, activeBoard]);
  const activeBoardKind = activeBoard?.kind ?? "raid";
  const isPartyBoard = activeBoardKind === "party";
  const otherBoards = boards.filter((b) => b.id !== activeTab && !b.locked && b.kind === activeBoardKind);
  const alignByAccount = activeBoard?.alignByAccount !== false;
  const boardLocked = activeBoard?.locked === true;

  useEffect(() => {
    if (!selectedRaidId || !tierRaids.some((raid) => raid.id === selectedRaidId)) {
      setSelectedRaidId(tierRaids[0]?.id ?? "");
    }
  }, [selectedRaidId, tierRaids]);

  useEffect(() => {
    window.localStorage.setItem("wow-board-view", viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (isPartyBoard && viewMode === "matrix") setViewMode("columns");
  }, [isPartyBoard, viewMode]);

  /** Строки по аккаунтам: только те, у кого есть персонаж в этом рейде (в этой роли). Пустые слоты только в линии аккаунта; если аккаунта нет ни в одном рейде — строка не показывается. */
  const rowAccountIdsByRole: RowAccountIdsByRole = useMemo(() => {
    const byRole: RowAccountIdsByRole = { tanks: [], healers: [], damagers: [] };
    const seen = { tanks: new Set<string>(), healers: new Set<string>(), damagers: new Set<string>() };
    for (const raid of tierRaids) {
      for (const key of ["tanks", "healers", "damagers"] as const) {
        const list = raid[key];
        for (const id of list) {
          if (id === "") continue;
          const accId = playersById.get(id)?.accountId;
          if (accId && !seen[key].has(accId)) {
            seen[key].add(accId);
            byRole[key].push(accId);
          }
        }
      }
    }
    return byRole;
  }, [tierRaids, playersById]);

  /** Персонаж в нескольких рейдах — подсвечиваем красным тот, что в рейде с максимальным индексом («добавлен последним»). */
  const duplicateHighlightByRaidId = useMemo(() => {
    const playerIdToRaidIndices = new Map<string, number[]>();
    for (let i = 0; i < tierRaids.length; i++) {
      const raid = tierRaids[i];
      for (const key of ["tanks", "healers", "damagers"] as const) {
        for (const pid of raid[key]) {
          if (!playerIdToRaidIndices.has(pid)) playerIdToRaidIndices.set(pid, []);
          const arr = playerIdToRaidIndices.get(pid)!;
          if (!arr.includes(i)) arr.push(i);
        }
      }
    }
    const byRaidId = new Map<string, Set<string>>();
    for (const raid of tierRaids) byRaidId.set(raid.id, new Set());
    for (const [playerId, indices] of playerIdToRaidIndices) {
      if (indices.length > 1) {
        const maxIndex = Math.max(...indices);
        const raidId = tierRaids[maxIndex].id;
        byRaidId.get(raidId)!.add(playerId);
      }
    }
    return byRaidId;
  }, [tierRaids]);

  const moveRaid = (raidId: string, direction: -1 | 1) => {
    const index = tierRaids.findIndex((raid) => raid.id === raidId);
    if (index < 0) return;
    const targetRaidId = direction < 0
      ? tierRaids[index - 1]?.id
      : tierRaids[index + 2]?.id ?? null;
    if (direction < 0 && !targetRaidId) return;
    if (direction > 0 && index >= tierRaids.length - 1) return;
    onReorderRaid(activeTab, raidId, targetRaidId);
  };

  const renderRaid = (raid: Raid, layoutMode: "column" | "detail" = "column") => {
    const raidIndex = tierRaids.findIndex((item) => item.id === raid.id);
    return (
    <RaidColumn
      key={raid.id}
      raid={raid}
      boardKind={activeBoardKind}
      boardGame={game}
      raidSize={activeBoard?.raidSize}
      playersById={playersById}
      accounts={accounts}
      rowAccountIdsByRole={alignByAccount ? rowAccountIdsByRole : null}
      duplicateHighlightPlayerIds={duplicateHighlightByRaidId.get(raid.id)}
      canRenameRaid={isAdmin}
      canDeleteRaid={isAdmin && !boardLocked}
      getCanMovePlayer={(player) => !boardLocked && getCanMovePlayer(player)}
      otherBoards={otherBoards}
      onCopyToBoard={!isAdmin || boardLocked ? undefined : copyRaidToBoard}
      onPublishDiscord={isAdmin && onPublishRaidToDiscord ? () => onPublishRaidToDiscord(activeTab, raid.id) : undefined}
      rosterClasses={rosterClasses}
      onOpenGear={onOpenGear}
      onRename={(name) => onRenameRaid(raid.id, name)}
      onMovePrevious={isAdmin && !boardLocked && raidIndex > 0 ? () => moveRaid(raid.id, -1) : undefined}
      onMoveNext={isAdmin && !boardLocked && raidIndex >= 0 && raidIndex < tierRaids.length - 1 ? () => moveRaid(raid.id, 1) : undefined}
      showMoveControls={isAdmin && !boardLocked && tierRaids.length > 1}
      onDelete={() => onDeleteRaid(raid.id)}
      onNotesPlayer={onNotesPlayer}
      onDeletePlayer={onDeletePlayer}
      onRemoveFromRaid={boardLocked ? undefined : onRemoveFromRaid}
      onAssignPlayer={boardLocked ? undefined : onAssignPlayer}
      onEditStatus={onEditStatus}
      onTierChange={onTierChange}
      getCanChangeTier={getCanChangeTier}
      layoutMode={layoutMode}
      density={cardDensity}
      priorityHighlightLimit={activeBoard?.lootPriorityLimit ?? 1}
      saveFilters={activeBoard?.saveFilters ?? []}
      optimizationMode={activeBoard?.optimizationMode ?? "heroic-split"}
    />
    );
  };

  return (
    <>
    <div className="flex h-full flex-1 flex-col min-h-0">
      <div className="flex flex-wrap items-center gap-1 border-b border-neutral-800 shrink-0">
        {boards.map((tab) => (
          <div key={tab.id} className="flex items-center gap-0.5">
            {editingTabId === tab.id && isAdmin ? (
              <input
                className="min-w-[80px] max-w-[280px] w-full rounded bg-neutral-800 px-2 py-1.5 text-xs font-semibold uppercase text-gray-100 outline-none focus:ring-1 focus:ring-accent border border-neutral-600"
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                onBlur={() => {
                  renameBoard(tab.id, editingName.trim() || "Board");
                  setEditingTabId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    renameBoard(tab.id, editingName.trim() || "Board");
                    setEditingTabId(null);
                  }
                }}
                autoFocus
                spellCheck={false}
              />
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab(tab.id)}
                onDoubleClick={() => {
                  if (isAdmin) {
                    setEditingTabId(tab.id);
                    setEditingName(tab.name);
                  }
                }}
                className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                  activeTab === tab.id
                    ? tab.locked
                      ? "bg-surface text-amber-100/95 border-b-2 border-amber-500/90"
                      : "bg-surface text-white border-b-2 border-accent"
                    : tab.locked
                      ? "text-amber-200/80 hover:text-amber-100 hover:bg-neutral-800/50"
                      : "text-gray-400 hover:text-gray-200 hover:bg-neutral-800/50"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  {tab.kind === "party" && <UsersRound size={12} className="text-sky-300" />}
                  {tab.name}
                  {tab.game === "forever" && tab.kind === "raid" && (
                    <span className="rounded border border-orange-400/40 bg-orange-500/10 px-1 text-[9px] font-bold text-orange-200">{tab.raidSize ?? 40}</span>
                  )}
                </span>
              </button>
            )}
            {isAdmin && onSetBoardLocked && (
              <button
                type="button"
                onClick={() => onSetBoardLocked(tab.id, !tab.locked)}
                className={`inline-flex items-center justify-center rounded border p-1.5 text-[10px] font-semibold ${
                  tab.locked
                    ? "border-amber-600/60 text-amber-200 bg-amber-950/40 hover:bg-amber-900/50"
                    : "border-neutral-600 text-gray-400 hover:bg-neutral-700 hover:text-gray-200"
                }`}
                title={tab.locked ? "Разблокировать доску (можно менять состав)" : `Заблокировать состав ${tab.kind === "party" ? "групп" : "рейдов"} на этой доске`}
              >
                {tab.locked ? <UnlockKeyhole size={13} /> : <LockKeyhole size={13} />}
                <span className="sr-only">{tab.locked ? "Разблокировать доску" : "Заблокировать доску"}</span>
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => deleteBoard(tab.id)}
                disabled={boards.find((b) => b.id === tab.id)?.locked === true}
                className="p-1 rounded text-gray-500 hover:bg-neutral-700 hover:text-red-300 disabled:opacity-40 disabled:pointer-events-none"
                title={boards.find((b) => b.id === tab.id)?.locked ? "Сначала снимите лок с доски" : "Удалить доску"}
              >
                <Trash2 size={13} />
                <span className="sr-only">Удалить доску {tab.name}</span>
              </button>
            )}
          </div>
        ))}
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setNewBoardName("");
              setNewBoardKind("raid");
              setNewBoardRaidSize(40);
              setAddBoardOpen(true);
            }}
            className="px-3 py-2 text-xs font-medium text-gray-400 hover:text-gray-200 hover:bg-neutral-800/50 rounded border border-dashed border-neutral-600"
          >
            <span className="inline-flex items-center gap-1"><Plus size={13} /> Доска</span>
          </button>
        )}
        <div className="ml-auto flex items-center gap-2 py-1 pr-1">
          <div className="inline-flex rounded-md border border-neutral-700 bg-neutral-900 p-0.5" aria-label="Режим отображения">
            {([
              { value: "columns", label: "Колонки", icon: Columns3 },
              ...(!isPartyBoard ? [{ value: "matrix" as const, label: "Матрица", icon: Grid3X3 }] : []),
              { value: "detail", label: isPartyBoard ? "Одна группа" : "Один рейд", icon: PanelTopOpen }
            ] as const).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setViewMode(value)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 text-[11px] ${viewMode === value ? "bg-neutral-700 text-white" : "text-gray-500 hover:text-gray-200"}`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-md border border-neutral-700 bg-neutral-900 p-0.5" aria-label="Размер плашек">
            {([
              { value: "full", label: "Полные", icon: Rows3 },
              { value: "compact", label: "Краткие", icon: ListCollapse }
            ] as const).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => onCardDensityChange(value)}
                className={`inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-[11px] ${cardDensity === value ? "bg-neutral-700 text-white" : "text-gray-500 hover:text-gray-200"}`}
                title={`${label} плашки персонажей`}
                aria-pressed={cardDensity === value}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>
          {viewMode === "detail" && tierRaids.length > 0 && (
            <select
              value={selectedRaidId}
              onChange={(event) => setSelectedRaidId(event.target.value)}
              className="rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-[11px] text-gray-200 outline-none focus:border-sky-500"
            >
              {tierRaids.map((raid) => <option key={raid.id} value={raid.id}>{raid.name}</option>)}
            </select>
          )}
          {isAdmin && !isPartyBoard && activeTab && onSetBoardAlignByAccount && viewMode === "columns" && (
            <button
              type="button"
              disabled={boardLocked && alignByAccount}
              onClick={() => {
                if (alignByAccount) onCompressBoardRaids?.(activeTab);
                else onSetBoardAlignByAccount(activeTab, true);
              }}
              className="rounded border border-neutral-600 bg-neutral-800 px-2.5 py-1.5 text-[11px] font-medium text-gray-300 hover:bg-neutral-700 hover:text-gray-100 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {alignByAccount ? "Сжать" : "Выровнять"}
            </button>
          )}
        </div>
      </div>

      {boards.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-sm text-gray-500">
          {isForever ? "В WoW Forever пока нет досок." : "Нет досок."} {isAdmin ? "Создайте первую доску." : ""}
        </div>
      ) : viewMode === "matrix" && !isPartyBoard ? (
        <div className="flex min-h-0 flex-1 flex-col px-2 py-2">
          <RaidMatrix
            accounts={accounts}
            players={players}
            raids={tierRaids}
            locked={boardLocked}
            getCanMovePlayer={getCanMovePlayer}
            saveFilters={activeBoard?.saveFilters ?? []}
            density={cardDensity}
            priorityHighlightLimit={activeBoard?.lootPriorityLimit ?? 1}
            onMovePrevious={isAdmin ? (raidId) => moveRaid(raidId, -1) : undefined}
            onMoveNext={isAdmin ? (raidId) => moveRaid(raidId, 1) : undefined}
            onAssign={(accountId, raidId, initialPlayerId) => onAssignAccount?.(accountId, raidId, initialPlayerId)}
            onOpenGear={onOpenGear}
          />
        </div>
      ) : viewMode === "detail" ? (
        <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto px-2 py-2 scrollbar-thin">
          {tierRaids.find((raid) => raid.id === selectedRaidId)
            ? renderRaid(tierRaids.find((raid) => raid.id === selectedRaidId)!, "detail")
            : <div className="flex flex-1 items-center justify-center text-sm text-gray-500">На доске нет {isPartyBoard ? "групп" : "рейдов"}.</div>}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto px-2 py-2 scrollbar-thin">
          {tierRaids.map((raid) => renderRaid(raid))}
          {isAdmin && !boardLocked && (
            <div className="flex shrink-0 items-start pt-1">
              <button
                type="button"
                onClick={() => addRaid(activeTab)}
                className="inline-flex items-center gap-1.5 rounded-lg border-2 border-dashed border-neutral-600 px-4 py-3 text-xs font-medium text-gray-400 transition-colors hover:border-sky-500/50 hover:text-gray-200"
              >
                <Plus size={14} /> {isPartyBoard ? "Добавить группу" : "Добавить рейд"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
    {addBoardOpen && typeof document !== "undefined" && createPortal(
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4" onClick={() => setAddBoardOpen(false)}>
        <div
          className="w-full max-w-[520px] rounded-lg border border-neutral-700 bg-neutral-950 shadow-2xl"
          role="dialog"
          aria-modal="true"
          aria-label="Добавить доску"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-gray-100">{isForever ? "Новая доска WoW Forever" : "Новая доска"}</h2>
              <p className="mt-0.5 text-[11px] text-gray-500">Тип доски после создания не меняется.{isForever ? " Оптимизатор и лут на досках Forever не используются." : ""}</p>
            </div>
            <button type="button" onClick={() => setAddBoardOpen(false)} className="ui-modal-close">
              <X size={17} /><span className="sr-only">Закрыть</span>
            </button>
          </div>
          <div className="space-y-4 p-4">
            <label className="block text-xs text-gray-300">
              Название
              <input
                value={newBoardName}
                onChange={(event) => setNewBoardName(event.target.value)}
                placeholder={newBoardKind === "party" ? (isForever ? "Например, Подземелья" : "Например, Ключи") : isForever ? "Например, Molten Core" : "Например, Heroic splits"}
                className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-900 px-3 py-2.5 text-sm text-gray-100 outline-none placeholder:text-gray-600 focus:border-sky-500"
                autoFocus
              />
            </label>
            <div className={`grid gap-2 ${isForever ? "grid-cols-3" : "grid-cols-2"}`} role="radiogroup" aria-label="Тип доски">
              {(isForever
                ? [
                    { key: "raid-40", kind: "raid", raidSize: 40, title: "Рейд на 40", detail: "Molten Core, Blackwing Lair", icon: Swords },
                    { key: "raid-20", kind: "raid", raidSize: 20, title: "Рейд на 20", detail: "Zul'Gurub, AQ20", icon: Swords },
                    { key: "party", kind: "party", raidSize: null, title: "Группы на 5", detail: "Подземелья", icon: UsersRound }
                  ] as const
                : [
                    { key: "raid", kind: "raid", raidSize: null, title: "Сплит-доска", detail: "Рейды, лут, сейвы и оптимизация", icon: Swords },
                    { key: "party", kind: "party", raidSize: null, title: "5-player", detail: "1 танк · 3 бойца · 1 лекарь", icon: UsersRound }
                  ] as const
              ).map(({ key, kind, raidSize, title, detail, icon: Icon }) => {
                const selected = newBoardKind === kind && (raidSize == null || newBoardRaidSize === raidSize);
                return (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setNewBoardKind(kind);
                      if (raidSize != null) setNewBoardRaidSize(raidSize);
                    }}
                    className={`flex min-h-[86px] items-start gap-3 rounded-md border p-3 text-left transition-colors ${selected ? "border-sky-400/70 bg-sky-500/10" : "border-neutral-700 bg-neutral-900 hover:border-neutral-600"}`}
                  >
                    <Icon size={18} className={selected ? "mt-0.5 text-sky-300" : "mt-0.5 text-gray-500"} />
                    <span className="min-w-0">
                      <strong className="block text-xs text-gray-100">{title}</strong>
                      <span className="mt-1 block text-[11px] leading-4 text-gray-500">{detail}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-neutral-800 px-4 py-3">
            <button type="button" onClick={() => setAddBoardOpen(false)} className="rounded-md border border-neutral-700 px-3 py-2 text-xs text-gray-300 hover:bg-neutral-800">Отмена</button>
            <button
              type="button"
              onClick={() => {
                const fallbackName = newBoardKind === "party"
                  ? (isForever ? "ПОДЗЕМЕЛЬЯ" : "5-PLAYER GROUPS")
                  : isForever ? `РЕЙД ${newBoardRaidSize}` : "Новая доска";
                addBoard(newBoardName.trim() || fallbackName, newBoardKind, isForever && newBoardKind === "raid" ? { raidSize: newBoardRaidSize } : undefined);
                setAddBoardOpen(false);
              }}
              className="rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500"
            >
              Создать
            </button>
          </div>
        </div>
      </div>,
      document.body
    )}
    </>
  );
}
