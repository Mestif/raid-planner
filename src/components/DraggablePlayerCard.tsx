import { memo } from "react";
import { useDraggable } from "@dnd-kit/core";
import { Player } from "../store/useRaidStore";
import type { TierToken, WowClass } from "../utils/classColors";
import { PlayerCard } from "./PlayerCard";

interface DraggablePlayerCardProps {
  player: Player;
  rosterClasses?: WowClass[];
  canEdit?: boolean;
  canDelete?: boolean;
  /** Показывать тир и разрешить менять (v1, v2…). Для юзеров — true на своих персонажах. */
  canChangeTier?: boolean;
  draggable?: boolean;
  onNotes: (player: Player) => void;
  onDelete: (id: string) => void;
  onTierChange?: (playerId: string, tierToken: TierToken) => void;
  onOpenGear?: (player: Player) => void;
  onEdit?: (player: Player) => void;
  onAssign?: (player: Player) => void;
  onEditStatus?: (player: Player) => void;
}

export const DraggablePlayerCard = memo(function DraggablePlayerCard({
  player,
  rosterClasses,
  canEdit = true,
  canDelete = true,
  canChangeTier,
  draggable = true,
  onNotes,
  onDelete,
  onTierChange,
  onOpenGear,
  onEdit,
  onAssign,
  onEditStatus
}: DraggablePlayerCardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: player.id,
    data: { type: "player", playerId: player.id }
  });

  return (
    <PlayerCard
      player={player}
      rosterClasses={rosterClasses}
      canEdit={canEdit}
      canDelete={canDelete}
      canChangeTier={canChangeTier}
      showTooltip={false}
      draggable={draggable}
      onNotes={onNotes}
      onDelete={onDelete}
      onTierChange={onTierChange}
      onOpenGear={onOpenGear}
      onEdit={onEdit}
      onAssign={onAssign}
      onEditStatus={onEditStatus}
      hasNotes={!!player.notes}
      isDragging={isDragging}
      dragRef={setNodeRef}
      dragAttributes={attributes}
      dragListeners={listeners as Record<string, unknown>}
    />
  );
});
