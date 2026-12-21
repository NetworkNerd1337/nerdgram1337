import { parseTableReport, restoreFormula } from "../cableMap/csv.js";
import {
  RACK_TABLE_SPECS,
  RACK_TABLES,
  exportTables,
  SITE_FIELD_SPECS,
  SITE_GROUPS,
  blankRow,
  emptyRackElevation,
  tableRowId,
  tableRows,
  withRowField,
  withSiteField,
  withTableRows,
  type RackElevationDocument,
  type RackTable,
  type RackTableRow,
  type SiteField,
} from "./model.js";
import { defaultRackUnits, sameName } from "./layout.js";

/** Title cells of the sections of a whole-document CSV. */
export const CSV_SITE_TITLE = "Site";
export const CSV_TABLE_TITLES: Record<RackTable, string> = {
  racks: "Racks",
  devices: "Devices",
  ports: "Ports",
  pdus: "PDUs",
};

/** Header row, then one row per item, every column in grid order. */
export function tableCsvRows(doc: RackElevationDocument, table: RackTable): string[][] {
  const columns = RACK_TABLE_SPECS[table].columns;
  return [columns.map((column) => column.label), ...tableRows(doc, table).map((row) => columns.map((column) => row[column.id] ?? ""))];
}

/** Only the columns the grid shows, for print, PDF, and Share. */
export function visibleTableRows(doc: RackElevationDocument, table: RackTable): string[][] {
  const hidden = new Set(doc.hiddenColumns[table]);
  const columns = RACK_TABLE_SPECS[table].columns.filter((column) => !hidden.has(column.id));
  return [columns.map((column) => column.label), ...tableRows(doc, table).map((row) => columns.map((column) => row[column.id] ?? ""))];
}

/**
 * The whole document as one CSV: a Site section with a Group, Field, and
 * Value row for every site field, then Racks, Devices, Ports, and PDUs
 * sections, each a title row and a table. Ports are left out when there are none. Every field is listed, blank or not, so the file
 * imports back with Import CSV.
 */
