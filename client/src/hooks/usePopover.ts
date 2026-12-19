import { useEffect, type RefObject } from "react";

/** Close on Escape (focus back on the button) or a click outside, keep the panel in the window, and focus its first control. */
export function usePopover(
  open: boolean,
  setOpen: (open: boolean) => void,
  rootRef: RefObject<HTMLElement | null>,
  buttonRef: RefObject<HTMLButtonElement | null>,
  panelRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onEscape, true);
    // The panel opens under the chip. Near the window's right edge, move it left so it stays in view.
    const panel = panelRef.current;
    if (panel) {
      const margin = 12;
      const rect = panel.getBoundingClientRect();
      const over = rect.right - (window.innerWidth - margin);
      if (over > 0) panel.style.left = `${-Math.min(over, Math.max(0, rect.left - margin))}px`;
    }
    panelRef.current?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [open, setOpen, rootRef, buttonRef, panelRef]);
}
