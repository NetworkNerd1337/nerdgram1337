import {
  formatCount,
  formatIp,
  maskText,
  parseIpAddress,
  parsePrefix,
  parseRanges,
  prefixContainsAddress,
  prefixContainsPrefix,
  prefixFirst,
  prefixLast,
  prefixSize,
  rangeHolds,
  rangeInsidePrefix,
  rangesIntersect,
  usableRange,
  type IpFamily,
  type IpPrefix,
} from "./address.js";
import { checkHosts, compareHosts, hostSubnets, nextFreeHostAddress, type HostCheckContext } from "./hosts.js";
import {
  HOST_ROLE_CHOICES,
  IPPLAN_STATUS_CHOICES,
  IPPLAN_TABLE_SPECS,
  SUBNET_PURPOSE_CHOICES,
  VLAN_PURPOSE_CHOICES,
  approvalKey,
  blankRow,
  rowFieldValue,
  tableRowId,
  tableRows,
  withRowField,
  withTableRows,
  type IpPlanDocument,
  type IpPlanHost,
  type IpPlanRow,
  type IpPlanSubnet,
  type IpPlanTable,
  type IpPlanWarning,
  type OverlapApproval,
} from "./model.js";

export type IpPlanGroupBy = "none" | "vlan" | "vrf" | "purpose" | "status" | "location" | "subnet" | "role" | "device";

/** Group choices for each grid. */
export const IPPLAN_GROUP_CHOICES: Record<IpPlanTable, { id: IpPlanGroupBy; label: string }[]> = {
  subnets: [
    { id: "none", label: "None" },
    { id: "vrf", label: "VRF" },
    { id: "vlan", label: "VLAN" },
    { id: "purpose", label: "Purpose" },
    { id: "status", label: "Status" },
    { id: "location", label: "Location" },
  ],
  vlans: [
    { id: "none", label: "None" },
    { id: "vrf", label: "VRF" },
    { id: "purpose", label: "Purpose" },
    { id: "status", label: "Status" },
  ],
  hosts: [
    { id: "none", label: "None" },
    { id: "subnet", label: "Subnet" },
    { id: "vrf", label: "VRF" },
    { id: "role", label: "Role" },
    { id: "device", label: "Device" },
    { id: "status", label: "Status" },
  ],
};

/** Suggestions each column offers before the values a document already uses. */
export const COLUMN_CHOICES: Record<IpPlanTable, Record<string, readonly string[]>> = {
  subnets: {
    purpose: SUBNET_PURPOSE_CHOICES,
    status: IPPLAN_STATUS_CHOICES,
  },
  vlans: {
    purpose: VLAN_PURPOSE_CHOICES,
    status: IPPLAN_STATUS_CHOICES,
  },
  hosts: {
    role: HOST_ROLE_CHOICES,
    status: IPPLAN_STATUS_CHOICES,
  },
};

const VLAN_MIN = 1;
const VLAN_MAX = 4094;

/** A VLAN ID from a cell, or null when it is not a whole number from 1 to 4094. */
export function readVlanId(value: string): number | null {
  const text = value.trim();
  if (!/^\d{1,4}$/.test(text)) return null;
  const id = Number(text);
  return id >= VLAN_MIN && id <= VLAN_MAX ? id : null;
}

/** VRF names compare without case. Blank is the global table. */
export function vrfKey(value: string): string {
  return value.trim().toLowerCase();
}

export function vrfLabel(value: string): string {
  return value.trim() || "Global";
}

export function nextRowId(doc: IpPlanDocument, table: IpPlanTable): string {
  const rows = tableRows(doc, table);
  const used = new Set(rows.map((row) => row.id));
  let index = rows.length;
  let id = tableRowId(table, index);
  while (used.has(id)) {
    index += 1;
    id = tableRowId(table, index);
  }
  return id;
}

/** The next VLAN ID after the last one, skipping IDs already used. */
export function nextVlanId(doc: IpPlanDocument): string {
  const used = new Set(doc.vlans.map((vlan) => readVlanId(vlan.vlanId)).filter((id): id is number => id !== null));
  const last = [...doc.vlans].reverse().map((vlan) => readVlanId(vlan.vlanId)).find((id) => id !== null);
  let id = last ? last + 1 : 10;
  while (used.has(id) && id <= VLAN_MAX) id += 1;
  return id <= VLAN_MAX ? String(id) : "";
}

/**
 * The block right after the last subnet, the same size, in the same VRF.
 * Blank when that block would leave the address family or overlap a subnet.
 */
