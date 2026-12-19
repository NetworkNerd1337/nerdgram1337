import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "react-router-dom";
import { displayName } from "../lib/paths";

/** One check under a linked kind: a missing file, IDs no linked document defines, or a circuit term. */
export type LinkedCheck = { key: string; text: ReactNode; action?: ReactNode };

/** What the bar shows for one kind of linked document: IP plans, cable maps, or circuit inventories. */
export type LinkedGroup = {
  /** Stable id for test hooks and the popover, such as `ip`, `cable`, or `circuit`. */
  id: string;
  /** Singular and plural names: "Cable map", "Cable maps". */
  one: string;
  many: string;
  /** Short chip name, such as "IP plan", "Cable map", or "Circuits". */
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
  /** Remove this kind's tags from the diagram, such as "Remove cable tags (3)". Left out when there are none. */
  remove?: { label: string; onRemove: () => void };
  /** Checks other than a missing file, which shows on its document's row. */
  checks: LinkedCheck[];
  checksLabel: string;
};

/**
 * Linked IP plans, cable maps, and circuit inventories on one compact row.
 * Each kind with a link is a chip with a count and a check badge. The chip
 * opens a panel with the documents, Open and Unlink, the checks with their
 * actions, and Add from. The labels toggles stay one click away on the row.
 */
export function LinkedDataBar({ groups, readOnly }: { groups: LinkedGroup[]; readOnly: boolean }) {
  const shown = groups.filter((group) => group.docs.length > 0);
  const toggles = shown.flatMap((group) => (group.labels ? [{ id: group.id, ...group.labels }] : []));
  // Kinds with nothing linked yet keep their Add from action, in one small menu.
  const unlinked = groups.filter((group) => group.docs.length === 0 && group.onAdd);
  if (shown.length === 0 && unlinked.length === 0) return null;
  return (
    <div className="linked-bar" role="group" aria-label="Linked data">
      {shown.length > 0 ? <span className="linked-bar-title">Linked</span> : null}
      {shown.map((group) => (
        <LinkedChip key={group.id} group={group} readOnly={readOnly} />
      ))}
      {unlinked.length > 0 ? <AddFromMenu groups={unlinked} readOnly={readOnly} /> : null}
      {toggles.length > 0 ? (
        <span className="linked-bar-labels" role="group" aria-label="Labels on the diagram">
          <span className="linked-bar-title">Labels</span>
          {toggles.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`btn btn-ghost linked-toggle${item.on ? " is-active" : ""}`}
              aria-pressed={item.on}
              aria-label={item.name}
              title={item.title}
              disabled={readOnly}
              onClick={item.onToggle}
            >
              {item.short}
            </button>
          ))}
        </span>
      ) : null}
    </div>
  );
}

function LinkedChip({ group, readOnly }: { group: LinkedGroup; readOnly: boolean }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const count = group.docs.length;
  // A missing file shows on its own row, with Remove link, and counts toward the badge.
  const problems = group.checks.length + group.docs.filter((doc) => doc.missing).length;
  const name = count === 1 ? group.docs[0]!.name || displayName(group.docs[0]!.path) : null;
  const chipText = name ? `${group.chip}: ${name}` : `${group.many} · ${count}`;
  const accessible = `${name ? `${group.one} ${name}` : `${count} ${group.many.toLowerCase()}`}${
    problems > 0 ? `, ${problems} ${problems === 1 ? "check needs" : "checks need"} a look` : ""
  }`;

  usePopover(open, setOpen, rootRef, buttonRef, panelRef);

  const closeThen = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <span className="linked-chip-wrap" ref={rootRef} data-testid={`${group.id}-link-chip`}>
      <button
        ref={buttonRef}
        type="button"
        className={`linked-chip${open ? " is-open" : ""}${problems > 0 ? " has-checks" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={accessible}
        title={group.docs.map((doc) => doc.path).join("\n")}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="linked-chip-text">{chipText}</span>
        {problems > 0 ? (
          <span className="linked-chip-badge" aria-hidden="true">
            ⚠ {problems}
          </span>
        ) : null}
        <span className="linked-chip-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div ref={panelRef} id={panelId} className="editor-more-menu linked-panel" role="dialog" aria-label={`Linked ${group.many.toLowerCase()}`}>
          <p className="linked-panel-title">{count === 1 ? group.one : group.many}</p>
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
          {group.onAdd ? (
            <button type="button" className="editor-more-item" disabled={readOnly} onClick={() => closeThen(() => group.onAdd?.())}>
              {group.addLabel}
            </button>
          ) : null}
          {group.remove ? (
            <button type="button" className="editor-more-item" disabled={readOnly} onClick={() => closeThen(() => group.remove?.onRemove())}>
              {group.remove.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </span>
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

/** One button for the kinds with nothing linked: a menu of their Add from actions. */
function AddFromMenu({ groups, readOnly }: { groups: LinkedGroup[]; readOnly: boolean }) {
  return (
    <MenuButton
      label="Add from"
      title="Link an IP plan, cable map, or circuit inventory"
      className="linked-chip linked-add"
      testId="linked-add-from"
      menuLabel="Add from"
      disabled={readOnly}
      items={groups.map((group) => ({ key: group.id, label: group.addLabel, onSelect: () => group.onAdd?.() }))}
    />
  );
}
