import {
  CIRCUIT_COLUMNS,
  DATE_FIELDS,
  blankCircuit,
  circuitFieldValue,
  circuitRowId,
  withCircuitField,
  type Circuit,
  type CircuitInventoryDocument,
  type CircuitWarning,
} from "./model.js";

export type CircuitGroupBy = "none" | "carrier" | "status" | "serviceType" | "aSite";

export const CIRCUIT_GROUP_CHOICES: { id: CircuitGroupBy; label: string }[] = [
  { id: "none", label: "None" },
  { id: "carrier", label: "Carrier" },
  { id: "status", label: "Status" },
  { id: "serviceType", label: "Service type" },
  { id: "aSite", label: "A site" },
];

/** Days before a contract end that the schedule warns about it. */
export const CONTRACT_WARNING_DAYS = 90;

export function nextCircuitId(doc: CircuitInventoryDocument): string {
  const used = new Set(doc.circuits.map((circuit) => circuit.id));
  let index = doc.circuits.length;
  let id = circuitRowId(index);
  while (used.has(id)) {
    index += 1;
    id = circuitRowId(index);
  }
  return id;
}

export function addCircuit(doc: CircuitInventoryDocument): CircuitInventoryDocument {
  return { ...doc, circuits: [...doc.circuits, blankCircuit(nextCircuitId(doc))] };
}

/** A copy goes right below the source row. The copy keeps every field. */
export function duplicateCircuit(doc: CircuitInventoryDocument, id: string): CircuitInventoryDocument {
  const index = doc.circuits.findIndex((circuit) => circuit.id === id);
  const source = doc.circuits[index];
  if (index < 0 || !source) return doc;
  const circuits = [...doc.circuits];
  circuits.splice(index + 1, 0, { ...source, id: nextCircuitId(doc) });
  return { ...doc, circuits };
}

export function deleteCircuits(doc: CircuitInventoryDocument, ids: readonly string[]): CircuitInventoryDocument {
  const drop = new Set(ids);
  return { ...doc, circuits: doc.circuits.filter((circuit) => !drop.has(circuit.id)) };
}

export function updateCircuit(doc: CircuitInventoryDocument, id: string, column: string, value: string): CircuitInventoryDocument {
  return {
    ...doc,
    circuits: doc.circuits.map((circuit) => (circuit.id === id ? withCircuitField(circuit, column, value) : circuit)),
  };
}

/** A blank patch value keeps what the row has. */
export function bulkEditCircuits(
  doc: CircuitInventoryDocument,
  ids: readonly string[],
  patch: Record<string, string>,
): CircuitInventoryDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    circuits: doc.circuits.map((circuit) => {
      if (!chosen.has(circuit.id)) return circuit;
      let next = circuit;
      for (const [column, value] of Object.entries(patch)) {
        if (value.trim()) next = withCircuitField(next, column, value.trim());
      }
      return next;
    }),
  };
}

export function fillDownCircuits(doc: CircuitInventoryDocument, column: string, ids: readonly string[], value: string): CircuitInventoryDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    circuits: doc.circuits.map((circuit) => (chosen.has(circuit.id) ? withCircuitField(circuit, column, value) : circuit)),
  };
}

/** Fill the active cell through the rest of the visible rows, or through the selected rows when more than one is selected. */
export function fillDownVisibleCircuits(
  doc: CircuitInventoryDocument,
  column: string,
  visibleIds: readonly string[],
  startId: string,
  value: string,
  selected: readonly string[],
): CircuitInventoryDocument {
  const start = visibleIds.indexOf(startId);
  const ids = selected.length > 1 ? selected : visibleIds.slice(Math.max(0, start));
  return fillDownCircuits(doc, column, ids.length > 0 ? ids : [startId], value);
}

/** A spreadsheet paste fills visible rows from the active cell, then adds rows for the rest. */
export function pasteVisibleCircuits(
  doc: CircuitInventoryDocument,
  columns: readonly string[],
  visibleIds: readonly string[],
  startId: string,
  columnIndex: number,
  text: string,
): CircuitInventoryDocument {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return doc;
  const start = Math.max(0, visibleIds.indexOf(startId));
  const circuits = [...doc.circuits];
  const indexById = new Map(circuits.map((circuit, index) => [circuit.id, index]));
  let working: CircuitInventoryDocument = { ...doc, circuits };
  lines.forEach((line, rowOffset) => {
    const cells = line.split("\t");
    const id = visibleIds[start + rowOffset];
    let index = id ? indexById.get(id) : undefined;
    if (index === undefined) {
      const added = blankCircuit(nextCircuitId(working));
      circuits.push(added);
      index = circuits.length - 1;
      indexById.set(added.id, index);
      working = { ...doc, circuits };
    }
    let circuit = circuits[index]!;
    cells.forEach((cell, cellOffset) => {
      const column = columns[columnIndex + cellOffset];
      if (column) circuit = withCircuitField(circuit, column, cell.trim());
    });
    circuits[index] = circuit;
  });
  return { ...doc, circuits };
}

