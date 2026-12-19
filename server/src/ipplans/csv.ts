import { parseTableReport, restoreFormula } from "../cableMap/csv.js";
import {
  IPPLAN_TABLE_SPECS,
  IPPLAN_TABLES,
  PLAN_FIELD_SPECS,
  PLAN_GROUPS,
  blankRow,
  emptyIpPlan,
  tableRowId,
  tableRows,
  withPlanField,
  withRowField,
  withTableRows,
  type IpPlanDocument,
  type IpPlanRow,
  type IpPlanTable,
  type PlanField,
} from "./model.js";
import { readVlanId, subnetFacts, unapprovedOverlaps, type SubnetOverlap } from "./grid.js";
import { hostSubnetColumn } from "./hosts.js";

/** Title cells of the sections of a whole-document CSV. */
export const CSV_PLAN_TITLE = "Plan";
export const CSV_TABLE_TITLES: Record<IpPlanTable, string> = {
  subnets: "Subnets",
  vlans: "VLANs",
  hosts: "Hosts",
};

/** The read-only Subnet column a host CSV adds after the stored ones. Import ignores it. */
const HOST_SUBNET_COLUMN = "Subnet";

/** Read-only subnet columns added after the stored ones in a CSV, for people reading it. Import ignores them. */
const SUBNET_FACT_COLUMNS = ["Mask", "Usable hosts", "First usable", "Last usable", "DHCP pool size"] as const;

function factCells(row: IpPlanRow): string[] {
  const facts = subnetFacts({ prefix: row.prefix ?? "", dhcpStart: row.dhcpStart ?? "", dhcpEnd: row.dhcpEnd ?? "" });
  return [facts.mask, facts.usable, facts.firstUsable, facts.lastUsable, facts.dhcpPool];
}

/** Header row, then one row per item, every column in grid order. Subnets add the read-only facts. */
export function tableCsvRows(doc: IpPlanDocument, table: IpPlanTable): string[][] {
  const columns = IPPLAN_TABLE_SPECS[table].columns;
  const header = columns.map((column) => column.label);
  if (table === "subnets") header.push(...SUBNET_FACT_COLUMNS);
  if (table === "hosts") header.push(HOST_SUBNET_COLUMN);
  const subnetOf = table === "hosts" ? hostSubnetColumn(doc) : null;
  return [
    header,
    ...tableRows(doc, table).map((row) => {
      const cells = columns.map((column) => row[column.id] ?? "");
      if (table === "subnets") return [...cells, ...factCells(row)];
      if (subnetOf) return [...cells, subnetOf.get(row.id) ?? ""];
      return cells;
    }),
  ];
}

/** Only the columns the grid shows, for print, PDF, and Share. */
export function visibleTableRows(doc: IpPlanDocument, table: IpPlanTable): string[][] {
  const hidden = new Set(doc.hiddenColumns[table]);
  const columns = IPPLAN_TABLE_SPECS[table].columns.filter((column) => !hidden.has(column.id));
  const header = columns.map((column) => column.label);
  if (table === "subnets") header.push("Usable hosts");
  if (table === "hosts") header.push(HOST_SUBNET_COLUMN);
  const subnetOf = table === "hosts" ? hostSubnetColumn(doc) : null;
  return [
    header,
    ...tableRows(doc, table).map((row) => {
      const cells = columns.map((column) => row[column.id] ?? "");
      if (table === "subnets") return [...cells, factCells(row)[1] ?? ""];
      if (subnetOf) return [...cells, subnetOf.get(row.id) ?? ""];
      return cells;
    }),
  ];
}

/** Approved overlaps as a table, for exports. Empty when there are none. */
export function approvalRows(doc: IpPlanDocument): string[][] {
  if (doc.overlapApprovals.length === 0) return [];
  return [
    ["VRF", "Prefix", "Overlaps", "Approved", "Note"],
    ...doc.overlapApprovals.map((item) => [item.vrf || "Global", item.prefixes[0], item.prefixes[1], item.approvedAt.slice(0, 10), item.note]),
  ];
}

