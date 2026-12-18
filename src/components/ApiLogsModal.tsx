import { useState, useEffect } from "react";
import { getArmoryLogs, clearArmoryLogs, subscribeArmoryLogs, type ArmoryLogEntry } from "../utils/armoryLogs";
import { useModalEscape } from "../hooks/useModalEscape";

interface ApiLogsModalProps {
  open: boolean;
  onClose: () => void;
}

function formatTs(ts: number): string {
  return new Date(ts).toLocaleTimeString("ru", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3
  });
}

export function ApiLogsModal({ open, onClose }: ApiLogsModalProps) {
  const [logs, setLogs] = useState<ArmoryLogEntry[]>(() => getArmoryLogs());

  useEffect(() => {
    if (!open) return;
    setLogs(getArmoryLogs());
    const unsub = subscribeArmoryLogs(() => setLogs(getArmoryLogs()));
    return unsub;
  }, [open]);

  const handleClear = () => {
    clearArmoryLogs();
    setLogs([]);
  };

  useModalEscape(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex h-[80vh] w-full max-w-2xl flex-col rounded-lg bg-neutral-800 border border-neutral-600 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-600 px-4 py-3">
          <h2 className="text-sm font-semibold text-white uppercase tracking-wide">
            Логи Blizzard API
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClear}
              className="rounded-md bg-neutral-700 px-2 py-1 text-xs text-gray-200 hover:bg-neutral-600"
            >
              Очистить
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md bg-neutral-700 px-2 py-1 text-xs text-gray-200 hover:bg-neutral-600"
            >
              Закрыть
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-3 font-mono text-[11px] space-y-2">
          {logs.length === 0 ? (
            <p className="text-gray-500">Логов пока нет. Вызовите «Обновить из Армори» или откройте гир персонажа.</p>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="rounded border border-neutral-600 bg-neutral-900/80 p-2 break-all"
              >
                <div className="flex items-center gap-2 text-gray-400 mb-1">
                  <span>{formatTs(entry.ts)}</span>
                  <span className="font-semibold text-gray-300">{entry.type}</span>
                  <span>{entry.label}</span>
                </div>
                {entry.url && (
                  <div className="text-amber-200/90">URL: {entry.url}</div>
                )}
                {entry.request && (
                  <div className="text-blue-200/90 mt-0.5">Request: {entry.request}</div>
                )}
                {entry.response != null && (
                  <pre className="text-emerald-200/90 mt-0.5 whitespace-pre-wrap overflow-x-auto max-h-32 overflow-y-auto">
                    {entry.response}
                  </pre>
                )}
                {entry.error && (
                  <div className="text-red-400 mt-0.5">Error: {entry.error}</div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
