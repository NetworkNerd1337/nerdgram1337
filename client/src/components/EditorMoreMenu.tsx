import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";

export type EditorMoreItem = {
  id: string;
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  href?: string;
  external?: boolean;
  onSelect?: () => void;
};

/** Secondary editor actions. The command palette still lists each one. */
export function EditorMoreMenu({ items }: { items: readonly EditorMoreItem[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="editor-more" ref={rootRef}>
      <button
        type="button"
        className={`btn btn-ghost${open ? " is-active" : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        onClick={() => setOpen((current) => !current)}
      >
        More
      </button>
      {open ? (
        <div id={menuId} className="editor-more-menu" role="menu" aria-label="More editor actions">
          {items.map((item) =>
            item.href ? (
              <Link
                key={item.id}
                role="menuitem"
                className="editor-more-item"
                to={item.href}
                target={item.external ? "_blank" : undefined}
                rel={item.external ? "noopener" : undefined}
                onClick={() => setOpen(false)}
              >
                {item.label}
              </Link>
            ) : (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className={`editor-more-item${item.pressed ? " is-active" : ""}`}
                aria-pressed={item.pressed || undefined}
                disabled={item.disabled}
                onClick={(event) => {
                  setOpen(false);
                  const menuButton = event.currentTarget.closest(".editor-more")?.querySelector("button");
                  if (menuButton instanceof HTMLElement) menuButton.focus();
                  item.onSelect?.();
                }}
              >
                {item.label}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
