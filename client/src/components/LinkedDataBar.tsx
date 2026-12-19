import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import { displayName } from "../lib/paths";

/** One check under a linked kind: a missing file, IDs no linked document defines, or a circuit term. */
export type LinkedCheck = { key: string; text: ReactNode; action?: ReactNode };

/** What the panel shows for one kind of linked document: IP plans, cable maps, or circuit inventories. */
export type LinkedGroup = {
  /** Stable id for test hooks, such as `ip`, `cable`, or `circuit`. */
  id: string;
  /** Singular and plural names: "Cable map", "Cable maps". */
  one: string;
  many: string;
  /** Short name, such as "IP plan", "Cable map", or "Circuits". */
  chip: string;
  docs: { path: string; name: string; missing: boolean }[];
  href: (path: string) => string;
  /** Unlink a document. The editor confirms. Leave out to hide Unlink. */
  onUnlink?: (path: string) => void;
  /** False while a linked document is still loading. */
  unlinkReady: boolean;
  unlinkTitle: string;
  /** The labels toggle for this kind. Null hides it. */
  labels: { on: boolean; name: string; short: string; title: string; onToggle: () => void } | null;
  onAdd?: () => void;
  addLabel: string;
  /** Checks other than a missing file, which shows on its document's row. */
  checks: LinkedCheck[];
  checksLabel: string;
  /** One short line on what the diagram tags from this kind, such as "2 cables, all found in the map". */
  summary?: string;
};

/** Occasional cleanup, at the bottom of the panel. */
export type LinkedMaintenance = {
  /** Remove tags of one kind, or every tag. Empty hides the menu. */
  removeItems: MenuItem[];
  /** Write the labels into the file text. Left out when no label kind is on. */
  onWriteLabels?: () => void;
  /** False while linked documents are still loading. */
  writeLabelsReady?: boolean;
};

/** Checks that need a look for one kind: its checks and its missing files. */
function problemCount(group: LinkedGroup): number {
  return group.checks.length + group.docs.filter((doc) => doc.missing).length;
}

/**
 * One button for every linked IP plan, cable map, and circuit inventory. It
 * shows how many documents are linked, with a check mark when every check
 * passes or a warning count when one fails. It opens a panel with a section
 * per linked kind (its documents, labels switch, and checks), a menu to link
 * another document, and the occasional cleanup actions at the bottom.
 */
