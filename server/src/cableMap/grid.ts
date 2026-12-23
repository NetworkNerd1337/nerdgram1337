import {
  DEFAULT_PANEL_SIZE,
  blankRun,
  emptyCableMap,
  fieldValue,
  runId,
  withField,
  type CableEnd,
  type CableMapDocument,
  type CableRun,
  type CableWarning,
  type FiberTrunk,
} from "./model.js";
import { nextFiberId } from "./fiber.js";
import { applyLabelPattern } from "./parse.js";

export function nextRunId(doc: CableMapDocument): string {
  const used = new Set(doc.runs.map((run) => run.id));
  let index = doc.runs.length;
  let id = runId(index);
  while (used.has(id)) {
    index += 1;
    id = runId(index);
  }
  return id;
}

export function addRun(doc: CableMapDocument): CableMapDocument {
  return { ...doc, runs: [...doc.runs, blankRun(nextRunId(doc))] };
}

export function duplicateRun(doc: CableMapDocument, id: string): CableMapDocument {
  const index = doc.runs.findIndex((run) => run.id === id);
  if (index < 0) return doc;
  const source = doc.runs[index];
  if (!source) return doc;
  const copy: CableRun = {
    ...source,
    id: nextRunId(doc),
    source: { ...source.source },
    destination: { ...source.destination },
  };
  const runs = [...doc.runs];
  runs.splice(index + 1, 0, copy);
  return { ...doc, runs };
}

export function deleteRuns(doc: CableMapDocument, ids: readonly string[]): CableMapDocument {
  const drop = new Set(ids);
  return { ...doc, runs: doc.runs.filter((run) => !drop.has(run.id)) };
}

export function updateRun(doc: CableMapDocument, id: string, column: string, value: string): CableMapDocument {
  return {
    ...doc,
    runs: doc.runs.map((run) => (run.id === id ? withField(run, column, value) : run)),
  };
}

export function bulkEdit(doc: CableMapDocument, ids: readonly string[], patch: Record<string, string>): CableMapDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    runs: doc.runs.map((run) => {
      if (!chosen.has(run.id)) return run;
      let next = run;
      for (const [column, value] of Object.entries(patch)) {
        if (value.trim()) next = withField(next, column, value);
      }
      return next;
    }),
  };
}

function seriesValue(start: string, offset: number): string {
  const match = /^(.*?)(\d+)$/.exec(start.trim());
  if (!match) return start;
  const width = match[2]?.length ?? 0;
  const next = String(Number(match[2]) + offset);
  return `${match[1] ?? ""}${next.padStart(width, "0")}`;
}

/** Fill the active cell through the rest of the visible rows when nothing else is selected. */
export function fillDownVisible(
  doc: CableMapDocument,
  column: string,
  visibleIds: readonly string[],
  startId: string,
  value: string,
  selected: readonly string[],
): CableMapDocument {
  const start = visibleIds.indexOf(startId);
  const ids = selected.length > 1 ? selected : visibleIds.slice(Math.max(0, start));
  return fillDown(doc, column, ids.length > 0 ? ids : [startId], value);
}

export function pasteVisible(
  doc: CableMapDocument,
  columns: readonly string[],
  visibleIds: readonly string[],
  startId: string,
  columnIndex: number,
  text: string,
): CableMapDocument {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return doc;
  const start = Math.max(0, visibleIds.indexOf(startId));
  const byId = new Map(doc.runs.map((run) => [run.id, run]));
  const runs = doc.runs.map((run) => ({ ...run, source: { ...run.source }, destination: { ...run.destination } }));
  lines.forEach((line, rowOffset) => {
    const cells = line.split("\t");
    const id = visibleIds[start + rowOffset];
    let run = id ? byId.get(id) : undefined;
    if (!run) {
      run = blankRun(runId(runs.length + 1000 + rowOffset));
      runs.push(run);
      byId.set(run.id, run);
    }
    cells.forEach((cell, cellOffset) => {
      const column = columns[columnIndex + cellOffset];
      if (!column) return;
      run = withField(run!, column, cell.trim());
    });
    const index = runs.findIndex((item) => item.id === run!.id);
    if (index >= 0) runs[index] = run;
  });
  return { ...doc, runs };
}

