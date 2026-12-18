const MAX_LOGS = 200;

export interface ArmoryLogEntry {
  id: string;
  ts: number;
  type: "auth" | "gear";
  label: string;
  url?: string;
  request?: string;
  response?: string;
  error?: string;
}

const logs: ArmoryLogEntry[] = [];
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((cb) => cb());
}

export function addArmoryLog(entry: Omit<ArmoryLogEntry, "id" | "ts">): void {
  const full: ArmoryLogEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    ts: Date.now()
  };
  logs.unshift(full);
  if (logs.length > MAX_LOGS) logs.pop();
  notify();
}

export function getArmoryLogs(): ArmoryLogEntry[] {
  return [...logs];
}

export function clearArmoryLogs(): void {
  logs.length = 0;
  notify();
}

export function subscribeArmoryLogs(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
