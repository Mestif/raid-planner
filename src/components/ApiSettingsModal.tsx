import { useState, useEffect } from "react";
import { fetchSettings, saveSettings } from "../utils/api";
import { useModalEscape } from "../hooks/useModalEscape";

interface ApiSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const REGIONS = ["eu", "us", "kr", "tw"] as const;

export function ApiSettingsModal({ open, onClose }: ApiSettingsModalProps) {
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [region, setRegion] = useState("eu");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchSettings().then((config) => {
      if (cancelled) return;
      setClientId(config?.clientId ?? "");
      setClientSecret("");
      setRegion(config?.region || "eu");
    });
    return () => { cancelled = true; };
  }, [open]);

  const handleSave = async () => {
    const config = {
      clientId: clientId.trim(),
      clientSecret: clientSecret.trim(),
      region: region.trim() || "eu"
    };
    await saveSettings(config);
    onClose();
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
        className="w-full max-w-md rounded-lg bg-neutral-800 border border-neutral-600 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-neutral-600 px-4 py-3">
          <h2 className="text-sm font-semibold text-white uppercase tracking-wide">
            Blizzard API (Armory)
          </h2>
          <p className="text-[11px] text-gray-400 mt-1">
            Ключи создаются в{" "}
            <a
              href="https://develop.battle.net/access/clients"
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent hover:underline"
            >
              API Access
            </a>
          </p>
        </div>
        <div className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-medium text-gray-400 mb-1">Client ID</label>
            <input
              type="text"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="w-full rounded bg-neutral-900 border border-neutral-600 px-3 py-2 text-sm text-gray-100 placeholder:text-gray-500 outline-none focus:ring-1 focus:ring-accent"
              placeholder="Blizzard API Client ID"
              autoComplete="off"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-400 mb-1">Client Secret</label>
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="w-full rounded bg-neutral-900 border border-neutral-600 px-3 py-2 text-sm text-gray-100 placeholder:text-gray-500 outline-none focus:ring-1 focus:ring-accent"
              placeholder="Оставьте пустым, чтобы не менять"
              autoComplete="off"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-gray-400 mb-1">Регион (по умолчанию EU)</label>
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full rounded bg-neutral-900 border border-neutral-600 px-3 py-2 text-sm text-gray-100 outline-none focus:ring-1 focus:ring-accent"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>{r.toUpperCase()}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-neutral-600 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-gray-300 hover:bg-neutral-700 transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
          >
            Сохранить
          </button>
        </div>
      </div>
    </div>
  );
}
