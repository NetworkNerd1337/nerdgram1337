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
import { useOpenHref } from "../hooks/useOpenHref";
import { useRowMenu, type RowMenu } from "../hooks/useRowMenu";
import { rowActionItems } from "../lib/rowActions";
import { racksEditHref } from "../lib/rackPaths";
import { NextFreeSubnetDialog } from "./NextFreeSubnetDialog";
import {
  COLUMN_CHOICES,
  IPPLAN_GROUP_CHOICES,
  addRow,
  addSubnetRows,
  approvedOverlapRows,
  bulkEditRows,
  deleteRows,
  duplicateRow,
  fillDownVisibleRows,
  filterRows,
  groupRows,
  moveRows,
  pasteVisibleRows,
  rowSuggestions,
  subnetFacts,
  subnetOverlaps,
  tableRowLabel,
  updateRow,
  validateIpPlan,
  type IpPlanGroupBy,
  type SubnetOverlap,
} from "../../../server/src/ipplans/grid.ts";
import {
  addHostRows,
  hostCounts,
  hostSubnetColumn,
  rackHostContext,
  rackDeviceSuggestions,
  rackHostCandidates,
} from "../../../server/src/ipplans/hosts.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import {
  IPPLAN_TABLE_SPECS,
  rowFieldValue,
  tableRows,
  visibleTableColumns,
  type IpPlanColumn,
  type IpPlanDocument,
  type IpPlanRow,
  type IpPlanTable,
} from "../../../server/src/ipplans/model.ts";
import { IPPLAN_ROWS_PAGE_KEY, PagerBar, TABLE_DEFAULT_PAGE_SIZE, addedId, rowIdOf, useRowPager } from "../components/SectionPager";
import { rowCellSelector } from "../lib/openAt";

/** Columns that hold more than one line. */
const MULTILINE: ReadonlySet<string> = new Set(["notes"]);

/** Fields Bulk edit offers, per table. Status is a choice list; the rest are text with suggestions. */
const BULK_FIELDS: Record<IpPlanTable, { id: string; label: string }[]> = {
  subnets: [
    { id: "vlan", label: "VLAN" },
    { id: "vrf", label: "VRF" },
    { id: "purpose", label: "Purpose" },
    { id: "dhcpServer", label: "DHCP server" },
    { id: "location", label: "Location" },
  ],
  vlans: [
    { id: "vrf", label: "VRF" },
    { id: "purpose", label: "Purpose" },
  ],
  hosts: [
    { id: "vrf", label: "VRF" },
    { id: "role", label: "Role" },
    { id: "device", label: "Device" },
  ],
};

const EMPTY_TEXT: Record<IpPlanTable, string> = {
  subnets: "No subnets yet. Add a subnet, or paste rows from a spreadsheet into the first cell.",
  vlans: "No VLANs yet. Add a VLAN, or paste rows from a spreadsheet into the first cell.",
  hosts: "No hosts yet. Add a host, paste rows from a spreadsheet into the first cell, or add the management addresses of linked rack devices.",
};

/** A rack elevation the plan links, as the editor loaded it. */
export type LinkedRack = { path: string; document: RackElevationDocument };

/** The rack elevation that lists a device, by lower-case name. The first rack wins. */
function deviceRackPaths(racks: readonly LinkedRack[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const rack of racks) {
    for (const device of rack.document.devices) {
      const name = device.name.trim().toLowerCase();
      if (name && !out.has(name)) out.set(name, rack.path);
    }
  }
  return out;
}

/** The other prefix of an overlap, from one row's side. */
function otherPrefix(overlap: SubnetOverlap, rowId: string, doc: IpPlanDocument): string {
  const otherId = overlap.a === rowId ? overlap.b : overlap.a;
  return doc.subnets.find((row) => row.id === otherId)?.prefix.trim() || overlap.prefixes.join(" and ");
}

/**
 * One table of an IP and VLAN plan as a grid: Subnets, VLANs, or Hosts. It
 * has the same tools as the other grids: add, copy, duplicate, delete, move,
 * fill down, bulk edit, columns, filter, and group. Subnet rows also show
 * their mask, usable hosts, and range, and mark overlaps that were allowed.
 * Host rows show the subnet that holds them and the linked rack that lists
 * their device.
 */
