import { hostAddressText } from "../ipplans/hosts.js";
import { followDevicePorts, nextPortName, portNameTaken, portProblems, rackOfDevice } from "./ports.js";
import {
  PORT_MODE_CHOICES,
  PORT_POE_CHOICES,
  PORT_SPEED_CHOICES,
  PORT_STATUS_CHOICES,
  PORT_TYPE_CHOICES,
  DEVICE_ROLE_CHOICES,
  DEVICE_STATUS_CHOICES,
  DEVICE_FACE_CHOICES,
  AIRFLOW_CHOICES,
  OUTLET_TYPE_CHOICES,
  PDU_FEED_CHOICES,
  PDU_MOUNTING_CHOICES,
  PDU_PHASE_CHOICES,
  RACK_NUMBERING_CHOICES,
  RACK_ROLE_CHOICES,
  RACK_STATUS_CHOICES,
  RACK_TABLE_SPECS,
  RACK_WIDTH_CHOICES,
  YES_NO_CHOICES,
  blankRow,
  rowFieldValue,
  tableRowId,
  tableRows,
  withRowField,
  withTableRows,
  type RackElevationDocument,
  type RackTable,
  type RackTableRow,
  type RackWarning,
} from "./model.js";
import {
  defaultRackUnits,
  deviceConnections,
  findRack,
  formatWatts,
  formatWeight,
  itemSpan,
  overlaps,
  placedItems,
  rackRows,
  rackTotals,
  rackUnits,
  readNumber,
  readWhole,
  sameName,
  spanLabel,
  unitLabel,
  weightUnit,
  isRackMountedPdu,
} from "./layout.js";

export type RackGroupBy = "none" | "rack" | "row" | "role" | "status" | "face" | "feed" | "manufacturer" | "device" | "mode" | "speed" | "vlan";

/** Group choices for each grid. */
export const RACK_GROUP_CHOICES: Record<RackTable, { id: RackGroupBy; label: string }[]> = {
  racks: [
    { id: "none", label: "None" },
    { id: "row", label: "Row" },
    { id: "role", label: "Role" },
    { id: "status", label: "Status" },
  ],
  devices: [
    { id: "none", label: "None" },
    { id: "rack", label: "Rack" },
    { id: "role", label: "Role" },
    { id: "status", label: "Status" },
    { id: "face", label: "Face" },
    { id: "manufacturer", label: "Manufacturer" },
  ],
  ports: [
    { id: "none", label: "None" },
    { id: "device", label: "Device" },
    { id: "status", label: "Status" },
    { id: "mode", label: "Mode" },
    { id: "speed", label: "Speed" },
    { id: "vlan", label: "VLAN" },
  ],
  pdus: [
    { id: "none", label: "None" },
    { id: "rack", label: "Rack" },
    { id: "feed", label: "Feed" },
  ],
};

/** Suggestions each column offers before the values a document already uses. */
export const COLUMN_CHOICES: Record<RackTable, Record<string, readonly string[]>> = {
  racks: {
    heightU: ["42", "45", "48", "24", "12"],
    numbering: RACK_NUMBERING_CHOICES,
    width: RACK_WIDTH_CHOICES,
    role: RACK_ROLE_CHOICES,
    status: RACK_STATUS_CHOICES,
    airflow: AIRFLOW_CHOICES,
  },
  devices: {
    heightU: ["1", "2", "3", "4", "5", "6", "8", "10"],
    face: DEVICE_FACE_CHOICES,
    fullDepth: YES_NO_CHOICES,
    role: DEVICE_ROLE_CHOICES,
    status: DEVICE_STATUS_CHOICES,
    psuCount: ["1", "2", "4"],
    airflow: AIRFLOW_CHOICES,
  },
  ports: {
    type: PORT_TYPE_CHOICES,
    speed: PORT_SPEED_CHOICES,
    mode: PORT_MODE_CHOICES,
    poe: PORT_POE_CHOICES,
    status: PORT_STATUS_CHOICES,
  },
  pdus: {
    feed: PDU_FEED_CHOICES,
    mounting: PDU_MOUNTING_CHOICES,
    heightU: ["1", "2"],
    voltage: ["208", "230", "120", "415"],
    amps: ["16", "20", "30", "32", "60"],
    phase: PDU_PHASE_CHOICES,
    outlets: ["8", "12", "24", "36", "42"],
    outletType: OUTLET_TYPE_CHOICES,
  },
};

