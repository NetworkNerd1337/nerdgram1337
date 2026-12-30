/**
 * IP and VLAN plan documents. A document is a `.ipplan.json` file: the
 * planned subnets, VLANs, gateways, and DHCP scopes for a site, or for any
 * scope a person chooses. It documents a plan. It is not a source of truth,
 * and nothing here discovers or checks a live network.
 */

import { readWarningsMuted } from "../documentMute.js";
import { canonicalPrefix } from "./address.js";

export const IPPLAN_EXT = ".ipplan.json";
export const IPPLAN_KIND = "nerdgram.ipplan";
export const DEFAULT_IPPLAN_NAME = "IP and VLAN plan";
/** Longest text kept in one plan field. */
const FIELD_TEXT_CAP = 4000;
/** Longest text kept in one table cell. */
const CELL_TEXT_CAP = 1000;
/** Longest note kept on one overlap approval. */
const APPROVAL_NOTE_CAP = 500;
const MAX_APPROVALS = 5000;

export const IPPLAN_TABLES = ["subnets", "vlans", "hosts"] as const;
export type IpPlanTable = (typeof IPPLAN_TABLES)[number];

export const VLAN_PURPOSE_CHOICES = [
  "Data",
  "Voice",
  "Management",
  "Guest",
  "Wireless",
  "IoT",
  "Servers",
  "Storage",
  "Transit",
  "Native",
  "Quarantine",
  "Other",
] as const;
export const SUBNET_PURPOSE_CHOICES = [
  "Users",
  "Voice",
  "Management",
  "Guest",
  "Wireless",
  "IoT",
  "Servers",
  "Storage",
  "Point-to-point",
  "Loopbacks",
  "Transit",
  "Other",
] as const;
export const IPPLAN_STATUS_CHOICES = ["Planned", "Reserved", "Active", "Deprecated"] as const;

/** Every VLAN column, in grid order. Each one is plain text. */
export const VLAN_FIELDS = ["vlanId", "name", "purpose", "vrf", "status", "notes"] as const;

/** Every subnet column, in grid order. Each one is plain text. */
export const SUBNET_FIELDS = [
  "prefix",
  "name",
  "vlan",
  "vrf",
  "gateway",
  "dhcpStart",
  "dhcpEnd",
  "dhcpServer",
  "reserved",
  "purpose",
  "location",
  "status",
  "notes",
] as const;

/**
 * Every host column, in grid order. Each one is plain text. A host row is one
 * planned address: IPAM-lite, with no discovery and no lease history.
 */
export const HOST_FIELDS = ["address", "vrf", "hostname", "device", "interface", "role", "status", "mac", "notes"] as const;

export const HOST_ROLE_CHOICES = [
  "Gateway",
  "Server",
  "Switch",
  "Router",
  "Firewall",
  "Access point",
  "Printer",
  "Camera",
  "Load balancer",
  "Management",
  "Loopback",
  "Reserved",
  "Other",
] as const;

/** Most rack elevations one plan links. */
export const MAX_RACK_LINKS = 50;
export const RACK_ELEVATION_EXT = ".racks.json";

export type VlanField = (typeof VLAN_FIELDS)[number];
export type SubnetField = (typeof SUBNET_FIELDS)[number];
export type HostField = (typeof HOST_FIELDS)[number];

export type IpPlanVlan = { id: string } & Record<VlanField, string>;
export type IpPlanSubnet = { id: string } & Record<SubnetField, string>;
export type IpPlanHost = { id: string } & Record<HostField, string>;
/** A row of either table. */
export type IpPlanRow = { id: string } & Record<string, string>;

export type IpPlanColumn = { id: string; label: string };

export const VLAN_COLUMNS: { id: VlanField; label: string }[] = [
  { id: "vlanId", label: "VLAN ID" },
  { id: "name", label: "Name" },
  { id: "purpose", label: "Purpose" },
  { id: "vrf", label: "VRF" },
  { id: "status", label: "Status" },
  { id: "notes", label: "Notes" },
];

