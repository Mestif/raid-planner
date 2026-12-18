import { useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  DatabaseBackup,
  FileClock,
  Import,
  KeyRound,
  LogOut,
  X,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  Users
} from "lucide-react";
import { useAuthStore } from "../store/useAuthStore";
import { ChangePasswordForm } from "./ChangePasswordForm";
import {
  connectBoardSync,
  disconnectBoardSync,
  getOnlineViewers,
  PRESENCE_CHANGED_EVENT,
  type OnlineViewer
} from "../services/boardSync";
import packageMetadata from "../../package.json";
import type { GameId } from "../store/useRaidStore";
import { GAME_LABELS } from "../utils/foreverGame";

const DISPLAY_VERSION = packageMetadata.version.replace(/\.0$/, "");

const ROLLBACK_OPTIONS: { minutes: 1 | 5 | 15; label: string }[] = [
  { minutes: 1, label: "На 1 минуту" },
  { minutes: 5, label: "На 5 минут" },
  { minutes: 15, label: "На 15 минут" }
];

interface ToolbarProps {
  onAddPlayer: () => void;
  onSave: () => void;
  onRollback: (minutes: 1 | 5 | 15) => void;
  onOpenImport?: () => void;
  onRefreshArmory?: () => void;
  onOpenApiSettings?: () => void;
  onOpenApiLogs?: () => void;
  onOpenUsers?: () => void;
  onOpenMyRaids?: () => void;
  armoryLoading?: boolean;
  rollbackLoading?: boolean;
  todayDayName?: string;
  todayDate?: string;
  todaySchedule?: string[];
  addPlayerLabel?: string;
  /** Retail (Midnight) or WoW: Forever: switches boards and roster. */
  activeGame?: GameId;
  onGameChange?: (game: GameId) => void;
}

