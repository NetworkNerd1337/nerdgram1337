import { useCallback, useEffect, useRef } from "react";

const open: object[] = [];

/**
 * Escape closes a dialog even when focus is still on the control that opened it.
 * With one dialog over another, only the top one closes. The result says whether this dialog is on top.
 */
export function useCloseOnEscape(onClose: () => void): () => boolean {
  const token = useRef<object | null>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const isTop = useCallback(() => open[open.length - 1] === token.current, []);
  useEffect(() => {
    const mine = {};
    token.current = mine;
    open.push(mine);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !isTop()) return;
      event.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      open.splice(open.indexOf(mine), 1);
    };
  }, [isTop]);
  return isTop;
}