/**
 * The whole document as one CSV: a Plan section with a Group, Field, and
 * Value row for every plan field, then Subnets, VLANs, and Hosts sections,
 * each a title row and a table. Every field is listed, blank or not, so the
 * file imports back with Import CSV. An empty Hosts table is left out.
 */
export function ipPlanCsvRows(doc: IpPlanDocument): string[][] {
  const plan: string[][] = [[CSV_PLAN_TITLE], ["Group", "Field", "Value"]];
  for (const group of PLAN_GROUPS) for (const spec of group.fields) plan.push([group.label, spec.label, doc.fields[spec.id]]);
  const out = [...plan];
  for (const table of IPPLAN_TABLES) {
    if (table === "hosts" && doc.hosts.length === 0) continue;
    out.push([], [CSV_TABLE_TITLES[table]], ...tableCsvRows(doc, table));
  }
  return out;
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Other names a spreadsheet or an IPAM export often uses for a column, per table. */
const ALIASES: Record<IpPlanTable, Record<string, string>> = {
  subnets: {
    subnet: "prefix",
    network: "prefix",
    cidr: "prefix",
    block: "prefix",
    netblock: "prefix",
    description: "name",
    subnetname: "name",
    segment: "name",
    vlanid: "vlan",
    vid: "vlan",
    vrfname: "vrf",
    routinginstance: "vrf",
    vpn: "vrf",
    tenant: "vrf",
    gw: "gateway",
    defaultgateway: "gateway",
    router: "gateway",
    svi: "gateway",
    dhcpfrom: "dhcpStart",
    poolstart: "dhcpStart",
    scopestart: "dhcpStart",
    rangestart: "dhcpStart",
    dhcpto: "dhcpEnd",
    poolend: "dhcpEnd",
    scopeend: "dhcpEnd",
    rangeend: "dhcpEnd",
    dhcpserver: "dhcpServer",
    helper: "dhcpServer",
    helperaddress: "dhcpServer",
    iphelper: "dhcpServer",
    relay: "dhcpServer",
    excluded: "reserved",
    exclusions: "reserved",
    reservations: "reserved",
    static: "reserved",
    role: "purpose",
    site: "location",
    building: "location",
    comments: "notes",
    comment: "notes",
  },
  vlans: {
    vlan: "vlanId",
    vid: "vlanId",
    id: "vlanId",
    vlanname: "name",
    description: "name",
    role: "purpose",
    vrfname: "vrf",
    tenant: "vrf",
    comments: "notes",
    comment: "notes",
  },
  hosts: {
    ip: "address",
    ipaddress: "address",
    ipv4: "address",
    ipv6: "address",
    ipv4address: "address",
    ipv6address: "address",
    dnsname: "hostname",
    fqdn: "hostname",
    name: "hostname",
    host: "hostname",
    port: "interface",
    interfacename: "interface",
    ifname: "interface",
    macaddress: "mac",
    hwaddress: "mac",
    vrfname: "vrf",
    tenant: "vrf",
    type: "role",
    devicename: "device",
    comments: "notes",
    comment: "notes",
    description: "notes",
  },
};

function headerMap(table: IpPlanTable): Map<string, string> {
  const map = new Map<string, string>();
  for (const column of IPPLAN_TABLE_SPECS[table].columns) {
    map.set(headerKey(column.label), column.id);
    map.set(headerKey(column.id), column.id);
  }
  for (const [alias, field] of Object.entries(ALIASES[table])) if (!map.has(alias)) map.set(alias, field);
  return map;
}

const HEADERS: Record<IpPlanTable, Map<string, string>> = {
  subnets: headerMap("subnets"),
  vlans: headerMap("vlans"),
  hosts: headerMap("hosts"),
};

const FACT_KEYS = new Set(SUBNET_FACT_COLUMNS.map((label) => headerKey(label)));

const PLAN_BY_LABEL = new Map<string, PlanField>();
for (const spec of PLAN_FIELD_SPECS) {
  PLAN_BY_LABEL.set(headerKey(spec.label), spec.id);
  PLAN_BY_LABEL.set(headerKey(spec.id), spec.id);
}

export type IpPlanImport = {
  document: IpPlanDocument;
  /** Header cells that matched no column. Their values are not imported. */
  ignored: string[];
  unterminated: boolean;
  /** Plan fields with a value. 0 for a plain subnet or VLAN table. */
  planFields: number;
  /** VLANs added because subnets name a VLAN ID the file did not list. */
  addedVlans: number;
  /** Overlaps in the imported subnets. Creating the plan needs approval for each. */
  overlaps: SubnetOverlap[];
};

/** A row whose only text is a section title, such as "Plan" or "Subnets". */
function titleOf(row: readonly string[] | undefined): string | null {
  if (!row) return null;
  const cells = row.map((cell) => cell.trim()).filter(Boolean);
  if (cells.length !== 1) return null;
  const key = headerKey(cells[0]!);
  if (key === headerKey(CSV_PLAN_TITLE)) return "plan";
  for (const table of IPPLAN_TABLES) if (key === headerKey(CSV_TABLE_TITLES[table])) return table;
  return null;
}

function readTable(
  document: IpPlanDocument,
  table: IpPlanTable,
  rows: readonly string[][],
  ignored: string[],
  prefix: string,
): IpPlanDocument {
  const header = rows[0] ?? [];
  const map = HEADERS[table];
  const fields = header.map((cell) => (table === "hosts" && headerKey(cell) === headerKey(HOST_SUBNET_COLUMN) ? null : (map.get(headerKey(cell)) ?? null)));
  for (const [index, cell] of header.entries()) {
    const readOnly =
      (table === "subnets" && FACT_KEYS.has(headerKey(cell))) || (table === "hosts" && headerKey(cell) === headerKey(HOST_SUBNET_COLUMN));
    if (cell.trim() && fields[index] === null && !readOnly) {
      ignored.push(`${prefix}${cell.trim()}`);
    }
  }
  const used = new Set<string>();
  const columnFields = fields.map((field) => {
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
  const out: IpPlanRow[] = [...tableRows(document, table)];
  for (const row of rows.slice(1)) {
    if (out.length >= IPPLAN_TABLE_SPECS[table].max) break;
    let item = blankRow(table, tableRowId(table, out.length));
    let any = false;
    row.forEach((cell, index) => {
      const field = columnFields[index];
      if (!field) return;
      const value = restoreFormula(cell.trim());
      if (value) any = true;
      item = withRowField(table, item, field, value);
    });
    if (any) out.push(item);
  }
  const next = withTableRows(document, table, out);
  // Columns the file fills stay visible, even when a new document would hide them.
  return {
    ...next,
    hiddenColumns: { ...next.hiddenColumns, [table]: next.hiddenColumns[table].filter((id) => !used.has(id)) },
  };
}

/** VLANs that subnets name but the document does not list, added in first-seen order. */
function addMissingVlans(document: IpPlanDocument): { document: IpPlanDocument; added: number } {
  const vlans = [...document.vlans];
  const known = new Set(vlans.map((vlan) => readVlanId(vlan.vlanId)).filter((id): id is number => id !== null));
  let added = 0;
  for (const subnet of document.subnets) {
    const id = readVlanId(subnet.vlan);
    if (id === null || known.has(id)) continue;
    known.add(id);
    const vlan = blankRow("vlans", tableRowId("vlans", vlans.length)) as IpPlanDocument["vlans"][number];
    vlan.vlanId = String(id);
    vlan.name = subnet.name.trim();
    vlan.vrf = subnet.vrf.trim();
    vlan.status = subnet.status.trim() || "Planned";
    vlans.push(vlan);
    added += 1;
  }
  return { document: { ...document, vlans }, added };
}

/**
 * Which table a header row describes: hosts when it has an address column,
 * subnets when it has a prefix column, otherwise VLANs when it has a VLAN ID column.
 */
function tableFor(header: readonly string[]): IpPlanTable {
  const keys = header.map((cell) => headerKey(cell));
  if (keys.some((key) => HEADERS.hosts.get(key) === "address")) return "hosts";
  if (keys.some((key) => HEADERS.subnets.get(key) === "prefix")) return "subnets";
  if (keys.some((key) => HEADERS.vlans.get(key) === "vlanId")) return "vlans";
  return "subnets";
}

/**
 * Read a whole-document CSV, with Plan, Subnets, and VLANs sections, or a
 * plain CSV or tab-separated subnet or VLAN table with a header row. A row
 * with no value in any known column is skipped. A VLAN that subnets name but
 * the file does not list is added.
 */
export function importIpPlanTable(text: string, name: string): IpPlanImport {
  const report = parseTableReport(text);
  const allRows = report.rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  let document = emptyIpPlan(name);
  const ignored: string[] = [];
  let planFields = 0;
  const sections = allRows.map((row, index) => ({ index, title: titleOf(row) })).filter((item) => item.title !== null);
  if (sections.length === 0) {
    document = readTable(document, tableFor(allRows[0] ?? []), allRows, ignored, "");
  } else {
    sections.forEach((section, order) => {
      const end = sections[order + 1]?.index ?? allRows.length;
      const body = allRows.slice(section.index + 1, end);
      if (section.title === "plan") {
        for (const row of body) {
          const [group = "", label = "", ...rest] = row;
          if (headerKey(group) === "group" && headerKey(label) === "field") continue;
          const id = PLAN_BY_LABEL.get(headerKey(label));
          const value = restoreFormula(rest.join(",").trim());
          if (!id) {
            if (label.trim() && value) ignored.push(`Plan: ${label.trim()}`);
            continue;
          }
          document = withPlanField(document, id, value);
          if (value) planFields += 1;
        }
        return;
      }
      const table = section.title as IpPlanTable;
      document = readTable(document, table, body, ignored, `${CSV_TABLE_TITLES[table]}: `);
    });
  }
  const filled = addMissingVlans(document);
  return {
    document: filled.document,
    ignored,
    unterminated: report.unterminated,
    planFields,
    addedVlans: filled.added,
    overlaps: unapprovedOverlaps(filled.document),
  };
}

/** What the import creates, in one sentence. */
export function ipPlanImportSummary(result: Pick<IpPlanImport, "document" | "planFields" | "addedVlans" | "overlaps">): string {
  const doc = result.document;
  const parts = [
    `${doc.subnets.length} ${doc.subnets.length === 1 ? "subnet" : "subnets"}`,
    `${doc.vlans.length} ${doc.vlans.length === 1 ? "VLAN" : "VLANs"}`,
  ];
  if (result.planFields > 0) parts.push(`${result.planFields} plan ${result.planFields === 1 ? "field" : "fields"}`);
  const last = parts.pop();
  const listed = parts.length > 1 ? `${parts.join(", ")}, and ${last}` : `${parts[0]} and ${last}`;
  const added =
    result.addedVlans > 0
      ? ` ${result.addedVlans} ${result.addedVlans === 1 ? "VLAN was" : "VLANs were"} added because subnets name ${result.addedVlans === 1 ? "it" : "them"}.`
      : "";
  const overlaps =
    result.overlaps.length > 0
      ? ` ${result.overlaps.length} ${result.overlaps.length === 1 ? "overlap needs" : "overlaps need"} approval.`
      : "";
  return `${listed} will be in the new IP and VLAN plan.${added}${overlaps}`;
}