export function nextSubnetPrefix(doc: IpPlanDocument): string {
  const last = doc.subnets[doc.subnets.length - 1];
  const prefix = last ? parsePrefix(last.prefix) : null;
  if (!last || !prefix) return "";
  const network = prefixLast(prefix) + 1n;
  const bits = prefix.family === 4 ? 32 : 128;
  if (network >= 1n << BigInt(bits)) return "";
  const candidate = parsePrefix(`${formatIp(prefix.family, network)}/${prefix.length}`);
  if (!candidate) return "";
  const vrf = vrfKey(last.vrf);
  const taken = doc.subnets.some((row) => {
    const other = parsePrefix(row.prefix);
    return other !== null && vrfKey(row.vrf) === vrf && prefixFirst(other) <= prefixLast(candidate) && prefixFirst(candidate) <= prefixLast(other);
  });
  return taken ? "" : candidate.text;
}

/**
 * A new row goes at the end. A subnet keeps the last row's VRF and gets the
 * next block of the same size. A VLAN gets the next free ID and the last
 * row's VRF.
 */
export function addRow(doc: IpPlanDocument, table: IpPlanTable): IpPlanDocument {
  const rows = tableRows(doc, table);
  const last = rows[rows.length - 1];
  const row = blankRow(table, nextRowId(doc, table));
  if (table === "hosts") {
    row.vrf = last?.vrf ?? "";
    row.status = "Planned";
    const subnet = last ? hostSubnets(doc).get(last.id) : undefined;
    if (subnet) row.address = nextFreeHostAddress(doc, subnet) ?? "";
  } else if (table === "subnets") {
    row.prefix = nextSubnetPrefix(doc);
    row.vrf = last?.vrf ?? "";
    row.status = "Planned";
  } else {
    row.vlanId = nextVlanId(doc);
    row.vrf = last?.vrf ?? "";
    row.status = "Planned";
  }
  return withTableRows(doc, table, [...rows, row]);
}

/** New subnet rows at the end of the table, one per prefix, in this VRF. Every other column starts blank and the status is Planned. */
export function addSubnetRows(doc: IpPlanDocument, prefixes: readonly string[], vrf: string): IpPlanDocument {
  let next = doc;
  for (const prefix of prefixes) {
    const row = blankRow("subnets", nextRowId(next, "subnets"));
    row.prefix = prefix;
    row.vrf = vrf.trim();
    row.status = "Planned";
    next = withTableRows(next, "subnets", [...next.subnets, row]);
  }
  return next;
}

/** A copy goes right below the source row. A subnet copy starts with no prefix, so it cannot overlap the source. */
export function duplicateRow(doc: IpPlanDocument, table: IpPlanTable, id: string): IpPlanDocument {
  const rows = tableRows(doc, table);
  const index = rows.findIndex((row) => row.id === id);
  const source = rows[index];
  if (index < 0 || !source) return doc;
  const copy: IpPlanRow = { ...source, id: nextRowId(doc, table) };
  if (table === "subnets") copy.prefix = "";
  else if (table === "hosts") copy.address = "";
  else copy.vlanId = nextVlanId(doc);
  const next = [...rows];
  next.splice(index + 1, 0, copy);
  return withTableRows(doc, table, next);
}

export function deleteRows(doc: IpPlanDocument, table: IpPlanTable, ids: readonly string[]): IpPlanDocument {
  const drop = new Set(ids);
  return withTableRows(
    doc,
    table,
    tableRows(doc, table).filter((row) => !drop.has(row.id)),
  );
}

/**
 * Change one cell. Changing a VLAN ID changes it on the subnets that use it
 * too, unless another VLAN row still has the old ID.
 */
export function updateRow(doc: IpPlanDocument, table: IpPlanTable, id: string, column: string, value: string): IpPlanDocument {
  const rows = tableRows(doc, table);
  const before = rows.find((row) => row.id === id);
  let next = withTableRows(
    doc,
    table,
    rows.map((row) => (row.id === id ? withRowField(table, row, column, value) : row)),
  );
  if (!before || table !== "vlans" || column !== "vlanId") return next;
  const oldId = readVlanId(before.vlanId ?? "");
  const newId = readVlanId(value);
  if (oldId === null || newId === null || oldId === newId) return next;
  const stillUsed = next.vlans.some((vlan) => vlan.id !== id && readVlanId(vlan.vlanId) === oldId);
  if (stillUsed) return next;
  next = {
    ...next,
    subnets: next.subnets.map((subnet) => (readVlanId(subnet.vlan) === oldId ? { ...subnet, vlan: String(newId) } : subnet)),
  };
  return next;
}

