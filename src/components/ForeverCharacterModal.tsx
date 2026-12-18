import { useEffect, useState } from "react";
import { LoaderCircle, Search, X } from "lucide-react";
import type { Account, LootProfile, Player } from "../store/useRaidStore";
import { EMPTY_CLASS, type WowClass } from "../utils/classColors";
import { normalizeBlizzardCharacterDisplayName } from "../../shared/blizzardIdentifiers";
import { fetchCharacterGear } from "../services/wowArmory";
import { useModalEscape } from "../hooks/useModalEscape";
import { FOREVER_CLASSES, FOREVER_ROLE_OPTIONS } from "../utils/foreverGame";

export interface ForeverCharacterPayload {
  id?: string;
  /** Existing roster account; empty with `nickname` creates a new player. */
  accountId?: string;
  nickname?: string;
  name: string;
  surname: string;
  class: WowClass | "";
  lootProfile: LootProfile;
  notes: string;
  /** True when this exact name + surname was just found in the Armory. */
  armoryFound?: boolean;
}

interface ForeverCharacterModalProps {
  open: boolean;
  /** Edit an existing Forever character. */
  initialPlayer?: Player | null;
  /** Add a character to this account. */
  accountId?: string | null;
  accounts: Account[];
  isAdmin: boolean;
  /** Non-admin users create their own player under their login. */
  ownNickname?: string;
  onClose: () => void;
  onSave: (payload: ForeverCharacterPayload) => void;
}

const NEW_ACCOUNT = "";

/** Role from the Armory talent tree (TANK/HEALER), otherwise the class's usual damage profile. */
function roleFromArmory(wowClass: string, specializationRole?: string, specialization?: string): LootProfile {
  const role = String(specializationRole ?? "").toUpperCase();
  if (role === "TANK") return "tank";
  if (role === "HEALER") return "healer";
  switch (wowClass) {
    case "Hunter": return "ranged";
    case "Mage":
    case "Warlock":
    case "Priest": return "caster";
    case "Shaman":
    case "Druid": return specialization === "Elemental" || specialization === "Balance" ? "caster" : "melee";
    default: return "melee";
  }
}

