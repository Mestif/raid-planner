import type { RaidLayoutState } from "../store/useRaidStore";

const BACKUP_KEY = "wow-raid-planner-backups";
const MAX_BACKUPS = 5;

export interface BackupEntry {
  timestamp: number;
  data: RaidLayoutState;
}

function loadBackups(): BackupEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(BACKUP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BackupEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveBackupsList(entries: BackupEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BACKUP_KEY, JSON.stringify(entries));
  } catch {
    // ignore
  }
}

/** Сохранить текущий слой в бэкапы (последние 5). */
export function saveBackup(layout: RaidLayoutState): void {
  const list = loadBackups();
  const entry: BackupEntry = { timestamp: Date.now(), data: layout };
  const next = [entry, ...list].slice(0, MAX_BACKUPS);
  saveBackupsList(next);
}

/** Список бэкапов (новые первые). */
export function getBackups(): BackupEntry[] {
  return loadBackups();
}

/** Форматировать время бэкапа для отображения. */
export function formatBackupTime(timestamp: number): string {
  const d = new Date(timestamp);
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const h = d.getHours().toString().padStart(2, "0");
  const m = d.getMinutes().toString().padStart(2, "0");
  return `${day}.${month} ${h}:${m}`;
}
