import type { HistoryDiff } from "../types";
import {
  blankStep,
  emptyRunbook,
  stepRowId,
  withRecordField,
  type RunbookDocument,
  type RunbookStep,
} from "../../../server/src/runbooks/model.ts";
import { fieldValue, normalizeDocument, SCHEDULE_COLUMNS, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { fiberDiffLines } from "../../../server/src/cableMap/fiber.ts";
import { TRUNK_FIELDS } from "../../../server/src/cableMap/diff.ts";
import { CIRCUIT_COLUMNS, normalizeCircuitInventory } from "../../../server/src/circuits/model.ts";
import { RACK_TABLE_SPECS, RACK_TABLES, normalizeRackElevation, tableRows as rackRows } from "../../../server/src/racks/model.ts";
import { IPPLAN_TABLE_SPECS, IPPLAN_TABLES, normalizeIpPlan, tableRows as planRows } from "../../../server/src/ipplans/model.ts";
import { changedTextLines, MAX_ESCALATION_STEPS } from "./diffRunbook";

/** History subjects other than diagrams that can become a change runbook. */
export type ToolSubject = "cable map" | "circuit inventory" | "rack elevation" | "IP and VLAN plan";

export const TOOL_SUBJECTS: readonly ToolSubject[] = ["cable map", "circuit inventory", "rack elevation", "IP and VLAN plan"];

export function isToolSubject(subject: string): subject is ToolSubject {
  return (TOOL_SUBJECTS as readonly string[]).includes(subject);
}

/** The parts of a tool comparison that a change runbook is built from. */
export type ToolDiffForRunbook = Pick<HistoryDiff, "path" | "from" | "to" | "summary" | "text" | "fromSource" | "toSource">;

type Endpoint = HistoryDiff["from"];

type ChangeKind = "added" | "removed" | "changed";

/** One added, removed, or changed row: a cable, a strand, a circuit, a device, a subnet. */
export type ItemChange = {
  kind: ChangeKind;
  /** Plural group for In scope, such as `Cables` or `Devices`. */
  group: string;
  /** Lower-case noun for a step, such as `cable` or `device`. */
  noun: string;
  /** The row as a person names it, such as `MDF-001 (r3)` or `10.0.0.0/24 (Users)`. */
  name: string;
  /** Configuration item text. Null for rows that are not configuration items, such as a splice. */
  item: string | null;
  /** Field changes for a changed row, or the filled fields of an added or removed row. */
  details: string[];
};

type Field = { id: string; label: string };

/** A value in a step. Long text is cut so one field cannot fill the runbook. */
function brief(value: string): string {
  const flat = value.trim().replace(/\s+/g, " ");
  if (!flat) return "none";
  return flat.length > 60 ? `${flat.slice(0, 59)}…` : flat;
}

/** Summary text reads as plain sentences in a runbook. Code marks become quotes. */
function plain(line: string): string {
  return line.replace(/`([^`]*)`/g, "\"$1\"");
}

function bullets(lines: string[]): string {
  return lines.map((line) => `- ${line}`).join("\n");
}

function unique(items: string[]): string[] {
  return [...new Set(items.filter((item) => item.trim()))];
}

/** `name (id)` when the row has a name that is not its id, as diagram nodes are named. */
function nameWithId(name: string, id: string): string {
  const label = name.trim();
  return label && label !== id ? `${label} (${id})` : id;
}

/** `key (name)` when both are set, such as `10.0.0.0/24 (Users)`. Falls back to the row id. */
function keyWithName(key: string, name: string, id: string): string {
  const head = key.trim();
  const tail = name.trim();
  if (head && tail && head !== tail) return `${head} (${tail})`;
  return head || tail || id;
}

/**
 * Rows matched by id, in the order the From version lists them, then new rows.
 * A changed row lists each field that changed. An added or removed row lists its filled fields.
 */
function rowChanges<Row extends { id: string }>(
  fromRows: readonly Row[],
  toRows: readonly Row[],
  fields: readonly Field[],
  value: (row: Row, field: string) => string,
  describe: (row: Row) => { name: string; item: string | null },
  group: string,
  noun: string,
): ItemChange[] {
  const fromMap = new Map(fromRows.map((row) => [row.id, row]));
  const toMap = new Map(toRows.map((row) => [row.id, row]));
  const ids = [...fromMap.keys()];
  for (const id of toMap.keys()) if (!fromMap.has(id)) ids.push(id);
  const changes: ItemChange[] = [];
  for (const id of ids) {
    const before = fromMap.get(id);
    const after = toMap.get(id);
    if (before && after) {
      const details = fields
        .filter((field) => value(before, field.id) !== value(after, field.id))
        .map((field) => `${field.label}: ${brief(value(before, field.id))} → ${brief(value(after, field.id))}`);
      if (details.length === 0) continue;
      changes.push({ kind: "changed", group, noun, ...describe(after), details });
      continue;
    }
    const row = (after ?? before)!;
    const details = fields.filter((field) => value(row, field.id).trim()).map((field) => `${field.label}: ${brief(value(row, field.id))}`);
    changes.push({ kind: after ? "added" : "removed", group, noun, ...describe(row), details });
  }
  return changes;
}

/** Strands, splice points, and splices, matched as the history diff matches them. */
function fiberChanges(fromDoc: CableMapDocument, toDoc: CableMapDocument): ItemChange[] {
  const fromLines = fiberDiffLines(fromDoc);
  const toLines = fiberDiffLines(toDoc);
  const keys = [...fromLines.keys()];
  for (const key of toLines.keys()) if (!fromLines.has(key)) keys.push(key);
  const changes: ItemChange[] = [];
  for (const key of keys) {
    const before = fromLines.get(key);
    const after = toLines.get(key);
    if (before && after && before.line === after.line) continue;
    const label = (after ?? before)!.label;
    const kind: ChangeKind = !before ? "added" : !after ? "removed" : "changed";
    const [group, noun] = key.startsWith("strand:")
      ? ["Strands", "strand"]
      : key.startsWith("closure:")
        ? ["Splice points", "splice point"]
        : ["Splices", "splice"];
    const name = label.startsWith(`${noun} `) ? label.slice(noun.length + 1) : label;
    const details =
      kind === "changed"
        ? [`From: ${brief(before!.line)}`, `To: ${brief(after!.line)}`]
        : [`${kind === "added" ? "New" : "Was"}: ${brief((after ?? before)!.line)}`];
    changes.push({ kind, group, noun, name, item: null, details });
  }
  return changes;
}

function parse<T>(text: string, normalize: (value: unknown) => T | null): T | null {
  try {
    return normalize(JSON.parse(text));
  } catch {
    return null;
  }
}

function cableChanges(fromText: string, toText: string): ItemChange[] {
  const fromDoc = parse(fromText, normalizeDocument);
  const toDoc = parse(toText, normalizeDocument);
  if (!fromDoc || !toDoc) return [];
  const cableName = (row: { id: string; label: string }) => {
    const name = nameWithId(row.label, row.id);
    return { name, item: name };
  };
  return [
    ...rowChanges(fromDoc.runs, toDoc.runs, SCHEDULE_COLUMNS, fieldValue, cableName, "Cables", "cable"),
    ...rowChanges(
      fromDoc.trunks,
      toDoc.trunks,
      TRUNK_FIELDS.map((field) => ({ id: field.key, label: field.label })),
      (trunk, key) => String(trunk[key as (typeof TRUNK_FIELDS)[number]["key"]] ?? (key === "strandsPerTube" ? 12 : "")),
      cableName,
      "Fiber cables",
      "fiber cable",
    ),
    ...fiberChanges(fromDoc, toDoc),
  ];
}

function circuitChanges(fromText: string, toText: string): ItemChange[] {
  const fromDoc = parse(fromText, normalizeCircuitInventory);
  const toDoc = parse(toText, normalizeCircuitInventory);
  if (!fromDoc || !toDoc) return [];
  return rowChanges(
    fromDoc.circuits,
    toDoc.circuits,
    CIRCUIT_COLUMNS,
    (circuit, field) => circuit[field as keyof typeof circuit] ?? "",
    (circuit) => {
      const name = circuit.circuitId.trim() || circuit.id;
      return { name, item: name };
    },
    "Circuits",
    "circuit",
  );
}

const RACK_ITEM: Record<(typeof RACK_TABLES)[number], string> = { racks: "Rack", devices: "Device", ports: "Port", pdus: "PDU" };

function rackChanges(fromText: string, toText: string): ItemChange[] {
  const fromDoc = parse(fromText, normalizeRackElevation);
  const toDoc = parse(toText, normalizeRackElevation);
  if (!fromDoc || !toDoc) return [];
  return RACK_TABLES.flatMap((table) => {
    const spec = RACK_TABLE_SPECS[table];
    return rowChanges(
      rackRows(fromDoc, table),
      rackRows(toDoc, table),
      spec.columns,
      (row, field) => row[field] ?? "",
      (row) => {
        const own = (row[spec.nameColumn] ?? "").trim() || row.id;
        const name = table === "ports" ? [(row.device ?? "").trim(), own].filter(Boolean).join(" ") : own;
        return { name, item: `${RACK_ITEM[table]} ${name}` };
      },
      table === "pdus" ? "PDUs" : spec.label,
      spec.noun,
    );
  });
}

const PLAN_ITEM: Record<(typeof IPPLAN_TABLES)[number], string> = { subnets: "Subnet", vlans: "VLAN", hosts: "Host" };

function planName(table: (typeof IPPLAN_TABLES)[number], row: Record<string, string> & { id: string }): string {
  if (table === "subnets") return keyWithName(row.prefix ?? "", row.name ?? "", row.id);
  if (table === "vlans") return keyWithName(row.vlanId ?? "", row.name ?? "", row.id);
  return keyWithName(row.address ?? "", row.hostname ?? "", row.id);
}

function planChanges(fromText: string, toText: string): ItemChange[] {
  const fromDoc = parse(fromText, normalizeIpPlan);
  const toDoc = parse(toText, normalizeIpPlan);
  if (!fromDoc || !toDoc) return [];
  return IPPLAN_TABLES.flatMap((table) => {
    const spec = IPPLAN_TABLE_SPECS[table];
    return rowChanges(
      planRows(fromDoc, table),
      planRows(toDoc, table),
      spec.columns,
      (row, field) => row[field] ?? "",
      (row) => {
        const name = planName(table, row);
        return { name, item: `${PLAN_ITEM[table]} ${name}` };
      },
      spec.label,
      spec.noun,
    );
  });
}

/** Every added, removed, or changed row in the comparison, in the order each tool lists its tables. */
export function toolItemChanges(subject: ToolSubject, diff: Pick<HistoryDiff, "fromSource" | "toSource">): ItemChange[] {
  if (diff.fromSource === diff.toSource) return [];
  if (subject === "cable map") return cableChanges(diff.fromSource, diff.toSource);
  if (subject === "circuit inventory") return circuitChanges(diff.fromSource, diff.toSource);
  if (subject === "rack elevation") return rackChanges(diff.fromSource, diff.toSource);
  return planChanges(diff.fromSource, diff.toSource);
}

/** Count lines and row lines in a tool summary. The rows become their own steps. */
const ROW_SUMMARY = [
  /^\d+ (added|removed|changed)$/,
  /^[A-Za-z ]+: \d+ added, \d+ removed, \d+ changed$/,
  /^No rack, device, port, or PDU changes$/,
  /^No subnet or VLAN changes$/,
  /^(Added|Removed|Changed) trunk `/,
  /^(Added|Removed|Changed) (strand|splice point|splice) /,
];

