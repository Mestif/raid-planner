import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CircleCheck,
  FileText,
  GripVertical,
  LockKeyhole,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserRoundPlus,
  UserRoundX
} from "lucide-react";
import { Player, type BoardSaveFilter } from "../store/useRaidStore";
import { EMPTY_CLASS, getClassIconUrl, type TierPriority, type TierToken, type WowClass } from "../utils/classColors";
import {
  getLockoutLabel
} from "../utils/playerStatus";
import { getPlayerBoardSaveLockouts } from "../utils/boardSaves";
import { armoryIdentityHint, hasArmoryIdentity, isForeverPlayer } from "../utils/foreverGame";

function colorWithAlpha(color: string | undefined, alpha: number): string {
  const value = color?.replace("#", "") ?? "";
  if (!/^[0-9a-f]{6}$/i.test(value)) return `rgba(115, 115, 115, ${alpha})`;
  const red = Number.parseInt(value.slice(0, 2), 16);
  const green = Number.parseInt(value.slice(2, 4), 16);
  const blue = Number.parseInt(value.slice(4, 6), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

/** Имя персонажа: оттенок класса, осветлённый до читаемого на фоне того же цвета. */
export function readableNameColor(color: string | undefined): string {
  const value = color?.replace("#", "") ?? "";
  if (!/^[0-9a-f]{6}$/i.test(value)) return "#f3f4f6";
  const mix = (offset: number) => Math.round(Number.parseInt(value.slice(offset, offset + 2), 16) * 0.42 + 255 * 0.58);
  return `rgb(${mix(0)}, ${mix(2)}, ${mix(4)})`;
}

function characterNameClass(name: string): string {
  if (name.length > 24) return "text-[10px]";
  if (name.length > 20) return "text-[11px]";
  if (name.length > 16) return "text-xs";
  return "text-[13px]";
}

export type PlayerCardDensity = "full" | "compact";

function ClassIcon({ wowClass, compact = false }: { wowClass: Player["class"]; compact?: boolean }) {
  const sizeClass = compact ? "h-4 w-4" : "h-5 w-5";
  if (wowClass === EMPTY_CLASS) {
    return <span className={`flex ${sizeClass} shrink-0 items-center justify-center text-[9px] text-gray-500`}>—</span>;
  }
  return (
    <img
      src={getClassIconUrl(wowClass)}
      alt=""
      className={`${sizeClass} shrink-0 rounded object-cover ring-1 ring-black/40`}
      aria-hidden
      referrerPolicy="no-referrer"
    />
  );
}

function compactNameClass(name: string): string {
  if (name.length > 20) return "text-[9px]";
  if (name.length > 16) return "text-[10px]";
  if (name.length > 12) return "text-[11px]";
  return "text-[12px]";
}

const TIER_BADGE_CLASS: Record<string, string> = {
  M: "border-emerald-300/60 bg-emerald-400/20 text-emerald-100",
  V: "border-sky-300/60 bg-sky-400/20 text-sky-100",
  D: "border-violet-300/60 bg-violet-400/20 text-violet-100",
  Z: "border-amber-300/60 bg-amber-400/20 text-amber-100"
};

function TierPriorityBadge({
  tierToken,
  highlightLimit
}: {
  tierToken: Player["tierToken"];
  highlightLimit?: TierPriority;
}) {
  if (!tierToken) return null;
  const priority = Number.parseInt(tierToken.slice(1), 10);
  const highlighted = highlightLimit == null || (
    Number.isInteger(priority) && priority >= 1 && priority <= highlightLimit
  );
  return (
    <span
      data-tier-priority-active={highlighted ? "true" : "false"}
      className={`inline-flex h-4 min-w-6 shrink-0 items-center justify-center rounded border px-1 text-[10px] font-extrabold leading-none transition-colors ${
        highlighted
          ? TIER_BADGE_CLASS[tierToken[0]] ?? "border-neutral-500 bg-neutral-700 text-gray-200"
          : "border-neutral-700/80 bg-neutral-950/40 text-neutral-400"
      }`}
      title={`Tier-приоритет ${tierToken}${highlightLimit == null ? "" : highlighted ? " · активная волна" : " · вне активной волны"}`}
      aria-label={`Tier-приоритет ${tierToken}`}
    >
      {tierToken}
    </span>
  );
}

function PlayerSummary({ player }: { player: Player }) {
  const ilvl = player.averageItemLevel != null ? String(player.averageItemLevel) : "—";
  if (isForeverPlayer(player)) {
    // WoW: Forever: no tier sets or season loot; level matters while the realm levels up.
    return (
      <>
        <span className="text-gray-300">Ур. <strong className="font-semibold text-white">{player.characterLevel ?? "—"}</strong></span>
        <span className="text-gray-300">ilvl <strong className="font-semibold text-white">{ilvl}</strong></span>
        {player.specialization && <span className="min-w-0 truncate text-gray-400">{player.specialization}</span>}
      </>
    );
  }
  const tierPieces = player.tierPieces != null ? `${player.tierPieces}/5` : "—/5";
  return (
    <>
      <span className="text-gray-300">Тир <strong className="font-semibold text-white">{tierPieces}</strong></span>
      <span className="text-gray-300">ilvl <strong className="font-semibold text-white">{ilvl}</strong></span>
    </>
  );
}

export const PlayerCardOverlay = memo(function PlayerCardOverlay({
  player,
  density = "full",
  priorityHighlightLimit
}: {
  player: Player;
  density?: PlayerCardDensity;
  priorityHighlightLimit?: TierPriority;
}) {
  const compact = density === "compact";
  return (
    <div
      className={`relative flex items-center overflow-hidden rounded-md border text-gray-100 shadow-xl ${compact ? "h-7 w-[210px] gap-1.5 px-2 pl-2.5" : "h-9 w-[264px] gap-1.5 px-2 pl-2.5"}`}
      style={{
        borderColor: colorWithAlpha(player.color, 0.72),
        backgroundColor: colorWithAlpha(player.color, 0.24)
      }}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: player.color || "#737373" }} />
      <ClassIcon wowClass={player.class} compact={compact} />
      {compact ? (
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <span className={`${compactNameClass(player.name)} min-w-0 flex-1 whitespace-nowrap font-bold leading-4`} style={{ color: readableNameColor(player.color) }}>{player.name}</span>
          <TierPriorityBadge tierToken={player.tierToken} highlightLimit={priorityHighlightLimit} />
        </div>
      ) : (
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <span className={`${characterNameClass(player.name)} min-w-0 flex-1 truncate whitespace-nowrap font-bold leading-4 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]`} style={{ color: readableNameColor(player.color) }} title={player.name}>
              {player.name}
            </span>
            <TierPriorityBadge tierToken={player.tierToken} highlightLimit={priorityHighlightLimit} />
          </div>
          <div className="flex items-center gap-2 whitespace-nowrap text-[11px] leading-[14px]">
            <PlayerSummary player={player} />
          </div>
        </div>
      )}
    </div>
  );
});