export function ForeverCharacterModal({
  open,
  initialPlayer,
  accountId,
  accounts,
  isAdmin,
  ownNickname = "",
  onClose,
  onSave
}: ForeverCharacterModalProps) {
  const [targetAccountId, setTargetAccountId] = useState(NEW_ACCOUNT);
  const [nickname, setNickname] = useState("");
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [wowClass, setWowClass] = useState<WowClass | "">(EMPTY_CLASS);
  const [lootProfile, setLootProfile] = useState<LootProfile>("unassigned");
  const [notes, setNotes] = useState("");
  const [lookup, setLookup] = useState<{ state: "idle" | "loading" | "found" | "error"; message: string; key?: string }>({ state: "idle", message: "" });
  const identityKey = `${name.trim().toLowerCase()}|${surname.trim().toLowerCase()}`;

  useEffect(() => {
    if (!open) return;
    setLookup({ state: "idle", message: "" });
    if (initialPlayer) {
      setTargetAccountId(initialPlayer.accountId);
      setNickname("");
      setName(initialPlayer.name);
      setSurname(initialPlayer.surname ?? "");
      setWowClass(initialPlayer.class);
      setLootProfile(initialPlayer.lootProfile);
      setNotes(initialPlayer.notes ?? "");
      return;
    }
    setTargetAccountId(accountId ?? NEW_ACCOUNT);
    setNickname(isAdmin ? "" : ownNickname);
    setName("");
    setSurname("");
    setWowClass(EMPTY_CLASS);
    setLootProfile("unassigned");
    setNotes("");
  }, [open, initialPlayer, accountId, isAdmin, ownNickname]);

  useModalEscape(open, onClose);
  if (!open) return null;

  const isEdit = Boolean(initialPlayer);
  const accountFixed = isEdit || Boolean(accountId) || !isAdmin;
  const fixedAccount = accounts.find((account) => account.id === (initialPlayer?.accountId ?? accountId));
  const canLookup = isAdmin && name.trim().length > 0 && surname.trim().length > 0 && lookup.state !== "loading";

  const runLookup = async () => {
    if (!canLookup) return;
    setLookup({ state: "loading", message: "" });
    try {
      const result = await fetchCharacterGear(name.trim(), "", { surname: surname.trim() });
      const foundClass = FOREVER_CLASSES.find((candidate) => candidate.toLowerCase() === String(result.characterClass ?? "").toLowerCase());
      if (foundClass) setWowClass(foundClass);
      if (foundClass && lootProfile === "unassigned") {
        setLootProfile(roleFromArmory(foundClass, result.specializationRole, result.specialization));
      }
      setLookup({
        state: "found",
        key: identityKey,
        message: [
          "Найден",
          result.characterLevel ? `ур. ${result.characterLevel}` : null,
          foundClass ?? result.characterClass ?? null,
          result.specialization ? `таланты: ${result.specialization}` : null,
          result.guildName ? `гильдия ${result.guildName}` : null
        ].filter(Boolean).join(" · ")
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setLookup({
        state: "error",
        message: message.includes("не нашёл")
          ? "Персонаж не найден. Проверьте имя и фамилию. Если всё верно, игроку нужно включить в настройках аккаунта Battle.net «Конфиденциальность → Данные игры → Сторонние сайты и приложения»."
          : message
      });
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanName = normalizeBlizzardCharacterDisplayName(name);
    const cleanSurname = normalizeBlizzardCharacterDisplayName(surname);
    if (!cleanName || !cleanSurname) return;
    if (!accountFixed && targetAccountId === NEW_ACCOUNT && !nickname.trim()) return;
    onSave({
      ...(initialPlayer ? { id: initialPlayer.id } : {}),
      ...(targetAccountId ? { accountId: targetAccountId } : { nickname: (isAdmin ? nickname : ownNickname).trim() }),
      name: cleanName,
      surname: cleanSurname,
      class: wowClass,
      lootProfile,
      notes,
      armoryFound: lookup.state === "found" && lookup.key === identityKey
    });
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Персонаж WoW Forever" : "Новый персонаж WoW Forever"}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-lg border border-neutral-700 bg-neutral-900 shadow-soft-lg"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-700 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-white">{isEdit ? "Персонаж WoW Forever" : "Новый персонаж WoW Forever"}</h2>
            <p className="mt-0.5 text-[11px] text-gray-500">В Forever нет серверов: персонажа узнают по имени и фамилии.</p>
          </div>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={17} /></button>
        </div>

        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="space-y-3 overflow-y-auto px-4 py-3">
            {accountFixed ? (
              <div className="text-xs text-gray-400">
                Игрок: <span className="font-medium text-gray-100">{fixedAccount?.nickname ?? ownNickname ?? "—"}</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1.5 text-xs font-medium text-gray-300">
                  Игрок
                  <select value={targetAccountId} onChange={(event) => setTargetAccountId(event.target.value)} className="ui-control text-sm">
                    <option value={NEW_ACCOUNT}>Новый игрок</option>
                    {accounts.map((account) => <option key={account.id} value={account.id}>{account.nickname}</option>)}
                  </select>
                </label>
                {targetAccountId === NEW_ACCOUNT && (
                  <label className="space-y-1.5 text-xs font-medium text-gray-300">
                    Ник игрока
                    <input value={nickname} onChange={(event) => setNickname(event.target.value)} className="ui-control text-sm" placeholder="Ник в ростере" />
                  </label>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1.5 text-xs font-medium text-gray-300">
                Имя
                <input autoFocus value={name} onChange={(event) => setName(event.target.value)} className="ui-control text-sm" placeholder="Например, Sylendra" />
              </label>
              <label className="space-y-1.5 text-xs font-medium text-gray-300">
                Фамилия
                <input value={surname} onChange={(event) => setSurname(event.target.value)} className="ui-control text-sm" placeholder="Например, Eulenfeld" />
              </label>
            </div>

            {isAdmin && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => void runLookup()}
                  disabled={!canLookup}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-orange-400/40 bg-orange-500/10 px-3 text-[12px] font-medium text-orange-100 hover:bg-orange-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {lookup.state === "loading" ? <LoaderCircle size={14} className="animate-spin" /> : <Search size={14} />}
                  Найти в Армори
                </button>
                {lookup.message && (
                  <p role="status" className={`text-[11px] leading-4 ${lookup.state === "found" ? "text-emerald-300" : "text-amber-200"}`}>{lookup.message}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1.5 text-xs font-medium text-gray-300">
                Класс
                <select value={wowClass} onChange={(event) => setWowClass(event.target.value as WowClass | "")} className="ui-control text-sm">
                  <option value={EMPTY_CLASS}>—</option>
                  {FOREVER_CLASSES.map((option) => <option key={option} value={option}>{option}</option>)}
                </select>
              </label>
              <label className="space-y-1.5 text-xs font-medium text-gray-300">
                Роль
                <select value={lootProfile} onChange={(event) => setLootProfile(event.target.value as LootProfile)} className="ui-control text-sm">
                  {FOREVER_ROLE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>

            <label className="block space-y-1.5 text-xs font-medium text-gray-300">
              Заметки
              <textarea
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                className="w-full resize-none rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-sm text-gray-100 outline-none focus:ring-1 focus:ring-accent"
                placeholder="Необязательно"
              />
            </label>
          </div>

          <div className="flex shrink-0 justify-end gap-2 border-t border-neutral-700 px-4 py-3">
            <button type="button" onClick={onClose} className="h-9 rounded-md bg-neutral-800 px-3 text-xs font-medium text-gray-200 hover:bg-neutral-700">Отмена</button>
            <button type="submit" className="h-9 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:bg-blue-500">Сохранить</button>
          </div>
        </form>
      </div>
    </div>
  );
}