export const SUBNET_COLUMNS: { id: SubnetField; label: string }[] = [
  { id: "prefix", label: "Prefix" },
  { id: "name", label: "Name" },
  { id: "vlan", label: "VLAN" },
  { id: "vrf", label: "VRF" },
  { id: "gateway", label: "Gateway" },
  { id: "dhcpStart", label: "DHCP start" },
  { id: "dhcpEnd", label: "DHCP end" },
  { id: "dhcpServer", label: "DHCP server or relay" },
  { id: "reserved", label: "Reserved ranges" },
  { id: "purpose", label: "Purpose" },
  { id: "location", label: "Location" },
  { id: "status", label: "Status" },
  { id: "notes", label: "Notes" },
];

export const HOST_COLUMNS: { id: HostField; label: string }[] = [
  { id: "address", label: "Address" },
  { id: "vrf", label: "VRF" },
  { id: "hostname", label: "Hostname" },
  { id: "device", label: "Device" },
  { id: "interface", label: "Interface" },
  { id: "role", label: "Role" },
  { id: "status", label: "Status" },
  { id: "mac", label: "MAC address" },
  { id: "notes", label: "Notes" },
];

/** Columns a new document starts with hidden, per table. Columns can show them again. */
export const DEFAULT_HIDDEN_COLUMNS: Record<IpPlanTable, string[]> = {
  subnets: ["dhcpServer", "location"],
  vlans: [],
  hosts: [],
};

export type IpPlanTableSpec = {
  table: IpPlanTable;
  /** The tab and section name. */
  label: string;
  /** One row, in a sentence: "subnet", "VLAN". */
  noun: string;
  nounPlural: string;
  fields: readonly string[];
  columns: readonly IpPlanColumn[];
  /** The column that names a row: the prefix or the VLAN ID. */
  keyColumn: string;
  /** Row id prefix: s1, v1. */
  idPrefix: string;
  max: number;
};

export const IPPLAN_TABLE_SPECS: Record<IpPlanTable, IpPlanTableSpec> = {
  subnets: {
    table: "subnets",
    label: "Subnets",
    noun: "subnet",
    nounPlural: "subnets",
    fields: SUBNET_FIELDS,
    columns: SUBNET_COLUMNS,
    keyColumn: "prefix",
    idPrefix: "s",
    max: 20000,
  },
  vlans: {
    table: "vlans",
    label: "VLANs",
    noun: "VLAN",
    nounPlural: "VLANs",
    fields: VLAN_FIELDS,
    columns: VLAN_COLUMNS,
    keyColumn: "vlanId",
    idPrefix: "v",
    max: 4094 * 8,
  },
  hosts: {
    table: "hosts",
    label: "Hosts",
    noun: "host",
    nounPlural: "hosts",
    fields: HOST_FIELDS,
    columns: HOST_COLUMNS,
    keyColumn: "address",
    idPrefix: "h",
    max: 20000,
  },
};

/** Every plan field, in form order. Each one is plain text. */
export const PLAN_FIELDS = [
  "site",
  "location",
  "owner",
  "ipv4Allocation",
  "ipv6Allocation",
  "domain",
  "dnsServers",
  "ntpServers",
  "dhcpServers",
  "notes",
] as const;

export type PlanField = (typeof PLAN_FIELDS)[number];
export type PlanFields = Record<PlanField, string>;

export type PlanFieldSpec = {
  id: PlanField;
  label: string;
  multiline?: boolean;
  placeholder?: string;
  hint?: string;
};

export type PlanGroup = { id: string; label: string; fields: PlanFieldSpec[] };

export const PLAN_GROUPS: PlanGroup[] = [
  {
    id: "plan",
    label: "Plan",
    fields: [
      { id: "site", label: "Site", placeholder: "HQ" },
      { id: "location", label: "Location or address", multiline: true },
      { id: "owner", label: "Owner or team" },
    ],
  },
  {
    id: "allocations",
    label: "Allocations",
    fields: [
      {
        id: "ipv4Allocation",
        label: "IPv4 allocations",
        placeholder: "10.20.0.0/16, 172.16.20.0/22",
        hint: "Blocks this plan draws from, separated by commas. Subnets outside every block are flagged.",
      },
      {
        id: "ipv6Allocation",
        label: "IPv6 allocations",
        placeholder: "2001:db8:20::/48",
        hint: "Blocks this plan draws from, separated by commas. Subnets outside every block are flagged.",
      },
    ],
  },
  {
    id: "services",
    label: "Services",
    fields: [
      { id: "domain", label: "Domain name", placeholder: "hq.example.net" },
      { id: "dnsServers", label: "DNS servers", placeholder: "10.20.0.53, 10.20.1.53" },
      { id: "ntpServers", label: "NTP servers" },
      { id: "dhcpServers", label: "DHCP servers or relay targets" },
    ],
  },
  {
    id: "notes",
    label: "Notes",
    fields: [{ id: "notes", label: "Notes", multiline: true }],
  },
];

