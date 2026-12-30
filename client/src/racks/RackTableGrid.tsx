import { CheckWarnings } from "../components/CheckWarnings";
import {
  Fragment,
  useEffect,
  useId,
  useMemo,
  useState,
  type ClipboardEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { Modal } from "../components/Modal";
import { useRowMenu, type RowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import { ipPlanEditHref } from "../lib/ipPlanPaths";
import { libraryEditHref } from "../lib/circuitPaths";
import { targetSearch } from "../lib/valueFindMatches";
import type { PortLink, PortUsage } from "../../../server/src/racks/portLinks.ts";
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
  type RackPort,
  type RackTable,
  type RackTableRow,
} from "../../../server/src/racks/model.ts";
import { portCounts, portDeviceKey, portOnDevice, roleHasPorts } from "../../../server/src/racks/ports.ts";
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
  ports: [
    { id: "description", label: "Description" },
    { id: "type", label: "Type" },
    { id: "speed", label: "Speed" },
    { id: "mode", label: "Mode" },
    { id: "vlan", label: "VLAN" },
    { id: "taggedVlans", label: "Tagged VLANs" },
    { id: "portChannel", label: "Port channel" },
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
  ports: "No ports yet. Choose Add ports to fill a device from a pattern such as Gi1/0/1-48, or add one port and paste rows from a spreadsheet into its first cell.",
  pdus: "No PDUs yet. Add a PDU, or paste rows from a spreadsheet into the first cell.",
};

/**
 * One table of a rack elevation as a grid: Racks, Devices, Ports, or PDUs. It has the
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
  onImpact,
  planWarnings,
  portUse = null,
  portUseError = "",
  openAt = null,
  onOpened,
  portDevice = "",
  onPortDevice,
  onAddPorts,
  onFindPort,
  onFindSpace,
}: {
  doc: RackElevationDocument;
  table: RackTable;
  onChange: (next: RackElevationDocument) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and the selection column. */
  presenting?: boolean;
  onCellDraft?: (table: RackTable, rowId: string, columnId: string, value: string, committed: string) => void;
  /** Open the Impact view on a row. Left out when the document has no file yet. */
  onImpact?: (kind: "device" | "pdu", id: string) => void;
  /** The cable runs and circuits on each port, from the saved document. */
  portUse?: PortUsage | null;
  portUseError?: string;
  /** Device address and port VLAN warnings from the IP and VLAN plans that link this rack elevation. */
  planWarnings?: readonly RackPlanWarning[];
  /** The row and column a link names: its page opens and the cell takes focus. */
  openAt?: OpenAt | null;
  onOpened?: () => void;
  /** The device whose ports the Ports grid shows, by row id. Blank shows every device. */
  portDevice?: string;
  /** Show one device's ports. The Devices grid's port counts use it too. */
  onPortDevice?: (deviceId: string) => void;
  /** Open Add ports for a device. Blank lets the dialog choose. */
  onAddPorts?: (deviceId: string) => void;
  /** Open Find a free port, on the device that is showing. */
  onFindPort?: (deviceId: string) => void;
  onFindSpace?: () => void;
}) {
  const spec = RACK_TABLE_SPECS[table];
  const listId = useId();
  const [filter, setFilter] = useState("");
  const [group, setGroup] = useState<RackGroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const impactId = selected.length === 1 ? selected[0] : focus?.id;
  const impactKind = table === "devices" ? "device" : table === "pdus" ? "pdu" : null;
  const impactRow = impactKind ? (doc[table === "pdus" ? "pdus" : "devices"].find((row) => row.id === impactId && row.name.trim())?.id ?? "") : "";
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
  const fromPlans = (planWarnings ?? []).filter((warning) => table === (warning.portId ? "ports" : "devices"));
  const fromLinks = table === "ports" ? (portUse?.warnings ?? []) : [];
  const links = useMemo(() => (table === "ports" && portUse ? new Map(portUse.ports.map((port) => [port.portId, port.links])) : null), [table, portUse]);
  const device = table === "ports" && portDevice ? doc.devices.find((item) => item.id === portDevice) : undefined;
  const counts = useMemo(() => portCounts(doc), [doc]);
  const groups = useMemo(() => {
    const all = tableRows(doc, table);
    const shown = device ? all.filter((row) => portOnDevice(row as RackPort, device)) : all;
    return groupRows(filterRows(table, shown, filter), group);
  }, [doc, table, filter, group, device]);
  const pageRows = useMemo(() => groups.flatMap((item) => item.rows), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: RACK_ROWS_PAGE_KEY, resetKey: `${table}\n${filter}\n${group}\n${device?.id ?? ""}` });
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
    onChange(pasteVisibleRows(doc, table, columns.map((item) => item.id), visibleIds(), id, Math.max(0, columnIndex), text, device ? { rack: device.rack.trim(), device: device.name.trim() } : {}));
  };

  const locked = readOnly || presenting;
  const filtered = filter.trim() !== "" && groups.every((item) => item.rows.length === 0) && rows.length > 0;
  const moveBlocked = readOnly || group !== "none" || filter.trim() !== "";
  const moveDisabled = moveBlocked || targetIds().length === 0;
  const openBulkEdit = () => {
    setBulkStatus("");
    setBulkPatch({});
    setBulkOpen(true);
  };
  const showUnits = table === "devices";
  // The port count sits by the device name, where it is on screen without scrolling.
  const portsAfter = table !== "devices" && !links ? "" : columns.some((column) => column.id === "name") ? "name" : (columns.at(-1)?.id ?? "");
  const deviceEmpty = Boolean(device) && !filter.trim() && pageRows.length === 0;
  const rowMenu = useRowMenu({
    rows,
    selected,
    plural: spec.nounPlural,
    cell: "data-rack-cell",
    build: (ids, id, column) => {
      const row = rows.find((item) => item.id === id);
      if (!row || presenting) return [];
      const one = ids.length === 1;
      const named = one && (row.name ?? "").trim() !== "";
      const portTotal = named && table === "devices" ? (counts.get(portDeviceKey(row.rack ?? "", row.name ?? "")) ?? 0) : 0;
      return rowActionItems({
        count: ids.length,
        open: [
          named && onImpact && impactKind && { label: "Impact", onSelect: () => onImpact(impactKind, id) },
          portTotal > 0 && onPortDevice && { label: "Show ports", onSelect: () => onPortDevice(id) },
          named && table === "devices" && portTotal === 0 && !readOnly && onAddPorts && roleHasPorts(row.role ?? "") && { label: "Add ports", onSelect: () => onAddPorts(id) },
        ],
        ...(readOnly
          ? {}
          : {
              duplicate: () => changeAndReveal(ids.reduce((next, item) => duplicateRow(next, table, item), doc)),
              fillDown: {
                column: columns.find((item) => item.id === column)?.label,
                run: () => onChange(fillDownVisibleRows(doc, table, column, visibleIds(), id, rowFieldValue(row, column), one ? [] : ids)),
              },
              move: moveBlocked ? undefined : (direction) => changeAndReveal(moveRows(doc, table, ids, direction), ids[0]),
              bulkEdit: openBulkEdit,
              remove: () => {
                onChange(deleteRows(doc, table, ids));
                setSelected((current) => current.filter((item) => !ids.includes(item)));
              },
            }),
      });
    },
  });

  return (
    <div className="cable-grid-wrap">
      {presenting ? null : (
        <div className="cable-toolbar" role="toolbar" aria-label={`${spec.label} tools`}>
          {table === "ports" ? (
            <button type="button" className="btn btn-primary" disabled={locked} onClick={() => onAddPorts?.(device?.id ?? "")}>
              Add ports
            </button>
          ) : null}
          <button
            type="button"
            className={table === "ports" ? "btn" : "btn btn-primary"}
            disabled={locked}
            onClick={() => changeAndReveal(addRow(doc, table, device))}
          >
            Add {table === "ports" ? "one port" : spec.noun}
          </button>
          {table === "ports" && onFindPort ? (
            <button type="button" className="btn" onClick={() => onFindPort(device?.id ?? "")}>
              Find a free port
            </button>
          ) : null}
          {table === "devices" && onFindSpace ? (
            <button type="button" className="btn" onClick={onFindSpace}>
              Find rack space
            </button>
          ) : null}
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
          {onImpact && impactKind ? (
            <button type="button" className="btn" disabled={!impactRow} onClick={() => onImpact(impactKind, impactRow)}>
              Impact
            </button>
          ) : null}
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
          {table === "ports" ? (
            <label className="cable-inline">
              Device
              <select value={device?.id ?? ""} onChange={(event) => {
                  setSelected([]);
                  onPortDevice?.(event.target.value);
                }}>
                <option value="">Every device</option>
                {doc.devices
                  .filter((item) => item.name.trim() && (item.id === portDevice || counts.has(portDeviceKey(item.rack, item.name))))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {[item.name.trim(), item.rack.trim()].filter(Boolean).join(" · ")} ({counts.get(portDeviceKey(item.rack, item.name)) ?? 0})
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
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
      {table === "ports" && portUseError ? (
        <div className="error-banner" role="alert">
          The cable maps and circuits on these ports could not be read. {portUseError}
        </div>
      ) : null}
      {hint ? <p className="cable-note" role="status">{hint}</p> : null}
      {rows.length === 0 ? <p className="empty-state">{EMPTY_TEXT[table]}</p> : null}
      {rows.length > 0 && deviceEmpty ? <p className="empty-state">No ports on {device?.name.trim()} yet. Choose Add ports.</p> : null}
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
                <Fragment key={column.id}>
                  <th scope="col">{column.label}</th>
                  {column.id === portsAfter ? (
                    links ? (
                      <th scope="col" className="port-links-col" title="The cable runs and circuits that name this port.">
                        Connected to
                      </th>
                    ) : (
                      <th scope="col" className="rack-units-col" title="Ports recorded on the Ports tab.">
                        Ports
                      </th>
                    )
                  ) : null}
                </Fragment>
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
                  portsAfter={portsAfter}
                  counts={counts}
                  links={links}
                  onPortDevice={onPortDevice}
                  onAddPorts={onAddPorts}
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
      <CheckWarnings doc={doc} count={warnings.length + fromPlans.length + fromLinks.length} onChange={locked ? undefined : onChange}>
        {warnings.map((warning, index) => (
          <p key={`${warning.rowId}-${index}`}>{warning.message}</p>
        ))}
        {fromLinks.map((warning, index) => (
          <p key={`link-${index}`}>
            {warning.message}{" "}
            <Link className="rack-plan-open" to={portLinkHref(warning.link)} aria-label={`Open ${warning.link.name} at ${warning.link.where}`}>
              Open {warning.link.where}
            </Link>
          </p>
        ))}
        {fromPlans.map((warning, index) => (
          <p key={`plan-${warning.deviceId}-${index}`}>
            {warning.message}{" "}
            <Link className="rack-plan-open" to={ipPlanEditHref(warning.planPath)} aria-label={`Open ${warning.planName} in IP plan`}>
              Open in IP plan
            </Link>
          </p>
        ))}
      </CheckWarnings>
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
  portsAfter,
  counts,
  links,
  onPortDevice,
  onAddPorts,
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
  table: RackTable;
  columns: RackColumn[];
  rows: RackTableRow[];
  selected: string[];
  listId: string;
  doc: RackElevationDocument;
  showUnits: boolean;
  /** The column a device's port count follows. Blank in the other tables. */
  portsAfter: string;
  /** What each port connects to. Null outside the Ports grid. */
  links: ReadonlyMap<string, readonly PortLink[]> | null;
  counts: ReadonlyMap<string, number>;
  onPortDevice?: (deviceId: string) => void;
  onAddPorts?: (deviceId: string) => void;
  onToggle: (id: string, on: boolean) => void;
  menu: RowMenu;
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
          <th colSpan={columns.length + (presenting ? 0 : 1) + (showUnits ? 1 : 0) + (portsAfter ? 1 : 0)} scope="colgroup">
            {groupKey} ({rows.length})
          </th>
        </tr>
      ) : null}
      {rows.map((row) => {
        const name = tableRowLabel(doc, table, row.id);
        const status = (row.status ?? "").trim().toLowerCase().replace(/\s+/g, "-");
        return (
          <tr key={row.id} data-status={status || undefined} {...menu.row(row.id, name)}>
            {presenting ? null : (
              <td>
                {menu.tools(
                  row.id,
                  name,
                  <input
                    type="checkbox"
                    disabled={readOnly}
                    aria-label={`Select ${name}`}
                    checked={selected.includes(row.id)}
                    onChange={(event) => onToggle(row.id, event.target.checked)}
                  />,
                )}
              </td>
            )}
            {columns.map((column) => (
              <Fragment key={column.id}>
                <td className={column.id === nameColumn ? "cable-id-cell" : undefined}>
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
              {column.id === portsAfter && links ? (
                <td className="port-links-col">
                  <PortLinks links={links.get(row.id) ?? []} />
                </td>
              ) : column.id === portsAfter ? (
                <td className="rack-units-col">
                    <DevicePorts
                      row={row}
                      count={counts.get(portDeviceKey(row.rack ?? "", row.name ?? "")) ?? 0}
                      readOnly={readOnly}
                      onOpen={presenting ? undefined : onPortDevice}
                      onAdd={onAddPorts}
                    />
                  </td>
                ) : null}
              </Fragment>
            ))}
            {showUnits ? <td className="rack-units-col">{deviceUnits(doc, row.id)}</td> : null}
          </tr>
        );
      })}
    </>
  );
}

/** A device's port count, which opens its ports, or Add ports when it has none and its role has ports. */
function DevicePorts({
  row,
  count,
  readOnly,
  onOpen,
  onAdd,
}: {
  row: RackTableRow;
  count: number;
  readOnly: boolean;
  onOpen?: (deviceId: string) => void;
  onAdd?: (deviceId: string) => void;
}) {
  const name = (row.name ?? "").trim();
  if (!name) return null;
  if (count > 0) {
    if (!onOpen) return <>{count}</>;
    return (
      <button type="button" className="rack-ports-button" aria-label={`Show ${count} ${count === 1 ? "port" : "ports"} on ${name}`} onClick={() => onOpen(row.id)}>
        {count}
      </button>
    );
  }
  if (readOnly || !onAdd || !roleHasPorts(row.role ?? "")) return null;
  return (
    <button type="button" className="rack-ports-button" aria-label={`Add ports to ${name}`} onClick={() => onAdd(row.id)}>
      Add ports
    </button>
  );
}

function portLinkHref(link: PortLink): string {
  return libraryEditHref(link.path) + targetSearch(link.target);
}

/** Connections shown on one port before the rest are only counted. */
const SHOWN_LINKS = 2;

/** The cable runs and circuits on a port, each a link to its row. */
function PortLinks({ links }: { links: readonly PortLink[] }) {
  return links.length === 0 ? null : (
    <span className="port-links">
      {links.slice(0, SHOWN_LINKS).map((link, index) => (
        <Link
          key={`${link.path}:${link.where}:${index}`}
          to={portLinkHref(link)}
          title={`${link.where} in ${link.name}`}
          aria-label={`Open ${link.where} in ${link.name}${link.far ? `, to ${link.far}` : ""}`}
        >
          {link.where.replace(/^(?:Cable|Circuit) /, "")}
          {link.far ? ` → ${link.far}` : ""}
        </Link>
      ))}
      {links.length > SHOWN_LINKS ? <span title={links.slice(SHOWN_LINKS).map((link) => link.where).join(", ")}>+{links.length - SHOWN_LINKS} more</span> : null}
    </span>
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
