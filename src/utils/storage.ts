const STORAGE_KEY = "wow-raid-planner";

export function loadFromStorage<T>(key: string = STORAGE_KEY): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function saveToStorage<T>(key: string, value: T): void;
export function saveToStorage<T>(value: T): void;
export function saveToStorage<T>(keyOrValue: string | T, value?: T): void {
  if (typeof window === "undefined") return;
  try {
    const key = typeof keyOrValue === "string" ? keyOrValue : STORAGE_KEY;
    const data = typeof keyOrValue === "string" ? value : keyOrValue;
    const serialized = JSON.stringify(data);
    window.localStorage.setItem(key, serialized);
  } catch {
    // ignore
  }
}

export { STORAGE_KEY };