export const PLAN_FIELD_SPECS: PlanFieldSpec[] = PLAN_GROUPS.flatMap((group) => group.fields);

/**
 * A person allowed two subnets to overlap in one VRF. It is kept for that
 * pair of prefixes and that VRF only, so changing either one needs a new
 * approval.
 */
export type OverlapApproval = {
  /** The VRF as typed on the subnets. Blank is the global table. */
  vrf: string;
  /** The two canonical prefixes, sorted. */
  prefixes: [string, string];
  /** ISO date and time of the approval. */
  approvedAt: string;
  note: string;
};

export type IpPlanDocument = {
  kind: typeof IPPLAN_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  fields: PlanFields;
  /** Hidden grid columns, one list per table. */
  hiddenColumns: Record<IpPlanTable, string[]>;
  subnets: IpPlanSubnet[];
  vlans: IpPlanVlan[];
  /** Planned addresses. Left out of the file while empty, so an older plan is not rewritten. */
  hosts: IpPlanHost[];
  /** Library paths of linked rack elevations, for device names. Left out of the file while empty. */
  rackElevations: string[];
  overlapApprovals: OverlapApproval[];
  /** Omitted when the file has no tags. */
  tags?: string[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export type IpPlanWarning = {
  /** The table the warning is about, or null for the plan fields. */
  table: IpPlanTable | null;
  /** The row the warning is about, when there is one. */
  rowId: string | null;
  /** The column the warning is about, when there is one. */
  column?: string;
  message: string;
};

export function isIpPlanPath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(IPPLAN_EXT);
}

export function tableRowId(table: IpPlanTable, index: number): string {
  return `${IPPLAN_TABLE_SPECS[table].idPrefix}${index + 1}`;
}

export function blankRow(table: IpPlanTable, id: string): IpPlanRow {
  const row: IpPlanRow = { id };
  for (const key of IPPLAN_TABLE_SPECS[table].fields) row[key] = "";
  return row;
}

export function blankPlanFields(): PlanFields {
  const fields = {} as PlanFields;
  for (const key of PLAN_FIELDS) fields[key] = "";
  return fields;
}

export function emptyIpPlan(name = DEFAULT_IPPLAN_NAME): IpPlanDocument {
  return {
    kind: IPPLAN_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || DEFAULT_IPPLAN_NAME,
    fields: blankPlanFields(),
    hiddenColumns: {
      subnets: [...DEFAULT_HIDDEN_COLUMNS.subnets],
      vlans: [...DEFAULT_HIDDEN_COLUMNS.vlans],
      hosts: [...DEFAULT_HIDDEN_COLUMNS.hosts],
    },
    subnets: [],
    vlans: [],
    hosts: [],
    rackElevations: [],
    overlapApprovals: [],
  };
}

function text(value: unknown, cap: number): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, cap);
}

function tagText(item: unknown): string | null {
  if (typeof item === "string") return item;
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  return null;
}

/** Absent, non-array, or empty tags stay absent. Numbers and booleans are kept as text. */
function readTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: string[] = [];
  for (const item of value) {
    const tag = tagText(item)?.trim();
    if (!tag || tags.includes(tag)) continue;
    tags.push(tag);
  }
  return tags.length > 0 ? tags : undefined;
}