/** Move the chosen rows one place up or down, as a block that keeps its own order. */
export function moveRows(doc: IpPlanDocument, table: IpPlanTable, ids: readonly string[], direction: "up" | "down"): IpPlanDocument {
  const chosen = new Set(ids);
  const rows = [...tableRows(doc, table)];
  if (direction === "up") {
    for (let index = 1; index < rows.length; index += 1) {
      if (chosen.has(rows[index]!.id) && !chosen.has(rows[index - 1]!.id)) {
        [rows[index - 1], rows[index]] = [rows[index]!, rows[index - 1]!];
      }
    }
  } else {
    for (let index = rows.length - 2; index >= 0; index -= 1) {
      if (chosen.has(rows[index]!.id) && !chosen.has(rows[index + 1]!.id)) {
        [rows[index], rows[index + 1]] = [rows[index + 1]!, rows[index]!];
      }
    }
  }
  return withTableRows(doc, table, rows);
}

/** Sort subnets by VRF, then address family, then address; VLANs by VRF, then ID. Rows that do not parse go last, in their order. */
export function sortRows(doc: IpPlanDocument, table: IpPlanTable): IpPlanDocument {
  const rows = tableRows(doc, table).map((row, index) => ({ row, index }));
  if (table === "hosts") {
    rows.sort((a, b) => compareHosts(a.row as IpPlanHost, b.row as IpPlanHost) || a.index - b.index);
  } else if (table === "subnets") {
    rows.sort((a, b) => {
      const pa = parsePrefix(a.row.prefix ?? "");
      const pb = parsePrefix(b.row.prefix ?? "");
      if (!pa || !pb) return pa ? -1 : pb ? 1 : a.index - b.index;
      const vrf = vrfKey(a.row.vrf ?? "").localeCompare(vrfKey(b.row.vrf ?? ""));
      if (vrf !== 0) return vrf;
      if (pa.family !== pb.family) return pa.family - pb.family;
      if (pa.network !== pb.network) return pa.network < pb.network ? -1 : 1;
      return pa.length - pb.length;
    });
  } else {
    rows.sort((a, b) => {
      const ia = readVlanId(a.row.vlanId ?? "");
      const ib = readVlanId(b.row.vlanId ?? "");
      if (ia === null || ib === null) return ia !== null ? -1 : ib !== null ? 1 : a.index - b.index;
      const vrf = vrfKey(a.row.vrf ?? "").localeCompare(vrfKey(b.row.vrf ?? ""));
      return vrf !== 0 ? vrf : ia - ib;
    });
  }
  return withTableRows(
    doc,
    table,
    rows.map((item) => item.row),
  );
}

/** A blank patch value keeps what the row has. */
export function bulkEditRows(
  doc: IpPlanDocument,
  table: IpPlanTable,
  ids: readonly string[],
  patch: Record<string, string>,
): IpPlanDocument {
  const chosen = new Set(ids);
  return withTableRows(
    doc,
    table,
    tableRows(doc, table).map((row) => {
      if (!chosen.has(row.id)) return row;
      let next = row;
      for (const [column, value] of Object.entries(patch)) {
        if (value.trim()) next = withRowField(table, next, column, value.trim());
      }
      return next;
    }),
  );
}

export function fillDownRows(
  doc: IpPlanDocument,
  table: IpPlanTable,
  column: string,
  ids: readonly string[],
  value: string,
): IpPlanDocument {
  const chosen = new Set(ids);
  return withTableRows(
    doc,
    table,
    tableRows(doc, table).map((row) => (chosen.has(row.id) ? withRowField(table, row, column, value) : row)),
  );
}

/** Fill the active cell through the rest of the visible rows, or through the selected rows when more than one is selected. */
export function fillDownVisibleRows(
  doc: IpPlanDocument,
  table: IpPlanTable,
  column: string,
  visibleIds: readonly string[],
  startId: string,
  value: string,
  selected: readonly string[],
): IpPlanDocument {
  const start = visibleIds.indexOf(startId);
  const ids = selected.length > 1 ? selected : visibleIds.slice(Math.max(0, start));
  return fillDownRows(doc, table, column, ids.length > 0 ? ids : [startId], value);
}

/** A spreadsheet paste fills visible rows from the active cell, then adds rows for the rest. */
export function pasteVisibleRows(
  doc: IpPlanDocument,
  table: IpPlanTable,
  columns: readonly string[],
  visibleIds: readonly string[],
  startId: string,
  columnIndex: number,
  text: string,
): IpPlanDocument {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return doc;
  const start = Math.max(0, visibleIds.indexOf(startId));
  const rows = [...tableRows(doc, table)];
  const indexById = new Map(rows.map((row, index) => [row.id, index]));
  lines.forEach((line, rowOffset) => {
    const cells = line.split("\t");
    const id = visibleIds[start + rowOffset];
    let index = id ? indexById.get(id) : undefined;
    if (index === undefined) {
      const added = blankRow(table, nextRowId(withTableRows(doc, table, rows), table));
      rows.push(added);
      index = rows.length - 1;
      indexById.set(added.id, index);
    }
    let row = rows[index]!;
    cells.forEach((cell, cellOffset) => {
      const column = columns[columnIndex + cellOffset];
      if (column) row = withRowField(table, row, column, cell.trim());
    });
    rows[index] = row;
  });
  return withTableRows(doc, table, rows);
}

