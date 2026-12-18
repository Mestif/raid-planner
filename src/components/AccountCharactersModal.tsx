import { memo, useMemo } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CircleCheck, Lock, Pencil, RefreshCw, ShieldAlert, Unlock, X } from "lucide-react";
import type { Account, LootProfile, Player, Raid } from "../store/useRaidStore";
import { getClassIconUrl, TIER_PRIORITIES, type TierPriority } from "../utils/classColors";
import {
  ARMOR_LABELS,
  LOOT_PROFILE_OPTIONS,
  getArmorForClass,
  getTierFamilyCode,
  getTierPriority
} from "../utils/playerLoot";
import { useModalEscape } from "../hooks/useModalEscape";
import { armoryIdentityHint, hasArmoryIdentity, isForeverPlayer } from "../utils/foreverGame";

type QuickProfileUpdates = Partial<Pick<Player, "lootPriority" | "isGeared" | "lootProfile" | "lootProfileLocked">>;

interface AccountCharactersModalProps {
  open: boolean;
  account: Account | null;
  players: Player[];
  activeBoardRaids: Raid[];
  canEdit: boolean;
  onUpdateProfile?: (playerId: string, updates: QuickProfileUpdates) => void;
  onOpenGear?: (player: Player) => void;
  onEditPlayer?: (player: Player) => void;
  onRefreshArmory?: (playerId: string) => void;
  refreshingPlayerId?: string | null;
  playerRefreshNextAllowedAt?: Record<string, number>;
  armoryRefreshNow?: number;
  onClose: () => void;
}

const TIER_FAMILY_LABELS: Record<string, string> = {
  M: "Mystic",
  V: "Venerated",
  D: "Dreadful",
  Z: "Zenith"
};

const TIER_FAMILY_CLASS: Record<string, string> = {
  M: "border-emerald-400/35 bg-emerald-400/10 text-emerald-200",
  V: "border-sky-400/35 bg-sky-400/10 text-sky-200",
  D: "border-violet-400/35 bg-violet-400/10 text-violet-200",
  Z: "border-amber-400/35 bg-amber-400/10 text-amber-200"
};

const ROLE_LABELS = {
  tanks: "Танк",
  healers: "Лекарь",
  damagers: "Боец"
} as const;

