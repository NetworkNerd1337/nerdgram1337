import { useId, useMemo, useState, type ClipboardEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { useOpenHref } from "../hooks/useOpenHref";
import { useRowMenu, type RowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import type { CircuitDirectory } from "../hooks/useCircuitDirectory";
import { circuitInventoryEditHref } from "../lib/circuitPaths";
import { circuitKey, unknownRunCircuits } from "../../../server/src/strandCircuits.ts";
import {
  addFiberTrunk,
  addRun,
  bulkEdit,
  deleteRuns,
  duplicateRun,
  fillDownVisible,
  sortRuns,
  generateLabels,
  groupRuns,
  pasteVisible,
  seriesFill,
  suggestions,
  updateRun,
  validateMap,
} from "../../../server/src/cableMap/grid.ts";
import { visibleColumns, type CableMapDocument, type CableWarning } from "../../../server/src/cableMap/model.ts";
import { fieldValue } from "../../../server/src/cableMap/model.ts";
import { CABLE_ROWS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, addedId, rowIdOf, useRowPager } from "../components/SectionPager";

type GroupBy = "none" | "room" | "rack" | "panel";

export function CableGrid({
  doc,
  onChange,
  readOnly = false,
  presenting = false,
  onCellDraft,
  onImpact,
  onLinkRacks,
  rackWarnings,
  circuits = null,
  initialFilter = "",
}: {
  doc: CableMapDocument;
  onChange: (next: CableMapDocument) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and does not write sort changes back. */
  presenting?: boolean;
  onCellDraft?: (runId: string, columnId: string, value: string, committed: string) => void;
  /** Opens the rack elevations dialog. Left out in Present and for a template. */
  onLinkRacks?: () => void;
  /** Warnings from the linked rack elevations, shown with the schedule's own. */
  rackWarnings?: readonly CableWarning[];
  /** Circuit IDs in the library's circuit inventories. Null while unread. With no inventory, run circuits are not checked. */
  circuits?: CircuitDirectory | null;
  /** Open the Impact view on a row. Left out when the document has no file yet. */
  onImpact?: (runId: string) => void;
  /** The filter the schedule opens with, such as a Cable ID from a circuit's Where used. */
  initialFilter?: string;
}) {
  const listId = useId();
  const [filter, setFilter] = useState(initialFilter);
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null);
  const [group, setGroup] = useState<GroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [trunkOpen, setTrunkOpen] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [hiddenDraft, setHiddenDraft] = useState<string[]>(doc.hiddenColumns);
  const [bulkStatus, setBulkStatus] = useState("planned");
  const [bulkMedia, setBulkMedia] = useState("");
  const [seriesCount, setSeriesCount] = useState("48");
  const [hint, setHint] = useState("");
  const [trunk, setTrunk] = useState({ label: "Trunk", strands: "12", media: "OM4", connector: "LC", sourcePanel: "FPP1", destPanel: "FPP2", sourceRoom: "MDF", destRoom: "IDF1" });
  const columns = visibleColumns(doc);
  const ownWarnings = useMemo(() => {
    const own = validateMap(doc);
    if (!circuits || circuits.inventories === 0) return own;
    const unknown = unknownRunCircuits(doc, circuits.ids).map((item) => ({
      runId: item.runId,
      message: `${item.label} carries ${item.circuit}, which is not in any circuit inventory.`,
    }));
    return [...own, ...unknown];
  }, [doc, circuits]);
  const warnings = rackWarnings && rackWarnings.length > 0 ? [...ownWarnings, ...rackWarnings] : ownWarnings;
  const impactId = selected.length === 1 ? selected[0] : focus?.id;
  const impactRow = doc.runs.find((run) => run.id === impactId)?.id ?? "";
  const groups = useMemo(() => groupRuns(doc.runs.filter((run) => matches(run, filter)), group), [doc.runs, filter, group]);
  const pageRows = useMemo(() => groups.flatMap((item) => item.runs), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: CABLE_ROWS_PAGE_KEY, resetKey: `${filter}\n${group}` });
  const rowsOf = (item: CableMapDocument) => item.runs;
  /** Save a change, then open the page that holds the added or moved row. */
  const changeAndReveal = (next: typeof doc, id?: string) => {
    onChange(next);
    const shown = id ?? addedId(rowsOf(doc), rowsOf(next));
    if (shown) rowPager.reveal(shown, undefined, { afterChange: true });
  };

  const toggleSelected = (id: string, on: boolean) => {
    setSelected((current) => (on ? [...new Set([...current, id])] : current.filter((item) => item !== id)));
  };

  const moveFocus = (id: string, column: string, rowDelta: number, colDelta: number) => {
    const flat = groups.flatMap((item) => item.runs);
    const row = flat.findIndex((run) => run.id === id);
    const columnIndex = columns.findIndex((item) => item.id === column);
    const nextRun = flat[row + rowDelta];
    const nextColumn = columns[columnIndex + colDelta];
    if (!nextRun || !nextColumn) return;
    rowPager.reveal(nextRun.id, `[data-cable-cell="${nextRun.id}:${nextColumn.id}"]`);
    setFocus({ id: nextRun.id, column: nextColumn.id });
  };

  const onPaste = (id: string, column: string, event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    event.preventDefault();
    const visible = groups.flatMap((item) => item.runs.map((run) => run.id));
    const columnIndex = columns.findIndex((item) => item.id === column);
    onChange(pasteVisible(doc, columns.map((item) => item.id), visible, id, Math.max(0, columnIndex), text));
  };

  const locked = readOnly || presenting;
  const openHref = useOpenHref();
  const rowMenu = useRowMenu({
    rows: doc.runs,
    selected,
    plural: "cable runs",
    cell: "data-cable-cell",
    build: (ids, id, column) => {
      const run = doc.runs.find((item) => item.id === id);
      if (!run || presenting) return [];
      const one = ids.length === 1;
      const home = one && run.circuit ? circuits?.ids.get(circuitKey(run.circuit)) : undefined;
      return rowActionItems({
        count: ids.length,
        open: [
          one && onImpact && { label: "Impact", onSelect: () => onImpact(id) },
          home && { label: "Open in circuit inventory", onSelect: () => openHref(circuitInventoryEditHref(home.path)) },
        ],
        ...(readOnly
          ? {}
          : {
              duplicate: () => changeAndReveal(ids.reduce(duplicateRun, doc)),
              fillDown: {
                column: columns.find((item) => item.id === column)?.label,
                run: () => onChange(fillDownVisible(doc, column, groups.flatMap((item) => item.runs.map((row) => row.id)), id, fieldValue(run, column), one ? [] : ids)),
              },
              bulkEdit: () => setBulkOpen(true),
              remove: () => {
                onChange(deleteRuns(doc, ids));
                setSelected((current) => current.filter((item) => !ids.includes(item)));
              },
            }),
      });
    },
  });

  return (
    <div className="cable-grid-wrap">
      {presenting ? null : (
      <div className="cable-toolbar" role="toolbar" aria-label="Schedule tools">
        <button type="button" className="btn btn-primary" disabled={locked} onClick={() => changeAndReveal(addRun(doc))}>Add row</button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const text = groups.flatMap((item) => item.runs).map((run) => columns.map((column) => fieldValue(run, column.id)).join("\t")).join("\n");
            const clipboard = navigator.clipboard;
            if (!clipboard) return;
            void clipboard.writeText(text);
          }}
        >
          Copy
        </button>
        <button type="button" className="btn" disabled={readOnly || !focus} onClick={() => focus && changeAndReveal(duplicateRun(doc, focus.id))}>Duplicate</button>
        {onImpact ? <button type="button" className="btn" disabled={!impactRow} onClick={() => onImpact(impactRow)}>Impact</button> : null}
        <button type="button" className="btn" disabled={readOnly || selected.length === 0} onClick={() => { onChange(deleteRuns(doc, selected)); setSelected([]); }}>Delete</button>
        <button type="button" className="btn" disabled={readOnly} onClick={() => {
          if (!focus) {
            setHint("Choose a cell, then fill down.");
            return;
          }
          const run = doc.runs.find((item) => item.id === focus.id);
          if (!run) return;
          setHint("");
          const visible = groups.flatMap((item) => item.runs.map((row) => row.id));
          onChange(fillDownVisible(doc, focus.column, visible, focus.id, fieldValue(run, focus.column), selected));
        }}>Fill down</button>
        <button type="button" className="btn" disabled={readOnly || !focus} onClick={() => setSeriesOpen(true)}>Series fill</button>
        <button type="button" className="btn" disabled={readOnly || selected.length === 0} onClick={() => setBulkOpen(true)}>Bulk edit</button>
        <button type="button" className="btn" disabled={readOnly} onClick={() => onChange(generateLabels(doc, selected))}>Generate labels</button>
        <button type="button" className="btn" disabled={readOnly} onClick={() => setTrunkOpen(true)}>Fiber trunk</button>
        <button type="button" className="btn" onClick={() => { setHiddenDraft(doc.hiddenColumns); setColumnsOpen(true); }}>Columns</button>
        {onLinkRacks ? (
          <button type="button" className="btn" disabled={readOnly} onClick={onLinkRacks}>
            Rack elevations{(doc.rackElevations?.length ?? 0) > 0 ? ` (${doc.rackElevations?.length})` : ""}
          </button>
        ) : null}
        <label className="cable-inline">
          Filter
          <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter cable runs" />
        </label>
        <label className="cable-inline">
          Group
          <select value={group} aria-label="Group cable runs" onChange={(event) => setGroup(event.target.value as GroupBy)}>
            <option value="none">None</option>
            <option value="room">Room</option>
            <option value="rack">Rack</option>
            <option value="panel">Panel</option>
          </select>
        </label>
        <label className="cable-inline">
          Pattern
          <input aria-label="Label pattern" readOnly={readOnly} value={doc.labelPattern} onChange={(event) => onChange({ ...doc, labelPattern: event.target.value })} />
        </label>
        <label className="cable-inline">
          Panel size
          <input aria-label="Panel size" readOnly={readOnly} inputMode="numeric" value={String(doc.panelSize)} onChange={(event) => onChange({ ...doc, panelSize: Number(event.target.value) || doc.panelSize })} />
        </label>
      </div>
      )}
      {hint ? <p className="cable-note" role="status">{hint}</p> : null}
      {doc.runs.length === 0 ? <p className="empty-state">No cable runs yet. Add a row, paste a spreadsheet, or generate from data.</p> : null}
      <div className="cable-table-scroll" ref={rowPager.attachScroll}>
        <table className="cable-table">
          <thead>
            <tr>
              {presenting ? null : <th scope="col"><span className="visually-hidden">Select</span></th>}
              {columns.map((column) => (
                <th key={column.id} scope="col" aria-sort={sort?.column === column.id ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    onClick={() => {
                      const direction = sort?.column === column.id && sort.direction === "asc" ? "desc" : "asc";
                      setSort({ column: column.id, direction });
                      if (!locked) onChange(sortRuns(doc, column.id, direction));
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
              const pageItems = item.runs.filter((row) => rowPager.pageKeys.has(row.id));
              return pageItems.length === 0 ? null : (
                <GroupRows
                  key={item.key || "all"}
                  groupKey={item.key}
                  columns={columns}
                  runs={pageItems}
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
                  circuits={circuits}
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
        selectLabel="Cable runs per page"
        navLabel="Cable run pages"
      />
      {columns.map((column) => (
        <datalist id={`${listId}-${column.id}`} key={column.id}>
          {(column.id === "circuit" ? circuitChoices(doc, circuits) : suggestions(doc, column.id)).map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      ))}
      <div role="status" aria-live="polite">
        {warnings.length > 0 ? (
          <div className="cable-warnings">
            {warnings.map((warning) => <p key={`${warning.runId}-${warning.message}`}>{warning.message}</p>)}
          </div>
        ) : null}
      </div>
      {columnsOpen ? (
        <Modal title="Columns" confirmLabel="Apply" onClose={() => setColumnsOpen(false)} onConfirm={() => { onChange({ ...doc, hiddenColumns: hiddenDraft }); setColumnsOpen(false); }}>
          <div className="cable-checks">
            {visibleColumns({ ...doc, hiddenColumns: [] }).map((column) => (
              <label key={column.id}>
                <input
                  type="checkbox"
                  checked={!hiddenDraft.includes(column.id)}
                  onChange={(event) => setHiddenDraft((current) => event.target.checked ? current.filter((id) => id !== column.id) : [...current, column.id])}
                />
                {column.label}
              </label>
            ))}
          </div>
        </Modal>
      ) : null}
      {bulkOpen ? (
        <Modal title="Bulk edit" confirmLabel="Apply" onClose={() => setBulkOpen(false)} onConfirm={() => { onChange(bulkEdit(doc, selected, { status: bulkStatus, media: bulkMedia })); setBulkOpen(false); }}>
          <label className="cable-field">Status
            <select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value)}>
              <option value="planned">Planned</option>
              <option value="installed">Installed</option>
              <option value="tested">Tested</option>
              <option value="abandoned">Abandoned</option>
            </select>
          </label>
          <label className="cable-field">Media
            <input value={bulkMedia} onChange={(event) => setBulkMedia(event.target.value)} placeholder="Leave blank to keep" />
          </label>
        </Modal>
      ) : null}
      {seriesOpen && focus ? (
        <Modal
          title="Series fill"
          confirmLabel="Fill"
          onClose={() => setSeriesOpen(false)}
          onConfirm={() => {
            const start = doc.runs.findIndex((run) => run.id === focus.id);
            const run = doc.runs[Math.max(0, start)];
            if (!run) return;
            const value = fieldValue(run, focus.column);
            onChange(seriesFill(doc, focus.column, Math.max(0, start), Number(seriesCount) || 1, value));
            setSeriesOpen(false);
          }}
        >
          <p>Fills downward from the selected cell. A value that ends in a number counts up, so port 1 becomes 1 through 48.</p>
          <label className="cable-field">Count
            <input inputMode="numeric" value={seriesCount} onChange={(event) => setSeriesCount(event.target.value)} />
          </label>
        </Modal>
      ) : null}
      {trunkOpen ? (
        <Modal
          title="Fiber trunk"
          confirmLabel="Add trunk"
          onClose={() => setTrunkOpen(false)}
          onConfirm={() => {
            onChange(addFiberTrunk(doc, {
              label: trunk.label,
              strands: Number(trunk.strands) || 1,
              media: trunk.media,
              connector: trunk.connector,
              source: { room: trunk.sourceRoom, panel: trunk.sourcePanel },
              destination: { room: trunk.destRoom, panel: trunk.destPanel },
            }));
            setTrunkOpen(false);
          }}
        >
          <div className="cable-form">
            <label>Label<input value={trunk.label} onChange={(event) => setTrunk({ ...trunk, label: event.target.value })} /></label>
            <label>Strands<input inputMode="numeric" value={trunk.strands} onChange={(event) => setTrunk({ ...trunk, strands: event.target.value })} /></label>
            <label>Media<input value={trunk.media} onChange={(event) => setTrunk({ ...trunk, media: event.target.value })} /></label>
            <label>Connector<input value={trunk.connector} onChange={(event) => setTrunk({ ...trunk, connector: event.target.value })} /></label>
            <label>Source room<input value={trunk.sourceRoom} onChange={(event) => setTrunk({ ...trunk, sourceRoom: event.target.value })} /></label>
            <label>Source panel<input value={trunk.sourcePanel} onChange={(event) => setTrunk({ ...trunk, sourcePanel: event.target.value })} /></label>
            <label>Destination room<input value={trunk.destRoom} onChange={(event) => setTrunk({ ...trunk, destRoom: event.target.value })} /></label>
            <label>Destination panel<input value={trunk.destPanel} onChange={(event) => setTrunk({ ...trunk, destPanel: event.target.value })} /></label>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

/** Circuit IDs from the library's inventories, then any other circuit the schedule already names. */
function circuitChoices(doc: CableMapDocument, circuits: CircuitDirectory | null): string[] {
  const known = circuits?.list ?? [];
  const seen = new Set(known.map((id) => circuitKey(id)));
  const own = suggestions(doc, "circuit").filter((value) => !seen.has(circuitKey(value)));
  return [...known, ...own];
}

function matches(run: { label: string; notes: string; source: { room: string; panel: string; port: string }; destination: { room: string; panel: string; port: string; outlet: string } }, filter: string): boolean {
  const needle = filter.trim().toLowerCase();
  if (!needle) return true;
  return JSON.stringify(run).toLowerCase().includes(needle);
}

function GroupRows({
  groupKey,
  columns,
  runs,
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
  circuits = null,
}: {
  groupKey: string;
  columns: { id: string; label: string }[];
  runs: CableMapDocument["runs"];
  selected: string[];
  listId: string;
  doc: CableMapDocument;
  onToggle: (id: string, on: boolean) => void;
  menu: RowMenu;
  onChange: (next: CableMapDocument) => void;
  onFocus: (focus: { id: string; column: string }) => void;
  onMove: (id: string, column: string, rowDelta: number, colDelta: number) => void;
  onPaste: (id: string, column: string, event: ClipboardEvent<HTMLInputElement>) => void;
  onCellDraft?: (runId: string, columnId: string, value: string, committed: string) => void;
  readOnly: boolean;
  presenting?: boolean;
  circuits?: CircuitDirectory | null;
}) {
  return (
    <>
      {groupKey ? (
        <tr className="cable-group">
          <th colSpan={columns.length + (presenting ? 0 : 1)} scope="colgroup">{groupKey}</th>
        </tr>
      ) : null}
      {runs.map((run) => (
        <tr key={run.id} {...menu.row(run.id, run.label || run.id)}>
          {presenting ? null : (
            <td>
              {menu.tools(
                run.id,
                run.label || run.id,
                <input type="checkbox" disabled={readOnly} aria-label={`Select ${run.label || run.id}`} checked={selected.includes(run.id)} onChange={(event) => onToggle(run.id, event.target.checked)} />,
              )}
            </td>
          )}
          {columns.map((column) => {
            const home = column.id === "circuit" && run.circuit ? circuits?.ids.get(circuitKey(run.circuit)) : undefined;
            return (
              <td key={column.id} className={column.id === "label" ? "cable-id-cell" : home ? "cable-circuit-cell" : undefined}>
                <CableCell
                  key={`${run.id}:${column.id}`}
                  runId={run.id}
                  columnId={column.id}
                  label={`${column.label} for ${run.label || run.id}`}
                  listId={`${listId}-${column.id}`}
                  readOnly={readOnly}
                  committed={fieldValue(run, column.id)}
                  onDraft={(value) => onCellDraft?.(run.id, column.id, value, fieldValue(run, column.id))}
                  onCommit={(value) => onChange(updateRun(doc, run.id, column.id, value))}
                  onFocus={() => onFocus({ id: run.id, column: column.id })}
                  onPaste={(event) => onPaste(run.id, column.id, event)}
                  onMove={(rowDelta, colDelta) => onMove(run.id, column.id, rowDelta, colDelta)}
                />
                {home ? (
                  <Link
                    className="fiber-circuit-open"
                    to={circuitInventoryEditHref(home.path)}
                    title={`Open ${home.id} in ${home.path}`}
                    aria-label={`Open ${home.id} in circuit inventory`}
                  >
                    Open in circuit inventory
                  </Link>
                ) : null}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

/** A schedule cell keeps keystrokes local until blur or Enter. */
function CableCell({
  runId,
  columnId,
  label,
  listId,
  readOnly,
  committed,
  onDraft,
  onCommit,
  onFocus,
  onPaste,
  onMove,
}: {
  runId: string;
  columnId: string;
  label: string;
  listId: string;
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
      data-cable-cell={`${runId}:${columnId}`}
      aria-label={label}
      list={listId}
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
