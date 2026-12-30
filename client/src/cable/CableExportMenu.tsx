import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

export type CableExportId =
  | "csv"
  | "json"
  | "mermaid"
  | "svg"
  | "png"
  | "png-transparent"
  | "jpg"
  | "pdf"
  | "print"
  | "labels"
  | "markdown"
  | "archive"
  | "html";

const ITEMS: { id: CableExportId; label: string; picture?: boolean; pictureOnly?: boolean; optIn?: boolean }[] = [
  { id: "csv", label: "CSV" },
  { id: "json", label: "JSON" },
  { id: "mermaid", label: "Mermaid" },
  { id: "svg", label: "SVG", picture: true },
  { id: "png", label: "PNG", picture: true },
  { id: "png-transparent", label: "PNG (transparent)", picture: true, pictureOnly: true },
  { id: "jpg", label: "JPG", picture: true, pictureOnly: true },
  { id: "pdf", label: "PDF" },
  { id: "print", label: "Print" },
  { id: "labels", label: "Labels" },
  // Only a menu that lists it shows it. The change runbook editor does.
  { id: "markdown", label: "Markdown (MOP)", optIn: true },
  // Site packages list it.
  { id: "archive", label: ".zip or .tar.gz", optIn: true },
  { id: "html", label: "Share (HTML)" },
];

/** Items the arrow keys can reach. A `disabled` button cannot take focus, so it is skipped. */
const FOCUSABLE_ITEM = '[role="menuitem"]:not(:disabled)';

/** Picture exports for the open cable view, in the same menu shape as the diagram editor. */
export function CableExportMenu({
  disabled,
  pictureDisabled,
  pictureTitle,
  schedule,
  items,
  onSelect,
}: {
  disabled?: boolean;
  pictureDisabled?: boolean;
  pictureTitle?: string;
  /** The schedule has no JPG or transparent PNG. Those belong to the picture views. */
  schedule?: boolean;
  /** Only these exports, in menu order. Omit for every cable map export. */
  items?: readonly CableExportId[];
  onSelect: (id: CableExportId) => void;
}) {
  const shown = items ? ITEMS.filter((item) => items.includes(item.id)) : ITEMS.filter((item) => !item.optIn);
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
    menuRef.current?.querySelector<HTMLElement>(FOCUSABLE_ITEM)?.focus();
    return () => window.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_ITEM) ?? [])];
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
          {shown.map((item) => {
            const blocked = (item.picture && pictureDisabled) || (item.pictureOnly && schedule);
            const title = item.pictureOnly && schedule
              ? "JPG and a transparent PNG export a picture view."
              : blocked
                ? pictureTitle
                : undefined;
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                className="editor-more-item"
                disabled={blocked}
                title={title}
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
