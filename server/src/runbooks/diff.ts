import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
import { RECORD_FIELD_SPECS, STEP_COLUMNS, normalizeRunbook, type RunbookDocument, type RunbookStep } from "./model.js";

/** Every column, including blanks, so a change to any field counts. */
function lineOf(step: RunbookStep): string {
  return STEP_COLUMNS.map((column) => step[column.id].replace(/\n/g, " ⏎ ")).join(" | ");
}

function documentOf(text: string): RunbookDocument | null {
  try {
    return normalizeRunbook(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Hidden columns by their labels, in grid order. */
function columnLabels(ids: readonly string[]): string {
  const hidden = new Set(ids);
  return STEP_COLUMNS.filter((column) => hidden.has(column.id))
    .map((column) => column.label)
    .join(", ");
}

function quoted(value: string): string {
  return value ? `\`${value}\`` : "none";
}

/** A field value for a summary line, cut short so a long plan does not fill the summary. */
function brief(value: string): string {
  const flat = value.trim().replace(/\s+/g, " ");
  if (!flat) return "none";
  return `\`${flat.length > 60 ? `${flat.slice(0, 59)}…` : flat}\``;
}

function tagPhrase(tags: string[]): string {
  return tags.length === 0 ? "no tags" : `\`${tags.join(", ")}\``;
}

function markedRow(left: string | null, right: string | null): TextRow {
  const kind = left == null ? "add" : right == null ? "remove" : "change";
  return { kind, left, right, leftLine: null, rightLine: null };
}

/** Step diff, matched by step id, plus the change record fields that changed. There is no picture. */
export function diffRunbookText(fromText: string, toText: string): DiagramDiff {
  const fromDoc = documentOf(fromText);
  const toDoc = documentOf(toText);
  const fromRows = new Map((fromDoc?.steps ?? []).map((step) => [step.id, lineOf(step)]));
  const toRows = new Map((toDoc?.steps ?? []).map((step) => [step.id, lineOf(step)]));
  const ids = [...new Set([...fromRows.keys(), ...toRows.keys()])];
  const rows: TextRow[] = [];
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
    rows.push({ kind, left, right, leftLine: left == null ? null : index + 1, rightLine: right == null ? null : index + 1 });
  });
  const extras: string[] = [];
  const frontMatter: FieldChange[] = [];
  if (fromDoc && toDoc) {
    if (fromDoc.name !== toDoc.name) {
      extras.push(`Changed name from ${quoted(fromDoc.name)} to ${quoted(toDoc.name)}.`);
      rows.push(markedRow(`name: ${fromDoc.name || "none"}`, `name: ${toDoc.name || "none"}`));
    }
    for (const spec of RECORD_FIELD_SPECS) {
      const before = fromDoc.fields[spec.id];
      const after = toDoc.fields[spec.id];
      if (before === after) continue;
      extras.push(`Changed ${spec.label} from ${brief(before)} to ${brief(after)}.`);
      frontMatter.push({ field: spec.label, from: before, to: after });
      rows.push({
        kind: !before.trim() ? "add" : !after.trim() ? "remove" : "change",
        left: before.trim() ? `${spec.label}: ${before.replace(/\n/g, " ⏎ ")}` : null,
        right: after.trim() ? `${spec.label}: ${after.replace(/\n/g, " ⏎ ")}` : null,
        leftLine: null,
        rightLine: null,
      });
    }
    const fromHidden = columnLabels(fromDoc.hiddenColumns);
    const toHidden = columnLabels(toDoc.hiddenColumns);
    if (fromHidden !== toHidden) {
      extras.push(`Changed hidden columns from ${quoted(fromHidden)} to ${quoted(toHidden)}.`);
      rows.push(markedRow(`hidden columns: ${fromHidden || "none"}`, `hidden columns: ${toHidden || "none"}`));
    }
  }
  const fromTags = fromDoc?.tags ?? [];
  const toTags = toDoc?.tags ?? [];
  if (fromTags.join(", ") !== toTags.join(", ")) {
    extras.push(`Changed tags from ${tagPhrase(fromTags)} to ${tagPhrase(toTags)}.`);
    for (const tag of toTags) if (!fromTags.includes(tag)) extras.push(`Added tag \`${tag}\`.`);
    for (const tag of fromTags) if (!toTags.includes(tag)) extras.push(`Removed tag \`${tag}\`.`);
    frontMatter.push({ field: "tags", from: fromTags.join(", "), to: toTags.join(", ") });
    rows.push({
      kind: fromTags.length === 0 ? "add" : toTags.length === 0 ? "remove" : "change",
      left: fromTags.length > 0 ? `tags: ${fromTags.join(", ")}` : null,
      right: toTags.length > 0 ? `tags: ${toTags.join(", ")}` : null,
      leftLine: null,
      rightLine: null,
    });
  }
  const quiet = added === 0 && removed === 0 && changed === 0;
  const counts = [`${added} ${added === 1 ? "step" : "steps"} added`, `${removed} removed`, `${changed} changed`];
  const summary = quiet && extras.length > 0 ? extras : [...counts, ...extras];
  return {
    semantic: false,
    diagramType: "change runbook",
    note: "Runbook steps and change record",
    text: { unified: summary.join(", "), rows },
    frontMatter,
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
      frontMatter: frontMatter.length,
    },
    markdown: summary.join("\n"),
    visualSource: null,
    fromSource: fromText,
    toSource: toText,
  };
}