/** Document changes the rows do not cover: name, tags, site or plan fields, hidden columns, linked elevations. */
export function documentChanges(diff: Pick<HistoryDiff, "summary">): string[] {
  return diff.summary.filter((line) => !ROW_SUMMARY.some((pattern) => pattern.test(line))).map(plain);
}

/** True when the two versions differ in a way a runbook can list. Formatting alone does not count. */
export function toolDiffHasChanges(subject: ToolSubject, diff: Pick<HistoryDiff, "fromSource" | "toSource" | "summary">): boolean {
  if (diff.fromSource === diff.toSource) return false;
  return toolItemChanges(subject, diff).length > 0 || documentChanges(diff).length > 0;
}

const VERB: Record<ChangeKind, string> = { added: "Add", removed: "Remove", changed: "Change" };

function stepTask(change: ItemChange): string {
  return `${VERB[change.kind]} ${change.noun} ${change.name}`;
}

/** The file name without its folder or tool extension. */
export function toolStem(path: string, subject: ToolSubject): string {
  const name = path.split("/").pop() ?? "";
  const stem = name.replace(/\.(cablemap|circuits|racks|ipplan)\.json$/i, "").trim();
  return stem || subject.replace(/^./, (first) => first.toUpperCase());
}

/** In scope: one line per group and kind, such as `Devices changed: core-sw-01, core-sw-02`. */
export function toolScopeLines(changes: ItemChange[], documentLines: string[]): string[] {
  const lines: string[] = [];
  const groups = unique(changes.map((change) => change.group));
  for (const group of groups) {
    for (const kind of ["added", "removed", "changed"] as const) {
      const names = unique(changes.filter((change) => change.group === group && change.kind === kind).map((change) => change.name));
      if (names.length > 0) lines.push(`${group} ${kind}: ${names.join(", ")}`);
    }
  }
  return [...lines, ...documentLines];
}

