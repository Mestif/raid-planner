import { io } from "socket.io-client";
import {
  getOperationPreconditions,
  getOperationScope,
  isOperationRetrySafe,
  LAYOUT_SCHEMA_VERSION,
  operationMutatesRoster,
  type DomainLayoutState,
  type OperationMetadata,
  type OperationScope
} from "../../shared/domain";
import { useRaidStore } from "../store/useRaidStore";
import { fetchLayout } from "../utils/api";
import type { BoardOperation, BoardOperationReceived } from "../types/boardOps";
import type { LatestOptimizationResult } from "../types/optimization";
import type { ManagedUser } from "./userAdminApi";
import { recordOperationForUndo } from "./undoHistory";

interface CommandAck {
  ok: boolean;
  status?: number;
  conflict?: boolean;
  error?: string;
  layoutVersion?: number;
  boardVersion?: number;
  boardVersions?: Record<string, number>;
  removedBoardIds?: string[];
  rosterVersion?: number;
  currentVersion?: number;
  operation?: BoardOperationReceived;
}

interface ScopeHint {
  boardIds?: string[];
}

interface PendingCommand {
  id: string;
  sequence: number;
  operation: BoardOperationReceived;
  scope: OperationScope;
  mutatesRoster: boolean;
  generation: number;
  appliedAfterResync: boolean;
  pending: boolean;
  initialPreconditions: Pick<OperationMetadata, "concurrencyMode" | "baseBoardVersions" | "baseRosterVersion">;
}

export interface BoardSyncNotice {
  kind: "error";
  message: string;
}

export interface OnlineViewer {
  username: string;
  role: "admin" | "user";
}

export const BOARD_SYNC_NOTICE_EVENT = "wow-board-sync-notice";
export const OPTIMIZATION_RESULT_EVENT = "wow-optimization-result";
export const USERS_CHANGED_EVENT = "wow-users-changed";
export const LOOT_CATALOG_CHANGED_EVENT = "wow-loot-catalog-changed";
export const ARMORY_MANUAL_REFRESH_EVENT = "wow-armory-manual-refresh";
export const PRESENCE_CHANGED_EVENT = "wow-presence-changed";

const MAX_CONFLICT_ATTEMPTS = 4;
let socket: ReturnType<typeof io> | null = null;
let commandQueue: Promise<void> = Promise.resolve();
let pendingOpCount = 0;
let resyncGeneration = 0;
let commandSequence = 0;
const ownCommands = new Map<string, PendingCommand>();
let onlineViewers: OnlineViewer[] = [];

function publishPresence(payload: { viewers?: unknown } | null): void {
  const next = Array.isArray(payload?.viewers)
    ? payload.viewers.flatMap((entry): OnlineViewer[] => {
        if (!entry || typeof entry !== "object") return [];
        const candidate = entry as { username?: unknown; role?: unknown };
        if (typeof candidate.username !== "string" || !candidate.username.trim()) return [];
        if (candidate.role !== "admin" && candidate.role !== "user") return [];
        return [{ username: candidate.username.trim(), role: candidate.role }];
      })
    : [];
  onlineViewers = next;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<OnlineViewer[]>(PRESENCE_CHANGED_EVENT, { detail: next }));
  }
}

function publishTabVisibility(): void {
  socket?.emit("presence-active", document.visibilityState === "visible");
}

function getSocketUrl(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

function commandId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function currentDomainState(): DomainLayoutState {
  const state = useRaidStore.getState();
  return {
    schemaVersion: LAYOUT_SCHEMA_VERSION,
    version: state.layoutVersion ?? 1,
    accounts: state.accounts,
    players: state.players,
    boards: state.boards,
    raids: state.raids,
    bench: state.bench,
    rosterOrder: state.bench,
    boardVersions: state.boardVersions,
    rosterVersion: state.rosterVersion
  };
}

function publishNotice(message: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<BoardSyncNotice>(BOARD_SYNC_NOTICE_EVENT, {
    detail: { kind: "error", message }
  }));
}