export function IpPlanTableGrid({
  doc,
  table,
  onChange,
  onRevokeOverlap,
  readOnly = false,
  presenting = false,
  onCellDraft,
  revealRowId,
  revealColumn = "",
  nextFreeRequest,
  onNextFreeHandled,
  linkedRacks = null,
  onLinkRacks,
}: {
  doc: IpPlanDocument;
  table: IpPlanTable;
  onChange: (next: IpPlanDocument) => void;
  /** Ask before an allowed overlap loses its approval. */
  onRevokeOverlap?: (overlap: SubnetOverlap) => void;
  readOnly?: boolean;
  /** Present hides the edit toolbar and the selection column. */
  presenting?: boolean;
  onCellDraft?: (table: IpPlanTable, rowId: string, columnId: string, value: string, committed: string) => void;
  /** A row a warning or a prefix link points at. Its page opens so the editor can focus it. */
  revealRowId?: string | null;
  /** The column to focus in that row. The first cell when it is blank or hidden. */
  revealColumn?: string;
  /** Open Next free subnet with this block and VRF, such as from the usage map. */
  nextFreeRequest?: { block?: string; vrf: string } | null;
  onNextFreeHandled?: () => void;
  /** Linked rack elevations, loaded. Null while loading or when the plan links none. */
  linkedRacks?: readonly LinkedRack[] | null;
  /** Open the rack elevation chooser. */
  onLinkRacks?: () => void;
}) {
  const spec = IPPLAN_TABLE_SPECS[table];
  const listId = useId();
  const [filter, setFilter] = useState("");
  const [group, setGroup] = useState<IpPlanGroupBy>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [focus, setFocus] = useState<{ id: string; column: string } | null>(null);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [hiddenDraft, setHiddenDraft] = useState<string[]>(doc.hiddenColumns[table]);
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [hint, setHint] = useState("");
  const [nextFree, setNextFree] = useState<{ block?: string; vrf: string } | null>(null);
  useEffect(() => {
    if (!nextFreeRequest || table !== "subnets" || readOnly) return;
    setNextFree(nextFreeRequest);
    onNextFreeHandled?.();
  }, [nextFreeRequest, onNextFreeHandled, readOnly, table]);
  const rows = tableRows(doc, table);
  /** A column a link names shows until the page or the Columns choice changes, even when the document hides it. */
  const [linkedColumn, setLinkedColumn] = useState({ table, id: revealColumn });
  const hiddenHere = doc.hiddenColumns[table].filter((id) => linkedColumn.table !== table || id !== linkedColumn.id);
  const columns = visibleTableColumns({ hiddenColumns: { ...doc.hiddenColumns, [table]: hiddenHere } }, table);
  const rackDocs = useMemo(() => (linkedRacks ?? []).map((rack) => rack.document), [linkedRacks]);
  const rackContext = useMemo(() => rackHostContext(rackDocs), [rackDocs]);
  const deviceRacks = useMemo(() => deviceRackPaths(linkedRacks ?? []), [linkedRacks]);
  const deviceNames = useMemo(() => rackDeviceSuggestions(rackDocs), [rackDocs]);
  const subnetOf = useMemo(() => (table === "hosts" ? hostSubnetColumn(doc) : undefined), [doc, table]);
  const hostsPerSubnet = useMemo(() => (table === "subnets" && doc.hosts.length > 0 ? hostCounts(doc) : null), [doc, table]);
  const warnings = useMemo(
    () => validateIpPlan(doc, rackContext).filter((warning) => warning.table === table),
    [doc, table, rackContext],
  );
  const approved = useMemo(() => (table === "subnets" ? approvedOverlapRows(doc) : new Map<string, SubnetOverlap[]>()), [doc, table]);
  const unapproved = useMemo(() => {
    const ids = new Set<string>();
    if (table !== "subnets") return ids;
    for (const item of subnetOverlaps(doc)) {
      if (item.approval) continue;
      ids.add(item.a);
      ids.add(item.b);
    }
    return ids;
  }, [doc, table]);
  const groups = useMemo(
    () => groupRows(filterRows(table, tableRows(doc, table), filter), group, subnetOf),
    [doc, table, filter, group, subnetOf],
  );
  const pageRows = useMemo(() => groups.flatMap((item) => item.rows), [groups]);
  const rowPager = useRowPager(pageRows, rowIdOf, { storageKey: IPPLAN_ROWS_PAGE_KEY, resetKey: `${table}\n${filter}\n${group}` });
  const rowsOf = (item: typeof doc) => tableRows(item, table);
  const { reveal } = rowPager;
  const revealSelector = revealRowId ? rowCellSelector("data-ipplan-cell", `${table}:${revealRowId}:`, columns, revealColumn) : "";
  useEffect(() => {
    if (revealRowId) reveal(revealRowId, revealSelector);
  }, [reveal, revealRowId, revealSelector]);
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
    rowPager.reveal(nextRow.id, `[data-ipplan-cell="${table}:${nextRow.id}:${nextColumn.id}"]`);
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
  const moveBlocked = readOnly || group !== "none" || filter.trim() !== "";
  const moveDisabled = moveBlocked || targetIds().length === 0;
  const openBulkEdit = () => {
    setBulkStatus("");
    setBulkPatch({});
    setBulkOpen(true);
  };
  const showFacts = table === "subnets";
  const showOverlap = showFacts && approved.size > 0;
  const showHostCount = hostsPerSubnet !== null;
  const showSubnet = table === "hosts";
  const showRack = showSubnet && deviceRacks.size > 0;
  const extraColumns = (showFacts ? 3 : 0) + (showOverlap ? 1 : 0) + (showHostCount ? 1 : 0) + (showSubnet ? 1 : 0) + (showRack ? 1 : 0);

  const addFromRacks = () => {
    const candidates = rackHostCandidates(doc, rackDocs);
    if (candidates.length === 0) {
      setHint("The linked rack elevations have no management addresses that are not already hosts.");
      return;
    }
    const next = addHostRows(
      doc,
      candidates.map((item) => ({ ...item, vrf: "", role: "Management", interface: "Mgmt" })),
    );
    setHint(`Added ${candidates.length} ${candidates.length === 1 ? "host" : "hosts"} from rack device management addresses.`);
    changeAndReveal(next, next.hosts[doc.hosts.length]?.id);
  };
  const openHref = useOpenHref();
  const rowMenu = useRowMenu({
    rows,
    selected,
    plural: spec.nounPlural,
    cell: "data-ipplan-cell",
    build: (ids, id, column) => {
      const row = rows.find((item) => item.id === id);
      if (!row || presenting) return [];
      const one = ids.length === 1;
      const rackPath = one && table === "hosts" ? deviceRacks.get((row.device ?? "").trim().toLowerCase()) : undefined;
      return rowActionItems({
        count: ids.length,
        open: [
          one && table === "subnets" && !readOnly && { label: "Next free subnet", onSelect: () => setNextFree({ vrf: row.vrf ?? "" }) },
          rackPath !== undefined && { label: "Open rack", onSelect: () => openHref(racksEditHref(rackPath)) },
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
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => changeAndReveal(addRow(doc, table))}>
            Add {spec.noun}
          </button>
          {table === "subnets" ? (
            <button
              type="button"
              className="btn"
              disabled={locked}
              onClick={() => {
                const row = focus ? doc.subnets.find((item) => item.id === focus.id) : undefined;
                setNextFree({ vrf: row?.vrf ?? "" });
              }}
            >
              Next free subnet
            </button>
          ) : null}
          {table === "hosts" && onLinkRacks ? (
            <button type="button" className="btn" disabled={locked} onClick={onLinkRacks}>
              Rack elevations{doc.rackElevations.length > 0 ? ` (${doc.rackElevations.length})` : ""}
            </button>
          ) : null}
          {table === "hosts" && rackDocs.length > 0 ? (
            <button type="button" className="btn" disabled={locked} onClick={addFromRacks}>
              Add from rack devices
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
          <label className="cable-inline">
            Filter
            <input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label={`Filter ${spec.nounPlural}`} />
          </label>
          <label className="cable-inline">
            Group
            <select value={group} aria-label={`Group ${spec.nounPlural}`} onChange={(event) => setGroup(event.target.value as IpPlanGroupBy)}>
              {IPPLAN_GROUP_CHOICES[table].map((choice) => (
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
        <table className={`cable-table rack-table ipplan-table ipplan-table-${table}`}>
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
              {showFacts ? (
                <>
                  <th scope="col" className="ipplan-fact-col" title="Worked out from the prefix.">
                    Mask
                  </th>
                  <th scope="col" className="ipplan-fact-col" title="Usable host addresses, worked out from the prefix.">
                    Usable
                  </th>
                  <th scope="col" className="ipplan-fact-col" title="First and last usable address.">
                    Usable range
                  </th>
                </>
              ) : null}
              {showHostCount ? (
                <th scope="col" className="ipplan-fact-col" title="Host rows in this subnet.">
                  Hosts
                </th>
              ) : null}
              {showOverlap ? (
                <th scope="col" className="ipplan-fact-col">
                  Overlap
                </th>
              ) : null}
              {showSubnet ? (
                <th scope="col" className="ipplan-fact-col" title="The smallest subnet in the host's VRF that holds the address.">
                  Subnet
                </th>
              ) : null}
              {showRack ? (
                <th scope="col" className="ipplan-fact-col" title="The linked rack elevation that lists the device.">
                  Rack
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
                  showFacts={showFacts}
                  showOverlap={showOverlap}
                  hostsPerSubnet={hostsPerSubnet}
                  subnetOf={subnetOf}
                  deviceRacks={showRack ? deviceRacks : null}
                  extraColumns={extraColumns}
                  approved={approved}
                  unapproved={unapproved}
                  onRevokeOverlap={onRevokeOverlap}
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
              {rowSuggestions(doc, table, column.id, table === "hosts" && column.id === "device" ? deviceNames : []).map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
          ))}
      <div role="status" aria-live="polite">
        {warnings.length > 0 ? (
          <div className="cable-warnings">
            {warnings.map((warning, index) => (
              <p key={`${warning.rowId}-${index}`}>{warning.message}</p>
            ))}
          </div>
        ) : null}
      </div>
      {nextFree && !locked ? (
        <NextFreeSubnetDialog
          doc={doc}
          initialBlock={nextFree.block}
          initialVrf={nextFree.vrf}
          onClose={() => setNextFree(null)}
          onAdd={(prefixes, vrf) => {
            const next = addSubnetRows(doc, prefixes, vrf);
            changeAndReveal(next, next.subnets[doc.subnets.length]?.id);
            setNextFree(null);
          }}
        />
      ) : null}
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
                {rowSuggestions(doc, table, field.id, table === "hosts" && field.id === "device" ? deviceNames : []).map((value) => (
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
  showFacts,
  showOverlap,
  hostsPerSubnet,
  subnetOf,
  deviceRacks,
  extraColumns,
  approved,
  unapproved,
  onRevokeOverlap,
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
  table: IpPlanTable;
  columns: IpPlanColumn[];
  rows: IpPlanRow[];
  selected: string[];
  listId: string;
  doc: IpPlanDocument;
  showFacts: boolean;
  showOverlap: boolean;
  hostsPerSubnet: ReadonlyMap<string, number> | null;
  subnetOf?: ReadonlyMap<string, string>;
  deviceRacks: ReadonlyMap<string, string> | null;
  extraColumns: number;
  approved: Map<string, SubnetOverlap[]>;
  unapproved: Set<string>;
  onRevokeOverlap?: (overlap: SubnetOverlap) => void;
  onToggle: (id: string, on: boolean) => void;
  menu: RowMenu;
  onChange: (next: IpPlanDocument) => void;
  onFocus: (focus: { id: string; column: string }) => void;
  onMove: (id: string, column: string, rowDelta: number, colDelta: number) => void;
  onPaste: (id: string, column: string, event: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onCellDraft?: (table: IpPlanTable, rowId: string, columnId: string, value: string, committed: string) => void;
  readOnly: boolean;
  presenting?: boolean;
}) {
  const nameColumn = IPPLAN_TABLE_SPECS[table].keyColumn;
  return (
    <>
      {groupKey ? (
        <tr className="cable-group">
          <th colSpan={columns.length + (presenting ? 0 : 1) + extraColumns} scope="colgroup">
            {groupKey} ({rows.length})
          </th>
        </tr>
      ) : null}
      {rows.map((row) => {
        const name = tableRowLabel(doc, table, row.id);
        const status = (row.status ?? "").trim().toLowerCase().replace(/\s+/g, "-");
        const allowed = approved.get(row.id) ?? [];
        const rowClass = allowed.length > 0 ? "ipplan-row-overlap-approved" : unapproved.has(row.id) ? "ipplan-row-overlap" : undefined;
        const facts = showFacts ? subnetFacts({ prefix: row.prefix ?? "", dhcpStart: row.dhcpStart ?? "", dhcpEnd: row.dhcpEnd ?? "" }) : null;
        return (
          <tr key={row.id} data-status={status || undefined} className={rowClass} {...menu.row(row.id, name)}>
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
              <td key={column.id} className={column.id === nameColumn ? "cable-id-cell" : undefined}>
                <IpPlanCell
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
            {facts ? (
              <>
                <td className="ipplan-fact-col">{facts.mask}</td>
                <td className="ipplan-fact-col">{facts.usable}</td>
                <td className="ipplan-fact-col">
                  {facts.firstUsable && facts.lastUsable ? `${facts.firstUsable} – ${facts.lastUsable}` : ""}
                </td>
              </>
            ) : null}
            {hostsPerSubnet ? <td className="ipplan-fact-col">{hostsPerSubnet.get(row.id) ?? 0}</td> : null}
            {showOverlap ? (
              <td className="ipplan-fact-col">
                {allowed.map((overlap) => {
                  const other = otherPrefix(overlap, row.id, doc);
                  const note = overlap.approval?.note.trim();
                  const when = overlap.approval?.approvedAt.slice(0, 10) ?? "";
                  return (
                    <span key={overlap.prefixes.join("|")} className="ipplan-overlap-cell">
                      <span
                        className="ipplan-overlap-badge"
                        title={`Overlaps ${other}. Allowed ${when}${note ? `: ${note}` : "."}`}
                      >
                        Overlap allowed · {other}
                      </span>
                      {presenting || readOnly || !onRevokeOverlap ? null : (
                        <button
                          type="button"
                          className="btn btn-ghost"
                          aria-label={`Revoke the overlap approval for ${overlap.prefixes.join(" and ")}`}
                          onClick={() => onRevokeOverlap(overlap)}
                        >
                          Revoke
                        </button>
                      )}
                    </span>
                  );
                })}
              </td>
            ) : null}
            {subnetOf ? <td className="ipplan-fact-col ipplan-mono">{subnetOf.get(row.id) ?? ""}</td> : null}
            {deviceRacks ? (
              <td className="ipplan-rack-col">
                <RackLink device={row.device ?? ""} deviceRacks={deviceRacks} presenting={presenting} />
              </td>
            ) : null}
          </tr>
        );
      })}
    </>
  );
}

/** Open rack: the linked rack elevation that lists the host's device. */
function RackLink({ device, deviceRacks, presenting }: { device: string; deviceRacks: ReadonlyMap<string, string>; presenting: boolean }) {
  const name = device.trim();
  const rackPath = name ? deviceRacks.get(name.toLowerCase()) : undefined;
  if (!rackPath) return null;
  const file = rackPath.split("/").pop() ?? rackPath;
  if (presenting) return <span>{file}</span>;
  return (
    <Link className="ipplan-rack-link" to={racksEditHref(rackPath)} aria-label={`Open rack elevation ${file} for ${name}`} title={rackPath}>
      Open rack
    </Link>
  );
}

/**
 * A cell keeps keystrokes local until blur or Enter. A multi-line cell is a
 * text area: Enter adds a line, and Ctrl+Enter or Cmd+Enter commits.
 */
function IpPlanCell({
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
    "data-ipplan-cell": cellId,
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
