import { useMemo, useState } from "react";
import { CalendarClock, X } from "lucide-react";
import type { Account, Player, Raid, RaidBoardTab } from "../store/useRaidStore";
import { EMPTY_CLASS, getClassIconUrl } from "../utils/classColors";
import { SCHEDULE_DAY_NAMES, isScheduleCellEmpty, type WeekSchedule } from "../utils/api";
import { useModalEscape } from "../hooks/useModalEscape";
import { readableNameColor } from "./PlayerCard";

const ROLE_LABELS = { tanks: "Танк", damagers: "Боец", healers: "Лекарь" } as const;
type RoleKey = keyof typeof ROLE_LABELS;

interface Placement {
  board: RaidBoardTab;
  raid: Raid;
  role: RoleKey;
  /** Время этого рейда по расписанию: сегодня и в другие дни недели. */
  todayTimes: string[];
  weekTimes: { day: string; time: string }[];
}

interface MyRaidsModalProps {
  open: boolean;
  onClose: () => void;
  accounts: Account[];
  players: Player[];
  raids: Raid[];
  boards: RaidBoardTab[];
  schedule: WeekSchedule | null;
  scheduleDayIndex: number;
  /** Аккаунт ростера, привязанный к логину. */
  ownAccountId: string | null;
  /** Админ может посмотреть экран любого игрока. */
  canPickAccount: boolean;
}