function mergeConfirmedVersions(metadata: CommandAck | BoardOperationReceived): void {
  useRaidStore.setState((state) => {
    const boardIds = new Set(state.boards.map((board) => board.id));
    const boardVersions = Object.fromEntries(
      [...boardIds].map((boardId) => [boardId, state.boardVersions[boardId] ?? 1])
    );
    for (const [boardId, version] of Object.entries(metadata.boardVersions ?? {})) {
      if (!boardIds.has(boardId) || !Number.isFinite(version)) continue;
      boardVersions[boardId] = Math.max(boardVersions[boardId] ?? 1, version);
    }
    for (const boardId of metadata.removedBoardIds ?? []) delete boardVersions[boardId];
    const incomingLayoutVersion = metadata.layoutVersion ?? metadata.boardVersion;
    return {
      boardVersions,
      rosterVersion: typeof metadata.rosterVersion === "number"
        ? Math.max(state.rosterVersion, metadata.rosterVersion)
        : state.rosterVersion,
      layoutVersion: typeof incomingLayoutVersion === "number"
        ? Math.max(state.layoutVersion ?? 1, incomingLayoutVersion)
        : state.layoutVersion
    };
  });
}

async function resyncLayout(): Promise<boolean> {
  const layout = await fetchLayout();
  if (!layout) return false;
  useRaidStore.getState().importLayout(layout);
  resyncGeneration += 1;
  return true;
}

function sendViaSocket(payload: BoardOperationReceived): Promise<CommandAck> {
  return new Promise((resolve) => {
    if (!socket?.connected) {
      resolve({ ok: false, status: 0, error: "Socket is disconnected" });
      return;
    }
    const timeout = window.setTimeout(
      () => resolve({ ok: false, status: 0, error: "Command acknowledgement timed out" }),
      8000
    );
    socket.emit("operation", payload, (ack?: CommandAck) => {
      window.clearTimeout(timeout);
      resolve(ack ?? { ok: false, status: 0, error: "Empty command acknowledgement" });
    });
  });
}

