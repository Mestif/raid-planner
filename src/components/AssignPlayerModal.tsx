import { useEffect, useMemo, useState } from "react";
import { UserRoundPlus, X } from "lucide-react";
import type { BoardKind, Player, Raid, RaidSlotType } from "../store/useRaidStore";
import { useModalEscape } from "../hooks/useModalEscape";

const ROLES: Array<{ value: RaidSlotType; label: string }> = [
  { value: "tanks", label: "Танк" },
  { value: "damagers", label: "Боец" },
  { value: "healers", label: "Лекарь" }
];

interface AssignPlayerModalProps {
  open: boolean;
  accountName: string;
  accountPlayers: Player[];
  raids: Raid[];
  boardKind?: BoardKind;
  initialPlayerId?: string;
  initialRaidId?: string;
  onClose: () => void;
  onAssign: (playerId: string, raidId: string, role: RaidSlotType) => string | null;
}

export function AssignPlayerModal({
  open,
  accountName,
  accountPlayers,
  raids,
  boardKind = "raid",
  initialPlayerId,
  initialRaidId,
  onClose,
  onAssign
}: AssignPlayerModalProps) {
  const isParty = boardKind === "party";
  const [playerId, setPlayerId] = useState("");
  const [raidId, setRaidId] = useState("");
  const [role, setRole] = useState<RaidSlotType>("damagers");
  const [error, setError] = useState<string | null>(null);

  const sortedRaids = useMemo(() => raids.slice().sort((a, b) => a.name.localeCompare(b.name, "ru")), [raids]);

  useEffect(() => {
    if (!open) return;
    setPlayerId(initialPlayerId && accountPlayers.some((player) => player.id === initialPlayerId) ? initialPlayerId : accountPlayers[0]?.id ?? "");
    setRaidId(initialRaidId && raids.some((raid) => raid.id === initialRaidId) ? initialRaidId : raids[0]?.id ?? "");
    setError(null);
  }, [open, initialPlayerId, initialRaidId, accountPlayers, raids]);

  useModalEscape(open, onClose);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[115] flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label={isParty ? "Назначить персонажа в группу" : "Назначить персонажа в рейд"}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-neutral-800 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="rounded-md bg-sky-500/10 p-2 text-sky-300"><UserRoundPlus size={17} /></span>
            <div>
              <h2 className="text-sm font-semibold text-gray-100">Назначить в {isParty ? "группу" : "рейд"}</h2>
              <p className="mt-0.5 text-xs text-gray-400">Аккаунт: {accountName}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close">
            <X size={16} />
            <span className="sr-only">Закрыть</span>
          </button>
        </div>

        <div className="space-y-4 px-4 py-4">
          <label className="block text-xs text-gray-300">
            Персонаж
            <select value={playerId} onChange={(event) => { setPlayerId(event.target.value); setError(null); }} className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-gray-100 outline-none focus:border-sky-500">
              {accountPlayers.map((player) => (
                <option key={player.id} value={player.id}>{player.name} · {player.averageItemLevel ?? "—"} ilvl</option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-gray-300">
            {isParty ? "Группа" : "Рейд"}
            <select value={raidId} onChange={(event) => { setRaidId(event.target.value); setError(null); }} className="mt-1.5 w-full rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-gray-100 outline-none focus:border-sky-500">
              {sortedRaids.map((raid) => (
                <option key={raid.id} value={raid.id}>{raid.name}</option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="mb-1.5 text-xs text-gray-300">Роль</legend>
            <div className="grid grid-cols-3 gap-2">
              {ROLES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => { setRole(option.value); setError(null); }}
                  className={`rounded-md border px-3 py-2 text-xs ${role === option.value ? "border-sky-400/70 bg-sky-500/15 text-sky-100" : "border-neutral-700 bg-neutral-950 text-gray-400 hover:bg-neutral-800"}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>

          {error && <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">{error}</div>}
          {raids.length === 0 && <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">На текущей доске нет {isParty ? "групп" : "рейдов"}.</div>}
        </div>

        <div className="flex justify-end gap-2 border-t border-neutral-800 px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-md border border-neutral-700 px-3 py-2 text-xs text-gray-300 hover:bg-neutral-800">Отмена</button>
          <button
            type="button"
            disabled={!playerId || !raidId || raids.length === 0}
            onClick={() => {
              const nextError = onAssign(playerId, raidId, role);
              if (nextError) setError(nextError);
              else onClose();
            }}
            className="rounded-md bg-sky-600 px-3 py-2 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Назначить
          </button>
        </div>
      </div>
    </div>
  );
}