export function MyRaidsModal({
  open,
  onClose,
  accounts,
  players,
  raids,
  boards,
  schedule,
  scheduleDayIndex,
  ownAccountId,
  canPickAccount
}: MyRaidsModalProps) {
  const [pickedAccountId, setPickedAccountId] = useState<string>("");
  const accountId = pickedAccountId || ownAccountId || "";
  const account = accounts.find((item) => item.id === accountId) ?? null;

  const sortedAccounts = useMemo(
    () => [...accounts].sort((a, b) => (a.nickname ?? "").localeCompare(b.nickname ?? "", "ru")),
    [accounts]
  );

  const todaySlots = useMemo(
    () => (schedule?.cells?.[scheduleDayIndex] ?? []).filter((cell) => !isScheduleCellEmpty(cell)),
    [schedule, scheduleDayIndex]
  );

  const characters = useMemo(() => {
    if (!accountId) return [];
    const boardById = new Map(boards.map((board) => [board.id, board]));
    const boardOrder = new Map(boards.map((board, index) => [board.id, index]));
    return players
      .filter((player) => player.accountId === accountId)
      .map((player) => {
        const placements: Placement[] = [];
        for (const raid of raids) {
          const board = boardById.get(raid.tier);
          if (!board) continue;
          const role = (Object.keys(ROLE_LABELS) as RoleKey[]).find((key) => raid[key].includes(player.id));
          if (!role) continue;
          const todayTimes = todaySlots.filter((cell) => cell.raidId === raid.id).map((cell) => cell.time || cell.note).filter(Boolean);
          const weekTimes = (schedule?.cells ?? []).flatMap((row, dayIndex) =>
            dayIndex === scheduleDayIndex
              ? []
              : row
                  .filter((cell) => cell.raidId === raid.id && (cell.time || cell.note))
                  .map((cell) => ({ day: SCHEDULE_DAY_NAMES[dayIndex], time: cell.time || cell.note }))
          );
          placements.push({ board, raid, role, todayTimes, weekTimes });
        }
        placements.sort((a, b) => (boardOrder.get(a.board.id) ?? 0) - (boardOrder.get(b.board.id) ?? 0));
        return { player, placements };
      })
      .sort((a, b) => Number(b.placements.length > 0) - Number(a.placements.length > 0) || a.player.name.localeCompare(b.player.name));
  }, [accountId, boards, players, raids, schedule, scheduleDayIndex, todaySlots]);

  useModalEscape(open, onClose);
  if (!open) return null;

  const assigned = characters.filter((item) => item.placements.length > 0);
  const unassigned = characters.filter((item) => item.placements.length === 0);
  const raidLabelById = new Map(raids.map((raid) => [raid.id, `${boards.find((board) => board.id === raid.tier)?.name ?? "Доска"} / ${raid.name}`]));

  return (
    <div className="fixed inset-0 z-[110] flex bg-background md:items-center md:justify-center md:bg-black/70 md:p-4" onClick={onClose}>
      <div
        className="flex h-full w-full flex-col overflow-hidden bg-neutral-900 md:h-auto md:max-h-[90vh] md:max-w-xl md:rounded-lg md:border md:border-neutral-700 md:shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Мои рейды"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-800 px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold text-gray-100">
              <CalendarClock size={18} className="text-sky-300" /> Мои рейды
            </h2>
            <div className="mt-0.5 text-[12px] text-gray-400">
              {SCHEDULE_DAY_NAMES[scheduleDayIndex]}{account ? ` · ${account.nickname}` : ""}
            </div>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={20} /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
          {canPickAccount && (
            <label className="block text-[12px] text-gray-400">
              Игрок
              <select
                value={accountId}
                onChange={(event) => setPickedAccountId(event.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-neutral-700 bg-neutral-950 px-2 text-sm text-gray-100 outline-none focus:border-sky-500/60"
              >
                <option value="">— выберите игрока —</option>
                {sortedAccounts.map((item) => (
                  <option key={item.id} value={item.id}>{item.nickname}</option>
                ))}
              </select>
            </label>
          )}

          <section aria-label="Расписание на сегодня" className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2.5">
            <div className="text-[12px] font-semibold uppercase tracking-wide text-sky-200">Сегодня</div>
            {todaySlots.length > 0 ? (
              <ul className="mt-1 space-y-0.5 text-sm text-gray-100">
                {todaySlots.map((cell, index) => (
                  <li key={index} className="flex flex-wrap gap-x-2">
                    <span className="font-semibold">{cell.time || "—"}</span>
                    {cell.raidId && raidLabelById.get(cell.raidId) && <span className="text-sky-200">{raidLabelById.get(cell.raidId)}</span>}
                    {cell.note && <span className="text-gray-300">{cell.note}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-1 text-sm text-gray-300">Рейдов по расписанию нет</div>
            )}
          </section>

          {!accountId ? (
            <div className="rounded-lg border border-neutral-800 px-3 py-6 text-center text-sm text-gray-400">
              {canPickAccount
                ? "Выберите игрока, чтобы увидеть его персонажей."
                : "Ваш логин не привязан к аккаунту в ростере. Попросите админа привязать его."}
            </div>
          ) : (
            <>
              <section aria-label="Персонажи в рейдах" className="space-y-2">
                <h3 className="text-[12px] font-semibold uppercase tracking-wide text-gray-400">
                  В рейдах · {assigned.length}
                </h3>
                {assigned.length === 0 && (
                  <div className="rounded-lg border border-neutral-800 px-3 py-4 text-sm text-gray-400">Пока ни один персонаж не назначен.</div>
                )}
                {assigned.map(({ player, placements }) => (
                  <article key={player.id} className="rounded-lg border border-neutral-800 bg-neutral-950/60 px-3 py-2.5" style={{ borderLeftColor: player.color, borderLeftWidth: 4 }}>
                    <div className="flex items-center gap-2">
                      {player.class !== EMPTY_CLASS && (
                        <img src={getClassIconUrl(player.class)} alt="" className="h-6 w-6 rounded" referrerPolicy="no-referrer" aria-hidden />
                      )}
                      <span className="text-[15px] font-bold" style={{ color: readableNameColor(player.color) }}>{player.name}</span>
                      <span className="text-[12px] text-gray-400">{[player.specialization, player.class].filter(Boolean).join(" · ")}</span>
                    </div>
                    <ul className="mt-2 space-y-1.5">
                      {placements.map(({ board, raid, role, todayTimes, weekTimes }) => (
                        <li key={raid.id} className="rounded-md bg-neutral-900 px-2.5 py-1.5">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-sm font-semibold text-gray-100">{raid.name}</span>
                            <span className="text-[12px] text-gray-400">{board.name}</span>
                            <span className="ml-auto rounded border border-neutral-700 px-1.5 text-[12px] text-gray-200">{ROLE_LABELS[role]}</span>
                          </div>
                          {(todayTimes.length > 0 || weekTimes.length > 0) && (
                            <div className="mt-0.5 text-[12px]">
                              {todayTimes.length > 0 && <span className="font-semibold text-sky-200">Сегодня {todayTimes.join(", ")}</span>}
                              {weekTimes.length > 0 && (
                                <span className="text-gray-400">{todayTimes.length > 0 ? " · " : ""}{weekTimes.map((item) => `${item.day} ${item.time}`).join(", ")}</span>
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </section>

              {unassigned.length > 0 && (
                <section aria-label="Не назначены" className="space-y-1">
                  <h3 className="text-[12px] font-semibold uppercase tracking-wide text-gray-400">Не назначены · {unassigned.length}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {unassigned.map(({ player }) => (
                      <span key={player.id} className="rounded border border-neutral-800 px-2 py-1 text-[13px]" style={{ color: readableNameColor(player.color) }}>
                        {player.name}
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
