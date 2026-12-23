/**
 * Rack elevation documents. A document is a `.racks.json` file: the elevation
 * record for one data center, or for one tenant in a data center. It has site
 * fields and four tables: racks, the devices in their rack units, the ports on
 * those devices, and PDUs.
 * It is not a diagram, a cable map, a circuit inventory, or a runbook.
 */
import { readWarningsMuted } from "../documentMute.js";

export const RACKS_EXT = ".racks.json";
export const RACKS_KIND = "nerdgram.racks";
export const DEFAULT_RACKS_NAME = "Rack elevation";
/** Longest text kept in one site field. */
const FIELD_TEXT_CAP = 4000;
/** Longest text kept in one table cell. */
const CELL_TEXT_CAP = 1000;
/** The tallest rack the elevation draws. Anything taller is a typing slip. */
export const MAX_RACK_UNITS = 60;
/** The default rack height for a new rack when the site fields do not set one. */
export const DEFAULT_RACK_UNITS = 42;

export const RACK_TABLES = ["racks", "devices", "ports", "pdus"] as const;
export type RackTable = (typeof RACK_TABLES)[number];

export const RACK_NUMBERING_CHOICES = ["Bottom to top", "Top to bottom"] as const;
export const RACK_WIDTH_CHOICES = ["19 in", "23 in"] as const;
export const RACK_ROLE_CHOICES = ["Network", "Compute", "Storage", "Mixed", "Telecom", "Patching"] as const;
export const RACK_STATUS_CHOICES = ["Planned", "Reserved", "Active", "Decommissioning", "Retired"] as const;
export const AIRFLOW_CHOICES = ["Front to rear", "Rear to front", "Side to side", "Passive"] as const;
export const DEVICE_FACE_CHOICES = ["Front", "Rear"] as const;
export const YES_NO_CHOICES = ["Yes", "No"] as const;
export const DEVICE_ROLE_CHOICES = [
  "Router",
  "Switch",
  "Firewall",
  "Load balancer",
  "Server",
  "Storage",
  "Patch panel",
  "Cable manager",
  "UPS",
  "KVM or console",
  "Optical",
  "Shelf",
  "Blank panel",
  "Other",
] as const;
export const DEVICE_STATUS_CHOICES = ["Planned", "Staged", "Active", "Failed", "Decommissioning", "Offline"] as const;
export const PORT_TYPE_CHOICES = ["RJ45", "SFP", "SFP+", "SFP28", "QSFP+", "QSFP28", "QSFP-DD", "LC", "SC", "MPO", "Console"] as const;
export const PORT_SPEED_CHOICES = ["100M", "1G", "2.5G", "5G", "10G", "25G", "40G", "100G", "400G"] as const;
export const PORT_MODE_CHOICES = ["Access", "Trunk", "Routed"] as const;
export const PORT_POE_CHOICES = ["Off", "PoE", "PoE+", "PoE++"] as const;
export const PORT_STATUS_CHOICES = ["Active", "Planned", "Reserved", "Free", "Disabled", "Failed"] as const;
export const PDU_FEED_CHOICES = ["A", "B", "Single"] as const;
export const PDU_MOUNTING_CHOICES = ["0U left", "0U right", "Rack mounted"] as const;
export const PDU_PHASE_CHOICES = ["Single phase", "Three phase"] as const;
export const OUTLET_TYPE_CHOICES = ["C13", "C19", "C13 and C19", "5-15R", "5-20R", "L6-30R"] as const;
export const WEIGHT_UNIT_CHOICES = ["kg", "lb"] as const;

/** Every rack column, in grid order. Each one is plain text. */
export const RACK_FIELDS = [
  "name",
  "row",
  "rowPosition",
  "heightU",
  "numbering",
  "width",
  "depth",
  "role",
  "status",
  "facilityId",
  "assetTag",
  "serial",
  "manufacturer",
  "model",
  "maxWeight",
  "powerBudget",
  "airflow",
  "notes",
] as const;

/** Every device column, in grid order. */
export const DEVICE_FIELDS = [
  "rack",
  "position",
  "heightU",
  "face",
  "fullDepth",
  "name",
  "role",
  "manufacturer",
  "model",
  "serial",
  "assetTag",
  "status",
  "mgmtAddress",
  "weight",
  "powerTypical",
  "powerMax",
  "psuCount",
  "psu1Pdu",
  "psu1Outlet",
  "psu2Pdu",
  "psu2Outlet",
  "airflow",
  "notes",
] as const;

