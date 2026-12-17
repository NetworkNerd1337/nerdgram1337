import { useId, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { Modal } from "./Modal";
import {
  addAllColumns,
  addColumns,
  availableColumns,
  canMoveColumns,
  cleanChosen,
  moveColumns,
  rangeIds,
  removeColumns,
  type PickerColumn,
} from "../lib/columnPicker";

type ListSide = "source" | "target";

type ListState = { selected: string[]; active: string | null; anchor: string | null };

const EMPTY_LIST: ListState = { selected: [], active: null, anchor: null };

/**
 * Pick the columns for an export: Available columns on the left, Columns to
 * export on the right, and buttons between them to add or remove. The confirm
 * button stays off until at least one column is chosen.
 */
export function ExportColumnsDialog({
  exportLabel,
  confirmLabel,
  columns,
  suggested,
  onClose,
  onConfirm,
}: {
  /** The export type, such as "PDF". It is in the title. */
  exportLabel: string;
  confirmLabel: string;
  columns: readonly PickerColumn[];
  suggested: readonly string[];
  onClose: () => void;
  onConfirm: (ids: string[]) => void;
}) {
  const baseId = useId();
  const emptyNoteId = `${baseId}-empty`;
  const [chosen, setChosen] = useState<string[]>(() => cleanChosen(columns, suggested));
  const [source, setSource] = useState<ListState>(EMPTY_LIST);
  const [target, setTarget] = useState<ListState>(EMPTY_LIST);
  const available = availableColumns(columns, chosen);
  const chosenColumns = chosen
    .map((id) => columns.find((column) => column.id === id))
    .filter((column): column is PickerColumn => Boolean(column));
  // Selections only name items that are still in their list.
  const sourceSelected = source.selected.filter((id) => available.some((column) => column.id === id));
  const targetSelected = target.selected.filter((id) => chosen.includes(id));

  const add = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    setChosen((current) => addColumns(columns, current, ids));
    setSource(EMPTY_LIST);
    setTarget({ selected: [...ids], active: ids[0] ?? null, anchor: ids[0] ?? null });
  };
  const remove = (ids: readonly string[]) => {
    if (ids.length === 0) return;
    setChosen((current) => removeColumns(current, ids));
    setTarget(EMPTY_LIST);
    setSource({ selected: [...ids], active: ids[0] ?? null, anchor: ids[0] ?? null });
  };
  const move = (direction: "up" | "down") => setChosen((current) => moveColumns(current, targetSelected, direction));
  const empty = chosen.length === 0;

  return (
    <Modal
      title={`Export columns: ${exportLabel}`}
      confirmLabel={confirmLabel}
      className="export-columns-modal"
      confirmDisabled={empty}
      confirmDescribedBy={emptyNoteId}
      secondaryAction={{
        label: "Reset to suggested",
        onClick: () => {
          setChosen(cleanChosen(columns, suggested));
          setSource(EMPTY_LIST);
          setTarget(EMPTY_LIST);
        },
      }}
      onClose={onClose}
      onConfirm={() => {
        if (!empty) onConfirm(chosen);
      }}
    >
      <p className="dialog-note">
        Choose the columns to export and their order. Common columns are already chosen. Double-click a column or press
        Enter to move it to the other list.
      </p>
      <div className="column-picker">
        <PickerList
          id={`${baseId}-source`}
          side="source"
          label="Available columns"
          items={available}
          state={{ ...source, selected: sourceSelected }}
          emptyText="Every column is chosen."
          autoFocus
          onState={setSource}
          onMove={add}
        />
        <div className="column-picker-controls" role="group" aria-label="Move columns">
          <button
            type="button"
            className="btn btn-ghost column-picker-arrow"
            aria-label="Add selected columns"
            title="Add selected columns"
            disabled={sourceSelected.length === 0}
            onClick={() => add(sourceSelected)}
          >
            <span aria-hidden="true">&gt;</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost column-picker-arrow"
            aria-label="Add all columns"
            title="Add all columns"
            disabled={available.length === 0}
            onClick={() => {
              setChosen((current) => addAllColumns(columns, current));
              setSource(EMPTY_LIST);
            }}
          >
            <span aria-hidden="true">&gt;&gt;</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost column-picker-arrow"
            aria-label="Remove selected columns"
            title="Remove selected columns"
            disabled={targetSelected.length === 0}
            onClick={() => remove(targetSelected)}
          >
            <span aria-hidden="true">&lt;</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost column-picker-arrow"
            aria-label="Remove all columns"
            title="Remove all columns"
            disabled={empty}
            onClick={() => {
              setChosen([]);
              setTarget(EMPTY_LIST);
            }}
          >
            <span aria-hidden="true">&lt;&lt;</span>
          </button>
        </div>
        <div className="column-picker-side">
          <PickerList
            id={`${baseId}-target`}
            side="target"
            label="Columns to export"
            items={chosenColumns}
            state={{ ...target, selected: targetSelected }}
            emptyText="No columns chosen."
            describedBy={empty ? emptyNoteId : undefined}
            onState={setTarget}
            onMove={remove}
          />
          <div className="column-picker-order" role="group" aria-label="Column order">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!canMoveColumns(chosen, targetSelected, "up")}
              onClick={() => move("up")}
            >
              Move up
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={!canMoveColumns(chosen, targetSelected, "down")}
              onClick={() => move("down")}
            >
              Move down
            </button>
          </div>
        </div>
      </div>
      {empty ? (
        <p id={emptyNoteId} className="column-picker-empty" role="alert">
          Choose at least one column to export.
        </p>
      ) : (
        <p className="column-picker-count" aria-live="polite">
          {chosen.length} of {columns.length} {columns.length === 1 ? "column" : "columns"} chosen.
        </p>
      )}
    </Modal>
  );
}

