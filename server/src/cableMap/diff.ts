import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
import { fiberDiffLines } from "./fiber.js";
import { fieldValue, normalizeDocument, SCHEDULE_COLUMNS, type CableMapDocument, type CableRun } from "./model.js";

/** Every schedule column, including blanks, so a rack-only edit is a change. */
function lineOf(run: CableRun): string {
  return SCHEDULE_COLUMNS.map((column) => fieldValue(run, column.id)).join(" | ");
}

function rowsOf(text: string): Map<string, string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }
  const doc = normalizeDocument(parsed);
  const rows = new Map<string, string>();
  if (!doc) return rows;
  for (const run of doc.runs) rows.set(run.id, lineOf(run));
  return rows;
}

/** Schedule-row diff. There is no Mermaid picture. */
export function diffCableText(fromText: string, toText: string): DiagramDiff {
  const fromRows = rowsOf(fromText);
  const toRows = rowsOf(toText);
  const ids = [...new Set([...fromRows.keys(), ...toRows.keys()])];
  const textRows: TextRow[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  ids.forEach((id, index) => {
    const left = fromRows.get(id) ?? null;
    const right = toRows.get(id) ?? null;
    const kind = left == null ? "add" : right == null ? "remove" : left === right ? "same" : "change";
    if (kind === "add") added += 1;
    if (kind === "remove") removed += 1;
    if (kind === "change") changed += 1;
    textRows.push({
      kind,
      left,
      right,
      leftLine: left == null ? null : index + 1,
      rightLine: right == null ? null : index + 1,
    });
  });
  const fromDoc = documentOf(fromText);
  const toDoc = documentOf(toText);
  const fieldChanges = diffDocumentFields(fromDoc, toDoc);
  textRows.push(...fieldChanges.rows);
  const tagChange = diffTags(fromDoc, toDoc);
  if (tagChange) textRows.push(tagChange.row);
  const extras = [...fieldChanges.summary, ...(tagChange?.summary ?? [])];
  const scheduleQuiet = added === 0 && removed === 0 && changed === 0;
  const summary = scheduleQuiet && extras.length > 0 ? extras : [`${added} added`, `${removed} removed`, `${changed} changed`, ...extras];
  return {
    semantic: false,
    diagramType: "cable map",
    note: "Schedule rows",
    text: { unified: summary.join(", "), rows: textRows },
    frontMatter: tagChange ? [tagChange.field] : [],
    nodes: { added: [], removed: [], changed: [] },
    edges: { added: [], removed: [], changed: [] },
    clicks: { added: [], removed: [], changed: [] },
    subgraphs: { added: [], removed: [], changed: [] },
    summary,
    counts: {
      nodesAdded: added,
      nodesRemoved: removed,
      nodesChanged: changed,
      edgesAdded: 0,
      edgesRemoved: 0,
      edgesChanged: 0,
      clicksAdded: 0,
      clicksRemoved: 0,
      clicksChanged: 0,
      frontMatter: tagChange ? 1 : 0,
    },
    markdown: summary.join("\n"),
    visualSource: null,
    fromSource: fromText,
    toSource: toText,
  };
}

function documentOf(text: string): CableMapDocument | null {
  try {
    return normalizeDocument(JSON.parse(text));
  } catch {
    return null;
  }
}

function tagList(doc: CableMapDocument | null): string[] {
  return doc?.tags ?? [];
}

/** A value in a sentence. An empty tag list is "no tags", not a pair of backticks. */
function tagPhrase(tags: string[]): string {
  return tags.length === 0 ? "no tags" : `\`${tags.join(", ")}\``;
}

function quoted(value: string): string {
  return value ? `\`${value}\`` : "none";
}

const DOCUMENT_FIELDS: { key: "name" | "labelPattern" | "panelSize" | "hiddenColumns"; label: string }[] = [
  { key: "name", label: "name" },
  { key: "labelPattern", label: "label pattern" },
  { key: "panelSize", label: "panel size" },
  { key: "hiddenColumns", label: "hidden columns" },
];

function fieldText(doc: CableMapDocument, key: (typeof DOCUMENT_FIELDS)[number]["key"]): string {
  if (key === "hiddenColumns") return doc.hiddenColumns.join(", ");
  if (key === "panelSize") return String(doc.panelSize);
  return doc[key];
}

function markedRow(left: string | null, right: string | null): TextRow {
  const kind = left == null ? "add" : right == null ? "remove" : "change";
  return { kind, left, right, leftLine: null, rightLine: null };
}

function shown(value: string): string {
  return value || "none";
}

/** Name, label pattern, panel size, hidden columns, and trunk fields. Schedule rows stay numbered. */
function diffDocumentFields(
  fromDoc: CableMapDocument | null,
  toDoc: CableMapDocument | null,
): { summary: string[]; rows: TextRow[] } {
  if (!fromDoc || !toDoc) return { summary: [], rows: [] };
  const summary: string[] = [];
  const rows: TextRow[] = [];
  for (const field of DOCUMENT_FIELDS) {
    const fromValue = fieldText(fromDoc, field.key);
    const toValue = fieldText(toDoc, field.key);
    if (fromValue === toValue) continue;
    summary.push(`Changed ${field.label} from ${quoted(fromValue)} to ${quoted(toValue)}.`);
    rows.push(markedRow(`${field.label}: ${shown(fromValue)}`, `${field.label}: ${shown(toValue)}`));
  }
  const trunks = diffTrunks(fromDoc.trunks, toDoc.trunks);
  summary.push(...trunks.summary);
  rows.push(...trunks.rows);
  const fiber = diffFiber(fromDoc, toDoc);
  summary.push(...fiber.summary);
  rows.push(...fiber.rows);
  return { summary, rows };
}

/** Strand records, splice points, and splices: one line each, added, removed, or changed. */
function diffFiber(fromDoc: CableMapDocument, toDoc: CableMapDocument): { summary: string[]; rows: TextRow[] } {
  const fromLines = fiberDiffLines(fromDoc);
  const toLines = fiberDiffLines(toDoc);
  const keys = [...fromLines.keys()];
  for (const key of toLines.keys()) if (!fromLines.has(key)) keys.push(key);
  const summary: string[] = [];
  const rows: TextRow[] = [];
  for (const key of keys) {
    const left = fromLines.get(key);
    const right = toLines.get(key);
    if (left && right && left.line === right.line) continue;
    const label = (right ?? left)!.label;
    summary.push(!left ? `Added ${label}.` : !right ? `Removed ${label}.` : `Changed ${label}.`);
    rows.push(markedRow(left ? `${label}: ${left.line}` : null, right ? `${label}: ${right.line}` : null));
  }
  return { summary, rows };
}

export const TRUNK_FIELDS: {
  key: "label" | "media" | "connector" | "strands" | "sourcePanel" | "destinationPanel" | "strandsPerTube" | "cableType" | "jacket" | "length" | "notes";
  label: string;
}[] = [
  { key: "label", label: "label" },
  { key: "media", label: "media" },
  { key: "connector", label: "connector" },
  { key: "strands", label: "strands" },
  { key: "sourcePanel", label: "source panel" },
  { key: "destinationPanel", label: "destination panel" },
  { key: "strandsPerTube", label: "strands per tube" },
  { key: "cableType", label: "construction" },
  { key: "jacket", label: "jacket" },
  { key: "length", label: "length" },
  { key: "notes", label: "notes" },
];

function diffTrunks(
  fromTrunks: CableMapDocument["trunks"],
  toTrunks: CableMapDocument["trunks"],
): { summary: string[]; rows: TextRow[] } {
  const fromMap = new Map(fromTrunks.map((trunk) => [trunk.id, trunk]));
  const toMap = new Map(toTrunks.map((trunk) => [trunk.id, trunk]));
  const ids = new Set(fromMap.keys());
  for (const id of toMap.keys()) ids.add(id);
  const summary: string[] = [];
  const rows: TextRow[] = [];
  for (const id of ids) {
    const left = fromMap.get(id);
    const right = toMap.get(id);
    if (!left || !right) {
      summary.push(left ? `Removed trunk \`${id}\`.` : `Added trunk \`${id}\`.`);
      rows.push(markedRow(left ? `trunk ${id}` : null, right ? `trunk ${id}` : null));
      continue;
    }
    for (const field of TRUNK_FIELDS) {
      const fromValue = String(left[field.key] ?? (field.key === "strandsPerTube" ? 12 : ""));
      const toValue = String(right[field.key] ?? (field.key === "strandsPerTube" ? 12 : ""));
      if (fromValue === toValue) continue;
      summary.push(`Changed trunk \`${id}\` ${field.label} from ${quoted(fromValue)} to ${quoted(toValue)}.`);
      rows.push(markedRow(`trunk ${id} ${field.label}: ${shown(fromValue)}`, `trunk ${id} ${field.label}: ${shown(toValue)}`));
    }
  }
  return { summary, rows };
}

/** Same sentence shape as a diagram front-matter tag change, plus each added or removed tag. */
function diffTags(
  fromDoc: CableMapDocument | null,
  toDoc: CableMapDocument | null,
): { summary: string[]; row: TextRow; field: FieldChange } | null {
  const fromTags = tagList(fromDoc);
  const toTags = tagList(toDoc);
  const fromDisplay = fromTags.join(", ");
  const toDisplay = toTags.join(", ");
  if (fromDisplay === toDisplay) return null;
  const summary = [`Changed tags from ${tagPhrase(fromTags)} to ${tagPhrase(toTags)}.`];
  for (const tag of toTags) {
    if (!fromTags.includes(tag)) summary.push(`Added tag \`${tag}\`.`);
  }
  for (const tag of fromTags) {
    if (!toTags.includes(tag)) summary.push(`Removed tag \`${tag}\`.`);
  }
  const kind = fromTags.length === 0 ? "add" : toTags.length === 0 ? "remove" : "change";
  return {
    summary,
    field: { field: "tags", from: fromDisplay, to: toDisplay },
    row: {
      kind,
      left: fromTags.length > 0 ? `tags: ${fromDisplay}` : null,
      right: toTags.length > 0 ? `tags: ${toDisplay}` : null,
      leftLine: null,
      rightLine: null,
    },
  };
}