/** Rows with any field that contains the text, case ignored. */
export function filterRows(table: IpPlanTable, rows: readonly IpPlanRow[], query: string): IpPlanRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...rows];
  const fields = IPPLAN_TABLE_SPECS[table].fields;
  return rows.filter((row) => fields.some((field) => rowFieldValue(row, field).toLowerCase().includes(needle)));
}

export type RowGroup = { key: string; rows: IpPlanRow[] };

const GROUP_EMPTY: Record<Exclude<IpPlanGroupBy, "none">, string> = {
  vlan: "No VLAN",
  vrf: "Global",
  purpose: "No purpose",
  status: "No status",
  location: "No location",
  subnet: "No subnet",
  role: "No role",
  device: "No device",
};

/**
 * Groups keep first-seen order, so rows stay in grid order inside each group.
 * Hosts group by subnet through `subnetOf`, the derived Subnet column.
 */
export function groupRows(rows: readonly IpPlanRow[], by: IpPlanGroupBy, subnetOf?: ReadonlyMap<string, string>): RowGroup[] {
  if (by === "none") return [{ key: "", rows: [...rows] }];
  const groups = new Map<string, IpPlanRow[]>();
  for (const row of rows) {
    const raw = (by === "subnet" ? (subnetOf?.get(row.id) ?? "") : (row[by] ?? "")).trim();
    const key = raw ? (by === "vlan" ? `VLAN ${raw}` : raw) : GROUP_EMPTY[by];
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()].map(([key, grouped]) => ({ key, rows: grouped }));
}

/** Values already used in a column, for the cell suggestions list. The subnet VLAN column suggests the plan's VLANs. */
export function rowSuggestions(doc: IpPlanDocument, table: IpPlanTable, column: string, extra: readonly string[] = []): string[] {
  const values = new Set<string>([...(COLUMN_CHOICES[table][column] ?? []), ...extra]);
  if (table === "subnets" && column === "vlan") {
    for (const vlan of doc.vlans) if (readVlanId(vlan.vlanId) !== null) values.add(vlan.vlanId.trim());
  }
  if (column === "vrf") {
    for (const row of [...doc.subnets, ...doc.vlans, ...doc.hosts]) if (row.vrf.trim()) values.add(row.vrf.trim());
  }
  for (const row of tableRows(doc, table)) {
    const value = rowFieldValue(row, column).trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 80);
}

/** A short name for a row, for warnings and screen readers: "10.20.30.0/24", "VLAN 30", "Subnet 3". */
export function tableRowLabel(doc: IpPlanDocument, table: IpPlanTable, id: string): string {
  const rows = tableRows(doc, table);
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return id;
  const row = rows[index]!;
  if (table === "subnets") return row.prefix?.trim() || `Subnet ${index + 1}`;
  if (table === "hosts") return row.address?.trim() || `Host row ${index + 1}`;
  return row.vlanId?.trim() ? `VLAN ${row.vlanId.trim()}` : `VLAN row ${index + 1}`;
}

/** The VLAN row for an ID, first match. */
export function findVlan(doc: Pick<IpPlanDocument, "vlans">, id: number): IpPlanDocument["vlans"][number] | undefined {
  return doc.vlans.find((vlan) => readVlanId(vlan.vlanId) === id);
}

/** The subnet row for a prefix, compared in canonical form. */
export function findSubnet(doc: Pick<IpPlanDocument, "subnets">, prefix: string): IpPlanSubnet | undefined {
  const wanted = parsePrefix(prefix)?.text;
  if (!wanted) return undefined;
  return doc.subnets.find((subnet) => parsePrefix(subnet.prefix)?.text === wanted);
}

// ---------------------------------------------------------------------------
// Overlaps

export type SubnetOverlap = {
  /** Row ids, in table order. */
  a: string;
  b: string;
  vrf: string;
  /** Canonical prefixes, sorted. */
  prefixes: [string, string];
  approval: OverlapApproval | null;
};

/**
 * Every pair of subnets whose addresses meet in the same VRF, in table
 * order. CIDR prefixes either nest or stay apart, so a sorted sweep with a
 * stack finds every pair without comparing every row to every other row.
 */