export function sortCircuits(doc: CircuitInventoryDocument, column: string, direction: "asc" | "desc"): CircuitInventoryDocument {
  const factor = direction === "desc" ? -1 : 1;
  const circuits = [...doc.circuits].sort((a, b) => {
    const left = circuitFieldValue(a, column);
    const right = circuitFieldValue(b, column);
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
  return { ...doc, circuits };
}

/** Rows with any field that contains the text, case ignored. */
export function filterCircuits(circuits: readonly Circuit[], query: string): Circuit[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...circuits];
  return circuits.filter((circuit) =>
    CIRCUIT_COLUMNS.some((column) => circuit[column.id].toLowerCase().includes(needle)),
  );
}

export type CircuitGroup = { key: string; circuits: Circuit[] };

const GROUP_EMPTY: Record<Exclude<CircuitGroupBy, "none">, string> = {
  carrier: "No carrier",
  status: "No status",
  serviceType: "No service type",
  aSite: "No A site",
};

/** Groups keep first-seen order, so a sorted schedule stays sorted inside each group. */
export function groupCircuits(circuits: readonly Circuit[], by: CircuitGroupBy): CircuitGroup[] {
  if (by === "none") return [{ key: "", circuits: [...circuits] }];
  const groups = new Map<string, Circuit[]>();
  for (const circuit of circuits) {
    const key = circuit[by].trim() || GROUP_EMPTY[by];
    const list = groups.get(key);
    if (list) list.push(circuit);
    else groups.set(key, [circuit]);
  }
  return [...groups.entries()].map(([key, grouped]) => ({ key, circuits: grouped }));
}

/** Values already used in a column, for the cell suggestions list. */
export function circuitSuggestions(doc: CircuitInventoryDocument, column: string, extra: readonly string[] = [], limit = 80): string[] {
  const values = new Set<string>(extra);
  for (const circuit of doc.circuits) {
    const value = circuitFieldValue(circuit, column).trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, limit);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for a YYYY-MM-DD value, or null when it is not a real date. */
export function isoDay(value: string): number | null {
  const match = ISO_DATE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const time = Date.UTC(year, month - 1, day);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.floor(time / 86_400_000);
}

/** Today as a day number in the browser's or server's own time zone. */
export function todayDay(now = new Date()): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}

export function rowName(circuit: Circuit, index: number): string {
  return circuit.circuitId.trim() || `Row ${index + 1}`;
}

function rowHasData(circuit: Circuit): boolean {
  return CIRCUIT_COLUMNS.some((column) => circuit[column.id].trim() !== "");
}

/**
 * Problems worth a look. Nothing here blocks a save.
 * `today` is a day number from `todayDay`, so tests can pin it.
 */
export function validateInventory(doc: CircuitInventoryDocument, today = todayDay()): CircuitWarning[] {
  const warnings: CircuitWarning[] = [];
  const firstRow = new Map<string, number>();
  doc.circuits.forEach((circuit, index) => {
    const name = rowName(circuit, index);
    const key = circuit.circuitId.trim().toLowerCase();
    if (!key && rowHasData(circuit)) {
      warnings.push({ circuitId: circuit.id, message: `Row ${index + 1} has no circuit ID.` });
    }
    if (key) {
      const first = firstRow.get(key);
      if (first === undefined) firstRow.set(key, index);
      else warnings.push({ circuitId: circuit.id, message: `Circuit ID ${circuit.circuitId.trim()} is on rows ${first + 1} and ${index + 1}.` });
    }
    for (const field of DATE_FIELDS) {
      const value = circuit[field].trim();
      if (value && isoDay(value) === null) {
        const label = CIRCUIT_COLUMNS.find((column) => column.id === field)?.label ?? field;
        warnings.push({ circuitId: circuit.id, message: `${label} for ${name} is not a date. Use YYYY-MM-DD.` });
      }
    }
    const start = isoDay(circuit.contractStart);
    const end = isoDay(circuit.contractEnd);
    if (start !== null && end !== null && end < start) {
      warnings.push({ circuitId: circuit.id, message: `Contract end for ${name} is before its contract start.` });
    }
    const status = circuit.status.trim().toLowerCase();
    if (end !== null && status !== "disconnected") {
      if (end < today) {
        warnings.push({ circuitId: circuit.id, message: `The contract for ${name} ended on ${circuit.contractEnd.trim()}.` });
      } else if (end - today <= CONTRACT_WARNING_DAYS) {
        const days = end - today;
        warnings.push({
          circuitId: circuit.id,
          message: `The contract for ${name} ends ${days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}`} (${circuit.contractEnd.trim()}).`,
        });
      }
    }
  });
  return warnings;
}

/** Totals for the summary line. Monthly cost adds only plain numbers, with a currency sign or commas allowed. */
export function inventorySummary(doc: CircuitInventoryDocument): {
  circuits: number;
  active: number;
  carriers: number;
  monthlyCost: number | null;
} {
  const carriers = new Set<string>();
  let active = 0;
  let total = 0;
  let counted = 0;
  for (const circuit of doc.circuits) {
    const carrier = circuit.carrier.trim().toLowerCase();
    if (carrier) carriers.add(carrier);
    if (circuit.status.trim().toLowerCase() === "active") active += 1;
    const cleaned = circuit.mrc.replace(/[$€£¥,\s]/g, "");
    if (cleaned && /^-?\d+(\.\d+)?$/.test(cleaned)) {
      total += Number(cleaned);
      counted += 1;
    }
  }
  return {
    circuits: doc.circuits.length,
    active,
    carriers: carriers.size,
    monthlyCost: counted > 0 ? Math.round(total * 100) / 100 : null,
  };
}
