import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
import {
  RACK_TABLE_SPECS,
  RACK_TABLES,
  SITE_FIELD_SPECS,
  normalizeRackElevation,
  tableRows,
  type RackElevationDocument,
  type RackTable,
  type RackTableRow,
} from "./model.js";

const SINGULAR: Record<RackTable, string> = { racks: "Rack", devices: "Device", ports: "Port", pdus: "PDU" };

/** Every column, including blanks, so a change to any field counts. The table name leads the line. */
function lineOf(table: RackTable, row: RackTableRow): string {
  const cells = RACK_TABLE_SPECS[table].columns.map((column) => (row[column.id] ?? "").replace(/\n/g, " ⏎ "));
  return `${SINGULAR[table]}: ${cells.join(" | ")}`;
}

function documentOf(text: string): RackElevationDocument | null {
  try {
    return normalizeRackElevation(JSON.parse(text));
  } catch {
    return null;
  }
}

function hiddenLabels(doc: RackElevationDocument): string {
  return RACK_TABLES.map((table) => {
    const hidden = new Set(doc.hiddenColumns[table]);
    const labels = RACK_TABLE_SPECS[table].columns.filter((column) => hidden.has(column.id)).map((column) => column.label);
    return labels.length > 0 ? `${RACK_TABLE_SPECS[table].label}: ${labels.join(", ")}` : "";
  })
    .filter(Boolean)
    .join("; ");
}

function quoted(value: string): string {
  return value ? `\`${value}\`` : "none";
}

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

type Counts = { added: number; removed: number; changed: number };

/** Racks, devices, ports, and PDUs matched by row id, plus the site fields that changed. There is no picture. */
export function diffRackElevationText(fromText: string, toText: string): DiagramDiff {
  const fromDoc = documentOf(fromText);
  const toDoc = documentOf(toText);
  const rows: TextRow[] = [];
  const counts: Record<RackTable, Counts> = {
    racks: { added: 0, removed: 0, changed: 0 },
    devices: { added: 0, removed: 0, changed: 0 },
    ports: { added: 0, removed: 0, changed: 0 },
    pdus: { added: 0, removed: 0, changed: 0 },
  };
  let line = 0;
  for (const table of RACK_TABLES) {
    const fromRows = new Map((fromDoc ? tableRows(fromDoc, table) : []).map((row) => [row.id, lineOf(table, row)]));
    const toRows = new Map((toDoc ? tableRows(toDoc, table) : []).map((row) => [row.id, lineOf(table, row)]));
    for (const id of new Set([...fromRows.keys(), ...toRows.keys()])) {
      line += 1;
      const left = fromRows.get(id) ?? null;
      const right = toRows.get(id) ?? null;
      const kind = left == null ? "add" : right == null ? "remove" : left === right ? "same" : "change";
      if (kind === "add") counts[table].added += 1;
      if (kind === "remove") counts[table].removed += 1;
      if (kind === "change") counts[table].changed += 1;
      rows.push({ kind, left, right, leftLine: left == null ? null : line, rightLine: right == null ? null : line });
    }
  }
  const extras: string[] = [];
  const frontMatter: FieldChange[] = [];
  if (fromDoc && toDoc) {
    if (fromDoc.name !== toDoc.name) {
      extras.push(`Changed name from ${quoted(fromDoc.name)} to ${quoted(toDoc.name)}.`);
      rows.push(markedRow(`name: ${fromDoc.name || "none"}`, `name: ${toDoc.name || "none"}`));
    }
    for (const spec of SITE_FIELD_SPECS) {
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
    const fromHidden = hiddenLabels(fromDoc);
    const toHidden = hiddenLabels(toDoc);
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
  const parts: string[] = [];
  for (const table of RACK_TABLES) {
    const count = counts[table];
    if (count.added + count.removed + count.changed === 0) continue;
    const plural = RACK_TABLE_SPECS[table].nounPlural;
    parts.push(`${plural}: ${count.added} added, ${count.removed} removed, ${count.changed} changed`);
  }
  const added = RACK_TABLES.reduce((sum, table) => sum + counts[table].added, 0);
  const removed = RACK_TABLES.reduce((sum, table) => sum + counts[table].removed, 0);
  const changed = RACK_TABLES.reduce((sum, table) => sum + counts[table].changed, 0);
  const quiet = added === 0 && removed === 0 && changed === 0;
  const summary = quiet && extras.length > 0 ? extras : [...(parts.length > 0 ? parts : ["No rack, device, port, or PDU changes"]), ...extras];
  return {
    semantic: false,
    diagramType: "rack elevation",
    note: "Racks, devices, ports, PDUs, and site fields",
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
