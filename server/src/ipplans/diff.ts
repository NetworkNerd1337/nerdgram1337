import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
import {
  IPPLAN_TABLE_SPECS,
  IPPLAN_TABLES,
  PLAN_FIELD_SPECS,
  normalizeIpPlan,
  tableRows,
  type IpPlanDocument,
  type IpPlanTable,
  type IpPlanRow,
} from "./model.js";

const SINGULAR: Record<IpPlanTable, string> = { subnets: "Subnet", vlans: "VLAN", hosts: "Host" };

/** Every column, including blanks, so a change to any field counts. The table name leads the line. */
function lineOf(table: IpPlanTable, row: IpPlanRow): string {
  const cells = IPPLAN_TABLE_SPECS[table].columns.map((column) => (row[column.id] ?? "").replace(/\n/g, " ⏎ "));
  return `${SINGULAR[table]}: ${cells.join(" | ")}`;
}

function documentOf(text: string): IpPlanDocument | null {
  try {
    return normalizeIpPlan(JSON.parse(text));
  } catch {
    return null;
  }
}

function hiddenLabels(doc: IpPlanDocument): string {
  return IPPLAN_TABLES.map((table) => {
    const hidden = new Set(doc.hiddenColumns[table]);
    const labels = IPPLAN_TABLE_SPECS[table].columns.filter((column) => hidden.has(column.id)).map((column) => column.label);
    return labels.length > 0 ? `${IPPLAN_TABLE_SPECS[table].label}: ${labels.join(", ")}` : "";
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

/** Subnets and VLANs matched by row id, plus the plan fields and overlap approvals that changed. There is no picture. */
export function diffIpPlanText(fromText: string, toText: string): DiagramDiff {
  const fromDoc = documentOf(fromText);
  const toDoc = documentOf(toText);
  const rows: TextRow[] = [];
  const counts: Record<IpPlanTable, Counts> = {
    subnets: { added: 0, removed: 0, changed: 0 },
    vlans: { added: 0, removed: 0, changed: 0 },
    hosts: { added: 0, removed: 0, changed: 0 },
  };
  let line = 0;
  for (const table of IPPLAN_TABLES) {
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
    for (const spec of PLAN_FIELD_SPECS) {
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
  const fromRacks = new Set(fromDoc?.rackElevations ?? []);
  const toRacks = new Set(toDoc?.rackElevations ?? []);
  for (const item of toRacks) {
    if (fromRacks.has(item)) continue;
    extras.push(`Linked rack elevation \`${item}\`.`);
    rows.push(markedRow(null, `Rack elevation: ${item}`));
  }
  for (const item of fromRacks) {
    if (toRacks.has(item)) continue;
    extras.push(`Unlinked rack elevation \`${item}\`.`);
    rows.push(markedRow(`Rack elevation: ${item}`, null));
  }
  const approvalLine = (item: IpPlanDocument["overlapApprovals"][number]) =>
    `Overlap allowed: ${item.prefixes[0]} and ${item.prefixes[1]} in ${item.vrf || "Global"}${item.note.trim() ? ` (${item.note.trim()})` : ""}`;
  const fromApprovals = new Set((fromDoc?.overlapApprovals ?? []).map(approvalLine));
  const toApprovals = new Set((toDoc?.overlapApprovals ?? []).map(approvalLine));
  for (const item of toApprovals) {
    if (fromApprovals.has(item)) continue;
    extras.push(`${item}.`);
    rows.push(markedRow(null, item));
  }
  for (const item of fromApprovals) {
    if (toApprovals.has(item)) continue;
    extras.push(`Removed: ${item}.`);
    rows.push(markedRow(item, null));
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
  for (const table of IPPLAN_TABLES) {
    const count = counts[table];
    if (count.added + count.removed + count.changed === 0) continue;
    const plural = IPPLAN_TABLE_SPECS[table].nounPlural;
    parts.push(`${plural}: ${count.added} added, ${count.removed} removed, ${count.changed} changed`);
  }
  const added = IPPLAN_TABLES.reduce((sum, table) => sum + counts[table].added, 0);
  const removed = IPPLAN_TABLES.reduce((sum, table) => sum + counts[table].removed, 0);
  const changed = IPPLAN_TABLES.reduce((sum, table) => sum + counts[table].changed, 0);
  const quiet = added === 0 && removed === 0 && changed === 0;
  const summary = quiet && extras.length > 0 ? extras : [...(parts.length > 0 ? parts : ["No subnet or VLAN changes"]), ...extras];
  return {
    semantic: false,
    diagramType: "IP and VLAN plan",
    note: "Subnets, VLANs, plan fields, and overlap approvals",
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
