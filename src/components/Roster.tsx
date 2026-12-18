import { memo, useMemo, useState, useRef, useEffect } from "react";
import { ChevronDown, ChevronRight, Eye, Plus, RefreshCw, Search, UserRoundPlus } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useAuthStore } from "../store/useAuthStore";
import { Account, Player, Raid } from "../store/useRaidStore";
import type { TierToken, WowClass } from "../utils/classColors";
import { RosterOverviewModal } from "./RosterOverviewModal";
import { SortablePlayerCard } from "./SortablePlayerCard";
import { AccountCharactersModal } from "./AccountCharactersModal";

type RaidRole = "tanks" | "healers" | "damagers";

interface RosterProps {
  accounts: Account[];
  players: Player[];
  search: string;
  onSearchChange: (value: string) => void;
  searchRef: React.RefObject<HTMLInputElement>;
  onNotesPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  onUpdatePlayerProfile?: (
    playerId: string,
    updates: Partial<Pick<Player, "lootPriority" | "isGeared" | "lootProfile" | "lootProfileLocked">>
  ) => void;
  onOpenGear?: (player: Player) => void;
  onEditPlayer?: (player: Player) => void;
  onAssignPlayer?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  activeBoardRaids: Raid[];
  onAddCharacter: (accountId: string) => void;
  onAddAccountAsRole?: (accountId: string, role: RaidRole) => void;
  onRefreshAccountFromArmory?: (accountId: string) => void;
  refreshingAccountId?: string | null;
  onRefreshPlayerFromArmory?: (playerId: string) => void;
  refreshingPlayerId?: string | null;
  playerRefreshNextAllowedAt?: Record<string, number>;
  armoryRefreshNow?: number;
  getDeleteBlockedReason?: (player: Player) => string | undefined;
}

