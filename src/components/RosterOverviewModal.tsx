import { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Crown, Search, X } from "lucide-react";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { SortablePlayerCard } from "./SortablePlayerCard";
import type { Account, Player, Raid } from "../store/useRaidStore";
import { TIER_PRIORITIES, type TierPriority, type TierToken, type WowClass } from "../utils/classColors";
import { getLootPriorityForPlayer } from "../utils/splitOptimizer";
import { getTierFamilyCode } from "../utils/playerLoot";
import type { TierFamilyCode } from "../utils/classColors";
import { useModalEscape } from "../hooks/useModalEscape";

interface RosterOverviewModalProps {
  open: boolean;
  accounts: Account[];
  players: Player[];
  activeBoardRaids: Raid[];
  onClose: () => void;
  onNotesPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  onOpenGear?: (player: Player) => void;
  onEditPlayer?: (player: Player) => void;
  onAssignPlayer?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  rosterClasses: WowClass[];
  getCanEditAccount: (accountId: string, nickname?: string) => boolean;
  isAdmin: boolean;
  onRefreshPlayerFromArmory?: (playerId: string) => void;
  refreshingPlayerId?: string | null;
  playerRefreshNextAllowedAt?: Record<string, number>;
  armoryRefreshNow?: number;
  getDeleteBlockedReason?: (player: Player) => string | undefined;
}

type AssignmentFilter = "all" | "assigned" | "unassigned";
type GearFilter = "all" | "needs-gear" | "geared";
type PriorityFilter = "all" | "unassigned" | TierPriority;