function readRows(table: IpPlanTable, value: unknown): IpPlanRow[] {
  const spec = IPPLAN_TABLE_SPECS[table];
  const rowsIn = Array.isArray(value) ? value : [];
  const rows: IpPlanRow[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < rowsIn.length && rows.length < spec.max; index += 1) {
    const item = rowsIn[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const source = item as Record<string, unknown>;
    let id = text(source.id, 64) || tableRowId(table, rows.length);
    if (seen.has(id)) id = `${id}-${rows.length + 1}`;
    seen.add(id);
    const row = blankRow(table, id);
    for (const key of spec.fields) row[key] = text(source[key], CELL_TEXT_CAP);
    rows.push(row);
  }
  return rows;
}

function readHidden(value: unknown): Record<IpPlanTable, string[]> {
  const source = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  const hidden = {} as Record<IpPlanTable, string[]>;
  for (const table of IPPLAN_TABLES) {
    const known = new Set<string>(IPPLAN_TABLE_SPECS[table].fields);
    const list = source?.[table];
    hidden[table] = Array.isArray(list)
      ? [...new Set(list.filter((item): item is string => typeof item === "string" && known.has(item)))]
      : [...DEFAULT_HIDDEN_COLUMNS[table]];
  }
  return hidden;
}

/** A library path in the form plans store: forward slashes, no leading slash. */
export function normalizeRackPath(value: string): string {
  return value.trim().replace(/\\/g, "/").replace(/^\/+/, "");
}

export function isRackElevationPath(value: string): boolean {
  return normalizeRackPath(value).toLowerCase().endsWith(RACK_ELEVATION_EXT);
}

/** Up to MAX_RACK_LINKS distinct `.racks.json` library paths. Anything else is dropped. Cable maps read their links the same way. */
export function readRackLinks(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_RACK_LINKS) break;
    if (typeof item !== "string") continue;
    const path = normalizeRackPath(item).slice(0, 1000);
    if (!isRackElevationPath(path) || path.split("/").includes("..")) continue;
    const key = path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
}

/** The key one approval is stored under: the VRF, case ignored, and the sorted prefixes. */
export function approvalKey(vrf: string, a: string, b: string): string {
  const [first, second] = [a, b].sort();
  return `${vrf.trim().toLowerCase()}|${first}|${second}`;
}

function readApprovals(value: unknown): OverlapApproval[] {
  if (!Array.isArray(value)) return [];
  const out: OverlapApproval[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_APPROVALS) break;
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const source = item as Record<string, unknown>;
    const pair = Array.isArray(source.prefixes) ? source.prefixes : [];
    const a = typeof pair[0] === "string" ? canonicalPrefix(pair[0]) : null;
    const b = typeof pair[1] === "string" ? canonicalPrefix(pair[1]) : null;
    if (!a || !b) continue;
    const vrf = text(source.vrf, 200).trim();
    const key = approvalKey(vrf, a, b);
    if (seen.has(key)) continue;
    seen.add(key);
    const sorted = [a, b].sort() as [string, string];
    const approvedAt = text(source.approvedAt, 40).trim();
    out.push({
      vrf,
      prefixes: sorted,
      approvedAt: Number.isNaN(Date.parse(approvedAt)) ? "" : approvedAt,
      note: text(source.note, APPROVAL_NOTE_CAP),
    });
  }
  return out;
}

/** A valid document, or null when the value is not one. Unknown fields are dropped. */
export function normalizeIpPlan(value: unknown): IpPlanDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== IPPLAN_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const fieldsIn =
    record.fields && typeof record.fields === "object" && !Array.isArray(record.fields)
      ? (record.fields as Record<string, unknown>)
      : {};
  const fields = blankPlanFields();
  for (const key of PLAN_FIELDS) fields[key] = text(fieldsIn[key], FIELD_TEXT_CAP);
  const tags = readTags(record.tags);
  return {
    kind: IPPLAN_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name, 200) || DEFAULT_IPPLAN_NAME,
    fields,
    hiddenColumns: readHidden(record.hiddenColumns),
    subnets: readRows("subnets", record.subnets) as IpPlanSubnet[],
    vlans: readRows("vlans", record.vlans) as IpPlanVlan[],
    hosts: readRows("hosts", record.hosts) as IpPlanHost[],
    rackElevations: readRackLinks(record.rackElevations),
    overlapApprovals: readApprovals(record.overlapApprovals),
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
  };
}

/**
 * The text a plan file holds. An empty Hosts table, its default hidden
 * columns, and an empty rack link list are left out, so a plan with no host
 * rows is written exactly as before hosts existed.
 */