export function subnetOverlaps(doc: Pick<IpPlanDocument, "subnets" | "overlapApprovals">): SubnetOverlap[] {
  const approvals = new Map(doc.overlapApprovals.map((item) => [approvalKey(item.vrf, item.prefixes[0], item.prefixes[1]), item]));
  const order = new Map(doc.subnets.map((row, index) => [row.id, index]));
  const buckets = new Map<string, { id: string; vrf: string; prefix: IpPrefix }[]>();
  for (const row of doc.subnets) {
    const prefix = parsePrefix(row.prefix);
    if (!prefix) continue;
    const key = `${vrfKey(row.vrf)}|${prefix.family}`;
    const list = buckets.get(key) ?? [];
    list.push({ id: row.id, vrf: row.vrf.trim(), prefix });
    buckets.set(key, list);
  }
  const out: SubnetOverlap[] = [];
  for (const list of buckets.values()) {
    list.sort((x, y) => {
      if (x.prefix.network !== y.prefix.network) return x.prefix.network < y.prefix.network ? -1 : 1;
      if (x.prefix.length !== y.prefix.length) return x.prefix.length - y.prefix.length;
      return (order.get(x.id) ?? 0) - (order.get(y.id) ?? 0);
    });
    const stack: typeof list = [];
    for (const item of list) {
      while (stack.length > 0 && prefixLast(stack[stack.length - 1]!.prefix) < prefixFirst(item.prefix)) stack.pop();
      for (const open of stack) {
        const [first, second] = (order.get(open.id) ?? 0) <= (order.get(item.id) ?? 0) ? [open, item] : [item, open];
        const prefixes = [first.prefix.text, second.prefix.text].sort() as [string, string];
        out.push({
          a: first.id,
          b: second.id,
          vrf: first.vrf,
          prefixes,
          approval: approvals.get(approvalKey(first.vrf, prefixes[0], prefixes[1])) ?? null,
        });
      }
      stack.push(item);
    }
  }
  out.sort((x, y) => (order.get(x.a) ?? 0) - (order.get(y.a) ?? 0) || (order.get(x.b) ?? 0) - (order.get(y.b) ?? 0));
  return out;
}

export function unapprovedOverlaps(doc: Pick<IpPlanDocument, "subnets" | "overlapApprovals">): SubnetOverlap[] {
  return subnetOverlaps(doc).filter((item) => !item.approval);
}

/** Overlaps in `after` that have no approval and were not already unapproved in `before`. */
export function newUnapprovedOverlaps(
  before: Pick<IpPlanDocument, "subnets" | "overlapApprovals">,
  after: Pick<IpPlanDocument, "subnets" | "overlapApprovals">,
): SubnetOverlap[] {
  const old = new Set(unapprovedOverlaps(before).map((item) => approvalKey(item.vrf, item.prefixes[0], item.prefixes[1])));
  return unapprovedOverlaps(after).filter((item) => !old.has(approvalKey(item.vrf, item.prefixes[0], item.prefixes[1])));
}

/** Record approvals for these overlaps. An approval that already exists keeps its date. */
export function approveOverlaps(doc: IpPlanDocument, overlaps: readonly SubnetOverlap[], note: string, at: Date = new Date()): IpPlanDocument {
  const keys = new Set(doc.overlapApprovals.map((item) => approvalKey(item.vrf, item.prefixes[0], item.prefixes[1])));
  const added: OverlapApproval[] = [];
  for (const item of overlaps) {
    const key = approvalKey(item.vrf, item.prefixes[0], item.prefixes[1]);
    if (keys.has(key)) continue;
    keys.add(key);
    added.push({ vrf: item.vrf, prefixes: item.prefixes, approvedAt: at.toISOString(), note: note.trim().slice(0, 500) });
  }
  return added.length > 0 ? { ...doc, overlapApprovals: [...doc.overlapApprovals, ...added] } : doc;
}

/** Remove one approval. The overlap it covered needs approval again before the plan saves. */
export function revokeOverlap(doc: IpPlanDocument, overlap: Pick<SubnetOverlap, "vrf" | "prefixes">): IpPlanDocument {
  const key = approvalKey(overlap.vrf, overlap.prefixes[0], overlap.prefixes[1]);
  return {
    ...doc,
    overlapApprovals: doc.overlapApprovals.filter((item) => approvalKey(item.vrf, item.prefixes[0], item.prefixes[1]) !== key),
  };
}

/** Approvals whose pair still overlaps in the plan. An approval for a changed prefix or VRF is dropped. */
export function pruneApprovals(doc: IpPlanDocument): IpPlanDocument {
  const live = new Set(
    subnetOverlaps(doc)
      .filter((item) => item.approval)
      .map((item) => approvalKey(item.vrf, item.prefixes[0], item.prefixes[1])),
  );
  const kept = doc.overlapApprovals.filter((item) => live.has(approvalKey(item.vrf, item.prefixes[0], item.prefixes[1])));
  return kept.length === doc.overlapApprovals.length ? doc : { ...doc, overlapApprovals: kept };
}

