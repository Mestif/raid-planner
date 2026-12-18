import { useState, useMemo } from "react";
import { X } from "lucide-react";
import type { WowClass, TierToken } from "../utils/classColors";
import { useModalEscape } from "../hooks/useModalEscape";

const DEFAULT_CLASS: WowClass | "" = "";

export interface ParsedCharacter {
  name: string;
  realm: string;
}

export interface ParsedBlock {
  nickname: string;
  characters: ParsedCharacter[];
}

/**
 * Парсит текст: первая строка — ник, далее строки "Имя Сервер" (последнее слово — сервер, остальное — имя).
 * Блоки разделяются пустой строкой. Класс подтягивается из API при обновлении из Армори.
 */
export function parseImportText(text: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const rawBlocks = text
    .split(/\n\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of rawBlocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const nickname = lines[0];
    const characters: ParsedCharacter[] = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const tokens = line.split(/\s+/).filter(Boolean);
      if (tokens.length === 0) continue;
      const name = tokens.length === 1 ? tokens[0] : tokens.slice(0, -1).join(" ");
      const realm = tokens.length === 1 ? "" : tokens[tokens.length - 1];
      if (name) characters.push({ name, realm });
    }

    if (nickname) {
      blocks.push({ nickname, characters });
    }
  }

  return blocks;
}

const DEFAULT_TIER: TierToken = null;

interface ImportPlayersModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (blocks: ParsedBlock[]) => void;
}

export function ImportPlayersModal({ open, onClose, onImport }: ImportPlayersModalProps) {
  const [text, setText] = useState("");

  const parsed = useMemo(() => parseImportText(text), [text]);
  const totalChars = parsed.reduce((acc, b) => acc + b.characters.length, 0);
  const canImport = parsed.length > 0 && totalChars > 0;

  const handleImport = () => {
    if (!canImport) return;
    onImport(parsed);
    setText("");
    onClose();
  };

  const handleClose = () => {
    setText("");
    onClose();
  };

  useModalEscape(open, onClose);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg flex flex-col rounded-lg bg-neutral-800 border border-neutral-600 shadow-xl max-h-[85vh]">
        <div className="flex items-center justify-between border-b border-neutral-600 px-4 py-3 shrink-0">
          <h2 className="text-sm font-semibold text-white uppercase tracking-wide">
            Импорт персонажей
          </h2>
          <button
            type="button"
            onClick={handleClose}
            className="ui-modal-close"
            aria-label="Закрыть"
          >
            <X size={17} />
          </button>
        </div>

        <div className="px-4 py-3 space-y-2 flex-1 min-h-0 flex flex-col">
          <p className="text-xs text-gray-400">
            Первая строка — <strong>ник игрока</strong>. Далее строки: <strong>Имя Сервер</strong> (через пробел; последнее слово — сервер).
            Класс подтянется из API при «Обновить из Армори». Несколько игроков — разделяйте блоки пустой строкой.
          </p>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Ник игрока\nПерсонаж1 Сервер\nПерсонаж2 Сервер"}
            className="w-full flex-1 min-h-[200px] rounded-md border border-neutral-600 bg-neutral-900 px-3 py-2 text-sm text-gray-100 placeholder:text-gray-500 outline-none focus:ring-1 focus:ring-accent resize-y"
            spellCheck={false}
          />
          {parsed.length > 0 && (
            <p className="text-[11px] text-gray-500">
              Найдено: {parsed.length} игрок(ов), {totalChars} персонаж(ей).
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-neutral-600 px-4 py-3 shrink-0">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md bg-neutral-700 px-3 py-1.5 text-xs font-medium text-gray-200 hover:bg-neutral-600"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={handleImport}
            disabled={!canImport}
            className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Импорт
          </button>
        </div>
      </div>
    </div>
  );
}

export const DEFAULT_IMPORT_CLASS = DEFAULT_CLASS;
export const DEFAULT_IMPORT_TIER = DEFAULT_TIER;
