import { useMemo, useState } from "react";
import {
  PointerSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from "@dnd-kit/core";
import { emitOperation } from "../services/boardSync";
import {
  EMPTY_SLOT,
  moveAffectsLockedBoard,
  reorderAffectsLockedBoard,
  swapAffectsLockedBoard,
  type Player,
  type Raid,
  type RaidBoardTab,
  type RaidStore
} from "../store/useRaidStore";

type ContainerId = string;

interface PlannerDndOptions {
  activeBoardId: string;
  canEditPlayer: (player: Player | null | undefined) => boolean;
  players: Player[];
  playersById: Map<string, Player>;
  raids: Raid[];
  boards: RaidBoardTab[];
  bench: string[];
  reorderPlayersWithinAccount: RaidStore["reorderPlayersWithinAccount"];
  reorderWithinContainer: RaidStore["reorderWithinContainer"];
  movePlayerToContainer: RaidStore["movePlayerToContainer"];
  swapPlayers: RaidStore["swapPlayers"];
}

const collisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  if (pointer.length > 0) return pointer;
  const intersection = rectIntersection(args);
  if (intersection.length > 0) return intersection;
  return closestCenter(args);
};

export function usePlannerDnd(options: PlannerDndOptions) {
  const {
    activeBoardId,
    canEditPlayer,
    players,
    playersById,
    raids,
    boards,
    bench,
    reorderPlayersWithinAccount,
    reorderWithinContainer,
    movePlayerToContainer,
    swapPlayers
  } = options;
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );
  const containers: ContainerId[] = useMemo(
    () => [
      "bench",
      ...raids.flatMap((raid) => [
        raid.id,
        `${raid.id}::tanks`,
        `${raid.id}::damagers`,
        `${raid.id}::healers`
      ])
    ],
    [raids]
  );

  const getContainerItems = (containerId: ContainerId): string[] => {
    if (containerId === "bench" || containerId === "roster") return bench;
    const [raidId, slot] = containerId.includes("::") ? containerId.split("::") : [containerId, "damagers"];
    const raid = raids.find((item) => item.id === raidId);
    if (!raid) return [];
    const list = slot === "tanks" ? raid.tanks : slot === "healers" ? raid.healers : raid.damagers;
    return list.map((id, index) =>
      id === EMPTY_SLOT ? `${raidId}::${slot}::empty::${index}` : `${raidId}::${slot}::${id}`
    );
  };

  const getContainerOnActiveBoard = (playerId: string): ContainerId | null => {
    if (!activeBoardId) return null;
    for (const raid of raids) {
      if (raid.tier !== activeBoardId) continue;
      if (raid.tanks.includes(playerId)) return `${raid.id}::tanks`;
      if (raid.damagers.includes(playerId)) return `${raid.id}::damagers`;
      if (raid.healers.includes(playerId)) return `${raid.id}::healers`;
    }
    return null;
  };

  const getContainerForPlainItem = (playerId: string): ContainerId | null => {
    const active = getContainerOnActiveBoard(playerId);
    if (active) return active;
    return bench.includes(playerId) ? "roster" : null;
  };

  const parseItemId = (itemId: string): { playerId: string; containerId: ContainerId | null } => {
    if (itemId.startsWith("roster::") || itemId.startsWith("overview::")) {
      const parts = itemId.split("::");
      const playerId = parts[2] ?? "";
      return { playerId, containerId: getContainerForPlainItem(playerId) };
    }
    if (itemId.includes("::")) {
      const parts = itemId.split("::");
      const playerId = parts[2] === "empty" ? "" : parts[2] ?? "";
      return { playerId, containerId: `${parts[0]}::${parts[1]}` };
    }
    return { playerId: itemId, containerId: getContainerForPlainItem(itemId) };
  };

  const handleDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    if (canEditPlayer(playersById.get(parseItemId(id).playerId))) setActiveId(id);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;
    const activeIdString = String(active.id);
    const overId = String(over.id);
    if (!canEditPlayer(playersById.get(parseItemId(activeIdString).playerId))) return;
    const parseAccountSortId = (itemId: string) => {
      if (!(itemId.startsWith("roster::") || itemId.startsWith("overview::"))) return null;
      const parts = itemId.split("::");
      if (parts.length < 3) return null;
      return {
        mode: parts[0] === "overview" ? "overview" : "roster",
        accountId: parts[1],
        playerId: parts[2]
      } as const;
    };

    const activeAccountItem = parseAccountSortId(activeIdString);
    const overAccountItem = parseAccountSortId(overId);
    if (activeAccountItem) {
      const reorderAccount =
        overAccountItem &&
        activeAccountItem.mode === overAccountItem.mode &&
        activeAccountItem.accountId === overAccountItem.accountId &&
        activeAccountItem.playerId !== overAccountItem.playerId;
      if (reorderAccount) {
        const accountPlayers = players.filter((player) => player.accountId === activeAccountItem.accountId);
        const fromIndex = accountPlayers.findIndex((player) => player.id === activeAccountItem.playerId);
        const toIndex = accountPlayers.findIndex((player) => player.id === overAccountItem.playerId);
        if (fromIndex >= 0 && toIndex >= 0 && fromIndex !== toIndex) {
          reorderPlayersWithinAccount(activeAccountItem.accountId, fromIndex, toIndex);
          void emitOperation({
            type: "REORDER_ACCOUNT_PLAYERS",
            accountId: activeAccountItem.accountId,
            fromIndex,
            toIndex,
            playerId: activeAccountItem.playerId,
            targetPlayerId: overAccountItem.playerId
          });
        }
        return;
      }
    }

    const { playerId, containerId: fromContainer } = parseItemId(activeIdString);
    if (!fromContainer) return;
    const overIsContainer = containers.includes(overId);
    const { playerId: overPlayerId, containerId: overPlayerContainer } = parseItemId(overId);
    const targetPlayerId = overIsContainer || !overPlayerContainer ? null : overPlayerId;
    const draggedPlayer = playersById.get(playerId);
    const targetPlayer = targetPlayerId ? playersById.get(targetPlayerId) : null;

    if (targetPlayerId && targetPlayer && draggedPlayer && targetPlayer.accountId === draggedPlayer.accountId) {
      if (!canEditPlayer(targetPlayer)) return;
      const boardId = activeBoardId && boards.some((board) => board.id === activeBoardId)
        ? activeBoardId
        : boards[0]?.id;
      if (!boardId || swapAffectsLockedBoard(boards, raids, playerId, targetPlayerId, boardId)) return;
      swapPlayers(playerId, targetPlayerId, boardId);
      void emitOperation({
        type: "SWAP_PLAYERS",
        playerAId: playerId,
        playerBId: targetPlayerId,
        boardId
      });
      return;
    }

    const toContainer = overIsContainer ? overId : overPlayerContainer ?? fromContainer;
    const fromItems = getContainerItems(fromContainer);
    const toItems = getContainerItems(toContainer);
    const fromIndex = fromItems.indexOf(activeIdString);
    const overIndex = overIsContainer || !toItems.includes(overId) ? toItems.length : toItems.indexOf(overId);

    if (fromContainer === toContainer) {
      if (fromIndex >= 0 && fromIndex !== overIndex && !reorderAffectsLockedBoard(boards, raids, toContainer)) {
        reorderWithinContainer(toContainer, fromIndex, overIndex);
        void emitOperation({
          type: "REORDER",
          containerId: toContainer,
          fromIndex,
          toIndex: overIndex,
          playerId,
          targetPlayerId
        });
      }
      return;
    }
    if (moveAffectsLockedBoard(boards, raids, fromContainer, toContainer)) return;
    movePlayerToContainer(playerId, fromContainer, toContainer, overIndex);
    void emitOperation({
      type: "MOVE_PLAYER",
      playerId,
      fromContainerId: fromContainer,
      toContainerId: toContainer,
      index: overIndex,
      targetPlayerId,
      boardId: activeBoardId || undefined
    });
  };

  const activePlayer = activeId
    ? playersById.get(parseItemId(activeId).playerId) ?? null
    : null;

  return { sensors, collisionDetection, handleDragStart, handleDragEnd, activePlayer };
}