export function LinkedDataButton({
  groups,
  readOnly,
  maintenance,
}: {
  groups: LinkedGroup[];
  readOnly: boolean;
  maintenance?: LinkedMaintenance;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  usePopover(open, setOpen, rootRef, buttonRef, panelRef);

  const shown = groups.filter((group) => group.docs.length > 0);
  const addable = groups.filter((group) => group.onAdd);
  const removeItems = maintenance?.removeItems ?? [];
  const writeLabels = maintenance?.onWriteLabels;
  if (shown.length === 0 && addable.length === 0 && removeItems.length === 0 && !writeLabels) return null;

  const count = shown.reduce((sum, group) => sum + group.docs.length, 0);
  const problems = shown.reduce((sum, group) => sum + problemCount(group), 0);
  const accessible =
    count === 0
      ? "Link data"
      : `${count} linked ${count === 1 ? "document" : "documents"}${
          problems > 0 ? `, ${problems} ${problems === 1 ? "check needs" : "checks need"} a look` : ", every check passes"
        }`;
  const closeThen = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <span className="linked-chip-wrap linked-data" ref={rootRef} data-testid="linked-data">
      <button
        ref={buttonRef}
        type="button"
        className={`linked-chip linked-data-button${open ? " is-open" : ""}${problems > 0 ? " has-checks" : ""}${count === 0 ? " linked-add" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={accessible}
        title={shown.flatMap((group) => group.docs.map((doc) => doc.path)).join("\n") || "Link an IP plan, cable map, or circuit inventory"}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="linked-chip-text">{count === 0 ? "Link data" : `${count} linked`}</span>
        {count > 0 ? (
          problems > 0 ? (
            <span className="linked-chip-badge" aria-hidden="true">
              ⚠ {problems}
            </span>
          ) : (
            <span className="linked-chip-ok" aria-hidden="true">
              ✓
            </span>
          )
        ) : null}
        <span className="linked-chip-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div ref={panelRef} id={panelId} className="editor-more-menu linked-panel linked-data-panel" role="dialog" aria-label="Linked data">
          <div className="linked-panel-head">
            <p className="linked-panel-title">{count === 0 ? "Link data to this diagram" : "Linked to this diagram"}</p>
            {addable.length > 0 ? (
              <MenuButton
                label="Link a document"
                title="Link an IP plan, cable map, or circuit inventory and tag from it"
                className="btn btn-ghost linked-link-menu"
                testId="linked-add-from"
                menuLabel="Link a document"
                disabled={readOnly}
                items={addable.map((group) => ({ key: group.id, label: group.addLabel, onSelect: () => closeThen(() => group.onAdd?.()) }))}
              />
            ) : null}
          </div>
          {shown.map((group) => (
            <LinkedSection key={group.id} group={group} readOnly={readOnly} closeThen={closeThen} />
          ))}
          {removeItems.length > 0 || writeLabels ? (
            <div className="linked-maintenance" role="group" aria-label="Maintenance">
              <span className="linked-maintenance-title">Maintenance</span>
              {removeItems.length > 0 ? (
                <MenuButton
                  label="Remove tags"
                  title="Remove tags of one kind, or every tag, from this diagram"
                  className="btn btn-ghost layer-remove"
                  testId="layer-remove-tags"
                  menuLabel="Remove tags"
                  disabled={readOnly}
                  items={removeItems.map((item) => ({ ...item, onSelect: () => closeThen(item.onSelect) }))}
                />
              ) : null}
              {writeLabels ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={readOnly || maintenance?.writeLabelsReady === false}
                  title={
                    maintenance?.writeLabelsReady === false
                      ? "Linked documents are still loading"
                      : "Save the labels into this diagram's text, so they show in any Mermaid viewer"
                  }
                  onClick={() => closeThen(writeLabels)}
                >
                  Write labels into file
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </span>
  );
}

/** One linked kind in the panel: its documents with Open and Unlink, its labels switch, its checks, and a summary. */
function LinkedSection({ group, readOnly, closeThen }: { group: LinkedGroup; readOnly: boolean; closeThen: (action: () => void) => void }) {
  const count = group.docs.length;
  return (
    <section className="linked-section" data-testid={`${group.id}-link-section`} aria-label={count === 1 ? group.one : group.many}>
      <div className="linked-section-head">
        <span className={`lens-dot lens-dot-${group.id}`} aria-hidden="true" />
        <span className="linked-section-title">{count === 1 ? group.one : `${group.many} · ${count}`}</span>
        {group.labels ? (
          <button
            type="button"
            className={`btn btn-ghost linked-toggle${group.labels.on ? " is-active" : ""}`}
            aria-pressed={group.labels.on}
            aria-label={group.labels.name}
            title={group.labels.title}
            disabled={readOnly}
            onClick={group.labels.onToggle}
          >
            {group.labels.short} labels
          </button>
        ) : null}
      </div>
      <ul className="linked-panel-docs">
        {group.docs.map((doc) => {
          const label = doc.name || displayName(doc.path);
          return (
            <li key={doc.path}>
              <span className="linked-panel-doc">
                {doc.missing ? (
                  <span className="linked-panel-name">{label}</span>
                ) : (
                  <Link className="docs-link linked-panel-name" to={group.href(doc.path)} aria-label={`Open ${label}`}>
                    {label}
                  </Link>
                )}
                <span className="linked-panel-path">{doc.missing ? `${doc.path} · not in this library` : doc.path}</span>
              </span>
              {group.onUnlink ? (
                doc.missing ? (
                  <button type="button" className="btn btn-ghost" disabled={readOnly} onClick={() => closeThen(() => group.onUnlink?.(doc.path))}>
                    Remove link
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label={`Unlink ${label}`}
                    title={group.unlinkReady ? group.unlinkTitle : "Loading the linked documents…"}
                    disabled={readOnly || !group.unlinkReady}
                    onClick={() => closeThen(() => group.onUnlink?.(doc.path))}
                  >
                    Unlink
                  </button>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
      {group.checks.length > 0 ? (
        <ul className="layer-plan-checks" aria-label={group.checksLabel}>
          {group.checks.map((check) => (
            <li key={check.key}>
              <span>{check.text}</span>
              {check.action ?? null}
            </li>
          ))}
        </ul>
      ) : null}
      {group.summary ? <p className="linked-section-summary">{group.summary}</p> : null}
    </section>
  );
}

/** Close on Escape (focus back on the button) or a click outside, keep the panel in the window, and focus its first control. */
function usePopover(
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

/** One menu item of a `MenuButton`. */
export type MenuItem = { key: string; label: string; onSelect: () => void; separatorBefore?: boolean };

/** A button that opens a small menu, with the same close, focus, and window-edge rules as a linked chip's panel. */
export function MenuButton({
  label,
  title,
  className,
  testId,
  menuLabel,
  items,
  disabled = false,
}: {
  label: string;
  title?: string;
  className: string;
  testId: string;
  menuLabel: string;
  items: MenuItem[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  usePopover(open, setOpen, rootRef, buttonRef, panelRef);
  return (
    <span className="linked-chip-wrap" ref={rootRef} data-testid={testId}>
      <button
        ref={buttonRef}
        type="button"
        className={`${className}${open ? " is-open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        title={title}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="linked-chip-text">{label}</span>
        <span className="linked-chip-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div ref={panelRef} id={menuId} className="editor-more-menu linked-panel linked-menu" role="menu" aria-label={menuLabel}>
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={`editor-more-item${item.separatorBefore ? " has-separator" : ""}`}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </span>
  );
}
