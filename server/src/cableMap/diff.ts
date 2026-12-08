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
  const summary = [`${added} added`, `${removed} removed`, `${changed} changed`];
  const tagChange = diffTags(fromText, toText);
  if (tagChange) {
    summary.push(...tagChange.summary);
    textRows.push(tagChange.row);
  }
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

/** Same sentence shape as a diagram front-matter tag change, plus each added or removed tag. */
function diffTags(
  fromText: string,
  toText: string,
): { summary: string[]; row: TextRow; field: FieldChange } | null {
  const fromTags = tagList(documentOf(fromText));
  const toTags = tagList(documentOf(toText));
  const fromDisplay = fromTags.join(", ");
  const toDisplay = toTags.join(", ");
  if (fromDisplay === toDisplay) return null;
  const summary = [`Changed tags from \`${fromDisplay}\` to \`${toDisplay}\`.`];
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
      leftLine: fromTags.length > 0 ? 1 : null,
      rightLine: toTags.length > 0 ? 1 : null,
    },
  };
}