interface PlayerCardBaseProps {
  player: Player;
  rosterClasses?: WowClass[];
  onNotes?: (player: Player) => void;
  onDelete?: (id: string) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  onOpenGear?: (player: Player) => void;
  onRefreshArmory?: (playerId: string) => void;
  armoryRefreshLoading?: boolean;
  armoryRefreshNextAllowedAt?: number;
  armoryRefreshNow?: number;
  onEdit?: (player: Player) => void;
  onAssign?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  onRemoveFromRaid?: (player: Player, raidId: string) => void;
  raidIdForRemove?: string;
  canEdit?: boolean;
  canDelete?: boolean;
  canChangeTier?: boolean;
  deleteBlockedReason?: string;
  tooltipTitle?: string;
  density?: PlayerCardDensity;
  /** На доске цветом выделяются только P1–P{limit}; вне рейдов лимит не задаётся. */
  priorityHighlightLimit?: TierPriority;
  /** Если задано, замок отражает только сейвы активной доски. */
  lockoutFilters?: BoardSaveFilter[];
}

interface PlayerCardProps extends PlayerCardBaseProps {
  isDragging?: boolean;
  hasNotes?: boolean;
  isDuplicateHighlight?: boolean;
  showTooltip?: boolean;
  draggable?: boolean;
  dragAttributes?: React.HTMLAttributes<HTMLDivElement>;
  dragListeners?: Record<string, unknown>;
  dragStyle?: React.CSSProperties;
  dragRef?: (element: HTMLDivElement | null) => void;
}

