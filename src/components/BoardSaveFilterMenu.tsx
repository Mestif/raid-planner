import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Eraser, LockKeyhole, X } from "lucide-react";
import type { BoardSaveFilter } from "../store/useRaidStore";
import { boardSaveFilterKey } from "../utils/boardSaves";

interface BoardSaveFilterMenuProps {
  options: BoardSaveFilter[];
  selected: BoardSaveFilter[];
  savedPlayers: number;
  seasonLabel?: string;
  canEdit: boolean;
  onChange: (filters: BoardSaveFilter[]) => void;
}

function savedPlayersLabel(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  const noun = mod10 === 1 && mod100 !== 11
    ? "персонаж"
    : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
      ? "персонажа"
      : "персонажей";
  return `${count} ${noun} с сейвом`;
}

function difficultyClass(difficulty: string): string {
  switch (difficulty.toLowerCase()) {
    case "mythic": return "border-fuchsia-500/40 bg-fuchsia-500/10 text-fuchsia-200";
    case "heroic": return "border-amber-500/40 bg-amber-500/10 text-amber-200";
    case "normal": return "border-sky-500/40 bg-sky-500/10 text-sky-200";
    default: return "border-neutral-600 bg-neutral-800 text-gray-300";
  }
}

export function BoardSaveFilterMenu({
  options,
  selected,
  savedPlayers,
  seasonLabel,
  canEdit,
  onChange
}: BoardSaveFilterMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selectedKeys = useMemo(() => new Set(selected.map(boardSaveFilterKey)), [selected]);
  const grouped = useMemo(() => {
    const groups = new Map<string, BoardSaveFilter[]>();
    for (const option of options) {
      const list = groups.get(option.instance) ?? [];
      list.push(option);
      groups.set(option.instance, list);
    }
    return [...groups.entries()];
  }, [options]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const toggle = (option: BoardSaveFilter) => {
    if (!canEdit) return;
    const key = boardSaveFilterKey(option);
    onChange(selectedKeys.has(key)
      ? selected.filter((filter) => boardSaveFilterKey(filter) !== key)
      : [...selected, option]);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] transition-colors ${
          selected.length === 0
            ? "border-neutral-700 bg-neutral-900 text-gray-400 hover:border-neutral-600 hover:text-gray-200"
            : savedPlayers > 0
              ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
        }`}
        title={selected.length === 0 ? "Выбрать учитываемые рейдовые сейвы" : `${selected.length} выбранных сейвов`}
      >
        <LockKeyhole size={12} />
        <span>{selected.length === 0 ? "Сейв: не выбран" : savedPlayersLabel(savedPlayers)}</span>
        <ChevronDown size={11} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-[340px] max-w-[calc(100vw-2rem)] border border-neutral-700 bg-neutral-950 shadow-2xl" role="menu">
          <div className="flex h-10 items-center justify-between border-b border-neutral-800 px-3">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-gray-100">Сейвы доски</div>
              <div className="text-[9px] text-gray-500">{seasonLabel ? `${seasonLabel} · ` : ""}выбрано: {selected.length}</div>
            </div>
            <div className="flex items-center gap-1">
              {canEdit && selected.length > 0 && (
                <button type="button" onClick={() => onChange([])} className="p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-red-300" title="Снять выбор" aria-label="Снять выбор">
                  <Eraser size={13} />
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="p-1.5 text-gray-500 hover:bg-neutral-800 hover:text-gray-200" title="Закрыть" aria-label="Закрыть">
                <X size={13} />
              </button>
            </div>
          </div>

          <div className="max-h-[340px] overflow-y-auto p-1.5 scrollbar-thin">
            {grouped.length === 0 ? (
              <div className="px-2 py-5 text-center text-[11px] text-gray-500">Нет данных о рейдовых сейвах</div>
            ) : grouped.map(([instance, difficulties]) => (
              <div key={instance} className="border-b border-neutral-900 py-1.5 last:border-0">
                <div className="truncate px-2 pb-1 text-[10px] font-medium text-gray-300" title={instance}>{instance}</div>
                <div className="flex flex-col gap-0.5">
                  {difficulties.map((option) => {
                    const key = boardSaveFilterKey(option);
                    const checked = selectedKeys.has(key);
                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => toggle(option)}
                        className="flex h-8 w-full items-center gap-2 px-2 text-left hover:bg-neutral-900 disabled:cursor-default"
                        role="menuitemcheckbox"
                        aria-checked={checked}
                      >
                        <span className={`flex size-4 shrink-0 items-center justify-center border ${checked ? "border-amber-500 bg-amber-500 text-black" : "border-neutral-600 bg-neutral-900"}`}>
                          {checked && <Check size={11} strokeWidth={3} />}
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${difficultyClass(option.difficulty)}`}>{option.difficulty}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