/** Every port column, in grid order. Rack and device say which device the port is on. */
export const PORT_FIELDS = [
  "rack",
  "device",
  "name",
  "description",
  "type",
  "speed",
  "mode",
  "vlan",
  "taggedVlans",
  "portChannel",
  "poe",
  "ipAddress",
  "status",
  "notes",
] as const;

/** Every PDU column, in grid order. */
export const PDU_FIELDS = [
  "rack",
  "name",
  "feed",
  "mounting",
  "position",
  "heightU",
  "voltage",
  "amps",
  "phase",
  "outlets",
  "outletType",
  "sourcePanel",
  "sourceCircuit",
  "manufacturer",
  "model",
  "notes",
] as const;

export type RackField = (typeof RACK_FIELDS)[number];
export type DeviceField = (typeof DEVICE_FIELDS)[number];
export type PortField = (typeof PORT_FIELDS)[number];
export type PduField = (typeof PDU_FIELDS)[number];

export type Rack = { id: string } & Record<RackField, string>;
export type RackDevice = { id: string } & Record<DeviceField, string>;
export type RackPort = { id: string } & Record<PortField, string>;
export type RackPdu = { id: string } & Record<PduField, string>;
/** A row of any of the four tables. */
export type RackTableRow = { id: string } & Record<string, string>;

export type RackColumn = { id: string; label: string };

export const RACK_COLUMNS: { id: RackField; label: string }[] = [
  { id: "name", label: "Rack" },
  { id: "row", label: "Row" },
  { id: "rowPosition", label: "Position in row" },
  { id: "heightU", label: "Height (U)" },
  { id: "numbering", label: "U numbering" },
  { id: "width", label: "Width" },
  { id: "depth", label: "Depth (mm)" },
  { id: "role", label: "Role" },
  { id: "status", label: "Status" },
  { id: "facilityId", label: "Facility ID" },
  { id: "assetTag", label: "Asset tag" },
  { id: "serial", label: "Serial" },
  { id: "manufacturer", label: "Manufacturer" },
  { id: "model", label: "Model" },
  { id: "maxWeight", label: "Max weight" },
  { id: "powerBudget", label: "Power budget (W)" },
  { id: "airflow", label: "Airflow" },
  { id: "notes", label: "Notes" },
];

export const DEVICE_COLUMNS: { id: DeviceField; label: string }[] = [
  { id: "rack", label: "Rack" },
  { id: "position", label: "Position (U)" },
  { id: "heightU", label: "Height (U)" },
  { id: "face", label: "Face" },
  { id: "fullDepth", label: "Full depth" },
  { id: "name", label: "Name" },
  { id: "role", label: "Role" },
  { id: "manufacturer", label: "Manufacturer" },
  { id: "model", label: "Model" },
  { id: "serial", label: "Serial" },
  { id: "assetTag", label: "Asset tag" },
  { id: "status", label: "Status" },
  { id: "mgmtAddress", label: "Management address" },
  { id: "weight", label: "Weight" },
  { id: "powerTypical", label: "Typical power (W)" },
  { id: "powerMax", label: "Max power (W)" },
  { id: "psuCount", label: "Power supplies" },
  { id: "psu1Pdu", label: "PSU 1 PDU" },
  { id: "psu1Outlet", label: "PSU 1 outlet" },
  { id: "psu2Pdu", label: "PSU 2 PDU" },
  { id: "psu2Outlet", label: "PSU 2 outlet" },
  { id: "airflow", label: "Airflow" },
  { id: "notes", label: "Notes" },
];

export const PORT_COLUMNS: { id: PortField; label: string }[] = [
  { id: "rack", label: "Rack" },
  { id: "device", label: "Device" },
  { id: "name", label: "Port" },
  { id: "description", label: "Description" },
  { id: "type", label: "Type" },
  { id: "speed", label: "Speed" },
  { id: "mode", label: "Mode" },
  { id: "vlan", label: "VLAN" },
  { id: "taggedVlans", label: "Tagged VLANs" },
  { id: "portChannel", label: "Port channel" },
  { id: "poe", label: "PoE" },
  { id: "ipAddress", label: "IP address" },
  { id: "status", label: "Status" },
  { id: "notes", label: "Notes" },
];

