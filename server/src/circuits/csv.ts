import { parseTableReport, restoreFormula } from "../cableMap/csv.js";
import {
  CIRCUIT_COLUMNS,
  MAX_CIRCUITS,
  blankCircuit,
  circuitRowId,
  emptyCircuitInventory,
  withCircuitField,
  type CircuitField,
  type CircuitInventoryDocument,
} from "./model.js";

/** Header row, then one row per circuit, every column in schedule order. */
export function circuitCsvRows(doc: CircuitInventoryDocument): string[][] {
  const header = CIRCUIT_COLUMNS.map((column) => column.label);
  const body = doc.circuits.map((circuit) => CIRCUIT_COLUMNS.map((column) => circuit[column.id]));
  return [header, ...body];
}

/**
 * A header row and one row per circuit for the given columns, in the order
 * given. Unknown ids are skipped. Used by every export that lets the user pick columns.
 */
export function circuitRowsForColumns(doc: CircuitInventoryDocument, ids: readonly string[]): string[][] {
  const columns = ids
    .map((id) => CIRCUIT_COLUMNS.find((column) => column.id === id))
    .filter((column): column is (typeof CIRCUIT_COLUMNS)[number] => Boolean(column));
  return [columns.map((column) => column.label), ...doc.circuits.map((circuit) => columns.map((column) => circuit[column.id]))];
}

/** Only the columns the schedule shows, for print and PDF. */
export function visibleCircuitRows(doc: CircuitInventoryDocument): string[][] {
  const hidden = new Set(doc.hiddenColumns);
  const columns = CIRCUIT_COLUMNS.filter((column) => !hidden.has(column.id));
  return [columns.map((column) => column.label), ...doc.circuits.map((circuit) => columns.map((column) => circuit[column.id]))];
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Other names a spreadsheet often uses for a column. Keys are compared without spaces or punctuation. */
const ALIASES: Record<string, CircuitField> = {
  circuit: "circuitId",
  circuitnumber: "circuitId",
  cid: "circuitId",
  provider: "carrier",
  vendor: "carrier",
  isp: "carrier",
  account: "accountNumber",
  accountno: "accountNumber",
  ban: "accountNumber",
  service: "serviceType",
  type: "serviceType",
  speed: "bandwidth",
  capacity: "bandwidth",
  cir: "bandwidth",
  site: "aSite",
  location: "aSite",
  alocation: "aSite",
  address: "aAddress",
  demarc: "aDemarc",
  device: "aDevice",
  router: "aDevice",
  interface: "aPort",
  port: "aPort",
  zlocation: "zSite",
  pop: "zSite",
  vlanid: "vlan",
  ip: "ipAddressing",
  ipblock: "ipAddressing",
  subnet: "ipAddressing",
  wanip: "ipAddressing",
  termmonths: "term",
  startdate: "contractStart",
  enddate: "contractEnd",
  expiration: "contractEnd",
  expires: "contractEnd",
  renewaldate: "contractEnd",
  installed: "installDate",
  mrc: "mrc",
  monthlycharge: "mrc",
  cost: "mrc",
  support: "supportPhone",
  noc: "supportPhone",
  nocphone: "supportPhone",
  email: "supportEmail",
  contact: "supportContact",
  comments: "notes",
  description: "notes",
};

const BY_HEADER = new Map<string, CircuitField>();
for (const column of CIRCUIT_COLUMNS) {
  BY_HEADER.set(headerKey(column.label), column.id);
  BY_HEADER.set(headerKey(column.id), column.id);
}
for (const [alias, field] of Object.entries(ALIASES)) {
  if (!BY_HEADER.has(alias)) BY_HEADER.set(alias, field);
}

export type CircuitImport = {
  document: CircuitInventoryDocument;
  /** Header cells that matched no circuit column. Their values are not imported. */
  ignored: string[];
  unterminated: boolean;
};

/**
 * Read a CSV or tab-separated table with a header row into an inventory.
 * The header names the columns. A row with no value in any known column is skipped.
 */
export function importCircuitTable(text: string, name: string): CircuitImport {
  const report = parseTableReport(text);
  const rows = report.rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  const document = emptyCircuitInventory(name);
  const header = rows[0] ?? [];
  const fields: (CircuitField | null)[] = header.map((cell) => BY_HEADER.get(headerKey(cell)) ?? null);
  const ignored = header.filter((cell, index) => cell.trim() && fields[index] === null).map((cell) => cell.trim());
  const used = new Set<CircuitField>();
  const columnFields = fields.map((field) => {
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
  for (const row of rows.slice(1)) {
    if (document.circuits.length >= MAX_CIRCUITS) break;
    let circuit = blankCircuit(circuitRowId(document.circuits.length));
    let any = false;
    row.forEach((cell, index) => {
      const field = columnFields[index];
      if (!field) return;
      const value = restoreFormula(cell.trim());
      if (value) any = true;
      circuit = withCircuitField(circuit, field, value);
    });
    if (any) document.circuits.push(circuit);
  }
  // Columns the file fills stay visible, even when a new inventory would hide them.
  document.hiddenColumns = document.hiddenColumns.filter((id) => !used.has(id as CircuitField));
  return { document, ignored, unterminated: report.unterminated };
}
