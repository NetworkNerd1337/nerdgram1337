import {
  fieldValue,
  normalizeDocument,
  SCHEDULE_COLUMNS,
  type CableMapDocument,
  type CableRun,
  type FiberTrunk,
} from "../../../server/src/cableMap/model.ts";
import { fiberDiffLines } from "../../../server/src/cableMap/fiber.ts";

export type MergeKind = "add" | "remove" | "change" | "same";

export type MergedCell = {
  id: string;
  text: string;
  changed: boolean;
};

export type MergedRun = {
  id: string;
  kind: MergeKind;
  cells: MergedCell[];
};

export type MergedField = {
  id: string;
  label: string;
  kind: MergeKind;
  from: string;
  to: string;
};

export type CableMerge = {
  fields: MergedField[];
  columns: { id: string; label: string }[];
  runs: MergedRun[];
};

function lineOf(run: CableRun): string {
  return SCHEDULE_COLUMNS.map((column) => fieldValue(run, column.id)).join(" | ");
}

function kindOf(left: string | null, right: string | null): MergeKind {
  if (left == null) return "add";
  if (right == null) return "remove";
  return left === right ? "same" : "change";
}

function field(id: string, label: string, from: string | null, to: string | null): MergedField {
  return { id, label, kind: kindOf(from, to), from: from ?? "", to: to ?? "" };
}

function tagText(doc: CableMapDocument): string | null {
  return doc.tags && doc.tags.length > 0 ? doc.tags.join(", ") : null;
}

function trunkLine(trunk: FiberTrunk): string {
  const parts = [trunk.label, trunk.media, trunk.connector, String(trunk.strands), trunk.sourcePanel, trunk.destinationPanel];
  // Sextant fields join the line only when one is set, so an older trunk reads the same.
  const extras = [trunk.strandsPerTube ? `${trunk.strandsPerTube} per tube` : "", trunk.cableType, trunk.jacket, trunk.length, trunk.notes]
    .map((part) => part ?? "")
    .filter(Boolean);
  return [...parts, ...extras].join(" | ");
}

function documentFields(fromDoc: CableMapDocument, toDoc: CableMapDocument): MergedField[] {
  const fields: MergedField[] = [
    field("name", "Name", fromDoc.name, toDoc.name),
    field("labelPattern", "Label pattern", fromDoc.labelPattern, toDoc.labelPattern),
    field("panelSize", "Panel size", String(fromDoc.panelSize), String(toDoc.panelSize)),
    field("hiddenColumns", "Hidden columns", fromDoc.hiddenColumns.join(", "), toDoc.hiddenColumns.join(", ")),
    field("tags", "Tags", tagText(fromDoc), tagText(toDoc)),
  ];
  const fromTrunks = new Map(fromDoc.trunks.map((trunk) => [trunk.id, trunk]));
  const toTrunks = new Map(toDoc.trunks.map((trunk) => [trunk.id, trunk]));
  const ids = [...fromTrunks.keys()];
  for (const id of toTrunks.keys()) {
    if (!fromTrunks.has(id)) ids.push(id);
  }
  for (const id of ids) {
    const left = fromTrunks.get(id);
    const right = toTrunks.get(id);
    fields.push(field(`trunk:${id}`, `Trunk ${id}`, left ? trunkLine(left) : null, right ? trunkLine(right) : null));
  }
  const fromFiber = fiberDiffLines(fromDoc);
  const toFiber = fiberDiffLines(toDoc);
  const fiberKeys = [...fromFiber.keys()];
  for (const key of toFiber.keys()) if (!fromFiber.has(key)) fiberKeys.push(key);
  for (const key of fiberKeys) {
    const left = fromFiber.get(key);
    const right = toFiber.get(key);
    const label = (right ?? left)!.label;
    fields.push(field(key, label.charAt(0).toUpperCase() + label.slice(1), left?.line ?? null, right?.line ?? null));
  }
  return fields.filter((item) => item.kind !== "same");
}

function activeColumns(runs: CableRun[]): { id: string; label: string }[] {
  return SCHEDULE_COLUMNS.filter((column) => {
    if (column.id === "label") return true;
    return runs.some((run) => fieldValue(run, column.id) !== "");
  });
}

/** Read-only merged schedule. Added, removed, changed, and unchanged rows share one table. */
export function mergeCableMap(fromText: string, toText: string): CableMerge | null {
  let fromParsed: unknown;
  let toParsed: unknown;
  try {
    fromParsed = JSON.parse(fromText);
    toParsed = JSON.parse(toText);
  } catch {
    return null;
  }
  const fromDoc = normalizeDocument(fromParsed);
  const toDoc = normalizeDocument(toParsed);
  if (!fromDoc || !toDoc) return null;

  const fromRuns = new Map(fromDoc.runs.map((run) => [run.id, run]));
  const toRuns = new Map(toDoc.runs.map((run) => [run.id, run]));
  const ids = fromDoc.runs.map((run) => run.id);
  for (const run of toDoc.runs) {
    if (!fromRuns.has(run.id)) ids.push(run.id);
  }
  const involved = ids.flatMap((id) => {
    const left = fromRuns.get(id);
    const right = toRuns.get(id);
    return [left, right].filter((run): run is CableRun => run != null);
  });
  const columns = activeColumns(involved);
  const runs: MergedRun[] = ids.map((id) => {
    const left = fromRuns.get(id) ?? null;
    const right = toRuns.get(id) ?? null;
    const kind = kindOf(left ? lineOf(left) : null, right ? lineOf(right) : null);
    const shown = right ?? left;
    const cells = columns.map((column) => {
      const fromValue = left ? fieldValue(left, column.id) : "";
      const toValue = right ? fieldValue(right, column.id) : "";
      const text = shown ? fieldValue(shown, column.id) : "";
      return { id: column.id, text, changed: kind === "change" && fromValue !== toValue };
    });
    return { id, kind, cells };
  });
  return { fields: documentFields(fromDoc, toDoc), columns, runs };
}

export function mergeKindLabel(kind: MergeKind): string {
  if (kind === "add") return "Added";
  if (kind === "remove") return "Removed";
  if (kind === "change") return "Changed";
  return "Unchanged";
}
