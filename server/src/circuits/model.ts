/**
 * Circuit inventory documents. An inventory is a `.circuits.json` file that
 * lists carrier circuits. It is not a diagram and not a cable map.
 */
import { readWarningsMuted } from "../documentMute.js";

export const CIRCUITS_EXT = ".circuits.json";
export const CIRCUITS_KIND = "nerdgram.circuits";
export const DEFAULT_INVENTORY_NAME = "Circuit inventory";
/** Rows kept from one file. A larger list is cut, the same way cable maps cap runs. */
export const MAX_CIRCUITS = 20000;

export const CIRCUIT_STATUS_CHOICES = [
  "planned",
  "ordered",
  "installing",
  "active",
  "pending disconnect",
  "disconnected",
] as const;

export const SERVICE_TYPE_CHOICES = [
  "DIA",
  "Broadband",
  "MPLS",
  "Ethernet (EPL)",
  "Ethernet (EVPL)",
  "Wavelength",
  "Dark fiber",
  "SD-WAN underlay",
  "LTE/5G",
  "SIP trunk",
  "PRI",
] as const;

/** Every circuit field, in schedule order. Each field is plain text. */
export const CIRCUIT_FIELDS = [
  "circuitId",
  "carrier",
  "accountNumber",
  "serviceType",
  "bandwidth",
  "status",
  "aSite",
  "aAddress",
  "aDemarc",
  "aDevice",
  "aPort",
  "zSite",
  "zAddress",
  "zDemarc",
  "zDevice",
  "zPort",
  "handoff",
  "vlan",
  "ipAddressing",
  "term",
  "contractStart",
  "contractEnd",
  "installDate",
  "mrc",
  "supportContact",
  "supportPhone",
  "supportEmail",
  "notes",
] as const;

export type CircuitField = (typeof CIRCUIT_FIELDS)[number];

export type Circuit = { id: string } & Record<CircuitField, string>;

