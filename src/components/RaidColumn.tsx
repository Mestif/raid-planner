import { memo, useRef, useState, useEffect } from "react";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Copy, LoaderCircle, MoreHorizontal, Send, Trash2 } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  Player,
  Raid,
  EMPTY_SLOT,
  getBoardGroupCapacity,
  getBoardSlotLimits,
  type BoardKind,
  type ForeverRaidSize,
  type GameId,
  type BoardOptimizationMode,
  type BoardSaveFilter
} from "../store/useRaidStore";
import { RaidBuffStrip } from "./RaidBuffStrip";
import { type TierPriority, type TierToken, type WowClass } from "../utils/classColors";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SortablePlayerCard } from "./SortablePlayerCard";
import { PlayerCardOverlay, type PlayerCardDensity } from "./PlayerCard";
import { buildRaidGearPlan, type TierFamily } from "../../shared/raidGearPlan";
import { getRaidDpsComposition } from "../utils/raidComposition";
import { useModalEscape } from "../hooks/useModalEscape";

function SortableEmptySlot({ sortableId, density }: { sortableId: string; density: PlayerCardDensity }) {
  const { setNodeRef, transform, transition, isOver } = useSortable({ id: sortableId });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex shrink-0 items-center justify-center rounded border border-dashed border-neutral-600 text-[10px] text-gray-500 ${density === "compact" ? "h-7 min-h-7" : "h-9 min-h-9"} ${isOver ? "bg-neutral-700/50" : ""}`}
    >
      —
    </div>
  );
}

const SECTIONS: { key: "tanks" | "damagers" | "healers"; label: string }[] = [
  { key: "tanks", label: "Танки" },
  { key: "damagers", label: "Бойцы" },
  { key: "healers", label: "Лекари" }
];

const TIER_FAMILY_ORDER = ["M", "V", "Z", "D"] as const satisfies readonly TierFamily[];
const TIER_SUMMARY_CLASS: Record<TierFamily, string> = {
  M: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  V: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  D: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  Z: "border-amber-400/40 bg-amber-400/10 text-amber-200"
};

export interface RowAccountIdsByRole {
  tanks: string[];
  healers: string[];
  damagers: string[];
}

interface RaidColumnProps {
  raid: Raid;
  boardKind?: BoardKind;
  /** WoW: Forever boards: no buffs, gear plan or loot waves; raids have a total capacity. */
  boardGame?: GameId;
  raidSize?: ForeverRaidSize;
  playersById: Map<string, Player>;
  accounts?: { id: string; nickname?: string }[];
  /** Порядок строк по accountId для выравнивания персонажей одного игрока в одну линию. */
  rowAccountIdsByRole?: RowAccountIdsByRole | null;
  /** Id персонажей, которые в нескольких рейдах — подсветить как ошибку (последнее добавление). */
  duplicateHighlightPlayerIds?: Set<string>;
  isBench?: boolean;
  canRenameRaid?: boolean;
  canDeleteRaid?: boolean;
  getCanMovePlayer: (player: Player) => boolean;
  otherBoards?: { id: string; name: string }[];
  onCopyToBoard?: (raidId: string, targetBoardId: string) => void;
  onPublishDiscord?: () => Promise<{ ok: true; sentAt: number } | { ok: false; error: string }>;
  rosterClasses?: WowClass[];
  onOpenGear?: (player: Player) => void;
  onRename?: (name: string) => void;
  onMovePrevious?: () => void;
  onMoveNext?: () => void;
  showMoveControls?: boolean;
  onDelete?: () => void;
  onNotesPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onRemoveFromRaid?: (player: Player, raidId: string) => void;
  onAssignPlayer?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  /** Юзер может менять тир на своих персонажах. (player) => true если можно менять тир. */
  getCanChangeTier?: (player: Player) => boolean;
  layoutMode?: "column" | "detail";
  density?: PlayerCardDensity;
  priorityHighlightLimit: TierPriority;
  saveFilters?: BoardSaveFilter[];
  optimizationMode?: BoardOptimizationMode;
}

function RaidSlotSection({
  raidId,
  slotKey,
  label,
  maxSlots,
  showCapacity,
  playerIds,
  playersById,
  rosterClasses,
  onOpenGear,
  getCanMovePlayer,
  onNotesPlayer,
  onDeletePlayer,
  onRemoveFromRaidRaw,
  onAssignPlayer,
  onEditStatus,
  rowAccountIds,
  duplicateHighlightPlayerIds,
  getCanChangeTier,
  onTierChange,
  accounts,
  density,
  priorityHighlightLimit,
  saveFilters
}: {
  raidId: string;
  slotKey: "tanks" | "damagers" | "healers";
  label: string;
  maxSlots: number;
  showCapacity: boolean;
  playerIds: string[];
  playersById: Map<string, Player>;
  rosterClasses: WowClass[];
  onOpenGear?: (player: Player) => void;
  getCanMovePlayer: (player: Player) => boolean;
  onNotesPlayer: (player: Player) => void;
  onDeletePlayer: (id: string) => void;
  onRemoveFromRaidRaw?: (player: Player, raidId: string) => void;
  onAssignPlayer?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  rowAccountIds?: string[];
  duplicateHighlightPlayerIds?: Set<string>;
  getCanChangeTier?: (player: Player) => boolean;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  accounts?: { id: string; nickname?: string }[];
  density: PlayerCardDensity;
  priorityHighlightLimit: TierPriority;
  saveFilters: BoardSaveFilter[];
}) {
  const canChangeTierFor = (p: Player | null) => (p && getCanChangeTier ? getCanChangeTier(p) : false);
  const getTooltipTitle = (p: Player) => (accounts?.find((a) => a.id === p.accountId)?.nickname ?? p.name);
  const containerId = `${raidId}::${slotKey}`;
  const { setNodeRef, isOver } = useDroppable({
    id: containerId,
    data: { type: "container", containerId }
  });

  const useRows = rowAccountIds && rowAccountIds.length > 0;
  const displayList: (Player | null)[] = useRows
    ? rowAccountIds.map((accountId) => {
        const playerId = playerIds.find((id) => id !== EMPTY_SLOT && playersById.get(id)?.accountId === accountId);
        return playerId ? (playersById.get(playerId) ?? null) : null;
      })
    : playerIds.map((id) => (id === EMPTY_SLOT ? null : (playersById.get(id) ?? null)));

  const filledCount = playerIds.filter((id) => id !== EMPTY_SLOT).length;
  const sortableItems = playerIds.map((id, i) =>
    id === EMPTY_SLOT ? `${raidId}::${slotKey}::empty::${i}` : `${raidId}::${slotKey}::${id}`
  );

  return (
    <div
      ref={setNodeRef}
      className={`min-h-[28px] rounded-md border border-neutral-700/80 p-1 transition-colors ${
        isOver ? "bg-neutral-800/50 ring-1 ring-accent/60" : "bg-neutral-900/40"
      }`}
    >
      <div className="mb-0.5 flex items-center justify-between px-1">
        <span className={`${density === "compact" ? "text-[10px]" : "text-[11px]"} font-semibold uppercase tracking-wide text-gray-400`}>
          {label} ({filledCount}{showCapacity ? `/${maxSlots}` : ""})
        </span>
      </div>
      <SortableContext items={sortableItems} strategy={verticalListSortingStrategy}>
        <div className="min-h-[28px] space-y-0.5">
          {displayList.length === 0 && !useRows ? (
            <div className="rounded border border-dashed border-neutral-600 py-2 px-2 text-center text-[10px] text-gray-500">
              Перетащите сюда
            </div>
          ) : useRows ? (
            displayList.map((player, i) => (
              <div key={player ? `${raidId}::${slotKey}::${player.id}` : `empty-${raidId}-${slotKey}-${rowAccountIds![i]}-${i}`} className={`${density === "compact" ? "h-7 min-h-7" : "h-9 min-h-9"} w-full overflow-hidden`}>
                {player ? (
                  <SortablePlayerCard
                    player={player}
                    sortableId={`${raidId}::${slotKey}::${player.id}`}
                    rosterClasses={rosterClasses}
                    canEdit={getCanMovePlayer(player)}
                    canDelete={false}
                    canChangeTier={canChangeTierFor(player)}
                    tooltipTitle={getTooltipTitle(player)}
                    draggable={getCanMovePlayer(player)}
                    onNotes={onNotesPlayer}
                    onDelete={onDeletePlayer}
                    onTierChange={onTierChange}
                    onOpenGear={onOpenGear}
                    onRemoveFromRaid={onRemoveFromRaidRaw}
                    onAssign={onAssignPlayer}
                    onEditStatus={onEditStatus}
                    raidIdForRemove={raidId}
                    isDuplicateHighlight={duplicateHighlightPlayerIds?.has(player.id)}
                    density={density}
                    priorityHighlightLimit={priorityHighlightLimit}
                    lockoutFilters={saveFilters}
                  />
                ) : (
                  <div className={`flex shrink-0 items-center justify-center rounded border border-dashed border-neutral-600 text-[10px] text-gray-500 ${density === "compact" ? "h-7 min-h-7" : "h-9 min-h-9"}`}>
                    —
                  </div>
                )}
              </div>
            ))
          ) : (
            displayList.map((player, i) =>
              player ? (
                <SortablePlayerCard
                  key={sortableItems[i]}
                  player={player}
                  sortableId={sortableItems[i]}
                  rosterClasses={rosterClasses}
                  canEdit={getCanMovePlayer(player)}
                  canDelete={false}
                  canChangeTier={canChangeTierFor(player)}
                  tooltipTitle={getTooltipTitle(player)}
                  draggable={getCanMovePlayer(player)}
                  onNotes={onNotesPlayer}
                  onDelete={onDeletePlayer}
                  onTierChange={onTierChange}
                  onOpenGear={onOpenGear}
                  onRemoveFromRaid={onRemoveFromRaidRaw}
                  onAssign={onAssignPlayer}
                  onEditStatus={onEditStatus}
                  raidIdForRemove={raidId}
                  isDuplicateHighlight={duplicateHighlightPlayerIds?.has(player.id)}
                  density={density}
                  priorityHighlightLimit={priorityHighlightLimit}
                  lockoutFilters={saveFilters}
                />
              ) : (
                <SortableEmptySlot key={sortableItems[i]} sortableId={sortableItems[i]} density={density} />
              )
            )
          )}
        </div>
      </SortableContext>
    </div>
  );
}

export const RaidColumn = memo(function RaidColumn({
  raid,
  boardKind = "raid",
  boardGame = "retail",
  raidSize,
  playersById,
  accounts = [],
  rowAccountIdsByRole,
  duplicateHighlightPlayerIds,
  isBench,
  canRenameRaid = true,
  canDeleteRaid = true,
  getCanMovePlayer,
  otherBoards = [],
  onCopyToBoard,
  onPublishDiscord,
  rosterClasses = [],
  onOpenGear,
  onRename,
  onMovePrevious,
  onMoveNext,
  showMoveControls = false,
  onDelete,
  onNotesPlayer,
  onDeletePlayer,
  onRemoveFromRaid,
  onAssignPlayer,
  onEditStatus,
  onTierChange,
  getCanChangeTier,
  layoutMode = "column",
  density = "full",
  priorityHighlightLimit,
  saveFilters = [],
  optimizationMode = "heroic-split"
}: RaidColumnProps) {
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const { setNodeRef, isOver } = useDroppable({
    id: raid.id,
    data: { type: "container", containerId: raid.id }
  });

  const raidPlayerIds = [...raid.tanks, ...raid.damagers, ...raid.healers];
  const total = new Set(raidPlayerIds.filter(Boolean)).size;
  const isParty = boardKind === "party";
  const isForever = boardGame === "forever";
  const slotLimits = getBoardSlotLimits({ kind: boardKind, game: boardGame, raidSize });
  const groupCapacity = getBoardGroupCapacity({ kind: boardKind, game: boardGame, raidSize });
  /** Retail split raids show buffs and the gear plan; Forever and party groups do not. */
  const showRaidPlanning = !isBench && !isParty && !isForever;
  const raidIlvl = (() => {
    const ilvls = raidPlayerIds
      .map((id) => playersById.get(id)?.averageItemLevel)
      .filter((v): v is number => typeof v === "number" && v > 0);
    if (ilvls.length === 0) return null;
    return Math.round(ilvls.reduce((a, b) => a + b, 0) / ilvls.length);
  })();
  const raidPlayers = [...new Set(raidPlayerIds)]
    .map((id) => playersById.get(id))
    .filter((player): player is Player => Boolean(player));
  const gearPlan = buildRaidGearPlan(raidPlayers, priorityHighlightLimit);
  const isMythic = optimizationMode === "mythic-progression";
  const dpsComposition = getRaidDpsComposition(
    [...new Set(raid.damagers)].map((id) => playersById.get(id)).filter((player): player is Player => Boolean(player))
  );
  const gearPlanTitle = gearPlan.groups.length > 0
    ? gearPlan.groups.map((group) => {
        const tiers = TIER_FAMILY_ORDER
          .filter((family) => (group.tierCounts[family] ?? 0) > 0)
          .map((family) => `${family}${group.priority} ×${group.tierCounts[family]}`)
          .join(", ");
        return `P${group.priority}: ${group.playerIds.length}${tiers ? ` (${tiers})` : ""}`;
      }).join("; ")
    : `В активной волне P1${priorityHighlightLimit > 1 ? `–P${priorityHighlightLimit}` : ""} никто не одевается`;

  const [gearPlanOpen, setGearPlanOpen] = useState(false);
  const [discordState, setDiscordState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [discordError, setDiscordError] = useState("");
  const gearPlanRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!gearPlanOpen) return;
    const close = (e: MouseEvent) => {
      if (gearPlanRef.current && !gearPlanRef.current.contains(e.target as Node)) setGearPlanOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [gearPlanOpen]);
  useModalEscape(gearPlanOpen, () => setGearPlanOpen(false));

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(event.target as Node)) setActionsMenuOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, [actionsMenuOpen]);
  useModalEscape(actionsMenuOpen, () => setActionsMenuOpen(false));

  const showCopy = !isBench && otherBoards.length > 0 && onCopyToBoard;
  const showDelete = !isBench && canDeleteRaid && Boolean(onDelete);
  const unitLabel = isParty ? "группу" : "рейд";

  const publishDiscord = async () => {
    if (!onPublishDiscord || discordState === "sending") return;
    setDiscordState("sending");
    setDiscordError("");
    const result = await onPublishDiscord();
    if (result.ok) {
      setDiscordState("sent");
      window.setTimeout(() => setDiscordState("idle"), 2500);
      return;
    }
    setDiscordError(result.error);
    setDiscordState("error");
    window.setTimeout(() => setDiscordState("idle"), 6000);
  };

  return (
    <div
      ref={setNodeRef}
      className={`flex h-full shrink-0 flex-col rounded-lg border border-neutral-800 bg-surface/95 px-2 py-2 shadow-soft-lg transition-colors ${
        layoutMode === "detail"
          ? "w-full min-w-[760px]"
          : density === "compact"
            ? "w-[210px] min-w-[210px] max-w-[210px]"
            : "w-[264px] min-w-[264px] max-w-[264px]"
      } ${
        isOver ? "ring-2 ring-accent/70" : ""
      }`}
    >
      <div className={`mb-1.5 flex shrink-0 flex-col gap-0.5 ${showRaidPlanning ? "min-h-16" : "min-h-10"}`}>
        <div className="flex items-start justify-between gap-2 min-h-0">
          <div className="min-w-0 flex-1 overflow-hidden">
            <div className="flex items-center gap-1.5">
              {canRenameRaid ? (
                <input
                  className="max-w-[200px] rounded bg-transparent text-sm font-semibold uppercase tracking-wide text-gray-100 outline-none focus:ring-1 focus:ring-accent px-1 py-0.5"
                  value={raid.name}
                  onChange={(e) => onRename?.(e.target.value)}
                  spellCheck={false}
                />
              ) : (
                <span className="text-sm font-semibold uppercase tracking-wide text-gray-100 px-1 py-0.5 truncate">
                  {raid.name}
                </span>
              )}
              {isBench && (
                <span className="shrink-0 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300 border border-amber-500/40">
                  Резерв
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
          {!isBench && showMoveControls && (
            <div className="inline-flex overflow-hidden rounded-md border border-neutral-700 bg-neutral-900">
              <button
                type="button"
                onClick={onMovePrevious}
                disabled={!onMovePrevious}
                className="inline-flex h-[23px] w-[23px] items-center justify-center text-gray-300 transition-colors hover:bg-neutral-700 hover:text-white disabled:cursor-not-allowed disabled:text-gray-700"
                title={onMovePrevious ? `Переместить ${isParty ? "группу" : "рейд"} левее` : "Уже первый"}
                aria-label={`Переместить ${isParty ? "группу" : "рейд"} левее`}
              >
                <ArrowLeft size={12} />
              </button>
              <button
                type="button"
                onClick={onMoveNext}
                disabled={!onMoveNext}
                className="inline-flex h-[23px] w-[23px] items-center justify-center border-l border-neutral-700 text-gray-300 transition-colors hover:bg-neutral-700 hover:text-white disabled:cursor-not-allowed disabled:text-gray-700"
                title={onMoveNext ? `Переместить ${isParty ? "группу" : "рейд"} правее` : "Уже последний"}
                aria-label={`Переместить ${isParty ? "группу" : "рейд"} правее`}
              >
                <ArrowRight size={12} />
              </button>
            </div>
          )}
          {!isBench && onPublishDiscord && (
            <button
              type="button"
              onClick={() => void publishDiscord()}
              disabled={discordState === "sending"}
              className={`inline-flex items-center rounded-md border px-1.5 py-1 text-[11px] transition-colors disabled:cursor-wait ${
                discordState === "sent"
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-200"
                  : discordState === "error"
                    ? "border-red-500/50 bg-red-500/15 text-red-200"
                    : "border-indigo-400/40 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/20 hover:text-indigo-100"
              }`}
              title={discordState === "error" ? discordError : `Отправить состав ${isParty ? "группы" : "рейда"} в Discord`}
              aria-label={discordState === "error" ? discordError : `Отправить состав ${isParty ? "группы" : "рейда"} в Discord`}
            >
              {discordState === "sending" ? <LoaderCircle size={13} className="animate-spin" />
                : discordState === "sent" ? <Check size={13} />
                  : discordState === "error" ? <AlertCircle size={13} />
                    : <Send size={13} />}
            </button>
          )}
          {(showCopy || showDelete) && (
            <div className="relative" ref={actionsMenuRef}>
              <button
                type="button"
                onClick={() => setActionsMenuOpen((value) => !value)}
                className={`inline-flex items-center rounded-md border px-1.5 py-1 text-[11px] transition-colors ${
                  actionsMenuOpen
                    ? "border-neutral-500 bg-neutral-700 text-gray-100"
                    : "border-neutral-700 bg-neutral-900 text-gray-300 hover:bg-neutral-700 hover:text-gray-100"
                }`}
                title={`Действия с ${isParty ? "группой" : "рейдом"}`}
                aria-label={`Действия с ${isParty ? "группой" : "рейдом"} ${raid.name}`}
                aria-haspopup="menu"
                aria-expanded={actionsMenuOpen}
              >
                <MoreHorizontal size={13} />
              </button>
              {actionsMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-1 min-w-[220px] rounded-md border border-neutral-600 bg-neutral-800 py-1 shadow-lg">
                  {showCopy && otherBoards.map((board) => (
                    <button
                      key={board.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onCopyToBoard?.(raid.id, board.id);
                        setActionsMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-gray-200 hover:bg-neutral-700"
                    >
                      <Copy size={13} className="shrink-0 text-gray-400" />
                      <span className="min-w-0 truncate">Копировать на доску «{board.name}»</span>
                    </button>
                  ))}
                  {showCopy && showDelete && <div className="my-1 border-t border-neutral-700" />}
                  {showDelete && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setActionsMenuOpen(false);
                        onDelete?.();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-red-300 hover:bg-red-900/50 hover:text-red-100"
                    >
                      <Trash2 size={13} className="shrink-0" />
                      Удалить {unitLabel}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
        <div className="mt-0.5 flex min-w-0 items-center justify-between gap-2 px-1 text-[12px] text-gray-400">
          <span className="min-w-0 truncate">
            {isBench ? "Не назначены · " : ""}
            {total} персонаж{total % 10 === 1 && total % 100 !== 11 ? "" : total % 10 >= 2 && total % 10 <= 4 && (total % 100 < 10 || total % 100 >= 20) ? "а" : "ей"}
            {groupCapacity != null && !isBench && <> · {total}/{groupCapacity}</>}
          </span>
          {!isBench && raidIlvl != null && (
            <span className="shrink-0 font-medium text-gray-300">ilvl {raidIlvl}</span>
          )}
        </div>
        {showRaidPlanning && (
          <div className="mt-1 px-1">
            <RaidBuffStrip players={raidPlayers} mode={optimizationMode} />
          </div>
        )}
        {showRaidPlanning && (
          <div className="flex min-h-6 items-center">
            {isMythic ? (
              <button
                type="button"
                onClick={() => setGearPlanOpen(true)}
                className="flex h-6 w-full min-w-0 items-center gap-1.5 rounded border border-neutral-700/70 bg-neutral-900/55 px-1.5 text-[10px] font-semibold transition-colors hover:border-neutral-600 hover:bg-neutral-800/70"
                title={`Бойцы: ближний бой ${dpsComposition.melee}, дальний бой ${dpsComposition.ranged}${dpsComposition.unknown ? `, не определено ${dpsComposition.unknown}` : ""}. Нажмите, чтобы открыть план экипировки.`}
                aria-label={`Состав бойцов: ближний бой ${dpsComposition.melee}, дальний бой ${dpsComposition.ranged}. Открыть план экипировки`}
              >
                <span className="shrink-0 text-orange-200">Мили {dpsComposition.melee}</span>
                <span className="h-3 w-px shrink-0 bg-neutral-700" />
                <span className="shrink-0 text-sky-200">Рдд {dpsComposition.ranged}</span>
                {dpsComposition.unknown > 0 && <span className="shrink-0 text-gray-400">? {dpsComposition.unknown}</span>}
                <span className="ml-auto shrink-0 font-medium text-gray-500">план гира</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setGearPlanOpen(true)}
                className="flex h-6 w-full min-w-0 items-center gap-1 rounded border border-neutral-700/70 bg-neutral-900/55 px-1.5 text-[10px] font-semibold transition-colors hover:border-neutral-600 hover:bg-neutral-800/70"
                title={gearPlanTitle}
                aria-label={`План экипировки рейда: ${gearPlanTitle}`}
              >
                <span className="shrink-0 text-amber-200">Гир {gearPlan.gearingCount}</span>
                <span className="h-3 w-px shrink-0 bg-neutral-700" />
                <span className="min-w-0 truncate text-sky-200">Мейны {gearPlan.mainsCount}</span>
                <span className="min-w-0 truncate text-fuchsia-200">Альты {gearPlan.altsCount}</span>
                <span className="ml-auto shrink-0 text-neutral-500">Без прио {gearPlan.compositionOnlyCount}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {gearPlanOpen && showRaidPlanning && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-4" aria-modal="true">
          <div
            ref={gearPlanRef}
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-[620px] flex-col overflow-hidden rounded-lg border border-neutral-600 bg-neutral-900 shadow-2xl"
          >
            <div className="shrink-0 border-b border-neutral-700 px-4 py-3">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-gray-100">{raid.name} · план экипировки</div>
                  <div className="mt-0.5 text-[11px] text-gray-500">
                    Активная волна {priorityHighlightLimit === 1 ? "P1" : `P1–P${priorityHighlightLimit}`} · {gearPlan.gearingCount} из {gearPlan.totalCharacters} получают гир
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGearPlanOpen(false)}
                  className="shrink-0 rounded border border-neutral-700 px-2 py-1 text-[11px] text-gray-400 hover:bg-neutral-800 hover:text-gray-100"
                >
                  Закрыть
                </button>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                <div className="border-l-2 border-amber-400 px-2"><span className="block text-gray-500">Одеваются</span><strong className="text-amber-100">{gearPlan.gearingCount}</strong></div>
                <div className="border-l-2 border-sky-400 px-2"><span className="block text-gray-500">Мейны · P1</span><strong className="text-sky-100">{gearPlan.mainsCount}</strong></div>
                <div className="border-l-2 border-fuchsia-400 px-2"><span className="block text-gray-500">Альты · P2+</span><strong className="text-fuchsia-100">{gearPlan.altsCount}</strong></div>
              </div>
            </div>
            <div className="min-h-0 overflow-y-auto p-4 scrollbar-thin">
              {gearPlan.groups.length > 0 ? (
                <div className="space-y-4">
                  {gearPlan.groups.map((group) => (
                    <section key={group.priority}>
                      <div className="mb-2 flex min-h-6 items-center gap-2 border-b border-neutral-800 pb-2">
                        <span className={group.priority === 1 ? "text-xs font-semibold text-sky-200" : "text-xs font-semibold text-fuchsia-200"}>
                          {group.priority === 1 ? "Мейны" : "Альты"} · P{group.priority}
                        </span>
                        <span className="text-[10px] text-gray-500">{group.playerIds.length} персонажей</span>
                        <div className="ml-auto flex items-center gap-1">
                          {TIER_FAMILY_ORDER.filter((family) => (group.tierCounts[family] ?? 0) > 0).map((family) => (
                            <span key={family} className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${TIER_SUMMARY_CLASS[family]}`}>
                              {family}{group.priority} · {group.tierCounts[family]}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {group.playerIds.map((playerId) => {
                          const player = playersById.get(playerId);
                          return player ? (
                            <div key={player.id} className="w-full min-w-0 cursor-default">
                              <PlayerCardOverlay player={player} priorityHighlightLimit={priorityHighlightLimit} />
                            </div>
                          ) : null;
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <div className="text-sm font-medium text-gray-300">В этой волне никто не одевается</div>
                  <div className="mt-1 text-[11px] text-gray-500">Персонажи уже одеты, находятся вне выбранного приоритета или используются только для состава.</div>
                </div>
              )}
              {gearPlan.compositionOnlyCount > 0 && (
                <div className="mt-4 border-t border-neutral-800 pt-3 text-[11px] text-gray-500">
                  Без приоритета гира: {gearPlan.compositionOnlyCount}. Сюда входят одетые персонажи, приоритеты вне активной волны и персонажи без приоритета.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className={layoutMode === "detail"
        ? "grid min-h-0 flex-1 grid-cols-[minmax(190px,0.8fr)_minmax(340px,1.7fr)_minmax(190px,0.8fr)] gap-3 overflow-auto pt-1 scrollbar-thin"
        : `flex-1 overflow-y-auto pt-1 scrollbar-thin ${density === "compact" ? "space-y-1" : "space-y-1.5"}`}
      >
        {SECTIONS.map(({ key, label }) => (
          <RaidSlotSection
            key={key}
            raidId={raid.id}
            slotKey={key}
            label={label}
            maxSlots={slotLimits[key]}
            showCapacity={!isParty && !isForever}
            playerIds={raid[key]}
            playersById={playersById}
            rosterClasses={rosterClasses}
            onOpenGear={onOpenGear}
            getCanMovePlayer={getCanMovePlayer}
            onNotesPlayer={onNotesPlayer}
            onDeletePlayer={onDeletePlayer}
            onRemoveFromRaidRaw={onRemoveFromRaid}
            onAssignPlayer={onAssignPlayer}
            onEditStatus={onEditStatus}
            rowAccountIds={layoutMode === "detail" ? undefined : rowAccountIdsByRole?.[key]}
            duplicateHighlightPlayerIds={duplicateHighlightPlayerIds}
            getCanChangeTier={getCanChangeTier}
            onTierChange={onTierChange}
            accounts={accounts}
            density={density}
            priorityHighlightLimit={priorityHighlightLimit}
            saveFilters={saveFilters}
          />
        ))}
      </div>
    </div>
  );
});