/** Row ids that are part of an approved overlap, with the other prefixes and approvals, for the row marks. */
export function approvedOverlapRows(doc: Pick<IpPlanDocument, "subnets" | "overlapApprovals">): Map<string, SubnetOverlap[]> {
  const rows = new Map<string, SubnetOverlap[]>();
  for (const item of subnetOverlaps(doc)) {
    if (!item.approval) continue;
    for (const id of [item.a, item.b]) {
      const list = rows.get(id) ?? [];
      list.push(item);
      rows.set(id, list);
    }
  }
  return rows;
}

export function overlapSentence(overlap: Pick<SubnetOverlap, "vrf" | "prefixes">): string {
  const where = overlap.vrf.trim() ? `in VRF ${overlap.vrf.trim()}` : "in the global table";
  return `${overlap.prefixes[0]} and ${overlap.prefixes[1]} overlap ${where}.`;
}

// ---------------------------------------------------------------------------
// Facts and checks

/** Read-only facts about one subnet, for the grid and exports. Blank strings when the prefix does not parse. */
export type SubnetFacts = {
  family: IpFamily | null;
  mask: string;
  usable: string;
  firstUsable: string;
  lastUsable: string;
  dhcpPool: string;
};

export function subnetFacts(row: Pick<IpPlanSubnet, "prefix" | "dhcpStart" | "dhcpEnd">): SubnetFacts {
  const prefix = parsePrefix(row.prefix);
  if (!prefix) return { family: null, mask: "", usable: "", firstUsable: "", lastUsable: "", dhcpPool: "" };
  const usable = usableRange(prefix);
  const start = parseIpAddress(row.dhcpStart);
  const end = parseIpAddress(row.dhcpEnd);
  const pool =
    start && end && start.family === prefix.family && end.family === prefix.family && start.value <= end.value
      ? formatCount(end.value - start.value + 1n)
      : "";
  return {
    family: prefix.family,
    mask: maskText(prefix),
    usable: formatCount(usable.count),
    firstUsable: formatIp(prefix.family, usable.first),
    lastUsable: formatIp(prefix.family, usable.last),
    dhcpPool: pool,
  };
}

/** The plan's allocations of one family. Text that does not parse is left out; validation reports it. */
export function planAllocations(doc: Pick<IpPlanDocument, "fields">, family: IpFamily): IpPrefix[] {
  const raw = family === 4 ? doc.fields.ipv4Allocation : doc.fields.ipv6Allocation;
  return raw
    .split(/[,;\s]+/)
    .map((part) => parsePrefix(part))
    .filter((prefix): prefix is IpPrefix => prefix !== null && prefix.family === family);
}

function checkAllocations(doc: IpPlanDocument, warnings: IpPlanWarning[]): void {
  for (const [field, family, label] of [
    ["ipv4Allocation", 4, "IPv4 allocations"],
    ["ipv6Allocation", 6, "IPv6 allocations"],
  ] as const) {
    for (const part of doc.fields[field].split(/[,;\s]+/)) {
      const text = part.trim();
      if (!text) continue;
      const prefix = parsePrefix(text);
      if (!prefix) warnings.push({ table: null, rowId: null, column: field, message: `${label}: ${text} is not a valid prefix.` });
      else if (prefix.family !== family) {
        warnings.push({ table: null, rowId: null, column: field, message: `${label}: ${text} is not an IPv${family} prefix.` });
      } else if (prefix.hostBits) {
        warnings.push({ table: null, rowId: null, column: field, message: `${label}: ${text} has host bits set. The network is ${prefix.text}.` });
      }
    }
  }
}

