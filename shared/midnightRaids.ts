export const MIDNIGHT_SEASON_1_RAIDS = [
  "The Voidspire",
  "The Dreamrift",
  "March on Quel'Danas",
  "Sporefall"
] as const;

export const MIDNIGHT_SEASON_2_RAIDS = [
  "The Venomous Abyss",
  "The Tidebound Grotto"
] as const;

/** Current season raids shown by default in new UI surfaces. */
export const CURRENT_MIDNIGHT_RAIDS = MIDNIGHT_SEASON_2_RAIDS;

/** All Midnight raids retained so Armory lockouts remain available across season boards. */
export const TRACKED_MIDNIGHT_RAIDS = [
  ...MIDNIGHT_SEASON_1_RAIDS,
  ...MIDNIGHT_SEASON_2_RAIDS
] as const;

const RAID_ALIASES: Readonly<Record<string, string>> = {
  "venomous abyss": "The Venomous Abyss",
  "tidebound grotto": "The Tidebound Grotto"
};

export const TRACKED_RAID_DIFFICULTIES = ["Mythic", "Heroic", "Normal"] as const;

function normalizedName(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function normalizeCurrentMidnightRaid(value: unknown): string | null {
  const normalized = normalizedName(value);
  return TRACKED_MIDNIGHT_RAIDS.find((raid) => normalizedName(raid) === normalized) ?? RAID_ALIASES[normalized] ?? null;
}

export function midnightRaidsForCatalogId(catalogId: unknown): readonly string[] | null {
  const normalized = String(catalogId ?? "").trim().toLowerCase();
  if (normalized === "midnight-s1") return MIDNIGHT_SEASON_1_RAIDS;
  if (normalized === "midnight-s2") return MIDNIGHT_SEASON_2_RAIDS;
  return null;
}

export function normalizeTrackedRaidDifficulty(value: unknown): string | null {
  const normalized = normalizedName(value).replace(/_/g, " ");
  return TRACKED_RAID_DIFFICULTIES.find((difficulty) => difficulty.toLowerCase() === normalized) ?? null;
}

export function normalizeMidnightSaveFilter(
  instance: unknown,
  difficulty: unknown
): { instance: string; difficulty: string } | null {
  const normalizedInstance = normalizeCurrentMidnightRaid(instance);
  const normalizedDifficulty = normalizeTrackedRaidDifficulty(difficulty);
  return normalizedInstance && normalizedDifficulty
    ? { instance: normalizedInstance, difficulty: normalizedDifficulty }
    : null;
}

export interface MidnightRaidLockout {
  instance: string;
  difficulty: string;
  killed: number;
  total: number;
  bosses: string[];
  bossDetails?: MidnightRaidBossLockout[];
  lastKillAt: number;
}

export interface MidnightRaidBossLockout {
  id: number | null;
  name: string;
  killed: boolean;
  lastKillAt: number;
  completedCount: number;
}

function mergeBossDetails(
  left: MidnightRaidBossLockout[] = [],
  right: MidnightRaidBossLockout[] = []
): MidnightRaidBossLockout[] {
  const result = new Map<string, MidnightRaidBossLockout>();
  for (const boss of [...left, ...right]) {
    const key = boss.id != null ? `id:${boss.id}` : `name:${normalizedName(boss.name)}`;
    const current = result.get(key);
    if (!current) {
      result.set(key, { ...boss });
      continue;
    }
    result.set(key, {
      id: current.id ?? boss.id,
      name: current.name || boss.name,
      killed: current.killed || boss.killed,
      lastKillAt: Math.max(current.lastKillAt, boss.lastKillAt),
      completedCount: Math.max(current.completedCount, boss.completedCount)
    });
  }
  return [...result.values()];
}

export function dedupeMidnightRaidLockouts(lockouts: MidnightRaidLockout[]): MidnightRaidLockout[] {
  const byRaidAndDifficulty = new Map<string, MidnightRaidLockout>();
  for (const lockout of lockouts) {
    const filter = normalizeMidnightSaveFilter(lockout.instance, lockout.difficulty);
    if (!filter) continue;
    const key = `${filter.instance.toLowerCase()}\u0000${filter.difficulty.toLowerCase()}`;
    const current = byRaidAndDifficulty.get(key);
    if (!current) {
      const bossDetails = mergeBossDetails([], lockout.bossDetails);
      byRaidAndDifficulty.set(key, {
        ...lockout,
        ...filter,
        bosses: [...new Set(lockout.bosses)],
        ...(bossDetails.length > 0 ? { bossDetails } : {})
      });
      continue;
    }
    const bossDetails = mergeBossDetails(current.bossDetails, lockout.bossDetails);
    byRaidAndDifficulty.set(key, {
      ...filter,
      killed: Math.max(current.killed, lockout.killed),
      total: Math.max(current.total, lockout.total),
      bosses: [...new Set([...current.bosses, ...lockout.bosses])],
      ...(bossDetails.length > 0 ? { bossDetails } : {}),
      lastKillAt: Math.max(current.lastKillAt, lockout.lastKillAt)
    });
  }
  return [...byRaidAndDifficulty.values()];
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const WEEKLY_RESET_UTC: Readonly<Record<string, { weekday: number; hour: number }>> = {
  eu: { weekday: 3, hour: 7 },
  us: { weekday: 2, hour: 15 },
  kr: { weekday: 4, hour: 0 },
  tw: { weekday: 4, hour: 0 }
};

export function normalizeWowRegion(value: unknown): string {
  const region = String(value || "eu").trim().toLowerCase();
  return region in WEEKLY_RESET_UTC ? region : "eu";
}

/** Start of the current raid lockout week for a Blizzard region. */
export function getLastWeeklyResetAt(region: unknown, now: number = Date.now()): number {
  const reset = WEEKLY_RESET_UTC[normalizeWowRegion(region)];
  const date = new Date(now);
  const daysSinceResetDay = (date.getUTCDay() - reset.weekday + 7) % 7;
  let resetAt = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - daysSinceResetDay,
    reset.hour
  );
  if (resetAt > now) resetAt -= WEEK_MS;
  return resetAt;
}

export function normalizeRaidBossName(value: unknown): string {
  return normalizedName(value).replace(/[^a-z0-9]+/g, " ").trim();
}
