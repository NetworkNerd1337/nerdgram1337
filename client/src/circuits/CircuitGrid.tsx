import { useEffect, useId, useMemo, useState, type ClipboardEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { useRowMenu, type RowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import {
  CIRCUIT_GROUP_CHOICES,
  addCircuit,
  bulkEditCircuits,
  circuitSuggestions,
  deleteCircuits,
  duplicateCircuit,
  fillDownVisibleCircuits,
  filterCircuits,
  groupCircuits,
  inventorySummary,
  pasteVisibleCircuits,
  sortCircuits,
  updateCircuit,
  validateInventory,
  type CircuitGroupBy,
} from "../../../server/src/circuits/grid.ts";
import {
  CIRCUIT_COLUMNS,
  CIRCUIT_STATUS_CHOICES,
  DATE_FIELDS,
  SERVICE_TYPE_CHOICES,
  circuitFieldValue,
  visibleCircuitColumns,
  type Circuit,
  type CircuitField,
  type CircuitInventoryDocument,
} from "../../../server/src/circuits/model.ts";
import { NO_CIRCUIT_ENDS, circuitEndWarnings, endDeviceNames, endDevicePorts, type CircuitEnds } from "../../../server/src/circuits/ends.ts";
import { libraryEditHref } from "../lib/circuitPaths";
import { targetSearch } from "../lib/valueFindMatches";
import { CIRCUIT_ROWS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, addedId, rowIdOf, useRowPager } from "../components/SectionPager";
import { rowCellSelector, type OpenAt } from "../lib/openAt";

/** Suggestions every inventory offers, before the values it already uses. */
const COLUMN_CHOICES: Partial<Record<CircuitField, readonly string[]>> = {
  status: CIRCUIT_STATUS_CHOICES,
  serviceType: SERVICE_TYPE_CHOICES,
  handoff: ["1000BASE-LX", "1000BASE-SX", "1000BASE-T", "10GBASE-LR", "10GBASE-SR", "100GBASE-LR4", "Copper RJ45"],
  term: ["12 months", "24 months", "36 months", "60 months", "Month to month"],
};

/** Rack device names offered in a device cell. A browser narrows them as you type. */
const DEVICE_SUGGESTIONS = 2000;

const BULK_FIELDS: { id: CircuitField; label: string; placeholder: string }[] = [
  { id: "carrier", label: "Carrier", placeholder: "Leave blank to keep" },
  { id: "serviceType", label: "Service type", placeholder: "Leave blank to keep" },
  { id: "bandwidth", label: "Bandwidth", placeholder: "Leave blank to keep" },
  { id: "term", label: "Contract term", placeholder: "Leave blank to keep" },
  { id: "contractEnd", label: "Contract end", placeholder: "YYYY-MM-DD, or blank to keep" },
  { id: "supportContact", label: "Support contact", placeholder: "Leave blank to keep" },
  { id: "supportPhone", label: "Support phone", placeholder: "Leave blank to keep" },
];

function moneyLabel(total: number | null): string {
  if (total === null) return "";
  return total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** One line with totals for the whole inventory. Filters do not change it. */
export function CircuitSummary({ doc }: { doc: CircuitInventoryDocument }) {
  const summary = inventorySummary(doc);
  const money = moneyLabel(summary.monthlyCost);
  return (
    <p className="cable-hint circuit-summary">
      {summary.circuits} {summary.circuits === 1 ? "circuit" : "circuits"}, {summary.active} active,{" "}
      {summary.carriers} {summary.carriers === 1 ? "carrier" : "carriers"}
      {money ? `. Monthly cost ${money}` : ""}
    </p>
  );
}

export function CircuitGrid({
  doc,
  onChange,
  readOnly = false,
  presenting = false,
  onCellDraft,
  ends = NO_CIRCUIT_ENDS,
  onImpact,
  openAt = null,
  onOpened,
}: {
  doc: CircuitInventoryDocument;
  onChange: (next: CircuitInventoryDocument) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and does not write sort changes back. */
  presenting?: boolean;
  onCellDraft?: (circuitId: string, columnId: string, value: string, committed: string) => void;
  /** Open the Impact view on a row. Left out when the document has no file yet. */
  onImpact?: (id: string) => void;
  /** Rack devices and cabling the A and Z ends are checked against. */
  ends?: CircuitEnds;
  /** The row and column a link names: its page opens and the cell takes focus. */
  openAt?: OpenAt | null;
  onOpened?: () => void;
}) {
  const listId = useId();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null);
  const [group, setGroup] = useState<CircuitGroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [hiddenDraft, setHiddenDraft] = useState<string[]>(doc.hiddenColumns);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [hint, setHint] = useState("");
  /** A column a link names shows until the page or the Columns choice changes, even when the document hides it. */
  const [linkedColumn, setLinkedColumn] = useState(openAt?.field ?? "");
  const hiddenHere = doc.hiddenColumns.filter((id) => id !== linkedColumn);
  const columns = visibleCircuitColumns({ hiddenColumns: hiddenHere });
  const warnings = useMemo(() => validateInventory(doc), [doc]);
  const endWarnings = useMemo(() => circuitEndWarnings(doc, ends), [doc, ends]);
  const deviceNames = useMemo(() => endDeviceNames(ends), [ends]);
  /** Suggestions for a column. A device cell offers the rack devices, and a port cell the ports on its own row's device. */
  const suggestionsFor = (column: CircuitField) => {
    if (column === "aDevice" || column === "zDevice") return circuitSuggestions(doc, column, deviceNames, DEVICE_SUGGESTIONS);
    const row = column === "aPort" || column === "zPort" ? doc.circuits.find((circuit) => circuit.id === focus?.id) : undefined;
    const ports = row ? endDevicePorts(ends, row, column === "aPort" ? "a" : "z") : [];
    return ports.length > 0 ? ports : circuitSuggestions(doc, column, COLUMN_CHOICES[column] ?? []);
  };
  const impactId = selected.length === 1 ? selected[0] : focus?.id;
  const impactRow = doc.circuits.find((circuit) => circuit.id === impactId && circuit.circuitId.trim())?.id ?? "";
  const groups = useMemo(() => groupCircuits(filterCircuits(doc.circuits, filter), group), [doc.circuits, filter, group]);
  const pageRows = useMemo(() => groups.flatMap((item) => item.circuits), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: CIRCUIT_ROWS_PAGE_KEY, resetKey: `${filter}\n${group}` });
  const rowsOf = (item: typeof doc) => item.circuits;
  const { reveal } = rowPager;
  const openRow = openAt?.row ?? "";
  const openSelector = openRow ? rowCellSelector("data-circuit-cell", `${openRow}:`, columns, openAt?.field ?? "") : "";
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
  const visibleIds = () => groups.flatMap((item) => item.circuits.map((circuit) => circuit.id));

  const toggleSelected = (id: string, on: boolean) => {
    setSelected((current) => (on ? [...new Set([...current, id])] : current.filter((item) => item !== id)));
  };

  const moveFocus = (id: string, column: string, rowDelta: number, colDelta: number) => {
    const flat = groups.flatMap((item) => item.circuits);
    const row = flat.findIndex((circuit) => circuit.id === id);
    const columnIndex = columns.findIndex((item) => item.id === column);
    const nextCircuit = flat[row + rowDelta];
    const nextColumn = columns[columnIndex + colDelta];
    if (!nextCircuit || !nextColumn) return;
    rowPager.reveal(nextCircuit.id, `[data-circuit-cell="${nextCircuit.id}:${nextColumn.id}"]`);
    setFocus({ id: nextCircuit.id, column: nextColumn.id });
  };

  const onPaste = (id: string, column: string, event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    event.preventDefault();
    const columnIndex = columns.findIndex((item) => item.id === column);
    onChange(pasteVisibleCircuits(doc, columns.map((item) => item.id), visibleIds(), id, Math.max(0, columnIndex), text));
  };

  const locked = readOnly || presenting;
  const openBulkEdit = () => {
    setBulkStatus("");
    setBulkPatch({});
    setBulkOpen(true);
  };
  const rowMenu = useRowMenu({
    rows: doc.circuits,
    selected,
    plural: "circuits",
    cell: "data-circuit-cell",
    build: (ids, id, column) => {
      const circuit = doc.circuits.find((item) => item.id === id);
      if (!circuit || presenting) return [];
      const one = ids.length === 1;
      return rowActionItems({
        count: ids.length,
        open: [one && onImpact && circuit.circuitId.trim() !== "" && { label: "Impact", onSelect: () => onImpact(id) }],
        ...(readOnly
          ? {}
          : {
              duplicate: () => changeAndReveal(ids.reduce(duplicateCircuit, doc)),
              fillDown: {
                column: columns.find((item) => item.id === column)?.label,
                run: () => onChange(fillDownVisibleCircuits(doc, column, visibleIds(), id, circuitFieldValue(circuit, column), one ? [] : ids)),
              },
              bulkEdit: openBulkEdit,
              remove: () => {
                onChange(deleteCircuits(doc, ids));
                setSelected((current) => current.filter((item) => !ids.includes(item)));
              },
            }),
      });
    },
  });
  const filtered = filter.trim() !== "" && groups.every((item) => item.circuits.length === 0) && doc.circuits.length > 0;

  return (
    <div className="cable-grid-wrap">
      {presenting ? null : (
        <div className="cable-toolbar" role="toolbar" aria-label="Inventory tools">
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => changeAndReveal(addCircuit(doc))}>
            Add row
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              const header = columns.map((column) => column.label).join("\t");
              const rows = groups
                .flatMap((item) => item.circuits)
                .map((circuit) => columns.map((column) => circuitFieldValue(circuit, column.id)).join("\t"));
              const clipboard = navigator.clipboard;
              if (!clipboard) return;
              void clipboard.writeText([header, ...rows].join("\n"));
            }}
          >
            Copy
          </button>
          <button type="button" className="btn" disabled={readOnly || !focus} onClick={() => focus && changeAndReveal(duplicateCircuit(doc, focus.id))}>
            Duplicate
          </button>
          {onImpact ? (
            <button type="button" className="btn" disabled={!impactRow} onClick={() => onImpact(impactRow)}>
              Impact
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={() => {
              onChange(deleteCircuits(doc, selected));
              setSelected([]);
            }}
          >
            Delete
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
              const circuit = doc.circuits.find((item) => item.id === focus.id);
              if (!circuit) return;
              setHint("");
              onChange(fillDownVisibleCircuits(doc, focus.column, visibleIds(), focus.id, circuitFieldValue(circuit, focus.column), selected));
            }}
          >
            Fill down
          </button>
          <button
            type="button"
            className="btn"
            disabled={readOnly || selected.length === 0}
            onClick={openBulkEdit}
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
            <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter circuits" />
          </label>
          <label className="cable-inline">
            Group
            <select value={group} aria-label="Group circuits" onChange={(event) => setGroup(event.target.value as CircuitGroupBy)}>
              {CIRCUIT_GROUP_CHOICES.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {hint ? <p className="cable-note" role="status">{hint}</p> : null}
      {doc.circuits.length === 0 ? (
        <p className="empty-state">No circuits yet. Add a row, or paste rows from a spreadsheet into the first cell.</p>
      ) : null}
      {filtered ? <p className="empty-state">No circuits match that filter.</p> : null}
      <div className="cable-table-scroll" ref={rowPager.attachScroll}>
        <table className="cable-table circuit-table">
          <thead>
            <tr>
              {presenting ? null : (
                <th scope="col">
                  <span className="visually-hidden">Select</span>
                </th>
              )}
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  aria-sort={sort?.column === column.id ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}
                >
                  <button
                    type="button"
                    onClick={() => {
                      const direction = sort?.column === column.id && sort.direction === "asc" ? "desc" : "asc";
                      setSort({ column: column.id, direction });
                      if (!locked) onChange(sortCircuits(doc, column.id, direction));
                    }}
                  >
                    {column.label}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((item) => {
              const pageItems = item.circuits.filter((row) => rowPager.pageKeys.has(row.id));
              return pageItems.length === 0 ? null : (
                <GroupRows
                  key={item.key || "all"}
                  groupKey={item.key}
                  columns={columns}
                  circuits={pageItems}
                  selected={selected}
                  listId={listId}
                  doc={doc}
                  onToggle={toggleSelected}
                  menu={rowMenu}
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
        selectLabel="Circuits per page"
        navLabel="Circuit pages"
      />
      {presenting
        ? null
        : columns.map((column) => (
            <datalist id={`${listId}-${column.id}`} key={column.id}>
              {suggestionsFor(column.id).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ))}
      <div role="status" aria-live="polite">
        {warnings.length > 0 || endWarnings.length > 0 ? (
          <div className="cable-warnings">
            {warnings.map((warning) => (
              <p key={`${warning.circuitId}-${warning.message}`}>{warning.message}</p>
            ))}
            {endWarnings.map((warning) => (
              <p key={`end-${warning.circuitId}-${warning.message}`}>
                {warning.message}
                {warning.link ? (
                  <>
                    {" "}
                    <Link className="rack-plan-open" to={libraryEditHref(warning.link.path) + targetSearch(warning.link.target)}>
                      {warning.link.label}
                    </Link>
                  </>
                ) : null}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      {columnsOpen ? (
        <Modal
          title="Columns"
          confirmLabel="Apply"
          onClose={() => setColumnsOpen(false)}
          onConfirm={() => {
            onChange({ ...doc, hiddenColumns: hiddenDraft });
            setLinkedColumn("");
            setColumnsOpen(false);
          }}
        >
          <div className="cable-checks">
            {CIRCUIT_COLUMNS.map((column) => (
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
            onChange(bulkEditCircuits(doc, selected, { ...bulkPatch, status: bulkStatus }));
            setBulkOpen(false);
          }}
        >
          <p className="dialog-note">
            Changes {selected.length} selected {selected.length === 1 ? "circuit" : "circuits"}. A blank field keeps what each row has.
          </p>
          <label className="cable-field">
            Status
            <select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value)}>
              <option value="">Keep</option>
              {CIRCUIT_STATUS_CHOICES.map((choice) => (
                <option key={choice} value={choice}>
                  {choice.charAt(0).toUpperCase() + choice.slice(1)}
                </option>
              ))}
            </select>
          </label>
          {BULK_FIELDS.map((field) => (
            <label className="cable-field" key={field.id}>
              {field.label}
              <input
                value={bulkPatch[field.id] ?? ""}
                list={`${listId}-bulk-${field.id}`}
                placeholder={field.placeholder}
                onChange={(event) => setBulkPatch((current) => ({ ...current, [field.id]: event.target.value }))}
              />
              <datalist id={`${listId}-bulk-${field.id}`}>
                {circuitSuggestions(doc, field.id, COLUMN_CHOICES[field.id] ?? []).map((value) => (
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
  columns,
  circuits,
  selected,
  listId,
  doc,
  onToggle,
  menu,
  onChange,
  onFocus,
  onMove,
  onPaste,
  onCellDraft,
  readOnly,
  presenting = false,
}: {
  groupKey: string;
  columns: { id: CircuitField; label: string }[];
  circuits: Circuit[];
  selected: string[];
  listId: string;
  doc: CircuitInventoryDocument;
  onToggle: (id: string, on: boolean) => void;
  menu: RowMenu;
  onChange: (next: CircuitInventoryDocument) => void;
  onFocus: (focus: { id: string; column: string }) => void;
  onMove: (id: string, column: string, rowDelta: number, colDelta: number) => void;
  onPaste: (id: string, column: string, event: ClipboardEvent<HTMLInputElement>) => void;
  onCellDraft?: (circuitId: string, columnId: string, value: string, committed: string) => void;
  readOnly: boolean;
  presenting?: boolean;
}) {
  return (
    <>
      {groupKey ? (
        <tr className="cable-group">
          <th colSpan={columns.length + (presenting ? 0 : 1)} scope="colgroup">
            {groupKey} ({circuits.length})
          </th>
        </tr>
      ) : null}
      {circuits.map((circuit) => {
        const name = circuit.circuitId.trim() || circuit.id;
        return (
          <tr key={circuit.id} {...menu.row(circuit.id, name)}>
            {presenting ? null : (
              <td>
                {menu.tools(
                  circuit.id,
                  name,
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    aria-label={`Select ${name}`}
                    checked={selected.includes(circuit.id)}
                    onChange={(event) => onToggle(circuit.id, event.target.checked)}
                  />,
                )}
              </td>
            )}
            {columns.map((column) => (
              <td key={column.id} className={column.id === "circuitId" ? "cable-id-cell" : undefined}>
                <CircuitCell
                  key={`${circuit.id}:${column.id}`}
                  circuitRow={circuit.id}
                  columnId={column.id}
                  label={`${column.label} for ${name}`}
                  listId={`${listId}-${column.id}`}
                  date={DATE_FIELDS.includes(column.id)}
                  readOnly={readOnly}
                  committed={circuitFieldValue(circuit, column.id)}
                  onDraft={(value) => onCellDraft?.(circuit.id, column.id, value, circuitFieldValue(circuit, column.id))}
                  onCommit={(value) => onChange(updateCircuit(doc, circuit.id, column.id, value))}
                  onFocus={() => onFocus({ id: circuit.id, column: column.id })}
                  onPaste={(event) => onPaste(circuit.id, column.id, event)}
                  onMove={(rowDelta, colDelta) => onMove(circuit.id, column.id, rowDelta, colDelta)}
                />
              </td>
            ))}
          </tr>
        );
      })}
    </>
  );
}

/** A cell keeps keystrokes local until blur or Enter. Dates stay text so a partial or other format is kept and flagged. */
function CircuitCell({
  circuitRow,
  columnId,
  label,
  listId,
  date,
  readOnly,
  committed,
  onDraft,
  onCommit,
  onFocus,
  onPaste,
  onMove,
}: {
  circuitRow: string;
  columnId: string;
  label: string;
  listId: string;
  date: boolean;
  readOnly: boolean;
  committed: string;
  onDraft?: (value: string) => void;
  onCommit: (value: string) => void;
  onFocus: () => void;
  onPaste: (event: ClipboardEvent<HTMLInputElement>) => void;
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
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit(event.currentTarget.value);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      commit(event.currentTarget.value);
      onMove(1, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      commit(event.currentTarget.value);
      onMove(-1, 0);
    } else if (event.key === "ArrowRight" && event.currentTarget.selectionStart === event.currentTarget.value.length) {
      commit(event.currentTarget.value);
      onMove(0, 1);
    } else if (event.key === "ArrowLeft" && event.currentTarget.selectionStart === 0) {
      commit(event.currentTarget.value);
      onMove(0, -1);
    }
  };
  return (
    <input
      data-circuit-cell={`${circuitRow}:${columnId}`}
      aria-label={label}
      list={date ? undefined : listId}
      placeholder={date && !readOnly ? "YYYY-MM-DD" : undefined}
      readOnly={readOnly}
      value={text}
      onChange={(event) => {
        if (readOnly) return;
        const value = event.target.value;
        setText(value);
        onDraft?.(value);
      }}
      onBlur={() => {
        setFocused(false);
        commit(text);
      }}
      onFocus={() => {
        setFocused(true);
        onFocus();
      }}
      onPaste={onPaste}
      onKeyDown={onKeyDown}
    />
  );
}