export const PDU_COLUMNS: { id: PduField; label: string }[] = [
  { id: "rack", label: "Rack" },
  { id: "name", label: "Name" },
  { id: "feed", label: "Feed" },
  { id: "mounting", label: "Mounting" },
  { id: "position", label: "Position (U)" },
  { id: "heightU", label: "Height (U)" },
  { id: "voltage", label: "Voltage" },
  { id: "amps", label: "Amps" },
  { id: "phase", label: "Phase" },
  { id: "outlets", label: "Outlets" },
  { id: "outletType", label: "Outlet type" },
  { id: "sourcePanel", label: "Source panel" },
  { id: "sourceCircuit", label: "Source circuit" },
  { id: "manufacturer", label: "Manufacturer" },
  { id: "model", label: "Model" },
  { id: "notes", label: "Notes" },
];

/** Columns a new document starts with hidden, per table. Columns can show them again. */
export const DEFAULT_HIDDEN_COLUMNS: Record<RackTable, string[]> = {
  racks: ["width", "depth", "facilityId", "assetTag", "serial", "manufacturer", "model", "airflow"],
  devices: ["serial", "assetTag", "mgmtAddress", "powerMax", "psuCount", "airflow"],
  ports: ["poe", "ipAddress"],
  pdus: ["position", "heightU", "sourcePanel", "sourceCircuit", "manufacturer", "model"],
};

export type RackTableSpec = {
  table: RackTable;
  /** The tab and section name. */
  label: string;
  /** One row, in a sentence: "rack", "device", "PDU". */
  noun: string;
  nounPlural: string;
  fields: readonly string[];
  columns: readonly RackColumn[];
  /** The column that names a row, such as the rack name. */
  nameColumn: string;
  /** Row id prefix: r1, d1, i1, p1. */
  idPrefix: string;
  max: number;
};

export const RACK_TABLE_SPECS: Record<RackTable, RackTableSpec> = {
  racks: {
    table: "racks",
    label: "Racks",
    noun: "rack",
    nounPlural: "racks",
    fields: RACK_FIELDS,
    columns: RACK_COLUMNS,
    nameColumn: "name",
    idPrefix: "r",
    max: 2000,
  },
  devices: {
    table: "devices",
    label: "Devices",
    noun: "device",
    nounPlural: "devices",
    fields: DEVICE_FIELDS,
    columns: DEVICE_COLUMNS,
    nameColumn: "name",
    idPrefix: "d",
    max: 20000,
  },
  ports: {
    table: "ports",
    label: "Ports",
    noun: "port",
    nounPlural: "ports",
    fields: PORT_FIELDS,
    columns: PORT_COLUMNS,
    nameColumn: "name",
    idPrefix: "i",
    max: 20000,
  },
  pdus: {
    table: "pdus",
    label: "Power",
    noun: "PDU",
    nounPlural: "PDUs",
    fields: PDU_FIELDS,
    columns: PDU_COLUMNS,
    nameColumn: "name",
    idPrefix: "p",
    max: 5000,
  },
};

/** Every site field, in form order. Each one is plain text. */
export const SITE_FIELDS = [
  "site",
  "building",
  "floor",
  "room",
  "cage",
  "tenant",
  "address",
  "contact",
  "contactDetails",
  "remoteHands",
  "weightUnit",
  "defaultRackHeight",
  "defaultVoltage",
  "notes",
] as const;

export type SiteField = (typeof SITE_FIELDS)[number];
export type SiteFields = Record<SiteField, string>;

export type SiteFieldSpec = {
  id: SiteField;
  label: string;
  multiline?: boolean;
  /** Suggested values. Any text is still allowed. */
  choices?: readonly string[];
  placeholder?: string;
};

export type SiteGroup = { id: string; label: string; fields: SiteFieldSpec[] };

