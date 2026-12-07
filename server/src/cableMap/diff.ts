import type { DiagramDiff, TextRow } from "../diagramDiff.js";
import { normalizeDocument, type CableRun } from "./model.js";

function lineOf(run: CableRun): string {
  const from = [run.source.room, run.source.panel, run.source.port].filter(Boolean).join(" ");
  const to = [run.destination.room, run.destination.panel || run.destination.outlet, run.destination.port].filter(Boolean).join(" ");
  return [run.label || run.id, from, to, run.media, run.length].filter(Boolean).join(" | ");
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
  return {
    semantic: false,
    diagramType: "cable map",
    note: "Schedule rows",
    text: { unified: summary.join(", "), rows: textRows },
    frontMatter: [],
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
      frontMatter: 0,
    },
    markdown: summary.join("\n"),
    visualSource: null,
    fromSource: fromText,
    toSource: toText,
  };
}