function ActionsMenu({
  player,
  onOpenGear,
  onRefreshArmory,
  armoryRefreshLoading,
  armoryRefreshNextAllowedAt,
  armoryRefreshNow,
  onRemoveFromRaid,
  raidId,
  onAssign,
  onNotes,
  onEdit,
  onDelete,
  canEdit,
  canDelete,
  deleteBlockedReason,
  onClose,
  anchorRef
}: {
  player: Player;
  onOpenGear?: (player: Player) => void;
  onRefreshArmory?: (playerId: string) => void;
  armoryRefreshLoading?: boolean;
  armoryRefreshNextAllowedAt?: number;
  armoryRefreshNow?: number;
  onRemoveFromRaid?: (player: Player, raidId: string) => void;
  raidId?: string;
  onAssign?: (player: Player) => void;
  onNotes?: (player: Player) => void;
  onEdit?: (player: Player) => void;
  onDelete?: (id: string) => void;
  canEdit: boolean;
  canDelete: boolean;
  deleteBlockedReason?: string;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const width = 240;
    setPosition({
      top: Math.min(rect.bottom + 4, window.innerHeight - 260),
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    });
  }, [anchorRef]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !anchorRef.current?.contains(target)) onClose();
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [anchorRef, onClose]);

  const run = (callback: (() => void) | undefined) => {
    callback?.();
    onClose();
  };
  const refreshRemainingMs = Math.max(
    0,
    (armoryRefreshNextAllowedAt ?? 0) - (armoryRefreshNow ?? Date.now())
  );
  const refreshWaitMinutes = Math.max(1, Math.ceil(refreshRemainingMs / 60_000));
  const refreshDisabled = armoryRefreshLoading || refreshRemainingMs > 0 || !hasArmoryIdentity(player);
  const refreshLabel = armoryRefreshLoading
    ? "Обновление..."
    : refreshRemainingMs > 0
      ? `Армори: через ${refreshWaitMinutes} мин.`
      : !hasArmoryIdentity(player)
        ? armoryIdentityHint(player)
        : "Обновить из Армори";

  return createPortal(
    <div
      ref={ref}
      className="fixed z-[9999] w-[240px] rounded-md border border-neutral-600 bg-neutral-800 py-1 shadow-2xl"
      style={position}
    >
      {onOpenGear && (
        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => run(() => onOpenGear(player))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-100 hover:bg-neutral-700">
          <ShieldAlert size={14} /> Карточка и экипировка
        </button>
      )}
      {onRefreshArmory && canEdit && (
        <button
          type="button"
          disabled={refreshDisabled}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => run(() => onRefreshArmory(player.id))}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-cyan-200 hover:bg-neutral-700 disabled:cursor-not-allowed disabled:text-gray-500 disabled:hover:bg-transparent"
          title={refreshLabel}
        >
          <RefreshCw size={14} className={armoryRefreshLoading ? "animate-spin" : ""} />
          {refreshLabel}
        </button>
      )}
      {onAssign && canEdit && (
        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => run(() => onAssign(player))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700">
          <UserRoundPlus size={14} /> Назначить или переместить
        </button>
      )}
      {!onOpenGear && onNotes && (
        <button type="button" onClick={() => run(() => onNotes(player))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700">
          <FileText size={14} /> Заметки
        </button>
      )}
      {!onOpenGear && onEdit && canEdit && (
        <button type="button" onClick={() => run(() => onEdit(player))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700">
          <Pencil size={14} /> Редактировать
        </button>
      )}
      {onRemoveFromRaid && raidId && canEdit && (
        <>
          <div className="my-1 border-t border-neutral-700" />
          <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => run(() => onRemoveFromRaid(player, raidId))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-amber-200 hover:bg-neutral-700">
            <UserRoundX size={14} /> Убрать только из этого рейда
          </button>
        </>
      )}
      {onDelete && canDelete && (
        <button type="button" onPointerDown={(event) => event.stopPropagation()} onClick={() => run(() => onDelete(player.id))} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-300 hover:bg-red-950/50">
          <Trash2 size={14} /> Удалить из ростера
        </button>
      )}
      {onDelete && !canDelete && deleteBlockedReason && (
        <div className="flex items-start gap-2 px-3 py-2 text-[11px] leading-4 text-gray-500" title={deleteBlockedReason}>
          <Trash2 size={14} className="mt-0.5 shrink-0" /> {deleteBlockedReason}
        </div>
      )}
    </div>,
    document.body
  );
}