function implementationSteps(changes: ItemChange[], documentLines: string[], path: string, noun: string): RunbookStep[] {
  const planned = [
    ...changes.map((change) => ({ task: stepTask(change), details: change.details.join("; ") })),
    ...documentLines.map((line) => ({ task: line, details: "" })),
  ];
  const steps: RunbookStep[] = [];
  for (const entry of planned.slice(0, MAX_ESCALATION_STEPS)) {
    steps.push({ ...blankStep(stepRowId(steps.length), "Implementation"), status: "Not started", task: entry.task, details: entry.details, target: path });
  }
  const rest = planned.length - Math.min(planned.length, MAX_ESCALATION_STEPS);
  if (rest > 0) {
    steps.push({
      ...blankStep(stepRowId(steps.length), "Implementation"),
      status: "Not started",
      task: `Make the other ${rest} change${rest === 1 ? "" : "s"} in the implementation plan`,
      target: path,
    });
  }
  if (steps.length === 0) {
    steps.push({
      ...blankStep(stepRowId(0), "Implementation"),
      status: "Not started",
      task: `Make the ${noun} changes in the implementation plan`,
      target: path,
    });
  }
  return steps;
}

/**
 * A new change runbook for the difference between two versions of a cable map,
 * circuit inventory, rack elevation, or IP and VLAN plan. It fills the same
 * fields as a diagram escalation. Owners, dates, approvals, and risk stay blank.
 */
