import { useRaidStore, type Raid } from "../store/useRaidStore";
import type { BoardOperation } from "../types/boardOps";

/**
 * Отмена последних изменений раскладки (Ctrl+Z).
 *
 * Перед каждой операцией с составом хранилище уже обновлено локально, поэтому
 * прежнее состояние доски берём из подписки на хранилище (предыдущий снимок),
 * а запись в историю делаем в момент отправки операции. Отмена — одна операция
 * REPLACE_BOARD_RAIDS с прежними рейдами доски.
 */

const UNDOABLE_OPERATIONS: Partial<Record<BoardOperation["type"], string>> = {
  MOVE_PLAYER: "перемещение",
  SWAP_PLAYERS: "обмен местами",
  REMOVE_PLAYER: "снятие из рейда",
  REORDER: "перестановка",
  PLACE_ACCOUNT_AS_ROLE: "расстановка аккаунта",
  COMPACT_BOARD: "сжатие доски",
  REPLACE_BOARD_RAIDS: "применение оптимизации",
  CREATE_RAID: "добавление рейда",
  DELETE_RAID: "удаление рейда",
  REORDER_RAID: "перенос рейда"
};

const MAX_ENTRIES = 30;
/** Локальное изменение и отправка операции идут подряд; дольше — значит снимок не от этой операции. */
const CAPTURE_WINDOW_MS = 1000;

interface UndoEntry {
  label: string;
  boardIds: string[];
  before: Map<string, Raid[]>;
  afterSignature: Map<string, string>;
}

let entries: UndoEntry[] = [];
let candidate: { at: number; before: Map<string, Raid[]> } | null = null;
let suppressRecording = 0;
let started = false;
const listeners = new Set<() => void>();

function boardRaids(raids: Raid[], boardId: string): Raid[] {
  return raids.filter((raid) => raid.tier === boardId);
}

function signature(raids: Raid[]): string {
  return JSON.stringify(raids.map((raid) => [raid.id, raid.name, raid.tanks, raid.damagers, raid.healers]));
}

function notify() {
  for (const listener of listeners) listener();
}

function ensureStarted() {
  if (started) return;
  started = true;
  useRaidStore.subscribe((state, previous) => {
    if (state.raids === previous.raids) return;
    const changedBoards = new Set<string>();
    const previousById = new Map(previous.raids.map((raid) => [raid.id, raid]));
    const currentIds = new Set<string>();
    for (const raid of state.raids) {
      currentIds.add(raid.id);
      if (previousById.get(raid.id) !== raid) changedBoards.add(raid.tier);
    }
    for (const raid of previous.raids) {
      if (!currentIds.has(raid.id)) changedBoards.add(raid.tier);
    }
    // Порядок рейдов внутри доски тоже считается изменением.
    const previousOrder = previous.raids.map((raid) => raid.id).join("|");
    const currentOrder = state.raids.map((raid) => raid.id).join("|");
    if (previousOrder !== currentOrder) {
      for (const raid of state.raids) changedBoards.add(raid.tier);
    }
    if (changedBoards.size === 0) return;
    const before = new Map<string, Raid[]>();
    for (const boardId of changedBoards) before.set(boardId, boardRaids(previous.raids, boardId));
    candidate = { at: Date.now(), before };
  });
}

/** Вызывается при отправке операции: записывает шаг отмены, если операция меняет состав. */
export function recordOperationForUndo(operation: BoardOperation): void {
  ensureStarted();
  const label = UNDOABLE_OPERATIONS[operation.type];
  const captured = candidate;
  candidate = null;
  if (!label || suppressRecording > 0 || !captured || Date.now() - captured.at > CAPTURE_WINDOW_MS) return;
  const state = useRaidStore.getState();
  const boardIds = [...captured.before.keys()].filter((boardId) => {
    const board = state.boards.find((item) => item.id === boardId);
    return board && board.kind !== "party";
  });
  if (boardIds.length === 0) return;
  const before = new Map(boardIds.map((boardId) => [boardId, captured.before.get(boardId) ?? []]));
  const afterSignature = new Map(boardIds.map((boardId) => [boardId, signature(boardRaids(state.raids, boardId))]));
  entries = [...entries, { label, boardIds, before, afterSignature }].slice(-MAX_ENTRIES);
  notify();
}

/** Запускает подписку заранее, чтобы первое же действие попало в историю. */
export function startUndoHistory(): void {
  ensureStarted();
}

export function getUndoLabel(): string | null {
  return entries.at(-1)?.label ?? null;
}

export function subscribeUndoHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearUndoHistory(): void {
  entries = [];
  notify();
}

export type UndoResult =
  | { ok: true; label: string; boardIds: string[] }
  | { ok: false; reason: "empty" | "board-missing" | "board-locked" | "changed-elsewhere"; label?: string };

/**
 * Откатывает последний шаг. `force` нужен, если доску после шага меняли
 * (другой админ или синхронизация): без него вернётся "changed-elsewhere".
 */
export function undoLastChange(
  emit: (operation: BoardOperation) => Promise<boolean>,
  options: { force?: boolean } = {}
): UndoResult {
  const entry = entries.at(-1);
  if (!entry) return { ok: false, reason: "empty" };
  const state = useRaidStore.getState();
  for (const boardId of entry.boardIds) {
    const board = state.boards.find((item) => item.id === boardId);
    if (!board) {
      entries = entries.slice(0, -1);
      notify();
      return { ok: false, reason: "board-missing", label: entry.label };
    }
    if (board.locked) return { ok: false, reason: "board-locked", label: entry.label };
    if (!options.force && signature(boardRaids(state.raids, boardId)) !== entry.afterSignature.get(boardId)) {
      return { ok: false, reason: "changed-elsewhere", label: entry.label };
    }
  }
  entries = entries.slice(0, -1);
  suppressRecording += 1;
  try {
    for (const boardId of entry.boardIds) {
      const restored = entry.before.get(boardId) ?? [];
      useRaidStore.setState((current) => {
        const others = current.raids.filter((raid) => raid.tier !== boardId);
        return { raids: [...others, ...restored] };
      });
      void emit({ type: "REPLACE_BOARD_RAIDS", boardId, raids: restored });
    }
  } finally {
    suppressRecording -= 1;
    candidate = null;
  }
  notify();
  return { ok: true, label: entry.label, boardIds: entry.boardIds };
}
