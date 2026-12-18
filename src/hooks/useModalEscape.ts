import { useEffect, useRef } from "react";

/**
 * Стек открытых окон: Escape закрывает только верхнее, даже если окна вложены
 * (например, подтверждение поверх карточки персонажа).
 */
const openModalStack: symbol[] = [];

export function useModalEscape(open: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = Symbol("modal");
    openModalStack.push(id);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      if (openModalStack[openModalStack.length - 1] !== id) return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const index = openModalStack.lastIndexOf(id);
      if (index >= 0) openModalStack.splice(index, 1);
    };
  }, [open]);
}