export function fillDown(doc: CableMapDocument, column: string, ids: readonly string[], value: string): CableMapDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    runs: doc.runs.map((run) => (chosen.has(run.id) ? withField(run, column, value) : run)),
  };
}

export function seriesFill(doc: CableMapDocument, column: string, startIndex: number, count: number, startValue: string): CableMapDocument {
  const total = Math.max(1, Math.min(288, Math.floor(count)));
  const runs = [...doc.runs];
  for (let offset = 0; offset < total; offset += 1) {
    const index = startIndex + offset;
    const value = seriesValue(startValue, offset);
    if (index < runs.length) {
      const current = runs[index];
      if (current) runs[index] = withField(current, column, value);
    } else {
      runs.push(withField(blankRun(runId(runs.length + doc.runs.length)), column, value));
    }
  }
  return { ...doc, runs };
}

export function pasteBlock(
  doc: CableMapDocument,
  columns: readonly string[],
  rowIndex: number,
  columnIndex: number,
  text: string,
): CableMapDocument {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return doc;
  const runs = [...doc.runs];
  lines.forEach((line, rowOffset) => {
    const cells = line.split("\t");
    const index = rowIndex + rowOffset;
    while (runs.length <= index) runs.push(blankRun(runId(runs.length + 1000)));
    let run = runs[index] ?? blankRun(runId(index));
    cells.forEach((cell, cellOffset) => {
      const column = columns[columnIndex + cellOffset];
      if (!column) return;
      run = withField(run, column, cell.trim());
    });
    runs[index] = run;
  });
  return { ...doc, runs };
}