async function sendViaHttp(payload: BoardOperationReceived): Promise<CommandAck> {
  try {
    const response = await fetch("/api/operations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const body = (await response.json().catch(() => null)) as CommandAck | null;
    return body ?? { ok: false, status: response.status, error: "Invalid command response" };
  } catch {
    return { ok: false, status: 0, error: "Command request failed" };
  }
}

function projectedPreconditions(entry: PendingCommand): PendingCommand["initialPreconditions"] {
  const base = getOperationPreconditions(currentDomainState(), entry.operation);
  const boardVersions = { ...(base.baseBoardVersions ?? {}) };
  let rosterVersion = base.baseRosterVersion;

  for (const candidate of ownCommands.values()) {
    if (!candidate.pending || candidate.sequence >= entry.sequence) continue;
    for (const boardId of entry.scope.boardIds) {
      if (candidate.scope.boardIds.includes(boardId)) {
        boardVersions[boardId] = (boardVersions[boardId] ?? 1) + 1;
      }
    }
    if (entry.scope.roster && candidate.mutatesRoster && rosterVersion != null) rosterVersion += 1;
  }

  return {
    concurrencyMode: "scoped",
    baseBoardVersions: boardVersions,
    baseRosterVersion: rosterVersion
  };
}

function retryPreconditions(entry: PendingCommand): PendingCommand["initialPreconditions"] {
  return getOperationPreconditions(currentDomainState(), entry.operation);
}

async function waitBeforeRetry(attempt: number): Promise<void> {
  const delay = Math.min(120, 20 * 2 ** attempt) + Math.floor(Math.random() * 25);
  await new Promise((resolve) => window.setTimeout(resolve, delay));
}

async function sendCommand(entry: PendingCommand): Promise<boolean> {
  let preconditions = entry.initialPreconditions;
  for (let attempt = 0; attempt < MAX_CONFLICT_ATTEMPTS; attempt += 1) {
    const payload = {
      ...entry.operation,
      ...preconditions,
      commandId: entry.id,
      clientOpId: entry.id,
      baseVersion: useRaidStore.getState().layoutVersion ?? undefined
    } as BoardOperationReceived;
    let ack = socket?.connected ? await sendViaSocket(payload) : await sendViaHttp(payload);
    if (!ack.ok && ack.status === 0) {
      ack = await sendViaHttp(payload);
    }

    if (!ack.ok && ack.conflict) {
      const synced = await resyncLayout();
      if (!synced) {
        publishNotice("Не удалось получить актуальное состояние после одновременного изменения.");
        return false;
      }
      if (!isOperationRetrySafe(entry.operation)) {
        publishNotice("Доска изменилась у другого администратора. Повторите это действие на актуальной раскладке.");
        return false;
      }
      if (attempt + 1 >= MAX_CONFLICT_ATTEMPTS) {
        publishNotice("Изменение не применено из-за нескольких одновременных правок.");
        return false;
      }
      preconditions = retryPreconditions(entry);
      await waitBeforeRetry(attempt);
      continue;
    }

    if (!ack.ok) {
      await resyncLayout();
      publishNotice(ack.error || "Изменение не удалось синхронизировать с сервером.");
      return false;
    }

    mergeConfirmedVersions(ack);
    if (entry.generation < resyncGeneration && !entry.appliedAfterResync && ack.operation) {
      useRaidStore.getState().applyOperation(ack.operation);
      entry.appliedAfterResync = true;
    }
    return true;
  }
  return false;
}

export function connectBoardSync(): void {
  if (socket?.connected) return;
  const url = getSocketUrl();
  if (!url) return;
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = io(url, {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    withCredentials: true
  });
  socket.on("connect", () => {
    publishTabVisibility();
    void resyncLayout();
  });
  socket.on("operation", (operation: BoardOperationReceived) => {
    const id = operation.commandId ?? operation.clientOpId;
    const own = id ? ownCommands.get(id) : undefined;
    if (own) {
      mergeConfirmedVersions(operation);
      if (own.generation < resyncGeneration && !own.appliedAfterResync) {
        useRaidStore.getState().applyOperation(operation);
        own.appliedAfterResync = true;
      }
      return;
    }
    useRaidStore.getState().applyOperation(operation);
  });
  socket.on("layout-replaced", () => {
    void resyncLayout();
  });
  socket.on("optimization-result", (result: LatestOptimizationResult) => {
    window.dispatchEvent(new CustomEvent<LatestOptimizationResult>(OPTIMIZATION_RESULT_EVENT, { detail: result }));
  });
  socket.on("users-changed", (payload: { users?: ManagedUser[] }) => {
    window.dispatchEvent(new CustomEvent<ManagedUser[]>(USERS_CHANGED_EVENT, { detail: payload.users ?? [] }));
  });
  socket.on("loot-catalog-changed", (payload: { id?: string; version?: string }) => {
    window.dispatchEvent(new CustomEvent(LOOT_CATALOG_CHANGED_EVENT, { detail: payload }));
  });
  socket.on("armory-manual-refresh", (payload: {
    playerId?: string;
    lastRequestedAt?: number;
    nextAllowedAt?: number;
  }) => {
    window.dispatchEvent(new CustomEvent(ARMORY_MANUAL_REFRESH_EVENT, { detail: payload }));
  });
  socket.on("presence-changed", (payload: { viewers?: unknown }) => {
    publishPresence(payload);
  });
  socket.on("disconnect", () => {
    publishPresence(null);
  });
  socket.on("connect_error", () => {
    // Commands use the authenticated HTTP endpoint while Socket.IO is unavailable.
  });
  document.addEventListener("visibilitychange", publishTabVisibility);
}

export function disconnectBoardSync(): void {
  document.removeEventListener("visibilitychange", publishTabVisibility);
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
  publishPresence(null);
  ownCommands.clear();
}

export function emitOperation(operation: BoardOperation, scopeHint: ScopeHint = {}): Promise<boolean> {
  recordOperationForUndo(operation);
  const id = commandId();
  const sequence = ++commandSequence;
  const operationWithScope = {
    ...operation,
    scopeBoardIds: scopeHint.boardIds
  } as BoardOperationReceived;
  const entry: PendingCommand = {
    id,
    sequence,
    operation: operationWithScope,
    scope: getOperationScope(currentDomainState(), operationWithScope),
    mutatesRoster: operationMutatesRoster(operationWithScope),
    generation: resyncGeneration,
    appliedAfterResync: false,
    pending: true,
    initialPreconditions: { concurrencyMode: "scoped", baseBoardVersions: {} }
  };
  entry.initialPreconditions = projectedPreconditions(entry);
  ownCommands.set(id, entry);
  pendingOpCount += 1;

  const result = commandQueue.then(() => sendCommand(entry));
  commandQueue = result.then(
    () => undefined,
    () => undefined
  );
  return result.finally(() => {
    entry.pending = false;
    pendingOpCount = Math.max(0, pendingOpCount - 1);
    window.setTimeout(() => ownCommands.delete(id), 15000);
  });
}

export function isBoardSyncConnected(): boolean {
  return socket?.connected ?? false;
}

export function getOnlineViewers(): OnlineViewer[] {
  return onlineViewers;
}

export function hasPendingOps(): boolean {
  return pendingOpCount > 0;
}

export function forceBoardResync(): Promise<boolean> {
  return resyncLayout();
}

export async function flushBoardSync(): Promise<void> {
  await commandQueue;
}