export type CircuitInventoryDocument = {
  kind: typeof CIRCUITS_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  hiddenColumns: string[];
  circuits: Circuit[];
  /** Omitted when the file has no tags. */
  tags?: string[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export type CircuitWarning = {
  circuitId: string;
  message: string;
};

export const CIRCUIT_COLUMNS: { id: CircuitField; label: string }[] = [
  { id: "circuitId", label: "Circuit ID" },
  { id: "carrier", label: "Carrier" },
  { id: "accountNumber", label: "Account number" },
  { id: "serviceType", label: "Service type" },
  { id: "bandwidth", label: "Bandwidth" },
  { id: "status", label: "Status" },
  { id: "aSite", label: "A site" },
  { id: "aAddress", label: "A address" },
  { id: "aDemarc", label: "A demarc" },
  { id: "aDevice", label: "A device" },
  { id: "aPort", label: "A port" },
  { id: "zSite", label: "Z site" },
  { id: "zAddress", label: "Z address" },
  { id: "zDemarc", label: "Z demarc" },
  { id: "zDevice", label: "Z device" },
  { id: "zPort", label: "Z port" },
  { id: "handoff", label: "Handoff" },
  { id: "vlan", label: "VLAN" },
  { id: "ipAddressing", label: "IP addressing" },
  { id: "term", label: "Contract term" },
  { id: "contractStart", label: "Contract start" },
  { id: "contractEnd", label: "Contract end" },
  { id: "installDate", label: "Install date" },
  { id: "mrc", label: "Monthly cost" },
  { id: "supportContact", label: "Support contact" },
  { id: "supportPhone", label: "Support phone" },
  { id: "supportEmail", label: "Support email" },
  { id: "notes", label: "Notes" },
];

/**
 * Columns the export dialog chooses first: the ones most inventory exports are
 * for. The user can add or remove any column before exporting.
 */
export const CIRCUIT_EXPORT_SUGGESTED: CircuitField[] = [
  "circuitId",
  "carrier",
  "serviceType",
  "bandwidth",
  "status",
  "aSite",
  "zSite",
  "contractEnd",
  "mrc",
];

/** Columns a new inventory starts with hidden. Columns can show them again. */
export const DEFAULT_HIDDEN_COLUMNS: CircuitField[] = [
  "aAddress",
  "zAddress",
  "zDevice",
  "zPort",
  "ipAddressing",
  "installDate",
  "supportContact",
  "supportEmail",
];

/** Date columns. A value is checked as YYYY-MM-DD when it is not blank. */
export const DATE_FIELDS: readonly CircuitField[] = ["contractStart", "contractEnd", "installDate"];

export function isCircuitInventoryPath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(CIRCUITS_EXT);
}

export function circuitRowId(index: number): string {
  return `c${index + 1}`;
}

export function blankCircuit(id: string): Circuit {
  const circuit = { id } as Circuit;
  for (const key of CIRCUIT_FIELDS) circuit[key] = "";
  return circuit;
}

export function emptyCircuitInventory(name = DEFAULT_INVENTORY_NAME): CircuitInventoryDocument {
  return {
    kind: CIRCUITS_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || DEFAULT_INVENTORY_NAME,
    hiddenColumns: [...DEFAULT_HIDDEN_COLUMNS],
    circuits: [],
  };
}

function text(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, 1000);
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

/** A valid inventory, or null when the value is not one. Unknown fields are dropped. */
export function normalizeCircuitInventory(value: unknown): CircuitInventoryDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== CIRCUITS_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const rowsIn = Array.isArray(record.circuits) ? record.circuits : [];
  const circuits: Circuit[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < rowsIn.length && circuits.length < MAX_CIRCUITS; index += 1) {
    const item = rowsIn[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    let id = text(row.id).slice(0, 64) || circuitRowId(circuits.length);
    if (seen.has(id)) id = `${id}-${circuits.length + 1}`;
    seen.add(id);
    const circuit = blankCircuit(id);
    for (const key of CIRCUIT_FIELDS) circuit[key] = text(row[key]);
    circuits.push(circuit);
  }
  const known = new Set<string>(CIRCUIT_FIELDS);
  const hidden = Array.isArray(record.hiddenColumns)
    ? [...new Set(record.hiddenColumns.filter((item): item is string => typeof item === "string" && known.has(item)))]
    : [...DEFAULT_HIDDEN_COLUMNS];
  const tags = readTags(record.tags);
  return {
    kind: CIRCUITS_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name).slice(0, 200) || DEFAULT_INVENTORY_NAME,
    hiddenColumns: hidden,
    circuits,
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
  };
}

export function isCircuitField(id: string): id is CircuitField {
  return (CIRCUIT_FIELDS as readonly string[]).includes(id);
}

export function visibleCircuitColumns(doc: Pick<CircuitInventoryDocument, "hiddenColumns">): { id: CircuitField; label: string }[] {
  const hidden = new Set(doc.hiddenColumns);
  return CIRCUIT_COLUMNS.filter((column) => !hidden.has(column.id));
}

export function circuitFieldValue(circuit: Circuit, id: string): string {
  return isCircuitField(id) ? circuit[id] : "";
}

export function withCircuitField(circuit: Circuit, id: string, value: string): Circuit {
  if (!isCircuitField(id)) return circuit;
  return { ...circuit, [id]: text(value) };
}

/** File name for an inventory name. Characters a file system refuses become "-". */
export function circuitInventoryFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || DEFAULT_INVENTORY_NAME;
  return base.toLowerCase().endsWith(CIRCUITS_EXT) ? base : `${base}${CIRCUITS_EXT}`;
}

/** The file name without the folder or `.circuits.json`. */
export function circuitInventoryStem(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName;
  return base.replace(/\.circuits\.json$/i, "") || DEFAULT_INVENTORY_NAME;
}
