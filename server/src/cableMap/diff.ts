import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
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
  const tagChange = diffTags(fromDoc, toDoc);
  if (tagChange) textRows.push(tagChange.row);
  const extras = [...fieldChanges, ...(tagChange?.summary ?? [])];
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

/** Name, label pattern, panel size, hidden columns, and trunk fields. Schedule rows stay in the row diff. */
function diffDocumentFields(fromDoc: CableMapDocument | null, toDoc: CableMapDocument | null): string[] {
  if (!fromDoc || !toDoc) return [];
  const lines: string[] = [];
  for (const field of DOCUMENT_FIELDS) {
    const fromValue = fieldText(fromDoc, field.key);
    const toValue = fieldText(toDoc, field.key);
    if (fromValue === toValue) continue;
    lines.push(`Changed ${field.label} from ${quoted(fromValue)} to ${quoted(toValue)}.`);
  }
  lines.push(...diffTrunks(fromDoc.trunks, toDoc.trunks));
  return lines;
}

const TRUNK_FIELDS: { key: "label" | "media" | "connector" | "strands" | "sourcePanel" | "destinationPanel"; label: string }[] = [
  { key: "label", label: "label" },
  { key: "media", label: "media" },
  { key: "connector", label: "connector" },
  { key: "strands", label: "strands" },
  { key: "sourcePanel", label: "source panel" },
  { key: "destinationPanel", label: "destination panel" },
];

function diffTrunks(fromTrunks: CableMapDocument["trunks"], toTrunks: CableMapDocument["trunks"]): string[] {
  const fromMap = new Map(fromTrunks.map((trunk) => [trunk.id, trunk]));
  const toMap = new Map(toTrunks.map((trunk) => [trunk.id, trunk]));
  const ids = new Set(fromMap.keys());
  for (const id of toMap.keys()) ids.add(id);
  const lines: string[] = [];
  for (const id of ids) {
    const left = fromMap.get(id);
    const right = toMap.get(id);
    if (!left || !right) {
      lines.push(left ? `Removed trunk \`${id}\`.` : `Added trunk \`${id}\`.`);
      continue;
    }
    for (const field of TRUNK_FIELDS) {
      const fromValue = String(left[field.key]);
      const toValue = String(right[field.key]);
      if (fromValue === toValue) continue;
      lines.push(`Changed trunk \`${id}\` ${field.label} from ${quoted(fromValue)} to ${quoted(toValue)}.`);
    }
  }
  return lines;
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
