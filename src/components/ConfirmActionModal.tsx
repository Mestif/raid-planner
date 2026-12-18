import { TriangleAlert, X } from "lucide-react";
import { useModalEscape } from "../hooks/useModalEscape";

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose
}: ConfirmActionModalProps) {
  useModalEscape(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-3 border-b border-neutral-800 px-4 py-4">
          <span className="mt-0.5 rounded-md bg-red-500/10 p-2 text-red-300">
            <TriangleAlert size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-action-title" className="text-sm font-semibold text-gray-100">
              {title}
            </h2>
            <p className="mt-1 text-xs leading-5 text-gray-400">{description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-modal-close"
          >
            <X size={16} />
            <span className="sr-only">Закрыть</span>
          </button>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-neutral-700 px-3 py-2 text-xs text-gray-300 hover:bg-neutral-800"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-md border border-red-500/60 bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-500"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