export function sortRuns(doc: CableMapDocument, column: string, direction: "asc" | "desc"): CableMapDocument {
  const factor = direction === "desc" ? -1 : 1;
  const runs = [...doc.runs].sort((a, b) => {
    const left = fieldValue(a, column);
    const right = fieldValue(b, column);
    const leftNumber = Number(left);
    const rightNumber = Number(right);
    if (left.trim() && right.trim() && Number.isFinite(leftNumber) && Number.isFinite(rightNumber) && String(leftNumber) === left && String(rightNumber) === right) {
      return (leftNumber - rightNumber) * factor;
    }
    return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
  return { ...doc, runs };
}

export function filterRuns(runs: readonly CableRun[], query: string): CableRun[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...runs];
  return runs.filter((run) => JSON.stringify(run).toLowerCase().includes(needle));
}

export type RunGroup = { key: string; runs: CableRun[] };

export function groupRuns(runs: readonly CableRun[], by: "none" | "room" | "rack" | "panel"): RunGroup[] {
  if (by === "none") return [{ key: "", runs: [...runs] }];
  const groups = new Map<string, CableRun[]>();
  for (const run of runs) {
    const key = groupKey(run, by);
    const list = groups.get(key);
    if (list) list.push(run);
    else groups.set(key, [run]);
  }
  return [...groups.entries()].map(([key, grouped]) => ({ key, runs: grouped }));
}

function groupKey(run: CableRun, by: "room" | "rack" | "panel"): string {
  const end = run.source.room || run.source.panel ? run.source : run.destination;
  if (by === "room") return end.room || "No room";
  if (by === "rack") return [end.room, end.rack].filter(Boolean).join(" ") || "No rack";
  return [end.room, end.rack, end.panel].filter(Boolean).join(" ") || "No panel";
}

export function suggestions(doc: CableMapDocument, column: string): string[] {
  const values = new Set<string>();
  for (const run of doc.runs) {
    const value = fieldValue(run, column).trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 80);
}

export function generateLabels(doc: CableMapDocument, ids?: readonly string[]): CableMapDocument {
  const chosen = ids && ids.length > 0 ? new Set(ids) : null;
  return {
    ...doc,
    runs: doc.runs.map((run) => {
      if (chosen && !chosen.has(run.id)) return run;
      const from = run.source.panel || run.source.port ? run.source : run.destination;
      const label = applyLabelPattern(doc.labelPattern, from);
      return label ? { ...run, label } : run;
    }),
  };
}

function endKey(end: CableEnd): string {
  return [end.building, end.room, end.rack, end.panel, end.port].map((part) => part.trim().toLowerCase()).join("|");
}

function endMissing(end: CableEnd, outletCounts: boolean): boolean {
  if (end.panel.trim() && end.port.trim()) return false;
  if (outletCounts && end.outlet.trim()) return false;
  return true;
}

const COPPER = /cat5|cat6|coax/i;
const FIBER = /om3|om4|os2/i;
const FIBER_CONNECTOR = /^(lc|sc|mpo)$/i;
const COPPER_CONNECTOR = /^rj45$/i;

export function validateMap(doc: CableMapDocument): CableWarning[] {
  const warnings: CableWarning[] = [];
  const seen = new Map<string, string>();
  const labels = new Set<string>();
  const trunks = new Map(doc.trunks.map((trunk) => [trunk.id, trunk]));
  const size = doc.panelSize > 0 ? doc.panelSize : DEFAULT_PANEL_SIZE;
  for (const run of doc.runs) {
    const label = run.label.trim().toLowerCase();
    if (label && labels.has(label)) warnings.push({ runId: run.id, message: `Cable ID ${run.label.trim()} is on more than one run.` });
    labels.add(label);
    if (run.trunkId.trim()) {
      const trunk = trunks.get(run.trunkId);
      const strand = Number(run.strand);
      if (!trunk) warnings.push({ runId: run.id, message: `${nameOf(run)} is on fiber cable ${run.trunkId}, which is not on the map.` });
      else if (Number.isInteger(strand) && strand > trunk.strands) {
        warnings.push({ runId: run.id, message: `${nameOf(run)} is on strand ${strand} of ${trunk.label || trunk.id}, which has ${trunk.strands}.` });
      }
    }
    if (endMissing(run.source, false)) warnings.push({ runId: run.id, message: `${nameOf(run)} is missing a source panel and port.` });
    if (endMissing(run.destination, true)) warnings.push({ runId: run.id, message: `${nameOf(run)} is missing a destination panel, port, or outlet.` });
    for (const end of [run.source, run.destination]) {
      const key = endKey(end);
      if (!end.panel.trim() || !end.port.trim()) continue;
      const previous = seen.get(key);
      if (previous && previous !== run.id) {
        warnings.push({ runId: run.id, message: `${end.panel} port ${end.port} is also used by ${nameOf(doc.runs.find((item) => item.id === previous) ?? run)}.` });
      } else seen.set(key, run.id);
      const portNumber = Number(end.port);
      if (/^\d+$/.test(end.port.trim()) && portNumber > size) {
        warnings.push({ runId: run.id, message: `${end.panel} port ${end.port} is past the panel size of ${size}.` });
      }
    }
    if (COPPER.test(run.media) && FIBER_CONNECTOR.test(run.connector)) {
      warnings.push({ runId: run.id, message: `${nameOf(run)} is ${run.media} with a ${run.connector} connector.` });
    }
    if (FIBER.test(run.media) && COPPER_CONNECTOR.test(run.connector)) {
      warnings.push({ runId: run.id, message: `${nameOf(run)} is ${run.media} with an RJ45 connector.` });
    }
  }
  return warnings;
}

function nameOf(run: CableRun): string {
  return run.label.trim() || run.id;
}

export function addFiberTrunk(
  doc: CableMapDocument,
  input: {
    label: string;
    strands: number;
    media: string;
    connector: string;
    source: Partial<CableEnd>;
    destination: Partial<CableEnd>;
    startPort?: number;
  },
): CableMapDocument {
  const strands = Math.max(1, Math.min(288, Math.floor(input.strands) || 1));
  const id = nextFiberId("trunk", doc.trunks.map((item) => item.id));
  const trunk: FiberTrunk = {
    id,
    label: input.label.trim() || id,
    media: input.media.trim() || "OM4",
    connector: input.connector.trim() || "LC",
    strands,
    sourcePanel: input.source.panel ?? "",
    destinationPanel: input.destination.panel ?? "",
  };
  const start = input.startPort && input.startPort > 0 ? Math.floor(input.startPort) : 1;
  const runs = [...doc.runs];
  for (let index = 0; index < strands; index += 1) {
    const run = blankRun(nextRunId({ ...doc, runs }));
    run.trunkId = id;
    run.strand = String(index + 1);
    run.media = trunk.media;
    run.connector = trunk.connector;
    run.pairs = "1";
    run.status = "planned";
    run.source = { ...run.source, ...input.source, port: String(start + index) };
    run.destination = { ...run.destination, ...input.destination, port: String(start + index) };
    run.label = `${trunk.label}-${String(index + 1).padStart(2, "0")}`;
    runs.push(run);
  }
  return { ...doc, runs, trunks: [...doc.trunks, trunk] };
}

export function templateSingleIdf(): CableMapDocument {
  let doc = emptyCableMap("Single IDF");
  doc = { ...doc, panelSize: 24 };
  const runs: CableRun[] = [];
  for (let port = 1; port <= 12; port += 1) {
    const run = blankRun(runId(runs.length));
    run.source = { building: "B1", floor: "2", room: "IDF1", rack: "R01", ru: "20", panel: "PP1", port: String(port), side: "", outlet: "" };
    run.destination = { building: "B1", floor: "2", room: "Office", rack: "", ru: "", panel: "", port: "", side: "", outlet: `W1-${port}` };
    run.media = "Cat6";
    run.connector = "RJ45";
    run.pairs = "4";
    run.length = "25 m";
    run.jacket = "plenum";
    run.color = "blue";
    run.pathway = "tray";
    run.status = "planned";
    run.label = applyLabelPattern(doc.labelPattern, run.source);
    runs.push(run);
  }
  return { ...doc, runs };
}

export function templateMdfTwoIdfs(): CableMapDocument {
  let doc = emptyCableMap("MDF and two IDFs");
  doc = addFiberTrunk(doc, {
    label: "MDF-IDF1",
    strands: 6,
    media: "OM4",
    connector: "LC",
    source: { building: "B1", floor: "1", room: "MDF", rack: "R01", panel: "FPP1" },
    destination: { building: "B1", floor: "2", room: "IDF1", rack: "R01", panel: "FPP1" },
  });
  doc = addFiberTrunk(doc, {
    label: "MDF-IDF2",
    strands: 6,
    media: "OM4",
    connector: "LC",
    source: { building: "B1", floor: "1", room: "MDF", rack: "R01", panel: "FPP2" },
    destination: { building: "B1", floor: "3", room: "IDF2", rack: "R01", panel: "FPP1" },
  });
  const horizontal = blankRun(nextRunId(doc));
  horizontal.label = "B1-2-IDF1-R01-PP1-1";
  horizontal.source = { building: "B1", floor: "2", room: "IDF1", rack: "R01", ru: "24", panel: "PP1", port: "1", side: "", outlet: "" };
  horizontal.destination = { building: "B1", floor: "2", room: "Office", rack: "", ru: "", panel: "", port: "", side: "", outlet: "W2-1" };
  horizontal.media = "Cat6A";
  horizontal.connector = "RJ45";
  horizontal.pairs = "4";
  horizontal.length = "30 m";
  horizontal.jacket = "plenum";
  horizontal.pathway = "J-hook";
  horizontal.status = "planned";
  return { ...doc, runs: [...doc.runs, horizontal] };
}