function checkSubnet(doc: IpPlanDocument, row: IpPlanSubnet, index: number, vlanIds: Set<number>, warnings: IpPlanWarning[]): void {
  const push = (column: string, message: string) => warnings.push({ table: "subnets", rowId: row.id, column, message });
  const raw = row.prefix.trim();
  const label = raw || `Subnet row ${index + 1}`;
  if (!raw) {
    push("prefix", `Subnet row ${index + 1} has no prefix.`);
  }
  const prefix = raw ? parsePrefix(raw) : null;
  if (raw && !prefix) push("prefix", `${raw} is not a valid prefix. Use CIDR, such as 10.20.30.0/24.`);
  if (prefix?.hostBits) push("prefix", `${raw} has host bits set. The network is ${prefix.text}.`);

  const vlanText = row.vlan.trim();
  if (vlanText) {
    const id = readVlanId(vlanText);
    if (id === null) push("vlan", `${label}: VLAN ${vlanText} is not a whole number from 1 to 4094.`);
    else if (!vlanIds.has(id)) push("vlan", `${label}: VLAN ${id} is not in the VLANs table.`);
  }

  if (prefix) {
    const allocations = planAllocations(doc, prefix.family);
    if (allocations.length > 0 && !allocations.some((block) => prefixContainsPrefix(block, prefix))) {
      push("prefix", `${prefix.text} is outside the plan's IPv${prefix.family} allocations.`);
    }
  }

  const checkAddress = (column: "gateway" | "dhcpStart" | "dhcpEnd", name: string) => {
    const value = row[column].trim();
    if (!value) return null;
    const address = parseIpAddress(value);
    if (!address) {
      push(column, `${label}: ${name} ${value} is not a valid address.`);
      return null;
    }
    if (prefix && address.family !== prefix.family) {
      push(column, `${label}: ${name} ${value} is not an IPv${prefix.family} address.`);
      return null;
    }
    if (prefix && !prefixContainsAddress(prefix, address)) {
      push(column, `${label}: ${name} ${value} is outside the subnet.`);
      return null;
    }
    if (prefix && prefix.family === 4 && prefix.length <= 30) {
      if (address.value === prefixFirst(prefix)) push(column, `${label}: ${name} ${value} is the network address.`);
      else if (address.value === prefixLast(prefix)) push(column, `${label}: ${name} ${value} is the broadcast address.`);
    }
    return address;
  };
  const gateway = checkAddress("gateway", "Gateway");
  const start = checkAddress("dhcpStart", "DHCP start");
  const end = checkAddress("dhcpEnd", "DHCP end");
  if (row.dhcpStart.trim() && !row.dhcpEnd.trim()) push("dhcpEnd", `${label}: the DHCP scope has a start but no end.`);
  if (row.dhcpEnd.trim() && !row.dhcpStart.trim()) push("dhcpStart", `${label}: the DHCP scope has an end but no start.`);

  const reserved = parseRanges(row.reserved);
  for (const bad of reserved.invalid) push("reserved", `${label}: reserved range ${bad} is not an address or a range.`);
  const inside = reserved.ranges.filter((range) => {
    if (!prefix) return true;
    if (range.family !== prefix.family || !rangeInsidePrefix(range, prefix)) {
      push("reserved", `${label}: reserved range ${range.text} is outside the subnet.`);
      return false;
    }
    return true;
  });

  if (start && end) {
    if (start.value > end.value) {
      push("dhcpStart", `${label}: the DHCP start is after the DHCP end.`);
    } else {
      const scope = { first: start.value, last: end.value };
      if (gateway && rangeHolds(scope, gateway.value)) push("dhcpStart", `${label}: the DHCP scope includes the gateway ${row.gateway.trim()}.`);
      for (const range of inside) {
        if (rangesIntersect(scope, range)) push("dhcpStart", `${label}: the DHCP scope includes reserved range ${range.text}.`);
      }
    }
  }
}

/**
 * Every warning for the document: plan fields, subnets, VLANs, overlaps that
 * have no approval, then hosts. `context` carries the linked rack device
 * names, which only the caller can read.
 */
export function validateIpPlan(doc: IpPlanDocument, context: HostCheckContext = {}): IpPlanWarning[] {
  const warnings: IpPlanWarning[] = (context.missingRacks ?? []).map((link) => ({
    table: null,
    rowId: null,
    message: `Linked rack elevation ${link} could not be read.`,
  }));
  checkAllocations(doc, warnings);

  const vlanIds = new Set<number>();
  const seenVlans = new Map<string, string>();
  doc.vlans.forEach((vlan, index) => {
    const raw = vlan.vlanId.trim();
    if (!raw) {
      warnings.push({ table: "vlans", rowId: vlan.id, column: "vlanId", message: `VLAN row ${index + 1} has no VLAN ID.` });
      return;
    }
    const id = readVlanId(raw);
    if (id === null) {
      warnings.push({ table: "vlans", rowId: vlan.id, column: "vlanId", message: `VLAN ${raw} is not a whole number from 1 to 4094.` });
      return;
    }
    vlanIds.add(id);
    const key = `${vrfKey(vlan.vrf)}|${id}`;
    if (seenVlans.has(key)) {
      warnings.push({ table: "vlans", rowId: vlan.id, column: "vlanId", message: `VLAN ${id} is listed more than once.` });
    } else seenVlans.set(key, vlan.id);
  });

  doc.subnets.forEach((row, index) => checkSubnet(doc, row, index, vlanIds, warnings));

  for (const overlap of unapprovedOverlaps(doc)) {
    warnings.push({
      table: "subnets",
      rowId: overlap.b,
      column: "prefix",
      message: `${overlapSentence(overlap)} Allow the overlap or change a prefix.`,
    });
  }
  warnings.push(...checkHosts(doc, context));
  return warnings;
}

