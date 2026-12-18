import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Player, type BoardSaveFilter } from "../store/useRaidStore";
import type { TierPriority, TierToken, WowClass } from "../utils/classColors";
import { PlayerCard, type PlayerCardDensity } from "./PlayerCard";

interface SortablePlayerCardProps {
  player: Player;
  /** В рейде задаём составной id, чтобы при перетаскивании знать источник. Иначе player.id (bench/roster). */
  sortableId?: string;
  rosterClasses?: WowClass[];
  canEdit?: boolean;
  canDelete?: boolean;
  /** Показывать тир и разрешить менять (v1, v2…). Для юзеров — true на своих персонажах. */
  canChangeTier?: boolean;
  deleteBlockedReason?: string;
  draggable?: boolean;
  onNotes: (player: Player) => void;
  onDelete: (id: string) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  onOpenGear?: (player: Player) => void;
  onRefreshArmory?: (playerId: string) => void;
  armoryRefreshLoading?: boolean;
  armoryRefreshNextAllowedAt?: number;
  armoryRefreshNow?: number;
  onRemoveFromRaid?: (player: Player, raidId: string) => void;
  raidIdForRemove?: string;
  /** Подсветка как ошибка: один и тот же персонаж в нескольких рейдах (последнее добавление). */
  isDuplicateHighlight?: boolean;
  /** В тултипе показывать это имя вместо имени персонажа (никнейм игрока). */
  tooltipTitle?: string;
  showTooltip?: boolean;
  onEdit?: (player: Player) => void;
  onAssign?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
  density?: PlayerCardDensity;
  priorityHighlightLimit?: TierPriority;
  lockoutFilters?: BoardSaveFilter[];
}

export const SortablePlayerCard = memo(function SortablePlayerCard({
  player,
  sortableId,
  rosterClasses,
  canEdit = true,
  canDelete = true,
  canChangeTier,
  deleteBlockedReason,
  draggable = true,
  onNotes,
  onDelete,
  onTierChange,
  onOpenGear,
  onRefreshArmory,
  armoryRefreshLoading,
  armoryRefreshNextAllowedAt,
  armoryRefreshNow,
  onRemoveFromRaid,
  raidIdForRemove,
  isDuplicateHighlight,
  tooltipTitle,
  showTooltip,
  onEdit,
  onAssign,
  onEditStatus,
  density = "full",
  priorityHighlightLimit,
  lockoutFilters
}: SortablePlayerCardProps) {
  const id = sortableId ?? player.id;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition
  };

  return (
    <PlayerCard
      player={player}
      rosterClasses={rosterClasses}
      canEdit={canEdit}
      canDelete={canDelete}
      canChangeTier={canChangeTier}
      deleteBlockedReason={deleteBlockedReason}
      draggable={draggable}
      onNotes={onNotes}
      onDelete={onDelete}
      onTierChange={onTierChange}
      onOpenGear={onOpenGear}
      onRefreshArmory={onRefreshArmory}
      armoryRefreshLoading={armoryRefreshLoading}
      armoryRefreshNextAllowedAt={armoryRefreshNextAllowedAt}
      armoryRefreshNow={armoryRefreshNow}
      onEdit={onEdit}
      onAssign={onAssign}
      onEditStatus={onEditStatus}
      onRemoveFromRaid={onRemoveFromRaid}
      raidIdForRemove={raidIdForRemove}
      isDuplicateHighlight={isDuplicateHighlight}
      tooltipTitle={tooltipTitle}
      showTooltip={showTooltip}
      hasNotes={!!player.notes}
      isDragging={isDragging}
      dragRef={setNodeRef}
      dragAttributes={attributes}
      dragListeners={listeners as Record<string, unknown>}
      dragStyle={style}
      density={density}
      priorityHighlightLimit={priorityHighlightLimit}
      lockoutFilters={lockoutFilters}
    />
  );
});
