import { useState, useEffect } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Player } from "../store/useRaidStore";
import { WowClass, TIER_PRIORITIES, type TierPriority, EMPTY_CLASS } from "../utils/classColors";
import {
  normalizeBlizzardCharacterDisplayName,
  normalizeBlizzardRealmSlug
} from "../../shared/blizzardIdentifiers";
import { useModalEscape } from "../hooks/useModalEscape";

export interface CharacterRow {
  name: string;
  realm: string;
  class: WowClass | "";
  lootPriority: TierPriority | null;
  notes: string;
}

const DEFAULT_ROW: CharacterRow = {
  name: "",
  realm: "",
  class: EMPTY_CLASS,
  lootPriority: null,
  notes: ""
};

interface PlayerModalProps {
  open: boolean;
  initialPlayer?: Player | null;
  accountId?: string | null;
  /** Текущий сервер аккаунта (при добавлении персонажа к аккаунту) */
  initialServer?: string;
  /** Для обычного пользователя ник совпадает с логином и не редактируется. */
  initialNickname?: string;
  nicknameReadOnly?: boolean;
  onboarding?: boolean;
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    accountId?: string;
    nickname?: string;
    server?: string;
    name?: string;
    realm?: string;
    class?: WowClass | "";
    lootPriority?: TierPriority | null;
    notes?: string;
    characters?: CharacterRow[];
  }) => void;
}

const CLASS_OPTIONS: (WowClass | "")[] = [
  EMPTY_CLASS,
  "Warrior", "Paladin", "Hunter", "Rogue", "Priest", "Death Knight",
  "Shaman", "Mage", "Warlock", "Monk", "Druid", "Demon Hunter", "Evoker"
];