export const RosterOverviewModal = memo(function RosterOverviewModal({
  open,
  accounts,
  players,
  activeBoardRaids,
  onClose,
  onNotesPlayer,
  onDeletePlayer,
  onTierChange,
  onOpenGear,
  onEditPlayer,
  onAssignPlayer,
  onEditStatus,
  rosterClasses,
  getCanEditAccount,
  onRefreshPlayerFromArmory,
  refreshingPlayerId,
  playerRefreshNextAllowedAt,
  armoryRefreshNow,
  getDeleteBlockedReason
}: RosterOverviewModalProps) {
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState<WowClass | "all">("all");
  const [gearFilter, setGearFilter] = useState<GearFilter>("all");
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>("all");
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");

  const assignedIds = useMemo(
    () => new Set(activeBoardRaids.flatMap((raid) => [...raid.tanks, ...raid.damagers, ...raid.healers]).filter(Boolean)),
    [activeBoardRaids]
  );
  const classOptions = useMemo(
    () => Array.from(new Set(players.map((player) => player.class).filter((value): value is WowClass => Boolean(value)))).sort(),
    [players]
  );
  const mainSummary = useMemo(() => {
    const counts: Record<TierFamilyCode, number> = { V: 0, D: 0, Z: 0, M: 0 };
    let total = 0;
    for (const player of players) {
      if (getLootPriorityForPlayer(player) !== 1) continue;
      total += 1;
      const family = getTierFamilyCode(player.class, player.tierToken);
      if (family) counts[family] += 1;
    }
    return { counts, total };
  }, [players]);

  useModalEscape(open, onClose);
  if (!open || typeof document === "undefined") return null;

  const query = search.trim().toLowerCase();
  const matchesPlayerFilters = (player: Player) => {
    const priority = getLootPriorityForPlayer(player);
    if (classFilter !== "all" && player.class !== classFilter) return false;
    if (priorityFilter === "unassigned" && priority !== 0) return false;
    if (typeof priorityFilter === "number" && priority !== priorityFilter) return false;
    if (gearFilter === "needs-gear" && player.isGeared) return false;
    if (gearFilter === "geared" && !player.isGeared) return false;
    if (assignmentFilter === "assigned" && !assignedIds.has(player.id)) return false;
    if (assignmentFilter === "unassigned" && assignedIds.has(player.id)) return false;
    return true;
  };

  const visibleAccounts = accounts
    .map((account) => {
      const nicknameMatches = Boolean(query) && account.nickname.toLowerCase().includes(query);
      const chars = players.filter((player) => {
        if (player.accountId !== account.id || !matchesPlayerFilters(player)) return false;
        return !query || nicknameMatches || `${player.name} ${player.realm}`.toLowerCase().includes(query);
      });
      return { account, chars };
    })
    .filter(({ chars }) => chars.length > 0);
  const visiblePlayerCount = visibleAccounts.reduce((sum, item) => sum + item.chars.length, 0);
  const visiblePlayers = visibleAccounts.flatMap((item) => item.chars);
  const knownArmoryCount = visiblePlayers.filter((player) => (player.armoryUpdatedAt ?? 0) > 0).length;
  const twoSetCount = visiblePlayers.filter((player) => (player.tierPieces ?? 0) >= 2).length;
  const fourSetCount = visiblePlayers.filter((player) => (player.tierPieces ?? 0) >= 4).length;
  const emptySocketCount = visiblePlayers.reduce((sum, player) => (
    sum + (player.cachedGear?.items.reduce((itemSum, item) => itemSum + (item.emptySockets?.length ?? 0), 0) ?? 0)
  ), 0);
  const staleArmoryCount = visiblePlayers.filter((player) => (
    player.armoryUpdatedAt != null && Date.now() - player.armoryUpdatedAt >= 12 * 60 * 60 * 1000
  )).length;
  const itemLevels = visiblePlayers
    .map((player) => player.averageItemLevel)
    .filter((value): value is number => typeof value === "number" && value > 0);
  const averageItemLevel = itemLevels.length > 0
    ? Math.round(itemLevels.reduce((sum, value) => sum + value, 0) / itemLevels.length)
    : null;

  const filterClass = "rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-xs text-gray-300 outline-none focus:border-sky-500";

  return createPortal(
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="flex h-[90vh] w-[96vw] max-w-[1800px] flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-950 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Весь ростер"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="mr-auto">
            <h2 className="text-sm font-semibold text-gray-100">Ростер гильдии</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {visiblePlayerCount} из {players.length} персонажей · {visibleAccounts.length} из {accounts.length} аккаунтов · {assignedIds.size} назначено на текущую доску
            </p>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close">
            <X size={18} />
            <span className="sr-only">Закрыть</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-neutral-800 bg-neutral-900/50 px-4 py-2.5">
          <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2 text-gray-500 focus-within:border-sky-500">
            <Search size={14} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Игрок, персонаж или сервер" className="min-w-0 flex-1 bg-transparent text-xs text-gray-200 outline-none placeholder:text-gray-600" />
          </label>
          <select aria-label="Фильтр по классу" value={classFilter} onChange={(event) => setClassFilter(event.target.value as WowClass | "all")} className={filterClass}>
            <option value="all">Все классы</option>
            {classOptions.map((wowClass) => <option key={wowClass} value={wowClass}>{wowClass}</option>)}
          </select>
          <select
            aria-label="Фильтр по номеру персонажа"
            value={priorityFilter}
            onChange={(event) => {
              const value = event.target.value;
              setPriorityFilter(value === "all" || value === "unassigned"
                ? value
                : Number(value) as TierPriority);
            }}
            className={filterClass}
          >
            <option value="all">Все номера персонажей</option>
            {TIER_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority === 1 ? "1-е персонажи (мейны)" : `${priority}-е персонажи`} · P{priority}
              </option>
            ))}
            <option value="unassigned">Без приоритета</option>
          </select>
          <button
            type="button"
            aria-pressed={priorityFilter === 1}
            onClick={() => setPriorityFilter((current) => current === 1 ? "all" : 1)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-medium transition-colors ${
              priorityFilter === 1
                ? "border-amber-400/60 bg-amber-500/15 text-amber-100"
                : "border-neutral-700 bg-neutral-950 text-gray-300 hover:border-neutral-600 hover:bg-neutral-800"
            }`}
          >
            <Crown size={14} /> {priorityFilter === 1 ? "Показаны мейны" : "Показать мейнов"}
          </button>
          <select aria-label="Фильтр по экипировке" value={gearFilter} onChange={(event) => setGearFilter(event.target.value as GearFilter)} className={filterClass}>
            <option value="all">Все по экипировке</option>
            <option value="needs-gear">На гир</option>
            <option value="geared">Одеты</option>
          </select>
          <select aria-label="Фильтр по назначению" value={assignmentFilter} onChange={(event) => setAssignmentFilter(event.target.value as AssignmentFilter)} className={filterClass}>
            <option value="all">Все назначения</option>
            <option value="assigned">Назначены</option>
            <option value="unassigned">Не назначены</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-neutral-800 bg-neutral-950 px-4 py-2 text-[10px]">
          <span className="inline-flex items-center gap-1.5 text-amber-100">
            <Crown size={12} /> Мейны: <strong>{mainSummary.total}</strong>
          </span>
          {(["V", "D", "Z", "M"] as const).map((family) => (
            <span
              key={family}
              className={`rounded border px-1.5 py-0.5 font-bold ${
                family === "V" ? "border-sky-400/40 bg-sky-400/10 text-sky-200"
                  : family === "D" ? "border-violet-400/40 bg-violet-400/10 text-violet-200"
                    : family === "Z" ? "border-amber-400/40 bg-amber-400/10 text-amber-200"
                      : "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
              }`}
            >
              {family}1 · {mainSummary.counts[family]}
            </span>
          ))}
          <span className="h-4 w-px bg-neutral-800" aria-hidden="true" />
          <span className="text-gray-500">Сводка по выбранным персонажам</span>
          <span className="text-gray-300">Средний ilvl: <strong className="text-gray-100">{averageItemLevel ?? "—"}</strong></span>
          <span className="text-emerald-300">2-set: <strong>{twoSetCount}</strong></span>
          <span className="text-emerald-300">4-set: <strong>{fourSetCount}</strong></span>
          <span className={emptySocketCount > 0 ? "text-amber-300" : "text-gray-500"}>Пустые сокеты: <strong>{emptySocketCount}</strong></span>
          <span className="text-gray-400">Armory: <strong>{knownArmoryCount}/{visiblePlayerCount}</strong></span>
          {staleArmoryCount > 0 && <span className="text-amber-300">Старше 12 ч.: <strong>{staleArmoryCount}</strong></span>}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 scrollbar-thin">
          <div className="divide-y divide-neutral-800">
            {visibleAccounts.map(({ account, chars }) => {
              const canEdit = getCanEditAccount(account.id, account.nickname || "");
              return (
                <section key={account.id} className="grid grid-cols-[200px_minmax(0,1fr)] gap-4 py-3">
                  <div className="min-w-0 pt-1">
                    <div className="truncate text-sm font-medium text-gray-100">{account.nickname || "Без имени"}</div>
                    <div className="mt-1 text-[11px] text-gray-500">{chars.length} из {players.filter((player) => player.accountId === account.id).length} персонажей</div>
                  </div>
                  <div className="flex min-w-0 flex-wrap gap-2">
                    <SortableContext items={chars.map((player) => `overview::${account.id}::${player.id}`)} strategy={rectSortingStrategy}>
                      {chars.map((player) => (
                        <div key={player.id} className="w-[270px]">
                          <SortablePlayerCard
                            player={player}
                            sortableId={`overview::${account.id}::${player.id}`}
                            rosterClasses={rosterClasses}
                            canEdit={canEdit}
                            canDelete={canEdit && !getDeleteBlockedReason?.(player)}
                            deleteBlockedReason={canEdit ? getDeleteBlockedReason?.(player) : undefined}
                            canChangeTier={canEdit}
                            draggable={canEdit}
                            onNotes={onNotesPlayer}
                            onDelete={onDeletePlayer}
                            onTierChange={onTierChange}
                            onOpenGear={onOpenGear}
                            onRefreshArmory={onRefreshPlayerFromArmory}
                            armoryRefreshLoading={refreshingPlayerId === player.id}
                            armoryRefreshNextAllowedAt={playerRefreshNextAllowedAt?.[player.id]}
                            armoryRefreshNow={armoryRefreshNow}
                            onEdit={onEditPlayer}
                            onAssign={onAssignPlayer}
                            onEditStatus={onEditStatus}
                            tooltipTitle={account.nickname || player.name}
                            showTooltip
                          />
                        </div>
                      ))}
                    </SortableContext>
                  </div>
                </section>
              );
            })}
            {visibleAccounts.length === 0 && <div className="py-16 text-center text-sm text-gray-500">По выбранным фильтрам ничего не найдено.</div>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
});