export const PlayerCard = memo(function PlayerCard({
  player,
  onRemoveFromRaid,
  raidIdForRemove,
  onNotes,
  onDelete,
  onOpenGear,
  onRefreshArmory,
  armoryRefreshLoading,
  armoryRefreshNextAllowedAt,
  armoryRefreshNow,
  onEdit,
  onAssign,
  canEdit = true,
  canDelete = true,
  deleteBlockedReason,
  tooltipTitle,
  isDragging,
  isDuplicateHighlight,
  draggable = true,
  dragAttributes,
  dragListeners,
  dragStyle,
  dragRef,
  density = "full",
  priorityHighlightLimit,
  lockoutFilters
}: PlayerCardProps) {
  const livePlayer = player;
  const isDraggable = draggable && Boolean(dragListeners);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsButtonRef = useRef<HTMLButtonElement>(null);
  const hasActions = Boolean(onOpenGear || (canEdit && (onAssign || onRemoveFromRaid || onRefreshArmory)) || onDelete);
  const compact = density === "compact";
  const boardSaveLockouts = lockoutFilters == null
    ? null
    : getPlayerBoardSaveLockouts(livePlayer, lockoutFilters);
  const showLockout = boardSaveLockouts == null
    ? livePlayer.lockoutStatus !== "clear"
    : boardSaveLockouts.length > 0;
  const fullLockout = boardSaveLockouts == null
    ? livePlayer.lockoutStatus === "locked"
    : boardSaveLockouts.some((lockout) => lockout.total > 0 && lockout.killed >= lockout.total);
  const lockoutLabel = boardSaveLockouts == null
    ? getLockoutLabel(livePlayer.lockoutStatus)
    : boardSaveLockouts.map((lockout) => `${lockout.instance} · ${lockout.difficulty} ${lockout.killed}/${lockout.total}`).join("; ");

  return (
    <div
      ref={dragRef}
      data-player-card-density={density}
      style={{
        ...dragStyle,
        borderColor: isDuplicateHighlight ? undefined : colorWithAlpha(livePlayer.color, 0.62),
        backgroundColor: isDuplicateHighlight
          ? undefined
          : colorWithAlpha(livePlayer.color, 0.18)
      }}
      className={`group relative flex w-full min-w-0 items-center overflow-hidden rounded-md border text-gray-100 shadow-sm transition-[border-color,background-color,opacity] ${
        compact ? "h-7 min-h-7 gap-1 px-1.5 pl-2" : "h-9 min-h-9 gap-1.5 px-1.5 pl-2"
      } ${
        isDragging ? "invisible" : ""
      } ${
        isDuplicateHighlight
          ? "border-red-500 bg-red-950/80 ring-1 ring-red-500"
          : "hover:brightness-110"
      }`}
      title={isDuplicateHighlight ? "Один и тот же персонаж не может быть в нескольких рейдах" : tooltipTitle}
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: livePlayer.color || "#737373" }} />
      {isDraggable && (
        <button
          type="button"
          {...(dragAttributes as React.ButtonHTMLAttributes<HTMLButtonElement>)}
          {...(dragListeners as React.ButtonHTMLAttributes<HTMLButtonElement>)}
          className={`${compact ? "-ml-1 p-0 text-white/25 group-hover:text-white/50" : "-ml-1 p-0.5 text-white/35"} shrink-0 cursor-grab rounded hover:bg-black/20 hover:text-white active:cursor-grabbing`}
          title={`Перетащить ${livePlayer.name}`}
        >
          <GripVertical size={compact ? 10 : 12} />
          <span className="sr-only">Перетащить {livePlayer.name}</span>
        </button>
      )}
      <ClassIcon wowClass={livePlayer.class} compact={compact} />
      <button
        type="button"
        disabled={!onOpenGear}
        onClick={() => onOpenGear?.(livePlayer)}
        className={`min-w-0 flex-1 text-left disabled:cursor-default ${compact ? "flex items-center gap-1" : ""}`}
        title={onOpenGear ? `Открыть карточку ${livePlayer.name}` : livePlayer.name}
      >
        {compact ? (
          <>
            <span className={`${compactNameClass(livePlayer.name)} min-w-0 flex-1 whitespace-nowrap font-bold leading-4`} style={{ color: readableNameColor(livePlayer.color) }}>
              {livePlayer.name}
            </span>
            <TierPriorityBadge tierToken={livePlayer.tierToken} highlightLimit={priorityHighlightLimit} />
          </>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-1">
              <span
                data-player-card-name
                className={`${characterNameClass(livePlayer.name)} min-w-0 flex-1 truncate whitespace-nowrap font-bold leading-4 [text-shadow:0_1px_2px_rgba(0,0,0,0.9)]`}
                style={{ color: readableNameColor(livePlayer.color) }}
                title={livePlayer.name}
              >
                {livePlayer.name}
              </span>
              <TierPriorityBadge tierToken={livePlayer.tierToken} highlightLimit={priorityHighlightLimit} />
              {livePlayer.isGeared && <span className="inline-flex shrink-0" title="Одет: учитывается только для состава"><CircleCheck size={12} className="text-emerald-300" aria-label="Одет" /></span>}
              {showLockout && (
                <span className="inline-flex shrink-0" title={lockoutLabel}>
                  <LockKeyhole
                    size={11}
                    className={fullLockout ? "text-red-300" : "text-amber-300"}
                    aria-label={lockoutLabel}
                  />
                </span>
              )}
            </div>
            <div data-player-card-summary className="flex min-w-0 items-center gap-2 overflow-hidden whitespace-nowrap text-[11px] leading-[14px]">
              <PlayerSummary player={livePlayer} />
            </div>
          </>
        )}
      </button>
      {hasActions && (
        <button
          ref={actionsButtonRef}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setActionsMenuOpen((value) => !value);
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className={`${compact ? "p-0 text-white/25 opacity-0 group-hover:opacity-100 focus:opacity-100" : "p-0.5 text-white/45"} shrink-0 rounded hover:bg-black/20 hover:text-white`}
          title="Действия"
        >
          <MoreHorizontal size={compact ? 12 : 14} />
          <span className="sr-only">Действия с {livePlayer.name}</span>
        </button>
      )}
      {actionsMenuOpen && (
        <ActionsMenu
          player={livePlayer}
          onOpenGear={onOpenGear}
          onRefreshArmory={onRefreshArmory}
          armoryRefreshLoading={armoryRefreshLoading}
          armoryRefreshNextAllowedAt={armoryRefreshNextAllowedAt}
          armoryRefreshNow={armoryRefreshNow}
          onRemoveFromRaid={onRemoveFromRaid}
          raidId={raidIdForRemove}
          onAssign={onAssign}
          onNotes={onNotes}
          onEdit={onEdit}
          onDelete={onDelete}
          canEdit={canEdit}
          canDelete={canDelete}
          deleteBlockedReason={deleteBlockedReason}
          onClose={() => setActionsMenuOpen(false)}
          anchorRef={actionsButtonRef}
        />
      )}
    </div>
  );
});
