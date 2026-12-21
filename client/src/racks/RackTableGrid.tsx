import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { ipPlanEditHref } from "../lib/ipPlanPaths";
import type { RackPlanWarning } from "../../../server/src/ipplans/rackAddresses.ts";
import {
  COLUMN_CHOICES,
  RACK_GROUP_CHOICES,
  addRow,
  bulkEditRows,
  deleteRows,
  deviceUnits,
  duplicateRow,
  fillDownVisibleRows,
  filterRows,
  groupRows,
  moveRows,
  pasteVisibleRows,
  rowSuggestions,
  tableRowLabel,
  updateRow,
  validateRackElevation,
  type RackGroupBy,
} from "../../../server/src/racks/grid.ts";
import {
  RACK_TABLE_SPECS,
  rowFieldValue,
  tableRows,
  visibleTableColumns,
  type RackColumn,
  type RackElevationDocument,
  type RackTable,
  type RackTableRow,
} from "../../../server/src/racks/model.ts";
import { RACK_ROWS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, addedId, rowIdOf, useRowPager } from "../components/SectionPager";
import { rowCellSelector, type OpenAt } from "../lib/openAt";

/** Columns that hold more than one line. */
const MULTILINE: ReadonlySet<string> = new Set(["notes"]);

/** Fields Bulk edit offers, per table. Status is a choice list; the rest are text with suggestions. */
const BULK_FIELDS: Record<RackTable, { id: string; label: string }[]> = {
  racks: [
    { id: "row", label: "Row" },
    { id: "heightU", label: "Height (U)" },
    { id: "role", label: "Role" },
    { id: "airflow", label: "Airflow" },
    { id: "powerBudget", label: "Power budget (W)" },
  ],
  devices: [
    { id: "rack", label: "Rack" },
    { id: "face", label: "Face" },
    { id: "role", label: "Role" },
    { id: "manufacturer", label: "Manufacturer" },
    { id: "model", label: "Model" },
  ],
  pdus: [
    { id: "rack", label: "Rack" },
    { id: "feed", label: "Feed" },
    { id: "voltage", label: "Voltage (V)" },
    { id: "amps", label: "Breaker (A)" },
    { id: "phase", label: "Phase" },
  ],
};

const EMPTY_TEXT: Record<RackTable, string> = {
  racks: "No racks yet. Add a rack, or paste rows from a spreadsheet into the first cell.",
  devices: "No devices yet. Add a device, or paste rows from a spreadsheet into the first cell.",
  pdus: "No PDUs yet. Add a PDU, or paste rows from a spreadsheet into the first cell.",
};

/**
 * One table of a rack elevation as a grid: Racks, Devices, or PDUs. It has the
 * same tools as the other grids: add, copy, duplicate, delete, move, fill
 * down, bulk edit, columns, filter, and group.
 */