export function ipPlanFileText(doc: IpPlanDocument): string {
  const { hosts, rackElevations, hiddenColumns, ...rest } = doc;
  const { hosts: hiddenHosts, ...hiddenRest } = hiddenColumns;
  const keepHidden = hiddenHosts.length > 0 || hosts.length > 0 ? hiddenColumns : hiddenRest;
  const out: Record<string, unknown> = { ...rest, hiddenColumns: keepHidden };
  // Keep the key order of older files: hosts and links after vlans.
  const ordered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(out)) {
    if (key === "overlapApprovals") {
      if (hosts.length > 0) ordered.hosts = hosts;
      if (rackElevations.length > 0) ordered.rackElevations = rackElevations;
    }
    ordered[key] = value;
  }
  return `${JSON.stringify(ordered)}\n`;
}

export function isTableField(table: IpPlanTable, id: string): boolean {
  return IPPLAN_TABLE_SPECS[table].fields.includes(id);
}

export function isPlanField(id: string): id is PlanField {
  return (PLAN_FIELDS as readonly string[]).includes(id);
}

export function tableRows(doc: IpPlanDocument, table: IpPlanTable): IpPlanRow[] {
  return doc[table] as IpPlanRow[];
}

export function withTableRows(doc: IpPlanDocument, table: IpPlanTable, rows: IpPlanRow[]): IpPlanDocument {
  return { ...doc, [table]: rows } as IpPlanDocument;
}

export function visibleTableColumns(doc: Pick<IpPlanDocument, "hiddenColumns">, table: IpPlanTable): IpPlanColumn[] {
  const hidden = new Set(doc.hiddenColumns[table]);
  return IPPLAN_TABLE_SPECS[table].columns.filter((column) => !hidden.has(column.id));
}

export function rowFieldValue(row: IpPlanRow, id: string): string {
  return typeof row[id] === "string" && id !== "id" ? row[id]! : "";
}

export function withRowField(table: IpPlanTable, row: IpPlanRow, id: string, value: string): IpPlanRow {
  if (!isTableField(table, id)) return row;
  return { ...row, [id]: text(value, CELL_TEXT_CAP) };
}

export function withPlanField(doc: IpPlanDocument, id: string, value: string): IpPlanDocument {
  if (!isPlanField(id)) return doc;
  return { ...doc, fields: { ...doc.fields, [id]: text(value, FIELD_TEXT_CAP) } };
}

/** The plan groups with text, in form order, as Field and Value rows. Blank fields and empty groups are left out. */
export function filledPlanGroups(doc: Pick<IpPlanDocument, "fields">): { label: string; rows: [string, string][] }[] {
  return PLAN_GROUPS.map((group) => ({
    label: group.label,
    rows: group.fields
      .filter((spec) => doc.fields[spec.id].trim())
      .map((spec) => [spec.label, doc.fields[spec.id].trim()] as [string, string]),
  })).filter((group) => group.rows.length > 0);
}

export function planFieldLabel(id: string): string {
  return PLAN_FIELD_SPECS.find((spec) => spec.id === id)?.label ?? id;
}

export function tableColumnLabel(table: IpPlanTable, id: string): string {
  return IPPLAN_TABLE_SPECS[table].columns.find((column) => column.id === id)?.label ?? id;
}

/** File name for a document name. Characters a file system refuses become "-". */
export function ipPlanFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || DEFAULT_IPPLAN_NAME;
  return base.toLowerCase().endsWith(IPPLAN_EXT) ? base : `${base}${IPPLAN_EXT}`;
}

/** The file name without the folder or `.ipplan.json`. */
export function ipPlanStem(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName;
  return base.replace(/\.ipplan\.json$/i, "") || DEFAULT_IPPLAN_NAME;
}

/** A one-line place name for titles: site and owner. */
export function planPlace(doc: Pick<IpPlanDocument, "fields">): string {
  const site = doc.fields.site.trim();
  const owner = doc.fields.owner.trim();
  return [site, owner ? `Owner: ${owner}` : ""].filter(Boolean).join(" · ");
}

/** Whether the plan links this rack elevation. Paths compare with case ignored. */
export function planLinksElevation(doc: Pick<IpPlanDocument, "rackElevations">, elevationPath: string): boolean {
  const wanted = normalizeRackPath(elevationPath).toLowerCase();
  return doc.rackElevations.some((link) => normalizeRackPath(link).toLowerCase() === wanted);
}