export const SITE_GROUPS: SiteGroup[] = [
  {
    id: "site",
    label: "Site",
    fields: [
      { id: "site", label: "Data center or site", placeholder: "DC1" },
      { id: "building", label: "Building" },
      { id: "floor", label: "Floor" },
      { id: "room", label: "Room or hall" },
      { id: "cage", label: "Cage or suite" },
      { id: "tenant", label: "Tenant" },
      { id: "address", label: "Address", multiline: true },
    ],
  },
  {
    id: "contacts",
    label: "Contacts",
    fields: [
      { id: "contact", label: "Site contact" },
      { id: "contactDetails", label: "Contact phone or email" },
      { id: "remoteHands", label: "Remote hands", multiline: true },
    ],
  },
  {
    id: "defaults",
    label: "Defaults",
    fields: [
      { id: "weightUnit", label: "Weight unit", choices: WEIGHT_UNIT_CHOICES },
      { id: "defaultRackHeight", label: "Default rack height (U)", choices: ["42", "45", "48", "24"] },
      { id: "defaultVoltage", label: "Default PDU voltage", choices: ["208", "230", "120", "415"] },
    ],
  },
  {
    id: "notes",
    label: "Notes",
    fields: [{ id: "notes", label: "Notes", multiline: true }],
  },
];

export const SITE_FIELD_SPECS: SiteFieldSpec[] = SITE_GROUPS.flatMap((group) => group.fields);

