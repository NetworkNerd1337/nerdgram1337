import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import type { IdDocumentUse } from "../../../server/src/idDocuments.ts";
import type { LinkedIdKind, LinkedIdRetag, LinkedIdUsage } from "../../../server/src/linkedIdUsage.ts";

/** One row's ID: `row` stays the same when the ID text changes. */
export type IdRow = { row: string; id: string };

/** One other document that holds a changed value, as the dialog lists it. */
export type UsedDocument = {
  kind: "diagram" | IdDocumentUse["kind"];
  path: string;
  name: string;
  /** What holds the value, such as `2 cable runs, 1 fiber strand`. */
  detail: string;
  /** Why the document starts unchecked, or blank when it starts checked. */
  why: string;
};

/** One value that other documents use and that an edit changes, with those documents. */
export type UsedChange<Retag> = { retag: Retag; from: string; to: string; documents: UsedDocument[] };
export type UsedIdChange = UsedChange<LinkedIdRetag>;

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

function nameList(names: readonly string[]): string {
  return names.length > 2 ? `${names.slice(0, 2).join(", ")}, and ${names.length - 2} more` : names.join(" and ");
}

/** Why a cable map or rack elevation starts unchecked. */
function doubt(use: IdDocumentUse): string {
  if (use.suggested) return "";
  const others = use.others ?? [];
  if (use.reason === "repeated" || others.length === 0) return use.kind === "racks" ? "This plan lists the VLAN more than once" : "This inventory lists the ID more than once";
  return use.kind === "racks" ? `Also linked by ${nameList(others)}` : `${nameList(others)} ${others.length === 1 ? "lists" : "list"} this ID too`;
}

/** A diagram as the dialog lists it. `elements` is how many of its nodes and links hold the value. */
export function usedDiagram(path: string, title: string, elements: number): UsedDocument {
  return { kind: "diagram", path, name: title, detail: elements > 0 ? plural(elements, "tagged element") : "", why: "" };
}

/** A cable map or rack elevation as the dialog lists it. */
export function usedDocument(use: IdDocumentUse): UsedDocument {
  const parts = [use.runs ? plural(use.runs, "cable run") : "", use.strands ? plural(use.strands, "fiber strand") : "", use.ports ? plural(use.ports, "port") : ""];
  return { kind: use.kind, path: use.path, name: use.name, detail: parts.filter(Boolean).join(", "), why: doubt(use) };
}

/** The request for the documents checked in the dialog. `picked` holds one set of paths for each change. */
export function pickedRetags<Retag>(changes: readonly UsedChange<Retag>[], picked: readonly ReadonlySet<string>[]): (Retag & { paths: string[] })[] {
  return changes
    .map((change, index) => ({ ...change.retag, paths: [...(picked[index] ?? [])] }))
    .filter((change) => change.paths.length > 0);
}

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

/** The first ID this edit changes, used or not, or blank. Blanks and case are treated as in {@link usedIdChanges}. */
export function changedId(before: readonly IdRow[], after: readonly IdRow[]): string {
  const next = new Map(after.map((item) => [item.row, item.id.trim().toLowerCase()]));
  return before.find((item) => item.id.trim() && next.get(item.row) && next.get(item.row) !== item.id.trim().toLowerCase())?.id.trim() ?? "";
}

/**
 * IDs that diagrams or cable maps use and that this edit changes, matched by row. A blank
 * new ID is a removal, not a rename, so it is not offered. A change of case
 * alone is not offered either: tags already match with case ignored.
 */
export function usedIdChanges(before: readonly IdRow[], after: readonly IdRow[], usage: LinkedIdUsage | null): UsedIdChange[] {
  if (!usage) return [];
  const next = new Map(after.map((item) => [item.row, item.id]));
  const out: UsedIdChange[] = [];
  const seen = new Set<string>();
  for (const item of before) {
    const from = item.id.trim();
    const to = (next.get(item.row) ?? "").trim();
    if (!from || !to || from.toLowerCase() === to.toLowerCase()) continue;
    const key = from.toLowerCase();
    if (seen.has(key)) continue;
    const documents = [
      ...pathsForId(usage, from).map((path) => {
        const diagram = usage.diagrams.find((use) => use.path === path);
        const elements = diagram?.elements.filter((element) => element.ids.some((id) => id.trim().toLowerCase() === key)).length ?? 0;
        return usedDiagram(path, diagram?.title ?? "", elements);
      }),
      ...(usage.documents ?? []).filter((use) => use.id.trim().toLowerCase() === key).map(usedDocument),
    ];
    if (documents.length === 0) continue;
    seen.add(key);
    out.push({ retag: { from, to }, from, to, documents });
  }
  return out;
}

/** The message after a retag: what changed and what was skipped. */
export function retagSummary(result: { updated: string[]; skippedLocked: string[]; skippedChanged: string[]; skippedInvalid?: string[] }): string {
  const parts = [
    result.updated.length > 0
      ? `Updated ${result.updated.length === 1 ? "1 document" : `${result.updated.length} documents`}: ${result.updated.join(", ")}.`
      : "No other document needed a change.",
  ];
  if (result.skippedLocked.length > 0) parts.push(`Skipped because someone is editing: ${result.skippedLocked.join(", ")}.`);
  if (result.skippedChanged.length > 0) parts.push(`Skipped because they changed while this ran: ${result.skippedChanged.join(", ")}.`);
  if (result.skippedInvalid?.length) parts.push(`Skipped because they have a problem to fix first: ${result.skippedInvalid.join(", ")}.`);
  return parts.join(" ");
}

/** Words for each kind, for the panel and the dialog. */
export const LINKED_ID_WORDS: Record<LinkedIdKind, { id: string; ids: string; document: string; tag: string }> = {
  cable: { id: "Cable ID", ids: "Cable IDs", document: "cable map", tag: "cable:" },
  circuit: { id: "Circuit ID", ids: "Circuit IDs", document: "circuit inventory", tag: "circuit:" },
};