/**
 * One list of the picker. It is a multi-select listbox: click selects, Ctrl or
 * Cmd+click toggles, Shift+click selects a range, the arrow keys move, Space
 * toggles, and Enter or a double-click moves the selection to the other list.
 */
function PickerList({
  id,
  side,
  label,
  items,
  state,
  emptyText,
  describedBy,
  autoFocus,
  onState,
  onMove,
}: {
  id: string;
  side: ListSide;
  label: string;
  items: readonly PickerColumn[];
  state: ListState;
  emptyText: string;
  describedBy?: string;
  autoFocus?: boolean;
  onState: (next: ListState) => void;
  onMove: (ids: string[]) => void;
}) {
  const labelId = `${id}-label`;
  const optionId = (columnId: string) => `${id}-option-${columnId}`;
  const active = items.some((item) => item.id === state.active) ? state.active : (items[0]?.id ?? null);

  const choose = (columnId: string, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    if (event.shiftKey && state.anchor) {
      onState({ selected: rangeIds(items, state.anchor, columnId), active: columnId, anchor: state.anchor });
    } else if (event.ctrlKey || event.metaKey) {
      const has = state.selected.includes(columnId);
      onState({
        selected: has ? state.selected.filter((item) => item !== columnId) : [...state.selected, columnId],
        active: columnId,
        anchor: columnId,
      });
    } else {
      onState({ selected: [columnId], active: columnId, anchor: columnId });
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    if (items.length === 0) return;
    const index = Math.max(
      0,
      items.findIndex((item) => item.id === active),
    );
    let next = -1;
    if (event.key === "ArrowDown") next = Math.min(items.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next >= 0) {
      event.preventDefault();
      const columnId = items[next]!.id;
      if (event.shiftKey) {
        const anchor = state.anchor ?? items[index]!.id;
        onState({ selected: rangeIds(items, anchor, columnId), active: columnId, anchor });
      } else {
        onState({ selected: [columnId], active: columnId, anchor: columnId });
      }
      document.getElementById(optionId(columnId))?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      if (active) choose(active, { shiftKey: false, ctrlKey: true, metaKey: false });
      return;
    }
    if (event.key === "Enter") {
      // Enter moves the selection, or the active item, and never submits the dialog.
      event.preventDefault();
      event.stopPropagation();
      const ids = state.selected.length > 0 ? state.selected : active ? [active] : [];
      onMove(ids);
    }
  };

  return (
    <div className={`column-picker-list is-${side}`}>
      <span id={labelId} className="column-picker-label">
        {label} <span className="column-picker-tally">({items.length})</span>
      </span>
      <ul
        id={id}
        role="listbox"
        aria-multiselectable="true"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-activedescendant={active && items.length > 0 ? optionId(active) : undefined}
        tabIndex={0}
        data-autofocus={autoFocus ? "" : undefined}
        className="column-picker-options"
        onKeyDown={onKeyDown}
      >
        {items.length === 0 ? (
          <li className="column-picker-placeholder" role="presentation">
            {emptyText}
          </li>
        ) : (
          items.map((item) => {
            const selected = state.selected.includes(item.id);
            const classes = ["column-picker-option"];
            if (selected) classes.push("is-selected");
            if (item.id === active) classes.push("is-active");
            return (
              <li
                key={item.id}
                id={optionId(item.id)}
                role="option"
                aria-selected={selected}
                className={classes.join(" ")}
                onMouseDown={(event: ReactMouseEvent) => {
                  // Keep focus on the list, and stop Shift+click from selecting text.
                  event.preventDefault();
                  (event.currentTarget.parentElement as HTMLElement | null)?.focus();
                }}
                onClick={(event) => choose(item.id, event)}
                onDoubleClick={() => onMove([item.id])}
              >
                {item.label}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}
