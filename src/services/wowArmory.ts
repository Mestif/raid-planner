import { addArmoryLog } from "../utils/armoryLogs";
import {
  parseArmoryResponse,
  type ArmoryGearResult
} from "../../shared/armory";
import {
  normalizeBlizzardCharacterSlug,
  normalizeBlizzardRealmSlug
} from "../../shared/blizzardIdentifiers";

export type { ArmoryGearResult, ArmoryItem, ArmorySetBonus } from "../../shared/armory";

export interface ManualArmoryRefreshStatus {
  cooldownMs: number;
  serverNow: number;
  players: Record<string, { lastRequestedAt: number; nextAllowedAt: number }>;
}

export type ManualArmoryRefreshResult =
  | {
      ok: true;
      playerId: string;
      refreshedAt: number;
      nextAllowedAt: number;
      updated: boolean;
    }
  | {
      ok: false;
      error: string;
      retryAfterMs?: number;
      nextAllowedAt?: number;
    };

export async function fetchManualArmoryRefreshStatus(): Promise<ManualArmoryRefreshStatus | null> {
  try {
    const response = await fetch("/api/armory/manual-refresh-status", {
      credentials: "include"
    });
    if (!response.ok) return null;
    const data = await response.json() as Partial<ManualArmoryRefreshStatus>;
    if (
      typeof data.cooldownMs !== "number" ||
      typeof data.serverNow !== "number" ||
      !data.players ||
      typeof data.players !== "object"
    ) return null;
    return data as ManualArmoryRefreshStatus;
  } catch {
    return null;
  }
}

export async function refreshCharacterFromArmory(playerId: string): Promise<ManualArmoryRefreshResult> {
  try {
    const response = await fetch(`/api/armory/players/${encodeURIComponent(playerId)}/refresh`, {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok || data?.ok !== true) {
      return {
        ok: false,
        error: typeof data?.error === "string" ? data.error : "Не удалось обновить персонажа из Армори",
        ...(typeof data?.retryAfterMs === "number" ? { retryAfterMs: data.retryAfterMs } : {}),
        ...(typeof data?.nextAllowedAt === "number" ? { nextAllowedAt: data.nextAllowedAt } : {})
      };
    }
    if (
      typeof data.playerId !== "string" ||
      typeof data.refreshedAt !== "number" ||
      typeof data.nextAllowedAt !== "number" ||
      typeof data.updated !== "boolean"
    ) {
      return { ok: false, error: "Сервер вернул неполный ответ Armory" };
    }
    return {
      ok: true,
      playerId: data.playerId,
      refreshedAt: data.refreshedAt,
      nextAllowedAt: data.nextAllowedAt,
      updated: data.updated
    };
  } catch {
    return { ok: false, error: "Сервер недоступен" };
  }
}

/** Нормализация realm/name по правилам Blizzard API: для WoW API. */
export function normalizeRealm(realm: string): string {
  return normalizeBlizzardRealmSlug(realm);
}

export function normalizeCharacterName(name: string): string {
  return normalizeBlizzardCharacterSlug(name);
}

export async function fetchCharacterGear(
  name: string,
  realm: string,
  /** WoW: Forever characters are looked up by name + surname, without a realm. */
  forever?: { surname: string }
): Promise<ArmoryGearResult> {
  const normalizedName = normalizeCharacterName(name);
  const normalizedRealm = normalizeRealm(realm);
  const armoryIdentity = forever ? `${name.trim()} ${forever.surname.trim()}` : `${normalizedName}-${normalizedRealm}`;
  const label = forever ? `${armoryIdentity} @ WoW Forever` : `${name} @ ${normalizedRealm}`;

  const doRequest = async (): Promise<Response> => {
    addArmoryLog({ type: "gear", label, url: "/api/blizzard/equipment-from-server" });
    return fetch("/api/blizzard/equipment-from-server", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(forever
        ? { game: "forever", characterName: name.trim(), surname: forever.surname.trim() }
        : { realm: realm.trim(), characterName: name.trim() })
    });
  };

  let res = await doRequest();
  if (res.status === 404) {
    addArmoryLog({ type: "gear", label, response: "404", error: "Retry in 2s…" });
    await new Promise((r) => setTimeout(r, 2000));
    res = await doRequest();
  }

  const text = await res.text();
  if (res.status === 404) {
    const error = `Blizzard не нашёл ${armoryIdentity}. Проверьте каждую букву и акцент в имени`;
    addArmoryLog({ type: "gear", label, response: "404", error });
    throw new Error(error);
  }
  if (!res.ok) {
    addArmoryLog({ type: "gear", label, response: `status ${res.status}`, error: text.slice(0, 500) });
    throw new Error(`Armory request failed: ${res.status} ${text}`);
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    addArmoryLog({ type: "gear", label, response: text.slice(0, 300), error: "Invalid JSON" });
    throw new Error("Invalid JSON from Armory");
  }

  const result = parseArmoryResponse(data);
  addArmoryLog({
    type: "gear",
    label,
    response: result.items.length
      ? `OK ilvl=${result.averageItemLevel} items=${result.items.length} tier=${result.tierPieces}`
      : `OK but 0 items. Keys: ${Object.keys(data).join(", ")}`
  });
  return result;
}

export interface ForeverGuildMember {
  name: string;
  surname: string;
  level: number | null;
  className: string;
  rank: number | null;
}

export interface ForeverGuildRoster {
  guild: { name: string; slug: string; faction: string | null };
  members: ForeverGuildMember[];
}

/** WoW: Forever guild roster (admin only). Throws with a readable message on failure. */
export async function fetchForeverGuildRoster(guildName: string): Promise<ForeverGuildRoster> {
  const label = `${guildName.trim()} @ WoW Forever`;
  const url = `/api/forever/guilds/${encodeURIComponent(guildName.trim())}/roster`;
  addArmoryLog({ type: "gear", label, url });
  const response = await fetch(url, { credentials: "include" });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = (body as { error?: string } | null)?.error || `Ошибка ${response.status}`;
    addArmoryLog({ type: "gear", label, response: `status ${response.status}`, error });
    throw new Error(error);
  }
  const roster = body as ForeverGuildRoster;
  addArmoryLog({ type: "gear", label, response: `OK members=${roster.members?.length ?? 0}` });
  return roster;
}