export function rackElevationCsvRows(doc: RackElevationDocument): string[][] {
  const site: string[][] = [[CSV_SITE_TITLE], ["Group", "Field", "Value"]];
  for (const group of SITE_GROUPS) for (const spec of group.fields) site.push([group.label, spec.label, doc.fields[spec.id]]);
  const out = [...site];
  for (const table of exportTables(doc)) out.push([], [CSV_TABLE_TITLES[table]], ...tableCsvRows(doc, table));
  return out;
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Other names a spreadsheet or DCIM export often uses for a column, per table. */
const ALIASES: Record<RackTable, Record<string, string>> = {
  racks: {
    rackname: "name",
    cabinet: "name",
    rowname: "row",
    position: "rowPosition",
    order: "rowPosition",
    units: "heightU",
    height: "heightU",
    rackunits: "heightU",
    uheight: "heightU",
    descendingunits: "numbering",
    weightcapacity: "maxWeight",
    maxload: "maxWeight",
    powerbudget: "powerBudget",
    budgetw: "powerBudget",
    facility: "facilityId",
    asset: "assetTag",
    serialnumber: "serial",
    vendor: "manufacturer",
    comments: "notes",
  },
  devices: {
    cabinet: "rack",
    rackname: "rack",
    u: "position",
    ru: "position",
    startu: "position",
    startingu: "position",
    unit: "position",
    lowestu: "position",
    uheight: "heightU",
    height: "heightU",
    size: "heightU",
    units: "heightU",
    side: "face",
    rackface: "face",
    isfulldepth: "fullDepth",
    device: "name",
    devicename: "name",
    hostname: "name",
    devicerole: "role",
    type: "role",
    devicetype: "model",
    vendor: "manufacturer",
    make: "manufacturer",
    serialnumber: "serial",
    asset: "assetTag",
    ip: "mgmtAddress",
    managementip: "mgmtAddress",
    oobip: "mgmtAddress",
    weightkg: "weight",
    weightlb: "weight",
    power: "powerTypical",
    watts: "powerTypical",
    typicalw: "powerTypical",
    powerw: "powerTypical",
    maxw: "powerMax",
    maxpower: "powerMax",
    psus: "psuCount",
    powersupplies: "psuCount",
    comments: "notes",
  },
  ports: {
    cabinet: "rack",
    rackname: "rack",
    switch: "device",
    devicename: "device",
    hostname: "device",
    name: "name",
    portname: "name",
    interface: "name",
    interfacename: "name",
    label: "description",
    media: "type",
    connector: "type",
    formfactor: "type",
    switchportmode: "mode",
    accessvlan: "vlan",
    nativevlan: "vlan",
    untaggedvlan: "vlan",
    vlanid: "vlan",
    allowedvlans: "taggedVlans",
    trunkvlans: "taggedVlans",
    taggedvlan: "taggedVlans",
    lag: "portChannel",
    channelgroup: "portChannel",
    etherchannel: "portChannel",
    ip: "ipAddress",
    address: "ipAddress",
    state: "status",
    comments: "notes",
  },
  pdus: {
    cabinet: "rack",
    pdu: "name",
    pduname: "name",
    side: "feed",
    powerfeed: "feed",
    mount: "mounting",
    volts: "voltage",
    v: "voltage",
    breaker: "amps",
    a: "amps",
    current: "amps",
    outletcount: "outlets",
    receptacles: "outlets",
    receptacletype: "outletType",
    panel: "sourcePanel",
    circuit: "sourceCircuit",
    vendor: "manufacturer",
    comments: "notes",
  },
};

function headerMap(table: RackTable): Map<string, string> {
  const map = new Map<string, string>();
  for (const column of RACK_TABLE_SPECS[table].columns) {
    map.set(headerKey(column.label), column.id);
    map.set(headerKey(column.id), column.id);
  }
  for (const [alias, field] of Object.entries(ALIASES[table])) if (!map.has(alias)) map.set(alias, field);
  return map;
}

const HEADERS: Record<RackTable, Map<string, string>> = {
  racks: headerMap("racks"),
  devices: headerMap("devices"),
  ports: headerMap("ports"),
  pdus: headerMap("pdus"),
};

const SITE_BY_LABEL = new Map<string, SiteField>();
for (const spec of SITE_FIELD_SPECS) {
  SITE_BY_LABEL.set(headerKey(spec.label), spec.id);
  SITE_BY_LABEL.set(headerKey(spec.id), spec.id);
}

export type RackImport = {
  document: RackElevationDocument;
  /** Header cells that matched no column. Their values are not imported. */
  ignored: string[];
  unterminated: boolean;
  /** Site fields with a value. 0 for a plain device table. */
  siteFields: number;
  /** Racks added because a device, port, or PDU named a rack the file did not list. */
  addedRacks: number;
};

/** A row whose only text is a section title, such as "Site" or "Devices". */
function titleOf(row: readonly string[] | undefined): string | null {
  if (!row) return null;
  const cells = row.map((cell) => cell.trim()).filter(Boolean);
  if (cells.length !== 1) return null;
  const key = headerKey(cells[0]!);
  if (key === headerKey(CSV_SITE_TITLE)) return "site";
  for (const table of RACK_TABLES) if (key === headerKey(CSV_TABLE_TITLES[table])) return table;
  return null;
}

function readTable(
  document: RackElevationDocument,
  table: RackTable,
  rows: readonly string[][],
  ignored: string[],
  prefix: string,
): RackElevationDocument {
  const header = rows[0] ?? [];
  const map = HEADERS[table];
  const fields = header.map((cell) => map.get(headerKey(cell)) ?? null);
  for (const [index, cell] of header.entries()) {
    if (cell.trim() && fields[index] === null) ignored.push(`${prefix}${cell.trim()}`);
  }
  const used = new Set<string>();
  const columnFields = fields.map((field) => {
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
  const out: RackTableRow[] = [...tableRows(document, table)];
  for (const row of rows.slice(1)) {
    if (out.length >= RACK_TABLE_SPECS[table].max) break;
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

/** Racks that devices, ports, or PDUs name but the document does not list, added in first-seen order. */
function addMissingRacks(document: RackElevationDocument): { document: RackElevationDocument; added: number } {
  const racks = [...document.racks];
  let added = 0;
  for (const item of [...document.devices, ...document.ports, ...document.pdus]) {
    const name = item.rack.trim();
    if (!name || racks.some((rack) => sameName(rack.name, name))) continue;
    const rack = blankRow("racks", tableRowId("racks", racks.length)) as RackElevationDocument["racks"][number];
    rack.name = name;
    rack.row = "Row A";
    rack.rowPosition = String(racks.length + 1);
    rack.heightU = String(defaultRackUnits(document));
    rack.numbering = "Bottom to top";
    rack.status = "Active";
    racks.push(rack);
    added += 1;
  }
  return { document: { ...document, racks }, added };
}

/**
 * Read a whole-document CSV, with Site, Racks, Devices, Ports, and PDUs sections, or
 * a plain CSV or tab-separated device table with a header row. A row with no
 * value in any known column is skipped. A rack that devices name but the file
 * does not list is added with the default height.
 */
export function importRackTable(text: string, name: string): RackImport {
  const report = parseTableReport(text);
  const allRows = report.rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  let document = emptyRackElevation(name);
  const ignored: string[] = [];
  let siteFields = 0;
  const sections = allRows.map((row, index) => ({ index, title: titleOf(row) })).filter((item) => item.title !== null);
  if (sections.length === 0) {
    document = readTable(document, "devices", allRows, ignored, "");
  } else {
    sections.forEach((section, order) => {
      const end = sections[order + 1]?.index ?? allRows.length;
      const body = allRows.slice(section.index + 1, end);
      if (section.title === "site") {
        for (const row of body) {
          const [group = "", label = "", ...rest] = row;
          if (headerKey(group) === "group" && headerKey(label) === "field") continue;
          const id = SITE_BY_LABEL.get(headerKey(label));
          const value = restoreFormula(rest.join(",").trim());
          if (!id) {
            if (label.trim() && value) ignored.push(`Site: ${label.trim()}`);
            continue;
          }
          document = withSiteField(document, id, value);
          if (value) siteFields += 1;
        }
        return;
      }
      const table = section.title as RackTable;
      document = readTable(document, table, body, ignored, `${CSV_TABLE_TITLES[table]}: `);
    });
  }
  const filled = addMissingRacks(document);
  return { document: filled.document, ignored, unterminated: report.unterminated, siteFields, addedRacks: filled.added };
}

/** What the import creates, in one sentence. */
export function rackImportSummary(result: Pick<RackImport, "document" | "siteFields" | "addedRacks">): string {
  const doc = result.document;
  const parts = [
    `${doc.racks.length} ${doc.racks.length === 1 ? "rack" : "racks"}`,
    `${doc.devices.length} ${doc.devices.length === 1 ? "device" : "devices"}`,
    `${doc.pdus.length} ${doc.pdus.length === 1 ? "PDU" : "PDUs"}`,
  ];
  if (doc.ports.length > 0) parts.splice(2, 0, `${doc.ports.length} ${doc.ports.length === 1 ? "port" : "ports"}`);
  if (result.siteFields > 0) parts.push(`${result.siteFields} site ${result.siteFields === 1 ? "field" : "fields"}`);
  const last = parts.pop();
  const listed = `${parts.join(", ")}, and ${last}`;
  const added =
    result.addedRacks > 0
      ? ` ${result.addedRacks} ${result.addedRacks === 1 ? "rack was" : "racks were"} added because devices name ${result.addedRacks === 1 ? "it" : "them"}.`
      : "";
  return `${listed} will be in the new rack elevation.${added}`;
}