export function PlayerModal({
  open,
  initialPlayer,
  accountId,
  initialServer = "",
  initialNickname = "",
  nicknameReadOnly = false,
  onboarding = false,
  onClose,
  onSave
}: PlayerModalProps) {
  const [nickname, setNickname] = useState("");
  const [server, setServer] = useState("");
  const [rows, setRows] = useState<CharacterRow[]>([{ ...DEFAULT_ROW }]);

  const isNewAccount = !initialPlayer && !accountId;
  const isNewCharacter = !initialPlayer && !!accountId;

  useEffect(() => {
    if (!open) return;
    if (initialPlayer) {
      setNickname("");
      setServer("");
      setRows([{
        name: initialPlayer.name,
        realm: initialPlayer.realm ?? "",
        class: initialPlayer.class,
        lootPriority: initialPlayer.lootPriority,
        notes: initialPlayer.notes ?? ""
      }]);
    } else if (accountId) {
      setServer(initialServer);
      setRows([{ ...DEFAULT_ROW, realm: initialServer }]);
    } else {
      setNickname(initialNickname);
      setServer("");
      setRows([{ ...DEFAULT_ROW }]);
    }
  }, [open, initialPlayer, accountId, initialServer, initialNickname]);

  useModalEscape(open, onClose);
  if (!open) return null;

  const addCharacterRow = () => {
    setRows((prev) => [...prev, { ...DEFAULT_ROW }]);
  };

  const updateRow = (index: number, field: keyof CharacterRow, value: string | WowClass | TierPriority | null) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, [field]: value } : r))
    );
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isNewAccount) {
      if (!nickname.trim()) return;
      const characters = rows
        .map((r) => ({
          ...r,
          name: normalizeBlizzardCharacterDisplayName(r.name),
          realm: normalizeBlizzardRealmSlug(r.realm)
        }))
        .filter((r) => r.name.length > 0);
      if (characters.length === 0) return;
      onSave({ nickname: nickname.trim(), characters });
    } else if (isNewCharacter && accountId) {
      const r = rows[0];
      if (!r.name.trim()) return;
      const realmValue = normalizeBlizzardRealmSlug(r.realm || server);
      onSave({
        accountId,
        realm: realmValue,
        server: realmValue,
        name: normalizeBlizzardCharacterDisplayName(r.name),
        class: r.class,
        lootPriority: r.lootPriority,
        notes: r.notes
      });
    } else if (initialPlayer) {
      const r = rows[0];
      onSave({
        id: initialPlayer.id,
        name: normalizeBlizzardCharacterDisplayName(r.name),
        realm: normalizeBlizzardRealmSlug(r.realm),
        class: r.class,
        lootPriority: r.lootPriority,
        notes: r.notes
      });
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-lg bg-neutral-900 border border-neutral-700 shadow-soft-lg">
        <div className="flex items-center justify-between border-b border-neutral-700 px-4 py-3 shrink-0">
          <h2 className="text-sm font-semibold text-white">
            {initialPlayer
              ? "Редактировать персонажа"
              : isNewCharacter
                ? "Добавить персонажа"
                : onboarding
                  ? "Первый персонаж"
                  : "Добавить игрока"}
          </h2>
          <button type="button" onClick={onClose} className="ui-modal-close" aria-label="Закрыть"><X size={17} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 overflow-hidden">
          <div className="px-4 py-3 space-y-3 overflow-y-auto shrink">
            {isNewAccount && (
              <>
                {onboarding && (
                  <p className="rounded-md border border-sky-500/25 bg-sky-500/5 px-3 py-2 text-xs leading-5 text-sky-100">
                    Создайте запись ростера. После сохранения она будет закреплена за вашим логином.
                  </p>
                )}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-300">Ник игрока</label>
                  <input
                    autoFocus
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    readOnly={nicknameReadOnly}
                    className="ui-control text-sm"
                    placeholder="Ник игрока"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-gray-300">Персонажи</span>
                  <button
                    type="button"
                    onClick={addCharacterRow}
                    className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200"
                  >
                    <Plus size={13} /> Добавить персонажа
                  </button>
                </div>
              </>
            )}

            {isNewAccount ? (
              <div className="space-y-3">
                {rows.map((row, index) => (
                  <div key={index} className="rounded-md border border-neutral-700 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-500">Персонаж {index + 1}</span>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(index)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded text-red-400 hover:bg-red-500/10 hover:text-red-300"
                          title={`Убрать персонажа ${index + 1}`}
                          aria-label={`Убрать персонажа ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateRow(index, "name", e.target.value)}
                      className="ui-control text-sm"
                      placeholder="Имя персонажа"
                    />
                    <div className="space-y-1">
                      <label className="text-[11px] text-gray-500">Сервер</label>
                      <input
                        type="text"
                        value={row.realm ?? ""}
                        onChange={(e) => updateRow(index, "realm", e.target.value)}
                        className="ui-control text-sm"
                        placeholder="Например, Twisting Nether"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={row.class}
                        onChange={(e) => updateRow(index, "class", e.target.value as WowClass | "")}
                        className="ui-control text-sm"
                      >
                        {CLASS_OPTIONS.map((cls) => (
                          <option key={cls || "empty"} value={cls}>{cls || "—"}</option>
                        ))}
                      </select>
                      <select
                        value={row.lootPriority ?? ""}
                        onChange={(e) => updateRow(index, "lootPriority", e.target.value ? Number(e.target.value) as TierPriority : null)}
                        className="ui-control text-sm"
                      >
                        <option value="">Без приоритета</option>
                        {TIER_PRIORITIES.map((priority) => (
                          <option key={priority} value={priority}>P{priority}</option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={row.notes}
                      onChange={(e) => updateRow(index, "notes", e.target.value)}
                      className="ui-control"
                      placeholder="Заметки"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-300">Имя персонажа</label>
                  <input
                    autoFocus
                    type="text"
                    value={rows[0]?.name ?? ""}
                    onChange={(e) => updateRow(0, "name", e.target.value)}
                    className="ui-control text-sm"
                    placeholder="Имя персонажа"
                  />
                </div>
                {!initialPlayer ? (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-gray-300">Сервер</label>
                    <input
                      type="text"
                      value={server}
                      onChange={(e) => {
                        const v = e.target.value;
                        setServer(v);
                        updateRow(0, "realm", v);
                      }}
                      className="ui-control text-sm"
                      placeholder="Например, Twisting Nether"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-gray-300">Сервер</label>
                    <input
                      type="text"
                      value={rows[0]?.realm ?? ""}
                      onChange={(e) => updateRow(0, "realm", e.target.value)}
                      className="ui-control text-sm"
                      placeholder="Например, Twisting Nether"
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-gray-300">Класс</label>
                    <select
                      value={rows[0]?.class ?? EMPTY_CLASS}
                      onChange={(e) => updateRow(0, "class", e.target.value as WowClass | "")}
                      className="ui-control text-sm"
                    >
                      {CLASS_OPTIONS.map((cls) => (
                        <option key={cls || "empty"} value={cls}>{cls || "—"}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-gray-300">Приоритет лута</label>
                    <select
                      value={rows[0]?.lootPriority ?? ""}
                      onChange={(e) => updateRow(0, "lootPriority", e.target.value ? Number(e.target.value) as TierPriority : null)}
                      className="ui-control text-sm"
                    >
                      <option value="">Без приоритета</option>
                      {TIER_PRIORITIES.map((priority) => (
                        <option key={priority} value={priority}>P{priority}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-gray-300">Заметки</label>
                  <textarea
                    rows={2}
                    value={rows[0]?.notes ?? ""}
                    onChange={(e) => updateRow(0, "notes", e.target.value)}
                    className="w-full resize-none rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-sm text-gray-100 outline-none focus:ring-1 focus:ring-accent"
                    placeholder="Необязательно"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex justify-end gap-2 px-4 py-3 border-t border-neutral-700 shrink-0">
            <button type="button" onClick={onClose} className="h-9 rounded-md bg-neutral-800 px-3 text-xs font-medium text-gray-200 hover:bg-neutral-700">Отмена</button>
            <button type="submit" className="h-9 rounded-md bg-accent px-3 text-xs font-semibold text-white hover:bg-blue-500">Сохранить</button>
          </div>
        </form>
      </div>
    </div>
  );
}
