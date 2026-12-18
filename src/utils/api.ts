import type { RaidLayoutState } from "../store/useRaidStore";
import type { LatestOptimizationResult, SaveOptimizationResultInput } from "../types/optimization";
import { normalizeSeasonLootCatalog, type SeasonLootCatalog } from "../../shared/lootCatalog";

const API_BASE = "";

export interface ApiSettings {
  clientId: string;
  clientSecret: string;
  region: string;
  configured?: boolean;
}

export async function fetchSettings(): Promise<ApiSettings | null> {
  try {
    const res = await fetch(`${API_BASE}/api/settings`, { method: "GET" });
    if (!res.ok) return null;
    const data = (await res.json()) as ApiSettings;
    if (!data || typeof data.clientId !== "string" || typeof data.clientSecret !== "string") return null;
    return {
      clientId: data.clientId,
      clientSecret: data.clientSecret,
      region: (data.region && data.region.trim()) || "eu",
      configured: data.configured === true,
    };
  } catch {
    return null;
  }
}

export async function saveSettings(settings: ApiSettings): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchLayout(): Promise<RaidLayoutState | null> {
  try {
    const res = await fetch(`${API_BASE}/api/layout`, { method: "GET" });
    if (!res.ok) return null;
    const data = (await res.json()) as RaidLayoutState;
    if (
      !data ||
      !Array.isArray(data.accounts) ||
      !Array.isArray(data.players) ||
      !Array.isArray(data.raids) ||
      !Array.isArray(data.bench)
    ) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export async function fetchActiveLootCatalog(): Promise<SeasonLootCatalog | null> {
  try {
    const res = await fetch(`${API_BASE}/api/loot-catalog/active`, { method: "GET" });
    if (!res.ok) return null;
    return normalizeSeasonLootCatalog(await res.json());
  } catch {
    return null;
  }
}

export interface LootCatalogVersionSummary {
  catalogId: string;
  version: string;
  name: string;
  season: string;
  bosses: number;
  items: number;
  bisRules: number;
  createdAt: number;
  createdBy: string;
}

export async function fetchLootCatalogVersions(): Promise<LootCatalogVersionSummary[]> {
  try {
    const res = await fetch(`${API_BASE}/api/loot-catalog/versions`, { method: "GET" });
    if (!res.ok) return [];
    const data = await res.json() as { versions?: LootCatalogVersionSummary[] };
    return Array.isArray(data?.versions) ? data.versions : [];
  } catch {
    return [];
  }
}

export async function fetchLootCatalogVersion(
  catalogId: string,
  version: string
): Promise<SeasonLootCatalog | null> {
  try {
    const res = await fetch(
      `${API_BASE}/api/loot-catalog/${encodeURIComponent(catalogId)}/${encodeURIComponent(version)}`,
      { method: "GET" }
    );
    if (!res.ok) return null;
    return normalizeSeasonLootCatalog(await res.json());
  } catch {
    return null;
  }
}

export type SaveLayoutResult =
  | { ok: true; version?: number; boardVersions?: Record<string, number>; rosterVersion?: number }
  | { ok: false; conflict: true; serverLayout: RaidLayoutState }
  | { ok: false };

export async function saveLayout(layout: RaidLayoutState): Promise<SaveLayoutResult> {
  try {
    const res = await fetch(`${API_BASE}/api/layout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(layout)
    });
    const data = await res.json().catch(() => null);
    if (res.status === 409 && data && Array.isArray(data.accounts) && Array.isArray(data.players) && Array.isArray(data.raids) && Array.isArray(data.bench)) {
      return { ok: false, conflict: true, serverLayout: data as RaidLayoutState };
    }
    if (!res.ok) return { ok: false };
    return {
      ok: true,
      version: typeof data?.version === "number" ? data.version : undefined,
      boardVersions: data?.boardVersions && typeof data.boardVersions === "object"
        ? data.boardVersions as Record<string, number>
        : undefined,
      rosterVersion: typeof data?.rosterVersion === "number" ? data.rosterVersion : undefined
    };
  } catch {
    return { ok: false };
  }
}

/** Result of rollback: either layout or error message. */
export type RollbackResult = { ok: true; layout: RaidLayoutState } | { ok: false; error: string };

/** Restore server layout to state from N minutes ago (1, 5, or 15). */
export async function rollbackLayout(minutes: 1 | 5 | 15): Promise<RollbackResult> {
  try {
    const res = await fetch(`${API_BASE}/api/layout/rollback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ minutes }),
    });
    const data = (await res.json().catch(() => null)) as { error?: string } & RaidLayoutState;
    if (!res.ok) {
      const msg = data?.error && typeof data.error === "string" ? data.error : "Не удалось откатить";
      return { ok: false, error: msg };
    }
    if (
      !data ||
      !Array.isArray(data.accounts) ||
      !Array.isArray(data.players) ||
      !Array.isArray(data.raids) ||
      !Array.isArray(data.bench)
    ) {
      return { ok: false, error: "Неверный ответ сервера" };
    }
    return { ok: true, layout: data as RaidLayoutState };
  } catch {
    return { ok: false, error: "Ошибка сети или сервера" };
  }
}