export type IpPlanSummary = {
  subnets: number;
  vlans: number;
  hosts: number;
  ipv4: number;
  ipv6: number;
  vrfs: string[];
  approvedOverlaps: number;
  unapprovedOverlaps: number;
};

export function ipPlanSummary(doc: IpPlanDocument): IpPlanSummary {
  let ipv4 = 0;
  let ipv6 = 0;
  const vrfs = new Set<string>();
  for (const row of doc.subnets) {
    const prefix = parsePrefix(row.prefix);
    if (prefix?.family === 4) ipv4 += 1;
    if (prefix?.family === 6) ipv6 += 1;
    if (row.vrf.trim()) vrfs.add(row.vrf.trim());
  }
  for (const row of doc.vlans) if (row.vrf.trim()) vrfs.add(row.vrf.trim());
  const overlaps = subnetOverlaps(doc);
  return {
    subnets: doc.subnets.length,
    vlans: doc.vlans.length,
    hosts: doc.hosts.length,
    ipv4,
    ipv6,
    vrfs: [...vrfs].sort((a, b) => a.localeCompare(b)),
    approvedOverlaps: overlaps.filter((item) => item.approval).length,
    unapprovedOverlaps: overlaps.filter((item) => !item.approval).length,
  };
}

/**
 * Subnets nested for the Overview: by VRF, then under each allocation that
 * holds them, then under any larger subnet that holds them (only an approved
 * overlap does that). Subnets outside every allocation are listed last.
 */
export type OverviewNode = { row: IpPlanSubnet; prefix: IpPrefix | null; children: OverviewNode[] };
export type OverviewBlock = { label: string; allocation: IpPrefix | null; nodes: OverviewNode[] };
export type OverviewVrf = { vrf: string; blocks: OverviewBlock[] };

export function ipPlanOverview(doc: IpPlanDocument): OverviewVrf[] {
  const byVrf = new Map<string, { vrf: string; rows: IpPlanSubnet[] }>();
  for (const row of doc.subnets) {
    const key = vrfKey(row.vrf);
    const entry = byVrf.get(key) ?? { vrf: row.vrf.trim(), rows: [] };
    entry.rows.push(row);
    byVrf.set(key, entry);
  }
  const keys = [...byVrf.keys()].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
  return keys.map((key) => {
    const { vrf, rows } = byVrf.get(key)!;
    const parsed = rows
      .map((row) => ({ row, prefix: parsePrefix(row.prefix) }))
      .sort((a, b) => {
        if (!a.prefix || !b.prefix) return a.prefix ? -1 : b.prefix ? 1 : 0;
        if (a.prefix.family !== b.prefix.family) return a.prefix.family - b.prefix.family;
        if (a.prefix.network !== b.prefix.network) return a.prefix.network < b.prefix.network ? -1 : 1;
        return a.prefix.length - b.prefix.length;
      });
    const allocations = [...planAllocations(doc, 4), ...planAllocations(doc, 6)];
    const blocks: OverviewBlock[] = allocations.map((allocation) => ({ label: allocation.text, allocation, nodes: [] }));
    const outside: OverviewBlock = { label: allocations.length > 0 ? "Outside the allocations" : "Subnets", allocation: null, nodes: [] };
    for (const item of parsed) {
      const block = item.prefix ? blocks.find((entry) => entry.allocation && prefixContainsPrefix(entry.allocation, item.prefix!)) : undefined;
      const target = block ?? outside;
      const node: OverviewNode = { row: item.row, prefix: item.prefix, children: [] };
      const parent = item.prefix ? deepestHolder(target.nodes, item.prefix) : null;
      if (parent) parent.children.push(node);
      else target.nodes.push(node);
    }
    return { vrf, blocks: [...blocks.filter((block) => block.nodes.length > 0), ...(outside.nodes.length > 0 ? [outside] : [])] };
  });
}

function deepestHolder(nodes: OverviewNode[], prefix: IpPrefix): OverviewNode | null {
  for (const node of nodes) {
    if (!node.prefix || !prefixContainsPrefix(node.prefix, prefix) || node.prefix.length >= prefix.length) continue;
    return deepestHolder(node.children, prefix) ?? node;
  }
  return null;
}

/** How much of an allocation the subnets in it use, as a share of its addresses. */
export function allocationUse(block: OverviewBlock): { used: bigint; size: bigint; percent: number } | null {
  if (!block.allocation) return null;
  const size = prefixSize(block.allocation);
  let used = 0n;
  for (const node of block.nodes) if (node.prefix) used += prefixSize(node.prefix);
  const percent = Number((used * 1000n) / size) / 10;
  return { used, size, percent };
}
