import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { LinkedIdKind, LinkedIdRetag, LinkedIdUsage } from "../../../server/src/linkedIdUsage.ts";

/** One row's ID: `row` stays the same when the ID text changes. */
export type IdRow = { row: string; id: string };

/** One ID that diagrams use and that an edit changes, with those diagrams. */
export type UsedIdChange = { retag: LinkedIdRetag; paths: string[] };

/** Cable IDs in a cable map: each run's Cable ID and each fiber trunk's label. */
export function cableIdRows(doc: CableMapDocument): IdRow[] {
  return [
    ...doc.runs.map((run) => ({ row: `run:${run.id}`, id: run.label })),
    ...doc.trunks.map((trunk) => ({ row: `trunk:${trunk.id}`, id: trunk.label })),
  ];
}

/** Circuit IDs in a circuit inventory. */
export function circuitIdRows(doc: CircuitInventoryDocument): IdRow[] {
  return doc.circuits.map((circuit) => ({ row: circuit.id, id: circuit.circuitId }));
}

/** The diagrams that use an ID, with case ignored. */
export function pathsForId(usage: LinkedIdUsage | null, id: string): string[] {
  if (!usage) return [];
  const key = id.trim().toLowerCase();
  if (!key) return [];
  const paths = new Set<string>();
  for (const [used, list] of Object.entries(usage.ids)) {
    if (used.trim().toLowerCase() === key) for (const item of list) paths.add(item);
  }
  return [...paths].sort();
}

/**
 * IDs that diagrams use and that this edit changes, matched by row. A blank
 * new ID is a removal, not a rename, so it is not offered. A change of case
 * alone is not offered either: tags already match with case ignored.
 */
export function usedIdChanges(before: readonly IdRow[], after: readonly IdRow[], usage: LinkedIdUsage | null): UsedIdChange[] {
  if (!usage || usage.diagrams.length === 0) return [];
  const next = new Map(after.map((item) => [item.row, item.id]));
  const out: UsedIdChange[] = [];
  const seen = new Set<string>();
  for (const item of before) {
    const from = item.id.trim();
    const to = (next.get(item.row) ?? "").trim();
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
    const key = from.toLowerCase();
    if (seen.has(key)) continue;
    const paths = pathsForId(usage, from);
    if (paths.length === 0) continue;
    seen.add(key);
    out.push({ retag: { from, to }, paths });
  }
  return out;
}

/** The message after a retag: what changed and what was skipped. */
export function retagSummary(result: { updated: string[]; skippedLocked: string[]; skippedChanged: string[] }): string {
  const parts = [
    result.updated.length > 0
      ? `Updated ${result.updated.length === 1 ? "1 diagram" : `${result.updated.length} diagrams`}: ${result.updated.join(", ")}.`
      : "No diagram needed a change.",
  ];
  if (result.skippedLocked.length > 0) parts.push(`Skipped because someone is editing: ${result.skippedLocked.join(", ")}.`);
  if (result.skippedChanged.length > 0) parts.push(`Skipped because they changed while this ran: ${result.skippedChanged.join(", ")}.`);
  return parts.join(" ");
}

/** Words for each kind, for the panel and the dialog. */
export const LINKED_ID_WORDS: Record<LinkedIdKind, { id: string; ids: string; document: string; tag: string }> = {
  cable: { id: "Cable ID", ids: "Cable IDs", document: "cable map", tag: "cable:" },
  circuit: { id: "Circuit ID", ids: "Circuit IDs", document: "circuit inventory", tag: "circuit:" },
};