function isLatestOptimizationResult(value: unknown): value is LatestOptimizationResult {
  if (!value || typeof value !== "object") return false;
  const result = value as Partial<LatestOptimizationResult>;
  return typeof result.boardId === "string" &&
    typeof result.boardName === "string" &&
    typeof result.appliedAt === "number" &&
    typeof result.appliedBy === "string" &&
    typeof result.layoutVersion === "number" &&
    Array.isArray(result.boardRaids) &&
    Boolean(result.report && typeof result.report.signature === "string") &&
    Array.isArray(result.scoreVector) &&
    typeof result.deviation === "number";
}

export async function fetchLatestOptimization(boardId: string): Promise<LatestOptimizationResult | null> {
  try {
    const res = await fetch(`${API_BASE}/api/optimizations/latest?boardId=${encodeURIComponent(boardId)}`, { method: "GET" });
    if (!res.ok) return null;
    const data = await res.json() as unknown;
    return isLatestOptimizationResult(data) ? data : null;
  } catch {
    return null;
  }
}

export async function saveLatestOptimization(input: SaveOptimizationResultInput): Promise<LatestOptimizationResult | null> {
  try {
    const res = await fetch(`${API_BASE}/api/optimizations/latest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    if (!res.ok) return null;
    const data = await res.json() as unknown;
    return isLatestOptimizationResult(data) ? data : null;
  } catch {
    return null;
  }
}

export type PublishRaidToDiscordResult =
  | { ok: true; sentAt: number }
  | { ok: false; error: string };

export async function publishRaidToDiscord(
  boardId: string,
  raidId: string
): Promise<PublishRaidToDiscordResult> {
  try {
    const res = await fetch(
      `${API_BASE}/api/discord/boards/${encodeURIComponent(boardId)}/raids/${encodeURIComponent(raidId)}`,
      { method: "POST" }
    );
    const data = await res.json().catch(() => null) as { error?: string; sentAt?: number } | null;
    if (!res.ok) {
      const message = data?.error === "Raid was just published"
        ? "Этот состав только что отправили. Повторите через несколько секунд."
        : data?.error === "Discord webhook is not configured"
          ? "Discord-вебхук не настроен на сервере."
          : "Не удалось отправить состав в Discord.";
      return { ok: false, error: message };
    }
    return { ok: true, sentAt: typeof data?.sentAt === "number" ? data.sentAt : Date.now() };
  } catch {
    return { ok: false, error: "Сервер недоступен. Состав не отправлен." };
  }
}

/** Порядок дней в расписании: Среда … Вторник (индекс 0 = среда). */
export const SCHEDULE_DAY_NAMES = [
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
  "Воскресенье",
  "Понедельник",
  "Вторник"
] as const;

/** Индекс дня в cells по дате (0 = среда, 1 = четверг, …). */
export function getScheduleDayIndex(date: Date): number {
  return (date.getDay() + 4) % 7;
}

export interface ScheduleCell {
  time: string;
  raidId: string;
  note: string;
}

function normalizeScheduleCell(value: unknown): ScheduleCell {
  if (typeof value === "string") return { time: value, raidId: "", note: "" };
  if (!value || typeof value !== "object") return { time: "", raidId: "", note: "" };
  const cell = value as Partial<ScheduleCell>;
  return {
    time: typeof cell.time === "string" ? cell.time : "",
    raidId: typeof cell.raidId === "string" ? cell.raidId : "",
    note: typeof cell.note === "string" ? cell.note : ""
  };
}

export function isScheduleCellEmpty(cell: ScheduleCell): boolean {
  return !cell.time.trim() && !cell.raidId.trim() && !cell.note.trim();
}

/** Schedule: 7 days × N slots. Each slot can reference a concrete raid. */
export interface WeekSchedule {
  cells: ScheduleCell[][];
}

export async function fetchSchedule(): Promise<WeekSchedule | null> {
  try {
    const res = await fetch(`${API_BASE}/api/schedule`, { method: "GET" });
    if (!res.ok) return null;
    const data = (await res.json()) as { cells?: unknown };
    if (!data || !Array.isArray(data.cells)) return null;
    const raw = data.cells as unknown[][];
    const rows = raw.slice(0, 7).map((row) =>
      Array.isArray(row) ? row.map(normalizeScheduleCell) : []
    );
    while (rows.length < 7) rows.push([]);
    const cells = rows.map((row) => {
      const next = row.slice(0, 16);
      while (next.length > 0 && isScheduleCellEmpty(next[next.length - 1])) next.pop();
      return next;
    });
    return { cells };
  } catch {
    return null;
  }
}

export async function saveSchedule(schedule: WeekSchedule): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE}/api/schedule`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(schedule),
    });
    return res.ok;
  } catch {
    return false;
  }
}
