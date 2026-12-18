import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import type { Account, Player } from "../store/useRaidStore";
import { CLASS_COLORS, type WowClass } from "../utils/classColors";
import { fetchForeverGuildRoster, type ForeverGuildMember, type ForeverGuildRoster } from "../services/wowArmory";
import { useModalEscape } from "../hooks/useModalEscape";
import { FOREVER_CLASSES, isForeverPlayer } from "../utils/foreverGame";

export interface ForeverGuildImportRow {
  member: ForeverGuildMember;
  /** Existing roster account, or empty to create a new player named after the character. */
  accountId: string;
}

interface ForeverGuildImportModalProps {
  open: boolean;
  accounts: Account[];
  players: Player[];
  onClose: () => void;
  onImport: (rows: ForeverGuildImportRow[]) => void;
}

const NEW_ACCOUNT = "";
const memberKey = (member: Pick<ForeverGuildMember, "name" | "surname">) =>
  `${member.name.toLowerCase()}\u0000${member.surname.toLowerCase()}`;

export function ForeverGuildImportModal({ open, accounts, players, onClose, onImport }: ForeverGuildImportModalProps) {
  const [guildName, setGuildName] = useState("");
  const [minimumLevel, setMinimumLevel] = useState(1);
  const [roster, setRoster] = useState<ForeverGuildRoster | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [accountByMember, setAccountByMember] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setRoster(null);
    setError("");
    setSelected(new Set());
    setAccountByMember({});
  }, [open]);

  const existing = useMemo(() => new Set(players
    .filter(isForeverPlayer)
    .map((player) => memberKey({ name: player.name, surname: player.surname ?? "" }))), [players]);

  const members = useMemo(() => (roster?.members ?? [])
    .filter((member) => (member.level ?? 0) >= minimumLevel)
    .sort((left, right) => (left.rank ?? 99) - (right.rank ?? 99) || (right.level ?? 0) - (left.level ?? 0) || left.name.localeCompare(right.name)),
  [roster, minimumLevel]);

  useModalEscape(open, onClose);
  if (!open) return null;

  const load = async () => {
    if (!guildName.trim() || loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await fetchForeverGuildRoster(guildName);
      setRoster(result);
      setSelected(new Set(result.members.map(memberKey).filter((key) => !existing.has(key))));
    } catch (loadError) {
      setRoster(null);
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setLoading(false);
    }
  };

  const toggle = (key: string) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const importable = members.filter((member) => selected.has(memberKey(member)) && !existing.has(memberKey(member)));

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Импорт гильдии WoW Forever"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-lg border border-neutral-700 bg-neutral-900 shadow-soft-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-700 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Импорт гильдии WoW Forever</h2>
            <p className="mt-0.5 text-[11px] text-gray-500">Ростер берётся из Армори. Персонажей одного игрока можно сразу привязать к одному аккаунту.</p>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={17} /></button>
        </div>

        <form
          className="flex shrink-0 flex-wrap items-end gap-2 border-b border-neutral-800 px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void load();
          }}
        >
          <label className="min-w-[220px] flex-1 space-y-1.5 text-xs font-medium text-gray-300">
            Название гильдии
            <input autoFocus value={guildName} onChange={(event) => setGuildName(event.target.value)} className="ui-control text-sm" placeholder="Например, Hellfire Geeks" />
          </label>
          <label className="w-[110px] space-y-1.5 text-xs font-medium text-gray-300">
            Уровень от
            <input type="number" min={1} max={60} value={minimumLevel} onChange={(event) => setMinimumLevel(Math.max(1, Math.min(60, Number(event.target.value) || 1)))} className="ui-control text-sm" />
          </label>
          <button type="submit" disabled={!guildName.trim() || loading} className="inline-flex h-9 items-center gap-1.5 rounded-md border border-orange-400/40 bg-orange-500/10 px-3 text-[12px] font-medium text-orange-100 hover:bg-orange-500/20 disabled:cursor-not-allowed disabled:opacity-40">
            {loading ? <LoaderCircle size={14} className="animate-spin" /> : <Search size={14} />} Загрузить
          </button>
        </form>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
          {!roster && !error && <p className="text-xs text-gray-500">Введите название гильдии так, как оно написано в игре.</p>}
          {roster && (
            <>
              <div className="mb-2 flex items-center justify-between text-[11px] text-gray-400">
                <span><span className="font-medium text-gray-200">{roster.guild.name}</span> · {members.length} из {roster.members.length} персонажей</span>
                <span>Выбрано: {importable.length}</span>
              </div>
              <div className="divide-y divide-neutral-800 rounded-md border border-neutral-800">
                {members.map((member) => {
                  const key = memberKey(member);
                  const already = existing.has(key);
                  const knownClass = FOREVER_CLASSES.find((candidate) => candidate === member.className) as WowClass | undefined;
                  return (
                    <div key={key} className={`grid grid-cols-[24px_minmax(0,1fr)_56px_minmax(120px,180px)] items-center gap-2 px-2 py-1.5 text-[12px] ${already ? "opacity-50" : ""}`}>
                      <input
                        type="checkbox"
                        checked={!already && selected.has(key)}
                        disabled={already}
                        onChange={() => toggle(key)}
                        aria-label={`Импортировать ${member.name} ${member.surname}`}
                      />
                      <span className="min-w-0 truncate">
                        <span className="font-semibold" style={{ color: knownClass ? CLASS_COLORS[knownClass] : undefined }}>{member.name}</span>
                        <span className="text-gray-400"> {member.surname}</span>
                        {already && <span className="ml-1.5 text-[10px] text-gray-500">уже в ростере</span>}
                      </span>
                      <span className="text-gray-400">ур. {member.level ?? "—"}</span>
                      <select
                        value={accountByMember[key] ?? NEW_ACCOUNT}
                        disabled={already}
                        onChange={(event) => setAccountByMember((current) => ({ ...current, [key]: event.target.value }))}
                        className="ui-control h-7 py-0 text-[11px]"
                        aria-label={`Аккаунт для ${member.name}`}
                      >
                        <option value={NEW_ACCOUNT}>Новый игрок</option>
                        {accounts.map((account) => <option key={account.id} value={account.id}>{account.nickname}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-neutral-700 px-4 py-3">
          <button type="button" onClick={onClose} className="h-9 rounded-md bg-neutral-800 px-3 text-xs font-medium text-gray-200 hover:bg-neutral-700">Отмена</button>
          <button
            type="button"
            disabled={importable.length === 0}
            onClick={() => onImport(importable.map((member) => ({ member, accountId: accountByMember[memberKey(member)] ?? NEW_ACCOUNT })))}
            className="h-9 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Импортировать {importable.length || ""}
          </button>
        </div>
      </div>
    </div>
  );
}
