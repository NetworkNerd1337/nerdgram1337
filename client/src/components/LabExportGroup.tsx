import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import type { ExportFormat } from "../lib/exportDiagram";

export type LabExporter = {
  id: string;
  name: string;
  description: string;
};

const IMAGE_ITEMS: { id: ExportFormat | "png-transparent"; label: string }[] = [
  { id: "svg", label: "SVG" },
  { id: "png", label: "PNG" },
  { id: "png-transparent", label: "PNG (transparent)" },
  { id: "jpg", label: "JPG" },
  { id: "pdf", label: "PDF" },
  { id: "html", label: "HTML" },
];

const LAB_NOTE = "Available for diagrams built from network data.";

/** Compact Export menu. Image formats stay available. Lab files need network data. */
export function ExportFormatMenu({
  exporters,
  enabled,
  onImage,
  onLab,
  onOpenGenerate,
  onMermaidLabels,
  lensName = null,
  useLens = false,
  onUseLens,
}: {
  exporters: readonly LabExporter[];
  enabled: boolean;
  onImage: (format: ExportFormat, transparent?: boolean) => void;
  onLab: (id: string) => void;
  onOpenGenerate?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Downloads the Mermaid text with its labels written in. Shown only while a label setting is on. */
  onMermaidLabels?: () => void;
  /** The lens or view the preview shows. Use current lens is offered only while one is set. */
  lensName?: string | null;
  /** Image and document exports draw that lens: its labels, with the rest dimmed. Off by default. */
  useLens?: boolean;
  onUseLens?: (on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const showLabs = exporters.length > 0;
  const labsLocked = showLabs && !enabled;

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
    if (current.getAttribute("aria-disabled") === "true") return;
    current.click();
  };

  const chooseImage = (id: (typeof IMAGE_ITEMS)[number]["id"]) => {
    close(false);
    if (id === "png-transparent") onImage("png", true);
    else onImage(id);
  };

  return (
    <div className="export-menu editor-more" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn-ghost${open ? " is-active" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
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
          className="editor-more-menu export-popover"
          role="menu"
          aria-label="Export"
          onKeyDown={onMenuKey}
        >
          <p className="export-menu-heading" role="presentation">
            Image and document
          </p>
          {lensName && onUseLens ? (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={useLens}
              className="editor-more-item export-lens-item"
              data-testid="export-use-lens"
              title="SVG, PNG, JPG, PDF, and HTML draw the view the preview shows, with its labels and the rest dimmed"
              onClick={() => onUseLens(!useLens)}
            >
              <span className="export-lens-check" aria-hidden="true">
                {useLens ? "✓" : ""}
              </span>
              <span>
                Use current lens
                <span className="export-lens-name">{lensName}</span>
              </span>
            </button>
          ) : null}
          {IMAGE_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="editor-more-item"
              onClick={() => chooseImage(item.id)}
            >
              {item.label}
            </button>
          ))}
          {onMermaidLabels ? (
            <button
              type="button"
              role="menuitem"
              className="editor-more-item"
              data-testid="export-mermaid-labels"
              title="The Mermaid text with its IP, cable, and circuit labels written in, for a viewer outside NerdGram"
              onClick={() => {
                close(false);
                onMermaidLabels();
              }}
            >
              Mermaid with labels (.mmd)
            </button>
          ) : null}
          {showLabs ? (
            <>
              <p className="export-menu-heading" role="presentation">
                Lab and automation
              </p>
              {labsLocked ? (
                <p className="export-menu-note">
                  {LAB_NOTE}{" "}
                  <Link className="docs-link" to="/generate" onClick={onOpenGenerate}>
                    Generate from data
                  </Link>
                </p>
              ) : null}
              {exporters.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  className="editor-more-item"
                  aria-disabled={labsLocked || undefined}
                  title={item.description}
                  onClick={() => {
                    if (labsLocked) return;
                    close(false);
                    onLab(item.id);
                  }}
                >
                  {item.name}
                </button>
              ))}
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
