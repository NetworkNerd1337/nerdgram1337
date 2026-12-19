import { useEffect, useId, useRef, useState } from "react";
import { choiceId, type LayerChoice } from "../../../server/src/diagramLayers.ts";
import { countText, filterViewGroups, isFineChoice, VIEW_SUBNET_PREVIEW, viewButtonText, type ViewGroup, type ViewOption } from "../lib/viewPicker";
import { usePopover } from "../hooks/usePopover";

/** The first row: back to the lens's own whole-diagram view. */
const LENS_KEY = "lens";

type Row = { key: string; option: ViewOption | null; label: string; name: string; detail: string };

/**
 * One View button for the finer layer views: a VLAN, a subnet, a VRF, or a
 * site. It opens a list with a search box. Typing filters every group, the
 * arrow keys move, Enter picks, and Escape closes. `onPick(null)` goes back
 * to the lens's own view.
 */
export function ViewPicker({
  groups,
  current,
  lensName,
  onPick,
}: {
  groups: readonly ViewGroup[];
  current: LayerChoice;
  lensName: string;
  onPick: (choice: LayerChoice | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [allSubnets, setAllSubnets] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  usePopover(open, setOpen, rootRef, buttonRef, panelRef);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const shown = filterViewGroups(groups, query);
  const typed = query.trim() !== "";
  const lensRow: Row = { key: LENS_KEY, option: null, label: "Lens view", name: lensName, detail: "" };
  const showLens = !typed || "lens view".includes(query.trim().toLowerCase());
  const sections = shown.map((group) => {
    const cut = group.id === "subnets" && !typed && !allSubnets && group.options.length > VIEW_SUBNET_PREVIEW;
    const options = cut ? group.options.slice(0, VIEW_SUBNET_PREVIEW) : group.options;
    return {
      group,
      more: cut ? group.options.length - VIEW_SUBNET_PREVIEW : 0,
      rows: options.map((option): Row => ({ key: option.key, option, label: option.label, name: option.name, detail: countText(option.count) })),
    };
  });
  const rows: Row[] = [...(showLens ? [lensRow] : []), ...sections.flatMap((section) => section.rows)];
  const activeIndex = rows.length === 0 ? -1 : Math.min(active, rows.length - 1);
  const currentKey = sections.flatMap((section) => section.rows).some((row) => row.key === viewKey(current)) ? viewKey(current) : LENS_KEY;
  const text = viewButtonText(current, groups);

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
    setAllSubnets(false);
  };
  const pick = (row: Row | undefined) => {
    if (!row) return;
    onPick(row.option ? row.option.choice : null);
    close();
    buttonRef.current?.focus();
  };
  const optionId = (key: string) => `${listId}-${key.replace(/[^A-Za-z0-9_-]/g, "_")}`;

  const renderRow = (row: Row) => {
    const index = rows.indexOf(row);
    const selected = row.key === currentKey;
    return (
      <li
        key={row.key}
        id={optionId(row.key)}
        role="option"
        aria-selected={index === activeIndex}
        className={`view-picker-option${index === activeIndex ? " is-active" : ""}${selected ? " is-current" : ""}`}
        onPointerMove={() => setActive(index)}
        onClick={() => pick(row)}
      >
        <span className="view-picker-check" aria-hidden="true">
          {selected ? "✓" : ""}
        </span>
        <span className="view-picker-label">{row.label}</span>
        {row.name ? <span className="view-picker-name">{row.name}</span> : null}
        {row.detail ? <span className="view-picker-count">{row.detail}</span> : null}
      </li>
    );
  };

  return (
    <span className="view-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn-ghost view-picker-button${currentKey === LENS_KEY ? "" : " is-active"}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`View: ${text}`}
        title="Show one VLAN, subnet, VRF, or site"
        data-testid="view-picker"
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="view-picker-prefix">View:</span> <span className="view-picker-value">{text}</span>
        <span aria-hidden="true"> ▾</span>
      </button>
      {open ? (
        <div ref={panelRef} className="view-picker-panel" role="dialog" aria-label="Choose a view">
          <input
            ref={inputRef}
            type="search"
            className="view-picker-search"
            aria-label="Find a view"
            placeholder="Find a VLAN, subnet, VRF, or site"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeIndex >= 0 ? optionId(rows[activeIndex]!.key) : undefined}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (rows.length === 0) return;
                const step = event.key === "ArrowDown" ? 1 : -1;
                setActive((activeIndex + step + rows.length) % rows.length);
              } else if (event.key === "Enter") {
                event.preventDefault();
                pick(rows[activeIndex]);
              }
            }}
          />
          <ul id={listId} className="view-picker-list" role="listbox" aria-label="Views">
            {showLens ? renderRow(lensRow) : null}
            {sections.map((section) => (
              <li key={section.group.id} role="presentation" className="view-picker-group">
                <span className="view-picker-group-title" id={`${listId}-${section.group.id}`}>
                  {section.group.title}
                </span>
                <ul role="group" aria-labelledby={`${listId}-${section.group.id}`} className="view-picker-group-list">
                  {section.rows.map(renderRow)}
                </ul>
                {section.more > 0 ? (
                  <button type="button" className="btn btn-ghost view-picker-more" onClick={() => setAllSubnets(true)}>
                    + {section.more} more
                  </button>
                ) : null}
              </li>
            ))}
            {rows.length === 0 ? (
              <li role="presentation" className="view-picker-empty">
                No view matches “{query.trim()}”.
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </span>
  );
}

function viewKey(choice: LayerChoice): string {
  return isFineChoice(choice) ? choiceId(choice) : LENS_KEY;
}