export type RackElevationDocument = {
  kind: typeof RACKS_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  fields: SiteFields;
  /** Hidden grid columns, one list per table. */
  hiddenColumns: Record<RackTable, string[]>;
  racks: Rack[];
  devices: RackDevice[];
  /** Ports on the devices. Empty in a file saved before ports were added. */
  ports: RackPort[];
  pdus: RackPdu[];
  /** Omitted when the file has no tags. */
  tags?: string[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export type RackWarning = {
  /** The table the warning is about, or null for the site fields. */
  table: RackTable | null;
  /** The row the warning is about, when there is one. */
  rowId: string | null;
  message: string;
};

export function isRacksPath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(RACKS_EXT);
}

export function tableRowId(table: RackTable, index: number): string {
  return `${RACK_TABLE_SPECS[table].idPrefix}${index + 1}`;
}

export function blankRow(table: RackTable, id: string): RackTableRow {
  const row: RackTableRow = { id };
  for (const key of RACK_TABLE_SPECS[table].fields) row[key] = "";
  return row;
}

export function blankSiteFields(): SiteFields {
  const fields = {} as SiteFields;
  for (const key of SITE_FIELDS) fields[key] = "";
  return fields;
}

export function emptyRackElevation(name = DEFAULT_RACKS_NAME): RackElevationDocument {
  const fields = blankSiteFields();
  fields.weightUnit = "kg";
  fields.defaultRackHeight = String(DEFAULT_RACK_UNITS);
  fields.defaultVoltage = "208";
  return {
    kind: RACKS_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || DEFAULT_RACKS_NAME,
    fields,
    hiddenColumns: {
      racks: [...DEFAULT_HIDDEN_COLUMNS.racks],
      devices: [...DEFAULT_HIDDEN_COLUMNS.devices],
      ports: [...DEFAULT_HIDDEN_COLUMNS.ports],
      pdus: [...DEFAULT_HIDDEN_COLUMNS.pdus],
    },
    racks: [],
    devices: [],
    ports: [],
    pdus: [],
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

function readRows(table: RackTable, value: unknown): RackTableRow[] {
  const spec = RACK_TABLE_SPECS[table];
  const rowsIn = Array.isArray(value) ? value : [];
  const rows: RackTableRow[] = [];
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

function readHidden(value: unknown): Record<RackTable, string[]> {
  const source = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  const hidden = {} as Record<RackTable, string[]>;
  for (const table of RACK_TABLES) {
    const known = new Set<string>(RACK_TABLE_SPECS[table].fields);
    const list = source?.[table];
    hidden[table] = Array.isArray(list)
      ? [...new Set(list.filter((item): item is string => typeof item === "string" && known.has(item)))]
      : [...DEFAULT_HIDDEN_COLUMNS[table]];
  }
  return hidden;
}

/** A valid document, or null when the value is not one. Unknown fields are dropped. */
export function normalizeRackElevation(value: unknown): RackElevationDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== RACKS_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const fieldsIn =
    record.fields && typeof record.fields === "object" && !Array.isArray(record.fields)
      ? (record.fields as Record<string, unknown>)
      : {};
  const fields = blankSiteFields();
  for (const key of SITE_FIELDS) fields[key] = text(fieldsIn[key], FIELD_TEXT_CAP);
  const tags = readTags(record.tags);
  return {
    kind: RACKS_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name, 200) || DEFAULT_RACKS_NAME,
    fields,
    hiddenColumns: readHidden(record.hiddenColumns),
    racks: readRows("racks", record.racks) as Rack[],
    devices: readRows("devices", record.devices) as RackDevice[],
    ports: readRows("ports", record.ports) as RackPort[],
    pdus: readRows("pdus", record.pdus) as RackPdu[],
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
  };
}

/** The tables exports list. Ports are left out while the document has none. */
export function exportTables(doc: Pick<RackElevationDocument, "ports">): RackTable[] {
  return RACK_TABLES.filter((table) => table !== "ports" || doc.ports.length > 0);
}

export function isTableField(table: RackTable, id: string): boolean {
  return RACK_TABLE_SPECS[table].fields.includes(id);
}

export function isSiteField(id: string): id is SiteField {
  return (SITE_FIELDS as readonly string[]).includes(id);
}

export function tableRows(doc: RackElevationDocument, table: RackTable): RackTableRow[] {
  return doc[table] as RackTableRow[];
}

export function withTableRows(doc: RackElevationDocument, table: RackTable, rows: RackTableRow[]): RackElevationDocument {
  return { ...doc, [table]: rows } as RackElevationDocument;
}

export function visibleTableColumns(doc: Pick<RackElevationDocument, "hiddenColumns">, table: RackTable): RackColumn[] {
  const hidden = new Set(doc.hiddenColumns[table]);
  return RACK_TABLE_SPECS[table].columns.filter((column) => !hidden.has(column.id));
}

export function rowFieldValue(row: RackTableRow, id: string): string {
  return typeof row[id] === "string" && id !== "id" ? row[id]! : "";
}

export function withRowField(table: RackTable, row: RackTableRow, id: string, value: string): RackTableRow {
  if (!isTableField(table, id)) return row;
  return { ...row, [id]: text(value, CELL_TEXT_CAP) };
}

export function withSiteField(doc: RackElevationDocument, id: string, value: string): RackElevationDocument {
  if (!isSiteField(id)) return doc;
  return { ...doc, fields: { ...doc.fields, [id]: text(value, FIELD_TEXT_CAP) } };
}

/**
 * The site groups with text, in form order, as Field and Value rows. Blank
 * fields and empty groups are left out, the same as runbook exports.
 */
export function filledSiteGroups(doc: Pick<RackElevationDocument, "fields">): { label: string; rows: [string, string][] }[] {
  return SITE_GROUPS.map((group) => ({
    label: group.label,
    rows: group.fields
      .filter((spec) => doc.fields[spec.id].trim())
      .map((spec) => [spec.label, doc.fields[spec.id].trim()] as [string, string]),
  })).filter((group) => group.rows.length > 0);
}

export function siteFieldLabel(id: string): string {
  return SITE_FIELD_SPECS.find((spec) => spec.id === id)?.label ?? id;
}

export function tableColumnLabel(table: RackTable, id: string): string {
  return RACK_TABLE_SPECS[table].columns.find((column) => column.id === id)?.label ?? id;
}

/** File name for a document name. Characters a file system refuses become "-". */
export function racksFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || DEFAULT_RACKS_NAME;
  return base.toLowerCase().endsWith(RACKS_EXT) ? base : `${base}${RACKS_EXT}`;
}

/** The file name without the folder or `.racks.json`. */
export function racksStem(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName;
  return base.replace(/\.racks\.json$/i, "") || DEFAULT_RACKS_NAME;
}

/** A one-line place name for titles: site, room, cage, and tenant. */
export function sitePlace(doc: Pick<RackElevationDocument, "fields">): string {
  const parts = [doc.fields.site, doc.fields.building, doc.fields.room, doc.fields.cage].map((part) => part.trim()).filter(Boolean);
  const tenant = doc.fields.tenant.trim();
  return [parts.join(", "), tenant ? `Tenant: ${tenant}` : ""].filter(Boolean).join(" · ");
}
