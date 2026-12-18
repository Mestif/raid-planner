import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { Player } from "../store/useRaidStore";
import { useModalEscape } from "../hooks/useModalEscape";

interface NotesModalProps {
  open: boolean;
  player: Player | null;
  onClose: () => void;
  onSave: (id: string, notes: string) => void;
  /** When true, only show notes (read-only), no edit/save */
  readOnly?: boolean;
}

export function NotesModal({ open, player, onClose, onSave, readOnly = false }: NotesModalProps) {
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open || !player) return;
    setNotes(player.notes ?? "");
  }, [open, player]);

  useModalEscape(open, onClose);
  if (!open || !player) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (readOnly) return;
    onSave(player.id, notes);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-lg bg-neutral-900 border border-neutral-700 shadow-soft-lg">
        <div className="flex items-center justify-between border-b border-neutral-700 px-4 py-3">
          <h2 className="text-sm font-semibold text-white">
            {readOnly ? "Заметки" : "Заметки персонажа"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="ui-modal-close"
            aria-label="Закрыть"
          >
            <X size={17} />
          </button>
        </div>

        {readOnly ? (
          <div className="px-4 py-4 space-y-3">
            <div className="text-xs text-gray-300">
              Персонаж: <span className="font-semibold text-white">{player.name}</span>
            </div>
            <div className="rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-2.5 text-sm text-gray-200 whitespace-pre-wrap min-h-[120px]">
              {player.notes?.trim() || "—"}
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-neutral-700 px-3 py-1.5 text-xs font-medium text-gray-200 hover:bg-neutral-600"
              >
                Закрыть
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 px-4 py-4">
            <div className="text-xs text-gray-300">
              Персонаж: <span className="font-semibold text-white">{player.name}</span>
            </div>
            <textarea
              rows={6}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full resize-none rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-sm text-gray-100 outline-none focus:ring-1 focus:ring-accent"
              placeholder="Состав, лут, замены и другие заметки"
            />

            <div className="flex justify-end gap-2 pt-1.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md bg-neutral-800 px-3 py-1.5 text-xs font-medium text-gray-200 hover:bg-neutral-700"
              >
                Отмена
              </button>
              <button
                type="submit"
                className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Сохранить заметки
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