export function toolDiffRunbook(
  subject: ToolSubject,
  diff: ToolDiffForRunbook,
  describe: (endpoint: Endpoint) => string,
  name = `${toolStem(diff.path, subject)} change`,
): RunbookDocument {
  const stem = toolStem(diff.path, subject);
  const from = describe(diff.from);
  const to = describe(diff.to);
  const summary = diff.summary.map(plain);
  const changes = toolItemChanges(subject, diff);
  const documentLines = documentChanges(diff);
  const items = unique(changes.map((change) => change.item ?? ""));
  const scope = toolScopeLines(changes, documentLines);
  const steps = implementationSteps(changes, documentLines, diff.path, subject);
  const planLines = [
    ...changes.map((change) => `${stepTask(change)}${change.details.length > 0 ? `: ${change.details.join("; ")}` : ""}`),
    ...documentLines,
  ];
  const textLines = changedTextLines(diff);

  const description = [
    `Escalated from the version history of ${diff.path}.`,
    `Compared ${from} (from) with ${to} (to).`,
    ...(summary.length > 0 ? ["", "Change summary:", bullets(summary)] : []),
  ].join("\n");
  const plan = [
    `Update ${diff.path} so it matches ${to}.`,
    ...(planLines.length > 0 ? ["", "Changes:", bullets(planLines)] : []),
    ...(textLines.length > 0 ? ["", "Row diff (- from, + to):", ...textLines] : []),
  ].join("\n");

  let doc = emptyRunbook(name);
  doc = withRecordField(doc, "shortDescription", `Update ${stem}`);
  doc = withRecordField(doc, "description", description);
  doc = withRecordField(doc, "configurationItems", items.join(", "));
  doc = withRecordField(doc, "inScope", scope.length > 0 ? scope.join("\n") : `The ${subject} in ${diff.path}. See the implementation plan.`);
  doc = withRecordField(doc, "implementationPlan", plan);
  doc = withRecordField(
    doc,
    "backoutPlan",
    `Open Version history for ${diff.path} and restore ${from}. That puts the ${subject} back to how it was before this change.`,
  );
  steps.push({
    ...blankStep(stepRowId(steps.length), "Validation"),
    status: "Not started",
    task: `Check the ${subject} shows the change`,
    details: `Version history → Compare ${from} with Current`,
    target: diff.path,
    expectedResult: "The change summary matches the implementation plan.",
  });
  steps.push({
    ...blankStep(stepRowId(steps.length), "Rollback"),
    status: "Not started",
    task: `Restore the previous ${subject} version`,
    details: `Version history → restore ${from}`,
    target: diff.path,
    expectedResult: `The ${subject} matches ${from}.`,
  });
  return { ...doc, steps };
}

/** What a runbook escalated from this path calls the source: diagram, cable map, and so on. */
export function escalationSubject(path: string): ToolSubject | "diagram" {
  if (/\.cablemap\.json$/i.test(path)) return "cable map";
  if (/\.circuits\.json$/i.test(path)) return "circuit inventory";
  if (/\.racks\.json$/i.test(path)) return "rack elevation";
  if (/\.ipplan\.json$/i.test(path)) return "IP and VLAN plan";
  return "diagram";
}