/** Columns that hold a rack name, so they suggest the document's racks. */
export function rackNameColumn(table: RackTable, column: string): boolean {
  return table !== "racks" && column === "rack";
}

export function nextRowId(doc: RackElevationDocument, table: RackTable): string {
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

/** A rack name that is not taken yet: R01, R02, and so on. */
export function nextRackName(doc: RackElevationDocument): string {
  let index = doc.racks.length + 1;
  const taken = (name: string) => doc.racks.some((rack) => sameName(rack.name, name));
  let name = `R${String(index).padStart(2, "0")}`;
  while (taken(name)) {
    index += 1;
    name = `R${String(index).padStart(2, "0")}`;
  }
  return name;
}

/**
 * A new row goes at the end. A rack gets the next free name, the last rack's
 * row, and the next position in it. A device or PDU keeps the last row's
 * rack, so a rack is filled in one run. A port goes on `device`, or on the
 * last row's device, with the next port name.
 */
export function addRow(
  doc: RackElevationDocument,
  table: RackTable,
  device?: { rack: string; name: string } | null,
): RackElevationDocument {
  const rows = tableRows(doc, table);
  const last =
    table === "ports" && device
      ? rows.filter((row) => sameName(row.rack ?? "", device.rack) && sameName(row.device ?? "", device.name)).at(-1)
      : rows[rows.length - 1];
  const row = blankRow(table, nextRowId(doc, table));
  if (table === "racks") {
    row.name = nextRackName(doc);
    row.row = last?.row ?? "Row A";
    const lastPosition = last ? readNumber(last.rowPosition) : null;
    row.rowPosition = String(lastPosition === null ? rows.length + 1 : lastPosition + 1);
    row.heightU = String(defaultRackUnits(doc));
    row.numbering = "Bottom to top";
    row.status = "Active";
  } else if (table === "devices") {
    row.rack = last?.rack ?? doc.racks[0]?.name ?? "";
    row.heightU = "1";
    row.face = "Front";
    row.fullDepth = "No";
    row.status = "Active";
  } else if (table === "ports") {
    const only = doc.devices.length === 1 ? doc.devices[0] : undefined;
    row.rack = device?.rack.trim() ?? last?.rack ?? only?.rack ?? "";
    row.device = device?.name.trim() ?? last?.device ?? only?.name ?? "";
    for (const column of ["type", "speed", "mode"]) row[column] = last?.[column] ?? "";
    row.name = nextPortName(last?.name ?? "", portNameTaken(doc, { rack: row.rack, device: row.device }));
    row.status = "Active";
  } else {
    row.rack = last?.rack ?? doc.racks[0]?.name ?? "";
    const lastFeed = last?.feed.trim().toUpperCase();
    row.feed = lastFeed === "A" ? "B" : "A";
    row.mounting = lastFeed === "A" ? "0U right" : "0U left";
    row.name = `PDU-${row.feed}`;
    row.voltage = doc.fields.defaultVoltage.trim() || "208";
    row.phase = "Single phase";
  }
  return withTableRows(doc, table, [...rows, row]);
}

/** A copy goes right below the source row. A rack copy gets a new name so device rack names stay unambiguous, and a port copy gets the next port name. */
export function duplicateRow(doc: RackElevationDocument, table: RackTable, id: string): RackElevationDocument {
  const rows = tableRows(doc, table);
  const index = rows.findIndex((row) => row.id === id);
  const source = rows[index];
  if (index < 0 || !source) return doc;
  const copy: RackTableRow = { ...source, id: nextRowId(doc, table) };
  if (table === "racks") copy.name = nextRackName(doc);
  if (table === "ports") {
    const taken = portNameTaken(doc, { rack: source.rack ?? "", device: source.device ?? "" });
    copy.name = nextPortName(source.name ?? "", taken);
  }
  const next = [...rows];
  next.splice(index + 1, 0, copy);
  return withTableRows(doc, table, next);
}

export function deleteRows(doc: RackElevationDocument, table: RackTable, ids: readonly string[]): RackElevationDocument {
  const drop = new Set(ids);
  return withTableRows(
    doc,
    table,
    tableRows(doc, table).filter((row) => !drop.has(row.id)),
  );
}

/**
 * Change one cell. Renaming a rack renames it on its devices and PDUs too, so
 * they stay in it, and renaming a PDU renames it on the PSUs that use it.
 * Ports stay with a device that is renamed or moved. A port given a device
 * name takes that device's rack when it has none.
 */
export function updateRow(doc: RackElevationDocument, table: RackTable, id: string, column: string, value: string): RackElevationDocument {
  const rows = tableRows(doc, table);
  const before = rows.find((row) => row.id === id);
  let next = withTableRows(
    doc,
    table,
    rows.map((row) => (row.id === id ? withRowField(table, row, column, value) : row)),
  );
  if (!before) return next;
  if (table === "ports" && column === "device" && !(before.rack ?? "").trim()) {
    const rack = rackOfDevice(doc, value);
    if (rack) next = { ...next, ports: next.ports.map((port) => (port.id === id ? { ...port, rack } : port)) };
  }
  const oldName = before[column] ?? "";
  const newName = value.trim();
  if (table === "racks" && column === "name" && oldName.trim() && newName && !sameName(oldName, newName)) {
    const stillUsed = next.racks.some((rack) => rack.id !== id && sameName(rack.name, oldName));
    if (!stillUsed) {
      next = {
        ...next,
        devices: next.devices.map((device) => (sameName(device.rack, oldName) ? { ...device, rack: newName } : device)),
        ports: next.ports.map((port) => (sameName(port.rack, oldName) ? { ...port, rack: newName } : port)),
        pdus: next.pdus.map((pdu) => (sameName(pdu.rack, oldName) ? { ...pdu, rack: newName } : pdu)),
      };
    }
  }
  if (table === "pdus" && column === "name" && oldName.trim() && newName && !sameName(oldName, newName)) {
    const rackName = before.rack ?? "";
    next = {
      ...next,
      devices: next.devices.map((device) => {
        if (!sameName(device.rack, rackName)) return device;
        let changed = device;
        if (sameName(device.psu1Pdu, oldName)) changed = { ...changed, psu1Pdu: newName };
        if (sameName(device.psu2Pdu, oldName)) changed = { ...changed, psu2Pdu: newName };
        return changed;
      }),
    };
  }
  return table === "devices" ? followDevicePorts(doc, next) : next;
}

/** Move the chosen rows one place up or down, as a block that keeps its own order. */
export function moveRows(doc: RackElevationDocument, table: RackTable, ids: readonly string[], direction: "up" | "down"): RackElevationDocument {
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

/** A blank patch value keeps what the row has. */
export function bulkEditRows(
  doc: RackElevationDocument,
  table: RackTable,
  ids: readonly string[],
  patch: Record<string, string>,
): RackElevationDocument {
  const chosen = new Set(ids);
  const next = withTableRows(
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
  return table === "devices" ? followDevicePorts(doc, next) : next;
}

export function fillDownRows(
  doc: RackElevationDocument,
  table: RackTable,
  column: string,
  ids: readonly string[],
  value: string,
): RackElevationDocument {
  const chosen = new Set(ids);
  const next = withTableRows(
    doc,
    table,
    tableRows(doc, table).map((row) => (chosen.has(row.id) ? withRowField(table, row, column, value) : row)),
  );
  return table === "devices" ? followDevicePorts(doc, next) : next;
}

/** Fill the active cell through the rest of the visible rows, or through the selected rows when more than one is selected. */
export function fillDownVisibleRows(
  doc: RackElevationDocument,
  table: RackTable,
  column: string,
  visibleIds: readonly string[],
  startId: string,
  value: string,
  selected: readonly string[],
): RackElevationDocument {
  const start = visibleIds.indexOf(startId);
  const ids = selected.length > 1 ? selected : visibleIds.slice(Math.max(0, start));
  return fillDownRows(doc, table, column, ids.length > 0 ? ids : [startId], value);
}

/** A spreadsheet paste fills visible rows from the active cell, then adds rows for the rest. An added row starts with `defaults`. */
export function pasteVisibleRows(
  doc: RackElevationDocument,
  table: RackTable,
  columns: readonly string[],
  visibleIds: readonly string[],
  startId: string,
  columnIndex: number,
  text: string,
  defaults: Record<string, string> = {},
): RackElevationDocument {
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
      const added = { ...blankRow(table, nextRowId(withTableRows(doc, table, rows), table)), ...defaults };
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
  const next = withTableRows(doc, table, rows);
  return table === "devices" ? followDevicePorts(doc, next) : next;
}

/** Rows with any field that contains the text, case ignored. */
export function filterRows(table: RackTable, rows: readonly RackTableRow[], query: string): RackTableRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...rows];
  const fields = RACK_TABLE_SPECS[table].fields;
  return rows.filter((row) => fields.some((field) => rowFieldValue(row, field).toLowerCase().includes(needle)));
}

export type RowGroup = { key: string; rows: RackTableRow[] };

const GROUP_EMPTY: Record<Exclude<RackGroupBy, "none">, string> = {
  rack: "No rack",
  row: "No row",
  role: "No role",
  status: "No status",
  face: "No face",
  feed: "No feed",
  manufacturer: "No manufacturer",
  device: "No device",
  mode: "No mode",
  speed: "No speed",
  vlan: "No VLAN",
};

/** Groups keep first-seen order, so rows stay in grid order inside each group. */
export function groupRows(rows: readonly RackTableRow[], by: RackGroupBy): RowGroup[] {
  if (by === "none") return [{ key: "", rows: [...rows] }];
  const groups = new Map<string, RackTableRow[]>();
  for (const row of rows) {
    const key = (row[by] ?? "").trim() || GROUP_EMPTY[by];
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()].map(([key, grouped]) => ({ key, rows: grouped }));
}

/** Values already used in a column, for the cell suggestions list. Rack columns suggest the racks. */
export function rowSuggestions(doc: RackElevationDocument, table: RackTable, column: string): string[] {
  const values = new Set<string>(COLUMN_CHOICES[table][column] ?? []);
  if (rackNameColumn(table, column)) for (const rack of doc.racks) if (rack.name.trim()) values.add(rack.name.trim());
  if (table === "devices" && (column === "psu1Pdu" || column === "psu2Pdu")) {
    for (const pdu of doc.pdus) if (pdu.name.trim()) values.add(pdu.name.trim());
  }
  if (table === "ports" && column === "device") {
    for (const device of doc.devices) if (device.name.trim()) values.add(device.name.trim());
  }
  if (table === "racks" && column === "row") values.add("Row A");
  for (const row of tableRows(doc, table)) {
    const value = rowFieldValue(row, column).trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 80);
}

function rowName(table: RackTable, row: RackTableRow, index: number): string {
  const spec = RACK_TABLE_SPECS[table];
  const name = (row[spec.nameColumn] ?? "").trim();
  if (name && table === "ports") return [(row.device ?? "").trim(), name].filter(Boolean).join(" ");
  if (name) return table === "racks" ? `Rack ${name}` : name;
  return `${spec.noun.charAt(0).toUpperCase()}${spec.noun.slice(1)} ${index + 1}`;
}

/** A short name for a row, for warnings and screen readers: "Rack R01", "core-sw1", "Device 3". */
export function tableRowLabel(doc: RackElevationDocument, table: RackTable, id: string): string {
  const rows = tableRows(doc, table);
  const index = rows.findIndex((row) => row.id === id);
  return index < 0 ? id : rowName(table, rows[index]!, index);
}

function percent(part: number, whole: number): string {
  return `${Math.round((part / whole) * 100)}%`;
}

/** Every warning for the document, in table order: racks, devices, ports, PDUs, then rack totals. */
export function validateRackElevation(doc: RackElevationDocument): RackWarning[] {
  const warnings: RackWarning[] = [];
  const unit = weightUnit(doc);

  const seenRacks = new Map<string, string>();
  doc.racks.forEach((rack, index) => {
    const name = rack.name.trim();
    if (!name) {
      warnings.push({ table: "racks", rowId: rack.id, message: `Rack row ${index + 1} has no name.` });
    } else if (seenRacks.has(name.toLowerCase())) {
      warnings.push({ table: "racks", rowId: rack.id, message: `Rack ${name} is listed more than once. Devices go in the first one.` });
    } else {
      seenRacks.set(name.toLowerCase(), rack.id);
    }
    const height = rack.heightU.trim();
    if (height && readWhole(height) === null) {
      warnings.push({ table: "racks", rowId: rack.id, message: `${rowName("racks", rack, index)}: height "${height}" is not a whole number of units.` });
    }
    if (rack.rowPosition.trim() && readNumber(rack.rowPosition) === null) {
      warnings.push({ table: "racks", rowId: rack.id, message: `${rowName("racks", rack, index)}: position in row "${rack.rowPosition.trim()}" is not a number.` });
    }
  });

  const outletUse = new Map<string, string>();
  const identity = new Map<string, string>();
  doc.devices.forEach((device, index) => {
    const label = rowName("devices", device, index);
    const address = device.mgmtAddress.trim();
    const parsed = hostAddressText(address);
    // A host name in this column is left alone. Only text written as an IPv4 address is checked.
    if (address && !parsed && /^[\d./]+$/.test(address)) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label}: management address ${address} is not a valid address.` });
    }
    for (const [what, value] of [
      ["serial number", device.serial.trim()],
      ["asset tag", device.assetTag.trim()],
      ["management address", parsed ?? ""],
    ] as const) {
      if (!value || /^(n\/?a|none|tbd|unknown|-+|\?+)$/i.test(value)) continue;
      const key = `${what}\n${value.toLowerCase()}`;
      const first = identity.get(key);
      if (first) {
        warnings.push({ table: "devices", rowId: device.id, message: `${label}: ${what} ${value} is also on ${tableRowLabel(doc, "devices", first)}.` });
      } else identity.set(key, device.id);
    }
    if (!device.rack.trim()) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label} has no rack.` });
    }
    const rack = findRack(doc, device.rack);
    if (device.rack.trim() && !rack) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label}: rack ${device.rack.trim()} is not in the Racks grid.` });
    }
    const position = device.position.trim();
    const height = device.heightU.trim() || "1";
    if (!position) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label} has no position, so it is not drawn in the elevation.` });
    } else if (readWhole(position) === null) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label}: position "${position}" is not a whole rack unit.` });
    } else if (readWhole(height) === null) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label}: height "${height}" is not a whole number of units.` });
    } else if (rack) {
      const units = rackUnits(doc, rack);
      if (!itemSpan(rack, units, position, height)) {
        const last = readWhole(position)! + readWhole(height)! - 1;
        warnings.push({
          table: "devices",
          rowId: device.id,
          message: `${label} runs to U${last}, past the top of ${rack.name.trim()} (${units}U).`,
        });
      }
    }
    if (device.weight.trim() && readNumber(device.weight) === null) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label}: weight "${device.weight.trim()}" is not a number.` });
    }
    for (const column of ["powerTypical", "powerMax"] as const) {
      const value = device[column].trim();
      if (value && readNumber(value) === null) {
        warnings.push({ table: "devices", rowId: device.id, message: `${label}: power "${value}" is not a number of watts.` });
      }
    }
    const connections = deviceConnections(doc, rack, device);
    for (const connection of connections) {
      if (!connection.pdu) {
        warnings.push({
          table: "devices",
          rowId: device.id,
          message: `${label}: PSU ${connection.psu} uses ${connection.pduName}, which is not a PDU in ${device.rack.trim() || "its rack"}.`,
        });
        continue;
      }
      if (!connection.outlet) continue;
      const outlets = readWhole(connection.pdu.outlets);
      const outlet = readWhole(connection.outlet);
      if (outlet !== null && outlets !== null && outlet > outlets) {
        warnings.push({
          table: "devices",
          rowId: device.id,
          message: `${label}: PSU ${connection.psu} is on outlet ${outlet}, but ${connection.pdu.name.trim()} has ${outlets} outlets.`,
        });
      }
      const key = `${connection.pdu.id}:${connection.outlet.toLowerCase()}`;
      const first = outletUse.get(key);
      if (first && first !== device.id) {
        warnings.push({
          table: "devices",
          rowId: device.id,
          message: `${label}: outlet ${connection.outlet} on ${connection.pdu.name.trim()} is already used by ${tableRowLabel(doc, "devices", first)}.`,
        });
      } else outletUse.set(key, device.id);
    }
    const draw = readNumber(device.powerTypical) ?? readNumber(device.powerMax) ?? 0;
    if (draw > 0 && connections.length === 0) {
      warnings.push({ table: "devices", rowId: device.id, message: `${label} draws power but has no PDU connection.` });
    }
  });

  for (const problem of portProblems(doc)) warnings.push({ table: "ports", ...problem });

  doc.pdus.forEach((pdu, index) => {
    const label = rowName("pdus", pdu, index);
    const rack = findRack(doc, pdu.rack);
    if (!pdu.rack.trim()) warnings.push({ table: "pdus", rowId: pdu.id, message: `${label} has no rack.` });
    else if (!rack) warnings.push({ table: "pdus", rowId: pdu.id, message: `${label}: rack ${pdu.rack.trim()} is not in the Racks grid.` });
    const duplicate = doc.pdus.findIndex((other) => other.id !== pdu.id && sameName(other.rack, pdu.rack) && sameName(other.name, pdu.name) && pdu.name.trim());
    if (duplicate >= 0 && duplicate < index) {
      warnings.push({ table: "pdus", rowId: pdu.id, message: `${label} is listed twice in ${pdu.rack.trim()}. PSUs use the first one.` });
    }
    for (const column of ["voltage", "amps", "outlets"] as const) {
      const value = pdu[column].trim();
      if (value && readNumber(value) === null) {
        warnings.push({ table: "pdus", rowId: pdu.id, message: `${label}: ${column === "outlets" ? "outlets" : column} "${value}" is not a number.` });
      }
    }
    if (isRackMountedPdu(pdu) && rack) {
      const units = rackUnits(doc, rack);
      if (!pdu.position.trim()) {
        warnings.push({ table: "pdus", rowId: pdu.id, message: `${label} is rack mounted but has no position.` });
      } else if (!itemSpan(rack, units, pdu.position, pdu.heightU || "1")) {
        warnings.push({ table: "pdus", rowId: pdu.id, message: `${label}: position ${pdu.position.trim()} does not fit in ${rack.name.trim()} (${units}U).` });
      }
    }
  });

  for (const rack of doc.racks) {
    if (!rack.name.trim() || seenRacks.get(rack.name.trim().toLowerCase()) !== rack.id) continue;
    const name = rack.name.trim();
    const units = rackUnits(doc, rack);
    const items = placedItems(doc, rack);
    const names = new Map(items.map((item) => [item.id, item.name.trim() || (item.kind === "pdu" ? "a PDU" : "a device")]));
    const reported = new Set<string>();
    for (const overlap of overlaps(items)) {
      const key = `${overlap.face}:${overlap.ids.join(",")}`;
      if (reported.has(key)) continue;
      reported.add(key);
      const label = unitLabel(rack, units, overlap.slot);
      warnings.push({
        table: "devices",
        rowId: overlap.ids.find((id) => doc.devices.some((device) => device.id === id)) ?? null,
        message: `${name} U${label} (${overlap.face}): ${overlap.ids.map((id) => names.get(id)).join(" and ")} share a unit.`,
      });
    }
    const totals = rackTotals(doc, rack);
    if (totals.budget !== null && totals.power > totals.budget) {
      warnings.push({
        table: "racks",
        rowId: rack.id,
        message: `${name} draws ${formatWatts(totals.power)}, over its ${formatWatts(totals.budget)} power budget.`,
      });
    }
    if (totals.maxWeight !== null && totals.weight > totals.maxWeight) {
      warnings.push({
        table: "racks",
        rowId: rack.id,
        message: `${name} holds ${formatWeight(totals.weight, unit)}, over its ${formatWeight(totals.maxWeight, unit)} max weight.`,
      });
    }
    for (const load of totals.pdus) {
      if (load.usable !== null && load.normal > load.usable) {
        warnings.push({
          table: "pdus",
          rowId: load.pdu.id,
          message: `${load.pdu.name.trim() || "A PDU"} in ${name} carries ${formatWatts(load.normal)}, ${percent(load.normal, load.rated ?? load.usable)} of its rating. Keep it under 80% (${formatWatts(load.usable)}).`,
        });
      }
    }
    const redundant = totals.feeds.filter((feed) => feed.feed !== "Single");
    if (redundant.length > 1) {
      for (const feed of redundant) {
        if (feed.usable !== null && feed.failover > feed.usable) {
          warnings.push({
            table: "pdus",
            rowId: null,
            message: `${name}: if the other feed is lost, feed ${feed.feed} carries ${formatWatts(feed.failover)}, more than its ${formatWatts(feed.usable)} usable capacity.`,
          });
        }
      }
    }
  }
  return warnings;
}

export type RackElevationSummary = {
  racks: number;
  rows: number;
  devices: number;
  ports: number;
  pdus: number;
  units: number;
  usedUnits: number;
  power: number;
  weight: number;
};

/** Totals for the whole document. Filters do not change them. */
export function rackElevationSummary(doc: RackElevationDocument): RackElevationSummary {
  let units = 0;
  let usedUnits = 0;
  let power = 0;
  let weight = 0;
  for (const rack of doc.racks) {
    const totals = rackTotals(doc, rack);
    units += totals.units;
    usedUnits += totals.usedUnits;
    power += totals.power;
    weight += totals.weight;
  }
  return {
    racks: doc.racks.length,
    rows: rackRows(doc).length,
    devices: doc.devices.length,
    ports: doc.ports.length,
    pdus: doc.pdus.length,
    units,
    usedUnits,
    power,
    weight,
  };
}

/** The rail labels a device covers, such as "U10–U11", or "" when it has no place in a rack. */
export function deviceUnits(doc: RackElevationDocument, deviceId: string): string {
  const device = doc.devices.find((item) => item.id === deviceId);
  if (!device) return "";
  const rack = findRack(doc, device.rack);
  if (!rack) return "";
  const span = itemSpan(rack, rackUnits(doc, rack), device.position, device.heightU || "1");
  return span ? spanLabel(span) : "";
}