export const AccountCharactersModal = memo(function AccountCharactersModal({
  open,
  account,
  players,
  activeBoardRaids,
  canEdit,
  onUpdateProfile,
  onOpenGear,
  onEditPlayer,
  onRefreshArmory,
  refreshingPlayerId,
  playerRefreshNextAllowedAt,
  armoryRefreshNow,
  onClose
}: AccountCharactersModalProps) {
  useModalEscape(open, onClose);

  const accountPlayers = useMemo(
    () => players.filter((player) => player.accountId === account?.id),
    [account?.id, players]
  );
  const assignments = useMemo(() => {
    const result = new Map<string, string>();
    for (const raid of activeBoardRaids) {
      for (const role of ["tanks", "healers", "damagers"] as const) {
        for (const playerId of raid[role]) {
          if (playerId) result.set(playerId, `${raid.name} · ${ROLE_LABELS[role]}`);
        }
      }
    }
    return result;
  }, [activeBoardRaids]);
  const duplicatePriorities = useMemo(() => {
    const counts = new Map<TierPriority, number>();
    for (const player of accountPlayers) {
      const priority = player.lootPriority ?? getTierPriority(player.tierToken);
      if (priority) counts.set(priority, (counts.get(priority) ?? 0) + 1);
    }
    return Array.from(counts).filter(([, count]) => count > 1);
  }, [accountPlayers]);

  if (!open || !account || typeof document === "undefined") return null;

  const assignedCount = accountPlayers.filter((player) => assignments.has(player.id)).length;
  const gearTargetCount = accountPlayers.filter((player) => !player.isGeared && (player.lootPriority ?? getTierPriority(player.tierToken)) != null).length;
  const unassignedProfileCount = accountPlayers.filter((player) => player.lootProfile === "unassigned").length;
  const selectClass = "h-8 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 text-[11px] text-gray-200 outline-none focus:border-sky-500 disabled:cursor-default disabled:opacity-55";

  return createPortal(
    <div className="fixed inset-0 z-[112] flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={`Игрок ${account.nickname || "Без имени"}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-neutral-800 px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-gray-100">{account.nickname || "Без имени"}</h2>
              {!canEdit && <span className="rounded border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 text-[9px] text-gray-500">Только просмотр</span>}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-gray-500">
              <span>{accountPlayers.length} персонажей</span>
              <span>{assignedCount} назначено</span>
              <span>{gearTargetCount} на гир</span>
              <span>{unassignedProfileCount} без профиля лута</span>
            </div>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={18} /></button>
        </header>

        {duplicatePriorities.length > 0 && (
          <div className="flex items-center gap-2 border-b border-amber-500/25 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-200">
            <AlertTriangle size={14} className="shrink-0" />
            Повторяются приоритеты: {duplicatePriorities.map(([priority, count]) => `P${priority} ×${count}`).join(", ")}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto scrollbar-thin">
          <div className="min-w-[1040px]">
            <div className="grid grid-cols-[minmax(190px,1.35fr)_110px_150px_190px_110px_minmax(150px,1fr)_74px_94px] items-center border-b border-neutral-800 bg-neutral-950/65 px-3 py-2 text-[9px] uppercase text-gray-600">
              <span>Персонаж</span>
              <span>Приоритет</span>
              <span>Tier / броня</span>
              <span>Оружие / тринкеты</span>
              <span>Экипировка</span>
              <span>Текущая доска</span>
              <span>Одет</span>
              <span className="text-right">Действия</span>
            </div>

            <div className="divide-y divide-neutral-800">
              {accountPlayers.map((player) => {
                const priority = player.lootPriority ?? getTierPriority(player.tierToken);
                const family = getTierFamilyCode(player.class, player.tierToken);
                const armor = getArmorForClass(player.class);
                const assignment = assignments.get(player.id);
                const hasDuplicatePriority = priority != null && duplicatePriorities.some(([item]) => item === priority);
                const refreshRemainingMs = Math.max(
                  0,
                  (playerRefreshNextAllowedAt?.[player.id] ?? 0) - (armoryRefreshNow ?? Date.now())
                );
                const refreshWaitMinutes = Math.max(1, Math.ceil(refreshRemainingMs / 60_000));
                const refreshLoading = refreshingPlayerId === player.id;
                const refreshDisabled = refreshLoading || refreshRemainingMs > 0 || !hasArmoryIdentity(player);
                const refreshTitle = refreshLoading
                  ? "Обновление из Армори"
                  : refreshRemainingMs > 0
                    ? `Доступно через ${refreshWaitMinutes} мин.`
                    : !hasArmoryIdentity(player)
                      ? armoryIdentityHint(player)
                      : "Обновить из Армори";
                return (
                  <div
                    key={player.id}
                    className="relative grid min-h-[64px] grid-cols-[minmax(190px,1.35fr)_110px_150px_190px_110px_minmax(150px,1fr)_74px_94px] items-center gap-0 px-3 py-2 hover:bg-neutral-800/35"
                  >
                    <span className="absolute inset-y-2 left-0 w-1 rounded-r" style={{ backgroundColor: player.color || "#737373" }} />
                    <div className="flex min-w-0 items-center gap-2 pl-1">
                      {player.class ? <img src={getClassIconUrl(player.class)} alt="" className="h-8 w-8 shrink-0 rounded object-cover ring-1 ring-black/40" aria-hidden referrerPolicy="no-referrer" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded border border-neutral-700 bg-neutral-950 text-gray-600">—</span>}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold" style={{ color: player.color || "#e5e7eb" }}>{player.name}</div>
                        <div className="mt-0.5 truncate text-[10px] text-gray-500">
                          {player.class || "Класс не задан"}{player.specialization ? ` · ${player.specialization}` : ""} · {isForeverPlayer(player) ? `WoW Forever · ${player.surname || "фамилия не задана"}` : player.realm || "Сервер не задан"}
                          {player.characterLevel ? ` · ур. ${player.characterLevel}` : ""}
                        </div>
                        {player.guildName && <div className="mt-0.5 truncate text-[9px] text-gray-600" title={player.guildName}>{player.guildName}</div>}
                      </div>
                    </div>

                    <div className="pr-2">
                      <select
                        value={priority ?? ""}
                        disabled={!canEdit || !player.class || !onUpdateProfile}
                        onChange={(event) => {
                          const nextPriority = event.target.value ? Number(event.target.value) as TierPriority : null;
                          onUpdateProfile?.(player.id, { lootPriority: nextPriority });
                        }}
                        className={`${selectClass} ${hasDuplicatePriority ? "border-amber-500/70" : ""}`}
                        aria-label={`Приоритет лута ${player.name}`}
                      >
                        <option value="">Не задан</option>
                        {TIER_PRIORITIES.map((item) => <option key={item} value={item}>P{item}</option>)}
                      </select>
                    </div>

                    <div className="min-w-0 pr-2">
                      {family ? <span className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${TIER_FAMILY_CLASS[family]}`}>{TIER_FAMILY_LABELS[family]} · {family}</span> : <span className="text-[10px] text-gray-600">Не определён</span>}
                      <div className="mt-1 text-[10px] text-gray-400">{armor ? ARMOR_LABELS[armor] : "Броня не определена"}</div>
                    </div>

                    <div className="flex items-center gap-1.5 pr-2">
                      <select
                        value={player.lootProfile}
                        disabled={!canEdit || !onUpdateProfile}
                        onChange={(event) => onUpdateProfile?.(player.id, {
                          lootProfile: event.target.value as LootProfile,
                          lootProfileLocked: true
                        })}
                        className={`${selectClass} ${player.lootProfile === "unassigned" ? "border-amber-500/45 text-amber-200" : ""}`}
                        aria-label={`Профиль лута ${player.name}`}
                        title={player.lootProfileLocked ? "Ручной профиль" : `Armory${player.specialization ? ` · ${player.specialization}` : ""}`}
                      >
                        {LOOT_PROFILE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                      <button
                        type="button"
                        disabled={!canEdit || !onUpdateProfile}
                        onClick={() => onUpdateProfile?.(player.id, { lootProfileLocked: !player.lootProfileLocked })}
                        className={`shrink-0 rounded-md border p-2 ${player.lootProfileLocked ? "border-amber-500/45 bg-amber-500/10 text-amber-200" : "border-neutral-700 bg-neutral-950 text-gray-500 hover:text-gray-200"}`}
                        title={player.lootProfileLocked ? "Ручной профиль: снять лок" : "Автопрофиль Armory: установить лок"}
                        aria-label={`${player.lootProfileLocked ? "Снять" : "Установить"} лок профиля ${player.name}`}
                      >
                        {player.lootProfileLocked ? <Lock size={13} /> : <Unlock size={13} />}
                      </button>
                    </div>

                    <div className="text-[10px] leading-4 text-gray-400">
                      <div>
                        ilvl <span className="text-gray-200">{player.averageItemLevel ?? "—"}</span>
                        {player.maximumItemLevel != null && player.maximumItemLevel !== player.averageItemLevel && (
                          <span className="text-sky-300"> / {player.maximumItemLevel}</span>
                        )}
                      </div>
                      <div>
                        Тир <span className="text-gray-200">{player.tierPieces != null ? `${player.tierPieces}/5` : "—/5"}</span>
                        {(player.tierPieces ?? 0) >= 4
                          ? <span className="ml-1 text-emerald-300">4-set</span>
                          : (player.tierPieces ?? 0) >= 2
                            ? <span className="ml-1 text-emerald-400">2-set</span>
                            : null}
                      </div>
                    </div>

                    <div className="min-w-0 pr-2 text-[10px]">
                      {assignment ? <span className="block truncate text-gray-300" title={assignment}>{assignment}</span> : <span className="text-gray-600">Не назначен</span>}
                    </div>

                    <label className="inline-flex items-center gap-1.5 text-[10px] text-gray-400">
                      <input
                        type="checkbox"
                        checked={player.isGeared}
                        disabled={!canEdit || !onUpdateProfile}
                        onChange={(event) => onUpdateProfile?.(player.id, { isGeared: event.target.checked })}
                        className="h-4 w-4 accent-emerald-500"
                        aria-label={`Одет ${player.name}`}
                      />
                      {player.isGeared && <CircleCheck size={12} className="text-emerald-300" />}
                    </label>

                    <div className="flex justify-end gap-1">
                      {canEdit && onRefreshArmory && (
                        <button
                          type="button"
                          disabled={refreshDisabled}
                          onClick={() => onRefreshArmory(player.id)}
                          className="rounded p-1.5 text-cyan-300 hover:bg-neutral-700 hover:text-cyan-100 disabled:cursor-not-allowed disabled:text-gray-600 disabled:hover:bg-transparent"
                          title={refreshTitle}
                          aria-label={`Обновить ${player.name} из Армори`}
                        >
                          <RefreshCw size={14} className={refreshLoading ? "animate-spin" : ""} />
                        </button>
                      )}
                      {onOpenGear && <button type="button" onClick={() => onOpenGear(player)} className="rounded p-1.5 text-gray-500 hover:bg-neutral-700 hover:text-sky-200" title="Карточка и экипировка"><ShieldAlert size={14} /></button>}
                      {onEditPlayer && canEdit && <button type="button" onClick={() => onEditPlayer(player)} className="rounded p-1.5 text-gray-500 hover:bg-neutral-700 hover:text-gray-200" title="Редактировать персонажа"><Pencil size={14} /></button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
});
