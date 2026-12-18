import type { ArmoryItem, ArmorySetBonus } from "../services/wowArmory";

const CACHE_MS = 10 * 60 * 1000;
const STORAGE_KEY = "wow-armory-gear-cache";

export interface CachedGear {
  averageItemLevel: number;
  maximumItemLevel?: number;
  tierPieces: number;
  items: ArmoryItem[];
  setBonuses?: ArmorySetBonus[];
  lastFetch: number;
}

const gearCache: Record<string, CachedGear> = {};

function loadFromStorage(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedGear>;
    const now = Date.now();
    for (const [id, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.lastFetch === "number" && now - entry.lastFetch <= CACHE_MS) {
        gearCache[id] = entry;
      }
    }
  } catch {
    // ignore
  }
}

function saveToStorage(): void {
  try {
    const toSave: Record<string, CachedGear> = {};
    const now = Date.now();
    for (const [id, entry] of Object.entries(gearCache)) {
      if (entry && now - entry.lastFetch <= CACHE_MS) toSave[id] = entry;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    // ignore
  }
}

let storageLoaded = false;

export function getCachedGear(playerId: string): CachedGear | null {
  if (!storageLoaded) {
    loadFromStorage();
    storageLoaded = true;
  }
  const entry = gearCache[playerId];
  if (!entry) return null;
  if (Date.now() - entry.lastFetch > CACHE_MS) {
    delete gearCache[playerId];
    saveToStorage();
    return null;
  }
  return entry;
}

export function setCachedGear(playerId: string, data: Omit<CachedGear, "lastFetch">): void {
  gearCache[playerId] = { ...data, lastFetch: Date.now() };
  saveToStorage();
}