export function Toolbar({
  onAddPlayer,
  onSave,
  onRollback,
  onOpenImport,
  onRefreshArmory,
  onOpenApiSettings,
  onOpenApiLogs,
  onOpenUsers,
  onOpenMyRaids,
  armoryLoading,
  rollbackLoading,
  todayDayName,
  todayDate,
  todaySchedule = [],
  addPlayerLabel = "Добавить игрока",
  activeGame = "retail",
  onGameChange
}: ToolbarProps) {
  const isAdmin = useAuthStore((state) => state.role === "admin");
  const logout = useAuthStore((state) => state.logout);
  const [menuOpen, setMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [onlineViewers, setOnlineViewers] = useState<OnlineViewer[]>(getOnlineViewers);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  useEffect(() => {
    const updatePresence = (event: Event) => {
      setOnlineViewers((event as CustomEvent<OnlineViewer[]>).detail ?? []);
    };
    setOnlineViewers(getOnlineViewers());
    window.addEventListener(PRESENCE_CHANGED_EVENT, updatePresence);
    return () => window.removeEventListener(PRESENCE_CHANGED_EVENT, updatePresence);
  }, []);

  const displayedViewers = onlineViewers.slice(0, 6);
  const hiddenViewerCount = Math.max(0, onlineViewers.length - displayedViewers.length);
  const presenceTitle = onlineViewers.length > 0
    ? `Сейчас смотрят: ${onlineViewers.map((viewer) => viewer.username).join(", ")}`
    : "Сейчас никто не подключён";

  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-neutral-800 bg-neutral-900 px-2 py-2.5 shadow-lg sm:gap-4 sm:px-4">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-white">WOW RAID PLANNER</h1>
            <span className="hidden rounded border border-neutral-700 bg-neutral-800 px-1.5 py-0.5 text-[9px] text-gray-500 sm:inline" title="Версия приложения">v{DISPLAY_VERSION}</span>
          </div>
          <div className="mt-0.5 flex min-w-0 items-center gap-2 text-[10px] text-gray-500">
            {todayDayName && todayDate && <span className="hidden shrink-0 sm:inline">{todayDayName}, {todayDate}</span>}
            {todaySchedule.length > 0 && <span className="truncate text-sky-300">Сегодня: {todaySchedule.join(" · ")}</span>}
          </div>
        </div>
        {onGameChange && (
          <div role="tablist" aria-label="Игра" className="flex h-8 shrink-0 overflow-hidden rounded-md border border-neutral-700 bg-neutral-950">
            {(["retail", "forever"] as const).map((game) => {
              const active = activeGame === game;
              return (
                <button
                  key={game}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onGameChange(game)}
                  className={`whitespace-nowrap border-r border-neutral-700 px-2.5 text-[12px] font-semibold transition-colors last:border-r-0 ${
                    active
                      ? game === "forever" ? "bg-orange-500/20 text-orange-100" : "bg-sky-500/20 text-sky-100"
                      : "text-gray-400 hover:bg-neutral-800 hover:text-gray-200"
                  }`}
                  title={game === "forever" ? "WoW: Forever — свой ростер и рейды, без оптимизатора" : "Retail (Midnight) — сплиты, лут и оптимизатор"}
                >
                  {game === "forever" ? <><span className="sm:hidden">Forever</span><span className="hidden sm:inline">{GAME_LABELS.forever}</span></> : GAME_LABELS.retail}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="hidden min-w-0 flex-1 items-center justify-center px-3 lg:flex">
        {onlineViewers.length > 0 && (
          <div
            className="flex max-w-full min-w-0 items-center gap-1.5 overflow-hidden text-[10px]"
            title={presenceTitle}
            aria-label={presenceTitle}
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.55)]" />
            <Users size={12} className="shrink-0 text-gray-500" />
            <span className="shrink-0 text-gray-500">Смотрят:</span>
            {displayedViewers.map((viewer, index) => (
              <span key={`${viewer.role}:${viewer.username}`} className="flex min-w-0 items-center gap-1.5">
                {index > 0 && <span className="text-neutral-700">·</span>}
                <span className={`max-w-[110px] truncate font-medium ${viewer.role === "admin" ? "text-amber-300" : "text-sky-300"}`}>
                  {viewer.username}
                </span>
              </span>
            ))}
            {hiddenViewerCount > 0 && <span className="shrink-0 text-gray-400">+{hiddenViewerCount}</span>}
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2">
        {isAdmin && onRefreshArmory && (
          <button type="button" onClick={onRefreshArmory} disabled={armoryLoading} className="hidden items-center gap-1.5 rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1.5 text-[11px] text-gray-300 hover:bg-neutral-700 disabled:opacity-50 sm:inline-flex">
            <RefreshCw size={14} className={armoryLoading ? "animate-spin" : ""} />
            {armoryLoading ? "Обновление" : "Армори"}
          </button>
        )}
        {onOpenMyRaids && (
          <button type="button" onClick={onOpenMyRaids} className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-500/40 bg-sky-500/10 p-2 text-xs font-medium text-sky-100 hover:bg-sky-500/20 sm:px-3 sm:py-1.5" title="Где мои персонажи и во сколько рейды" aria-label="Мои рейды">
            <CalendarClock size={14} /> <span className="sm:hidden">Мои</span><span className="hidden sm:inline">Мои рейды</span>
          </button>
        )}
        <button type="button" onClick={onAddPlayer} className="inline-flex items-center gap-1.5 rounded-md bg-sky-600 p-2 text-xs font-medium text-white hover:bg-sky-500 sm:px-3 sm:py-1.5" title={addPlayerLabel}>
          <Plus size={14} /> <span className="hidden sm:inline">{addPlayerLabel}</span><span className="sr-only sm:hidden">{addPlayerLabel}</span>
        </button>
        {isAdmin && (
          <button type="button" onClick={onSave} className="hidden items-center gap-1.5 rounded-md border border-emerald-500/50 bg-emerald-600/15 px-2.5 py-1.5 text-[11px] text-emerald-200 hover:bg-emerald-600/25 sm:inline-flex" title="Создать локальный снимок актуального состояния">
            <DatabaseBackup size={14} /> Снимок
          </button>
        )}
        {isAdmin && (
          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setMenuOpen((value) => !value)} className="rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-gray-400 hover:bg-neutral-700 hover:text-gray-100">
              <MoreHorizontal size={16} />
              <span className="sr-only">Административные действия</span>
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full z-50 mt-1 w-[230px] rounded-md border border-neutral-700 bg-neutral-800 py-1 shadow-2xl">
                {onOpenImport && <button type="button" onClick={() => { onOpenImport(); setMenuOpen(false); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700"><Import size={14} /> Импорт игроков</button>}
                {onOpenUsers && <button type="button" onClick={() => { onOpenUsers(); setMenuOpen(false); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700"><Users size={14} /> Пользователи и доступ</button>}
                {onOpenApiSettings && <button type="button" onClick={() => { onOpenApiSettings(); setMenuOpen(false); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700"><Settings size={14} /> Настройки API</button>}
                {onOpenApiLogs && <button type="button" onClick={() => { onOpenApiLogs(); setMenuOpen(false); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700"><ScrollText size={14} /> Логи API</button>}
                <div className="my-1 border-t border-neutral-700" />
                <div className="px-3 py-1 text-[10px] uppercase text-gray-500">Откат состояния</div>
                {ROLLBACK_OPTIONS.map((option) => (
                  <button key={option.minutes} type="button" disabled={rollbackLoading} onClick={() => { onRollback(option.minutes); setMenuOpen(false); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-300 hover:bg-neutral-700 disabled:opacity-50">
                    <FileClock size={14} /> {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <button type="button" onClick={() => setPasswordOpen(true)} className="rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-gray-400 hover:bg-neutral-700 hover:text-gray-100" title="Сменить пароль">
          <KeyRound size={16} />
          <span className="sr-only">Сменить пароль</span>
        </button>
        <button type="button" onClick={() => void logout()} className="rounded-md border border-neutral-700 bg-neutral-800 p-1.5 text-gray-400 hover:bg-neutral-700 hover:text-gray-100" title="Выйти">
          <LogOut size={16} />
          <span className="sr-only">Выйти</span>
        </button>
      </div>
      {passwordOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4" onClick={() => setPasswordOpen(false)} role="dialog" aria-modal="true" aria-label="Смена пароля">
          <div className="w-full max-w-[400px] rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-center gap-3 border-b border-neutral-800 px-5 py-3">
              <KeyRound size={16} className="text-amber-300" />
              <h2 className="flex-1 text-sm font-semibold text-gray-100">Смена пароля</h2>
              <button type="button" onClick={() => setPasswordOpen(false)} className="ui-modal-close" aria-label="Закрыть"><X size={18} /></button>
            </header>
            <div className="px-5 py-5">
              <ChangePasswordForm
                onDone={() => {
                  // Смена пароля завершает старые сессии: переподключаем сокет с новой cookie.
                  disconnectBoardSync();
                  connectBoardSync();
                  setPasswordOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