export const Roster = memo(function Roster({
  accounts,
  players,
  search,
  onSearchChange,
  searchRef,
  onNotesPlayer,
  onDeletePlayer,
  onTierChange,
  onUpdatePlayerProfile,
  onOpenGear,
  onEditPlayer,
  onAssignPlayer,
  onEditStatus,
  activeBoardRaids,
  onAddCharacter,
  onAddAccountAsRole,
  onRefreshAccountFromArmory,
  refreshingAccountId,
  onRefreshPlayerFromArmory,
  refreshingPlayerId,
  playerRefreshNextAllowedAt,
  armoryRefreshNow,
  getDeleteBlockedReason
}: RosterProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menuAccountId, setMenuAccountId] = useState<string | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isAdmin = useAuthStore((s) => s.role === "admin");
  const canEditAccount = useAuthStore((s) => s.canEditAccount);
  const showRoleMenu = isAdmin && !!onAddAccountAsRole;

  useEffect(() => {
    if (!menuAccountId) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuAccountId(null);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuAccountId]);
  const rosterClasses = useMemo(() => players.map((p) => p.class) as WowClass[], [players]);

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /** All characters of this account (roster is fixed — nothing removed when assigned to raids) */
  const getAccountCharacters = (accountId: string): Player[] =>
    players.filter((p) => p.accountId === accountId);

  const filteredAccounts = search.trim()
    ? accounts.filter(
        (a) =>
          a.nickname.toLowerCase().includes(search.toLowerCase()) ||
          players.some(
            (p) =>
              p.accountId === a.id &&
              (p.name.toLowerCase().includes(search.toLowerCase()) ||
                (p.realm ?? "").toLowerCase().includes(search.toLowerCase()))
          )
      )
    : accounts;

  const { setNodeRef, isOver } = useDroppable({
    id: "bench",
    data: { type: "container", containerId: "bench" }
  });

  return (
    <aside
      ref={setNodeRef}
      className={`flex h-full min-h-0 w-[280px] shrink-0 flex-col rounded-lg bg-surface/95 border border-neutral-800 shadow-soft-lg transition-colors ${
        isOver ? "ring-2 ring-accent/70" : ""
      }`}
    >
      <div className="shrink-0 border-b border-neutral-800 px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-300">Ростер</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOverviewOpen(true)}
              className="inline-flex items-center gap-1 rounded border border-neutral-600 bg-neutral-800 px-2 py-1 text-[10px] text-gray-300 hover:bg-neutral-700 hover:text-gray-100"
            >
              <Eye size={12} /> Обзор
            </button>
            <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] text-gray-300 border border-neutral-700">
              {accounts.length} / {players.length}
            </span>
          </div>
        </div>
        <div className="mt-2 flex items-center gap-1 rounded-md bg-neutral-900 px-2 py-1 border border-neutral-700 focus-within:ring-1 focus-within:ring-accent">
          <Search size={13} className="text-gray-500" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Поиск (Ctrl+F)"
            className="flex-1 bg-transparent text-xs text-gray-100 placeholder:text-gray-500 outline-none"
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 space-y-1 scrollbar-thin">
        {filteredAccounts.map((account) => {
          const chars = getAccountCharacters(account.id);
          const isExp = expanded.has(account.id);
          const showMenu = showRoleMenu && menuAccountId === account.id;
          const canEdit = canEditAccount(account.id, account.nickname || "");
          return (
            <div key={account.id} className="rounded-md border border-neutral-700/80 relative" ref={menuAccountId === account.id ? menuRef : undefined}>
              <div className="flex items-center justify-between gap-1 px-2.5 py-1.5 bg-neutral-800/80 hover:bg-neutral-700/80 transition-colors">
                <div className="flex items-center min-w-0 flex-1 gap-1.5">
                  <div className="min-w-0 flex-1 truncate">
                    <button
                      type="button"
                      className="block w-full truncate text-left text-xs font-medium text-gray-100 hover:text-accent"
                      onClick={() => setSelectedAccountId(account.id)}
                      title="Открыть персонажей игрока"
                    >
                      {account.nickname || "Без имени"}
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {showRoleMenu && (
                    <button
                      type="button"
                      onClick={() => setMenuAccountId((id) => (id === account.id ? null : account.id))}
                      className="rounded p-1 text-gray-400 hover:bg-neutral-600 hover:text-gray-100"
                      title="Расставить аккаунт по рейдам"
                      aria-label={`Расставить ${account.nickname || "аккаунт"} по рейдам`}
                    >
                      <UserRoundPlus size={12} />
                    </button>
                  )}
                  {onRefreshAccountFromArmory && (
                    <button
                      type="button"
                      onClick={() => onRefreshAccountFromArmory(account.id)}
                      disabled={!!refreshingAccountId}
                      className="rounded px-1.5 py-0.5 text-[10px] font-medium text-gray-300 hover:text-gray-100 hover:bg-neutral-600 disabled:opacity-50"
                      title="Обновить всех персонажей аккаунта из Армори"
                      aria-label={`Обновить ${account.nickname || "аккаунт"} из Армори`}
                    >
                      {refreshingAccountId === account.id ? <RefreshCw size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                      <span className="sr-only">Обновить из Армори</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => toggle(account.id)}
                    className="flex items-center gap-2 shrink-0 text-left"
                    aria-label={isExp ? "Свернуть" : "Развернуть"}
                  >
                    <span className="text-[10px] text-gray-400">
                      {chars.length} перс.
                    </span>
                    {isExp ? <ChevronDown size={12} className="text-gray-500" /> : <ChevronRight size={12} className="text-gray-500" />}
                  </button>
                </div>
              </div>
              {showMenu && onAddAccountAsRole && (
                <div className="absolute left-0 top-full z-30 mt-0.5 w-full min-w-[200px] rounded-md border border-neutral-600 bg-neutral-800 py-1 shadow-xl">
                  <div className="px-2.5 py-1 text-[10px] uppercase text-gray-500 border-b border-neutral-700 mb-1">
                    Расставить аккаунт по рейдам
                  </div>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-left text-xs text-gray-200 hover:bg-neutral-700"
                    onClick={() => { onAddAccountAsRole(account.id, "tanks"); setMenuAccountId(null); }}
                  >
                    Как танк
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-left text-xs text-gray-200 hover:bg-neutral-700"
                    onClick={() => { onAddAccountAsRole(account.id, "healers"); setMenuAccountId(null); }}
                  >
                    Как лекарь
                  </button>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-left text-xs text-gray-200 hover:bg-neutral-700"
                    onClick={() => { onAddAccountAsRole(account.id, "damagers"); setMenuAccountId(null); }}
                  >
                    Как дамагер
                  </button>
                </div>
              )}
              {isExp && (
                <div className="bg-neutral-900/50 px-1.5 py-1.5 space-y-1 overflow-hidden rounded-b-md">
                  <SortableContext
                    items={chars.map((player) => `roster::${account.id}::${player.id}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    {chars.map((player) => (
                      <SortablePlayerCard
                        key={player.id}
                        player={player}
                        sortableId={`roster::${account.id}::${player.id}`}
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
                        showTooltip={false}
                      />
                    ))}
                  </SortableContext>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => onAddCharacter(account.id)}
                      className="w-full rounded border border-dashed border-neutral-600 text-[11px] text-gray-400 py-1.5 hover:bg-neutral-800 hover:text-gray-200 transition-colors"
                    >
                      <span className="inline-flex items-center gap-1"><Plus size={12} /> Добавить персонажа</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        {filteredAccounts.length === 0 && (
          <div className="mt-6 text-center text-[11px] text-gray-500">Ничего не найдено.</div>
        )}
      </div>
      <RosterOverviewModal
        open={overviewOpen}
        accounts={accounts}
        players={players}
        activeBoardRaids={activeBoardRaids}
        onClose={() => setOverviewOpen(false)}
        onNotesPlayer={onNotesPlayer}
        onDeletePlayer={onDeletePlayer}
        onTierChange={onTierChange}
        onOpenGear={onOpenGear}
        onEditPlayer={onEditPlayer}
        onAssignPlayer={onAssignPlayer}
        onEditStatus={onEditStatus}
        rosterClasses={rosterClasses}
        getCanEditAccount={canEditAccount}
        isAdmin={isAdmin}
        onRefreshPlayerFromArmory={onRefreshPlayerFromArmory}
        refreshingPlayerId={refreshingPlayerId}
        playerRefreshNextAllowedAt={playerRefreshNextAllowedAt}
        armoryRefreshNow={armoryRefreshNow}
        getDeleteBlockedReason={getDeleteBlockedReason}
      />
      <AccountCharactersModal
        open={selectedAccountId != null}
        account={accounts.find((account) => account.id === selectedAccountId) ?? null}
        players={players}
        activeBoardRaids={activeBoardRaids}
        canEdit={Boolean(selectedAccountId && canEditAccount(
          selectedAccountId,
          accounts.find((account) => account.id === selectedAccountId)?.nickname ?? ""
        ))}
        onUpdateProfile={onUpdatePlayerProfile}
        onRefreshArmory={onRefreshPlayerFromArmory}
        refreshingPlayerId={refreshingPlayerId}
        playerRefreshNextAllowedAt={playerRefreshNextAllowedAt}
        armoryRefreshNow={armoryRefreshNow}
        onOpenGear={onOpenGear ? (player) => {
          setSelectedAccountId(null);
          onOpenGear(player);
        } : undefined}
        onEditPlayer={onEditPlayer ? (player) => {
          setSelectedAccountId(null);
          onEditPlayer(player);
        } : undefined}
        onClose={() => setSelectedAccountId(null)}
      />
    </aside>
  );
});
