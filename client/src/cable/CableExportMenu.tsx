import { useEffect, useId, useRef, useState } from "react";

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
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        Export
      </button>
      {open ? (
        <div id={menuId} className="editor-more-menu" role="menu" aria-label="Export">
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
                  setOpen(false);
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
