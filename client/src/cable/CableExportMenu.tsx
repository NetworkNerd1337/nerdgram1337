import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

export type CableExportId = "csv" | "json" | "mermaid" | "svg" | "png" | "pdf" | "print" | "labels";

const ITEMS: { id: CableExportId; label: string }[] = [
  { id: "csv", label: "CSV" },
  { id: "json", label: "JSON" },
  { id: "mermaid", label: "Mermaid" },
  { id: "svg", label: "SVG" },
  { id: "png", label: "PNG" },
  { id: "pdf", label: "PDF" },
  { id: "print", label: "Print" },
  { id: "labels", label: "Labels" },
];

/** Picture exports for the open cable view, in the same menu shape as the diagram editor. */
export function CableExportMenu({
  disabled,
  pictureDisabled,
  pictureTitle,
  onSelect,
}: {
  disabled?: boolean;
  pictureDisabled?: boolean;
  pictureTitle?: string;
  onSelect: (id: CableExportId) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onPointer);
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const next =
        event.key === "ArrowDown" ? (index + 1 + items.length) % items.length : (index - 1 + items.length) % items.length;
      items[index < 0 ? 0 : next]?.focus();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    const current = document.activeElement;
    if (!(current instanceof HTMLElement) || !menuRef.current?.contains(current)) return;
    event.preventDefault();
    if (current.hasAttribute("disabled")) return;
    current.click();
  };

  return (
    <div className="editor-more" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn-ghost${open ? " is-active" : ""}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={menuId}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          setOpen(true);
        }}
      >
        Export
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          className="editor-more-menu"
          role="menu"
          aria-label="Export"
          onKeyDown={onMenuKey}
        >
          {ITEMS.map((item) => {
            const picture = item.id === "svg" || item.id === "png";
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="editor-more-item"
                disabled={picture && pictureDisabled}
                title={picture && pictureDisabled ? pictureTitle : undefined}
                onClick={() => {
                  close(false);
                  onSelect(item.id);
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