export function RackTableGrid({
  doc,
  table,
  onChange,
  readOnly = false,
  presenting = false,
  onCellDraft,
  planWarnings,
  openAt = null,
  onOpened,
}: {
  doc: RackElevationDocument;
  table: RackTable;
  onChange: (next: RackElevationDocument) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and the selection column. */
  presenting?: boolean;
  onCellDraft?: (table: RackTable, rowId: string, columnId: string, value: string, committed: string) => void;
  /** Device address warnings from the IP and VLAN plans that link this rack elevation. */
  planWarnings?: readonly RackPlanWarning[];
  /** The row and column a link names: its page opens and the cell takes focus. */
  openAt?: OpenAt | null;
  onOpened?: () => void;
}) {
  const spec = RACK_TABLE_SPECS[table];
  const listId = useId();
  const [filter, setFilter] = useState("");
  const [group, setGroup] = useState<RackGroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [hiddenDraft, setHiddenDraft] = useState<string[]>(doc.hiddenColumns[table]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [hint, setHint] = useState("");
  const rows = tableRows(doc, table);
  /** A column a link names shows until the page or the Columns choice changes, even when the document hides it. */
  const [linkedColumn, setLinkedColumn] = useState({ table, id: openAt?.field ?? "" });
  const hiddenHere = doc.hiddenColumns[table].filter((id) => linkedColumn.table !== table || id !== linkedColumn.id);
  const columns = visibleTableColumns({ hiddenColumns: { ...doc.hiddenColumns, [table]: hiddenHere } }, table);
  const warnings = useMemo(() => validateRackElevation(doc).filter((warning) => warning.table === table), [doc, table]);
  const fromPlans = table === "devices" ? (planWarnings ?? []) : [];
  const groups = useMemo(() => groupRows(filterRows(table, tableRows(doc, table), filter), group), [doc, table, filter, group]);
  const pageRows = useMemo(() => groups.flatMap((item) => item.rows), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: RACK_ROWS_PAGE_KEY, resetKey: `${table}\n${filter}\n${group}` });
  const rowsOf = (item: typeof doc) => tableRows(item, table);
  const { reveal } = rowPager;
  const openRow = openAt?.row ?? "";
  const openSelector = openRow ? rowCellSelector("data-rack-cell", `${table}:${openRow}:`, columns, openAt?.field ?? "") : "";
  useEffect(() => {
    if (!openRow) return;
    reveal(openRow, openSelector);
    onOpened?.();
  }, [onOpened, openRow, openSelector, reveal]);
  /** Save a change, then open the page that holds the added or moved row. */
  const changeAndReveal = (next: typeof doc, id?: string) => {
    onChange(next);
    const shown = id ?? addedId(rowsOf(doc), rowsOf(next));
    if (shown) rowPager.reveal(shown, undefined, { afterChange: true });
  };
  const visibleIds = () => groups.flatMap((item) => item.rows.map((row) => row.id));
  const hasStatus = spec.fields.includes("status");

  const toggleSelected = (id: string, on: boolean) => {
    setSelected((current) => (on ? [...new Set([...current, id])] : current.filter((item) => item !== id)));
  };

  /** The rows a move or duplicate acts on: the selection, or the row with the focused cell. */
  const targetIds = (): string[] => (selected.length > 0 ? selected : focus ? [focus.id] : []);

  const moveFocus = (id: string, column: string, rowDelta: number, colDelta: number) => {
    const flat = groups.flatMap((item) => item.rows);
    const rowIndex = flat.findIndex((row) => row.id === id);
    const columnIndex = columns.findIndex((item) => item.id === column);
    const nextRow = flat[rowIndex + rowDelta];
    const nextColumn = columns[columnIndex + colDelta];
    if (!nextRow || !nextColumn) return;
    rowPager.reveal(nextRow.id, `[data-rack-cell="${table}:${nextRow.id}:${nextColumn.id}"]`);
    setFocus({ id: nextRow.id, column: nextColumn.id });
  };

  const onPaste = (id: string, column: string, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData("text/plain");
    const spreadsheet = text.includes("\t") || (!MULTILINE.has(column) && text.includes("\n"));
    if (!spreadsheet) return;
    event.preventDefault();
    const columnIndex = columns.findIndex((item) => item.id === column);
    onChange(pasteVisibleRows(doc, table, columns.map((item) => item.id), visibleIds(), id, Math.max(0, columnIndex), text));
  };

  const locked = readOnly || presenting;
  const filtered = filter.trim() !== "" && groups.every((item) => item.rows.length === 0) && rows.length > 0;
  const moveDisabled = readOnly || targetIds().length === 0 || group !== "none" || filter.trim() !== "";
  const showUnits = table === "devices";

  return (
    <div className="cable-grid-wrap">
      {presenting ? null : (
        <div className="cable-toolbar" role="toolbar" aria-label={`${spec.label} tools`}>
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => changeAndReveal(addRow(doc, table))}>
            Add {spec.noun}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const header = columns.map((column) => column.label).join("\t");
              const lines = groups
                .flatMap((item) => item.rows)
                .map((row) => columns.map((column) => rowFieldValue(row, column.id).replace(/\n/g, " ")).join("\t"));
              const clipboard = navigator.clipboard;
              if (!clipboard) return;
              void clipboard.writeText([header, ...lines].join("\n"));
            }}
          >
            Copy
          </button>
          <button type="button" className="btn" disabled={readOnly || !focus} onClick={() => focus && changeAndReveal(duplicateRow(doc, table, focus.id))}>
            Duplicate
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={() => {
              onChange(deleteRows(doc, table, selected));
              setSelected([]);
            }}
          >
            Delete
          </button>
          <button
            type="button"
            className="btn"
            disabled={moveDisabled}
            title={group !== "none" || filter.trim() ? `Clear the filter and grouping to move ${spec.nounPlural}.` : undefined}
            onClick={() => changeAndReveal(moveRows(doc, table, targetIds(), "up"), targetIds()[0])}
          >
            Move up
          </button>
          <button
            type="button"
            className="btn"
            disabled={moveDisabled}
            title={group !== "none" || filter.trim() ? `Clear the filter and grouping to move ${spec.nounPlural}.` : undefined}
            onClick={() => changeAndReveal(moveRows(doc, table, targetIds(), "down"), targetIds()[0])}
          >
            Move down
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly}
            onClick={() => {
              if (!focus) {
                setHint("Choose a cell, then fill down.");
                return;
              }
              const row = rows.find((item) => item.id === focus.id);
              if (!row) return;
              setHint("");
              onChange(fillDownVisibleRows(doc, table, focus.column, visibleIds(), focus.id, rowFieldValue(row, focus.column), selected));
            }}
          >
            Fill down
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={() => {
              setBulkStatus("");
              setBulkPatch({});
              setBulkOpen(true);
            }}
          >
            Bulk edit
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setHiddenDraft(hiddenHere);
              setColumnsOpen(true);
            }}
          >
            Columns
          </button>
          <label className="cable-inline">
            Filter
            <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={`Filter ${spec.nounPlural}`} />
          </label>
          <label className="cable-inline">
            Group
            <select value={group} aria-label={`Group ${spec.nounPlural}`} onChange={(event) => setGroup(event.target.value as RackGroupBy)}>
              {RACK_GROUP_CHOICES[table].map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {hint ? <p className="cable-note" role="status">{hint}</p> : null}
      {rows.length === 0 ? <p className="empty-state">{EMPTY_TEXT[table]}</p> : null}
      {filtered ? <p className="empty-state">No {spec.nounPlural} match that filter.</p> : null}
      <div className="cable-table-scroll" ref={rowPager.attachScroll}>
        <table className={`cable-table rack-table rack-table-${table}`}>
          <thead>
            <tr>
              {presenting ? null : (
                <th scope="col">
                  <span className="visually-hidden">Select</span>
                </th>
              )}
              {columns.map((column) => (
                <th key={column.id} scope="col">
                  {column.label}
                </th>
              ))}
              {showUnits ? (
                <th scope="col" className="rack-units-col" title="Rack units the device covers, worked out from its position and height.">
                  Units
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {groups.map((item) => {
              const pageItems = item.rows.filter((row) => rowPager.pageKeys.has(row.id));
              return pageItems.length === 0 ? null : (
                <GroupRows
                  key={item.key || "all"}
                  groupKey={item.key}
                  table={table}
                  columns={columns}
                  rows={pageItems}
                  selected={selected}
                  listId={listId}
                  doc={doc}
                  showUnits={showUnits}
                  onToggle={toggleSelected}
                  onChange={onChange}
                  onFocus={setFocus}
                  onMove={moveFocus}
                  onPaste={onPaste}
                  onCellDraft={onCellDraft}
                  readOnly={locked}
                  presenting={presenting}
                />
              );
            })}
          </tbody>
        </table>
      </div>
      <PagerBar
        pager={rowPager}
        count={pageRows.length}
        defaultSize={TABLE_DEFAULT_PAGE_SIZE}
        className="table-pager"
        selectLabel={`${spec.label} per page`}
        navLabel={`${spec.label} pages`}
      />
      {presenting
        ? null
        : columns.map((column) => (
            <datalist id={`${listId}-${column.id}`} key={column.id}>
              {rowSuggestions(doc, table, column.id).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ))}
      <div role="status" aria-live="polite">
        {warnings.length > 0 || fromPlans.length > 0 ? (
          <div className="cable-warnings">
            {warnings.map((warning, index) => (
              <p key={`${warning.rowId}-${index}`}>{warning.message}</p>
            ))}
            {fromPlans.map((warning, index) => (
              <p key={`plan-${warning.deviceId}-${index}`}>
                {warning.message}{" "}
                <Link className="rack-plan-open" to={ipPlanEditHref(warning.planPath)} aria-label={`Open ${warning.planName} in IP plan`}>
                  Open in IP plan
                </Link>
              </p>
            ))}
          </div>
        ) : null}
      </div>
      {columnsOpen ? (
        <Modal
          title={`${spec.label} columns`}
          confirmLabel="Apply"
          onClose={() => setColumnsOpen(false)}
          onConfirm={() => {
            onChange({ ...doc, hiddenColumns: { ...doc.hiddenColumns, [table]: hiddenDraft } });
            setLinkedColumn({ table, id: "" });
            setColumnsOpen(false);
          }}
        >
          <div className="cable-checks">
            {spec.columns.map((column) => (
              <label key={column.id}>
                <input
                  type="checkbox"
                  checked={!hiddenDraft.includes(column.id)}
                  onChange={(event) =>
                    setHiddenDraft((current) =>
                      event.target.checked ? current.filter((id) => id !== column.id) : [...current, column.id],
                    )
                  }
                />
                {column.label}
              </label>
            ))}
          </div>
        </Modal>
      ) : null}
      {bulkOpen ? (
        <Modal
          title="Bulk edit"
          confirmLabel="Apply"
          onClose={() => setBulkOpen(false)}
          onConfirm={() => {
            onChange(bulkEditRows(doc, table, selected, hasStatus ? { ...bulkPatch, status: bulkStatus } : bulkPatch));
            setBulkOpen(false);
          }}
        >
          <p className="dialog-note">
            Changes {selected.length} selected {selected.length === 1 ? spec.noun : spec.nounPlural}. A blank field keeps what each{" "}
            {spec.noun} has.
          </p>
          {hasStatus ? (
            <label className="cable-field">
              Status
              <select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value)}>
                <option value="">Keep</option>
                {(COLUMN_CHOICES[table].status ?? []).map((choice) => (
                  <option key={choice} value={choice}>
                    {choice}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {BULK_FIELDS[table].map((field) => (
            <label className="cable-field" key={field.id}>
              {field.label}
              <input
                value={bulkPatch[field.id] ?? ""}
                list={`${listId}-bulk-${field.id}`}
                placeholder="Leave blank to keep"
                onChange={(event) => setBulkPatch((current) => ({ ...current, [field.id]: event.target.value }))}
              />
              <datalist id={`${listId}-bulk-${field.id}`}>
                {rowSuggestions(doc, table, field.id).map((value) => (
                  <option key={value} value={value} />
                ))}
              </datalist>
            </label>
          ))}
        </Modal>
      ) : null}
    </div>
  );
}

function GroupRows({
  groupKey,
  table,
  columns,
  rows,
  selected,
  listId,
  doc,
  showUnits,
  onToggle,
  onChange,
  onFocus,
  onMove,
  onPaste,
  onCellDraft,
  readOnly,
  presenting = false,
}: {
  groupKey: string;
  table: RackTable;
  columns: RackColumn[];
  rows: RackTableRow[];
  selected: string[];
  listId: string;
  doc: RackElevationDocument;
  showUnits: boolean;
  onToggle: (id: string, on: boolean) => void;
  onChange: (next: RackElevationDocument) => void;
  onFocus: (focus: { id: string; column: string }) => void;
  onMove: (id: string, column: string, rowDelta: number, colDelta: number) => void;
  onPaste: (id: string, column: string, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onCellDraft?: (table: RackTable, rowId: string, columnId: string, value: string, committed: string) => void;
  readOnly: boolean;
  presenting?: boolean;
}) {
  const nameColumn = RACK_TABLE_SPECS[table].nameColumn;
  return (
    <>
      {groupKey ? (
        <tr className="cable-group">
          <th colSpan={columns.length + (presenting ? 0 : 1) + (showUnits ? 1 : 0)} scope="colgroup">
            {groupKey} ({rows.length})
          </th>
        </tr>
      ) : null}
      {rows.map((row) => {
        const name = tableRowLabel(doc, table, row.id);
        const status = (row.status ?? "").trim().toLowerCase().replace(/\s+/g, "-");
        return (
          <tr key={row.id} data-status={status || undefined}>
            {presenting ? null : (
              <td>
                <input
                  type="checkbox"
                  disabled={readOnly}
                  aria-label={`Select ${name}`}
                  checked={selected.includes(row.id)}
                  onChange={(event) => onToggle(row.id, event.target.checked)}
                />
              </td>
            )}
            {columns.map((column) => (
              <td key={column.id} className={column.id === nameColumn ? "cable-id-cell" : undefined}>
                <RackCell
                  key={`${row.id}:${column.id}`}
                  cellId={`${table}:${row.id}:${column.id}`}
                  label={`${column.label} for ${name}`}
                  listId={`${listId}-${column.id}`}
                  multiline={MULTILINE.has(column.id)}
                  readOnly={readOnly}
                  committed={rowFieldValue(row, column.id)}
                  onDraft={(value) => onCellDraft?.(table, row.id, column.id, value, rowFieldValue(row, column.id))}
                  onCommit={(value) => onChange(updateRow(doc, table, row.id, column.id, value))}
                  onFocus={() => onFocus({ id: row.id, column: column.id })}
                  onPaste={(event) => onPaste(row.id, column.id, event)}
                  onMove={(rowDelta, colDelta) => onMove(row.id, column.id, rowDelta, colDelta)}
                />
              </td>
            ))}
            {showUnits ? <td className="rack-units-col">{deviceUnits(doc, row.id)}</td> : null}
          </tr>
        );
      })}
    </>
  );
}

/**
 * A cell keeps keystrokes local until blur or Enter. A multi-line cell is a
 * text area: Enter adds a line, and Ctrl+Enter or Cmd+Enter commits.
 */
function RackCell({
  cellId,
  label,
  listId,
  multiline,
  readOnly,
  committed,
  onDraft,
  onCommit,
  onFocus,
  onPaste,
  onMove,
}: {
  cellId: string;
  label: string;
  listId: string;
  multiline: boolean;
  readOnly: boolean;
  committed: string;
  onDraft?: (value: string) => void;
  onCommit: (value: string) => void;
  onFocus: () => void;
  onPaste: (event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onMove: (rowDelta: number, colDelta: number) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(committed);
  // A background save updates the committed value. Keep whatever the focused cell is showing.
  if (!focused && text !== committed) setText(committed);
  const commit = (value: string) => {
    if (readOnly || value === committed) return;
    onCommit(value);
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    if (multiline) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        commit(target.value);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      commit(target.value);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      commit(target.value);
      onMove(1, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      commit(target.value);
      onMove(-1, 0);
    } else if (event.key === "ArrowRight" && target.selectionStart === target.value.length) {
      commit(target.value);
      onMove(0, 1);
    } else if (event.key === "ArrowLeft" && target.selectionStart === 0) {
      commit(target.value);
      onMove(0, -1);
    }
  };
  const shared = {
    "data-rack-cell": cellId,
    "aria-label": label,
    readOnly,
    value: text,
    onChange: (event: { target: { value: string } }) => {
      if (readOnly) return;
      const value = event.target.value;
      setText(value);
      onDraft?.(value);
    },
    onBlur: () => {
      setFocused(false);
      commit(text);
    },
    onFocus: () => {
      setFocused(true);
      onFocus();
    },
    onPaste,
    onKeyDown,
  };
  if (multiline) {
    const lines = Math.min(6, Math.max(1, text.split("\n").length));
    return <textarea {...shared} rows={lines} className="runbook-cell-text" />;
  }
  return <input {...shared} list={listId} />;
}
