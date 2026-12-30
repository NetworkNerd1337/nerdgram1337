/**
 * Where used and retag for cable maps and circuit inventories, on disk. The
 * usage scan changes nothing. A retag writes the diagrams that link the
 * document and carry a changed ID, and the cable maps a changed circuit ID is
 * asked to reach. It skips any that someone is editing or that changed while
 * it ran.
 */
import { readRunbooksTargeting } from "./runbooks/targetLinks.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { isCableMapPath } from "./cableMap/model.js";
import { listCableMaps, readCableMap } from "./cableMap/store.js";
import { readCircuitInventory } from "./circuits/store.js";
import { readDiagramSourcesWithHash } from "./fsStore.js";
import { circuitDocumentUses, rewriteMapCircuits, type IdDocumentUse } from "./idDocuments.js";
import { emptyWriteResult, readChangePaths, writeChanged, type LibraryWriteResult } from "./libraryWrites.js";
import {
  cableMapIds,
  circuitInventoryIds,
  diagramLinksDocument,
  linkedIdUsage,
  retagLinkedIds,
  type LinkedIdKind,
  type LinkedIdRetag,
  type LinkedIdUsage,
  type RetagResult,
} from "./linkedIdUsage.js";
import { warnUnreadable, type UnreadableDiagram } from "./readError.js";
import { httpFail } from "./storage.js";
import { circuitKey, runCircuitUses, strandCircuitUses } from "./strandCircuits.js";
import { readLibrarySources } from "./valueFindStore.js";

const MAX_CHANGES = 500;
const MAX_ID_LENGTH = 200;

async function readDocumentIds(kind: LinkedIdKind, documentPath: string): Promise<{ path: string; ids: Map<string, string> }> {
  if (kind === "cable") {
    const map = await readCableMap(documentPath);
    return { path: map.path, ids: cableMapIds(map.document) };
  }
  const inventory = await readCircuitInventory(documentPath);
  return { path: inventory.path, ids: circuitInventoryIds(inventory.document) };
}

/** Diagrams that link the document, with the elements that carry its IDs. */
export async function readLinkedIdUsage(kind: LinkedIdKind, documentPath: string): Promise<LinkedIdUsage> {
  const { path, ids } = await readDocumentIds(kind, documentPath);
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  const usage = linkedIdUsage(kind, path, ids, sources);
  if (kind === "circuit") {
    const maps = await readCableMapsWithCircuits();
    usage.strands = strandCircuitUses(maps, ids);
    usage.runs = runCircuitUses(maps, ids);
    usage.documents = await readCircuitDocuments(path, maps);
  }
  usage.runbooks = await readRunbooksTargeting(path);
  return usage;
}

/** The cable maps that carry this inventory's circuits, with the other inventories that list the same IDs. */
async function readCircuitDocuments(path: string, maps: readonly { path: string; document: CableMapDocument }[]): Promise<IdDocumentUse[]> {
  if (maps.length === 0) return [];
  let own: string[] = [];
  const others: { name: string; circuitIds: string[] }[] = [];
  for (const source of await readLibrarySources(["circuits"])) {
    if (source.kind !== "circuits") continue;
    const circuitIds = source.document.circuits.map((circuit) => circuit.circuitId);
    if (source.path === path) own = circuitIds;
    else others.push({ name: source.name.trim() || source.path, circuitIds });
  }
  return circuitDocumentUses(own, others, maps.map((map) => ({ ...map, name: map.document.name.trim() || map.path })));
}

/** Every cable map with strand records or a run circuit. A map that cannot be read is skipped. */
async function readCableMapsWithCircuits(): Promise<{ path: string; document: CableMapDocument }[]> {
  const maps: { path: string; document: CableMapDocument }[] = [];
  for (const summary of await listCableMaps()) {
    try {
      const map = await readCableMap(summary.path);
      const { strands = [], runs } = map.document;
      if (strands.length > 0 || runs.some((run) => run.circuit?.trim())) maps.push({ path: map.path, document: map.document });
    } catch {
      // An unreadable cable map is reported where it is listed. It carries no circuits here.
    }
  }
  return maps;
}

/**
 * Validate ID changes from a request body. A change whose new ID is the same
 * text is dropped. Two changes from the same ID, case ignored, are refused.
 */
export function parseLinkedIdChanges(value: unknown, label: "Cable ID" | "circuit ID"): LinkedIdRetag[] {
  if (!Array.isArray(value) || value.length === 0) throw httpFail(400, "changes is required", "invalid");
  if (value.length > MAX_CHANGES) throw httpFail(400, `At most ${MAX_CHANGES} changes at a time.`, "invalid");
  const changes: LinkedIdRetag[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const from = typeof record.from === "string" ? record.from.trim() : "";
    const to = typeof record.to === "string" ? record.to.trim() : "";
    if (!from || !to) throw httpFail(400, `Each change needs the old and the new ${label}.`, "invalid");
    if (from.length > MAX_ID_LENGTH || to.length > MAX_ID_LENGTH) {
      throw httpFail(400, `A ${label} is at most ${MAX_ID_LENGTH} characters.`, "invalid");
    }
    const key = from.toLowerCase();
    if (seen.has(key)) throw httpFail(400, `${from} is changed more than once.`, "invalid");
    seen.add(key);
    const paths = readChangePaths(record.paths);
    if (from !== to) changes.push({ from, to, ...(paths ? { paths } : {}) });
  }
  return changes;
}

/** The changes that reach a document at `path`. A change with no `paths` reaches diagrams only. */
export function changesFor<T extends { paths?: string[] }>(changes: readonly T[], path: string, diagram: boolean): T[] {
  return changes.filter((change) => (change.paths ? change.paths.includes(path) : diagram));
}

/**
 * Rewrite `cable:` or `circuit:` tags in every diagram that links the
 * document, or in the ones a change names in `paths`. A changed circuit ID is
 * also rewritten on the runs and strands of a cable map that `paths` names.
 * Each write keeps a revision. A document someone is editing is skipped and
 * listed, and so is one that changed while this ran.
 */
export async function retagLinkedIdDiagrams(
  kind: LinkedIdKind,
  documentPath: string,
  changes: readonly LinkedIdRetag[],
): Promise<RetagResult> {
  const { path } = await readDocumentIds(kind, documentPath);
  const result = emptyWriteResult();
  if (changes.length === 0) return retagResult(result, changes);
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  for (const file of sources) {
    if (!diagramLinksDocument(file.content, kind, path)) continue;
    const next = retagLinkedIds(kind, file.content, changesFor(changes, file.path, true));
    if (next.changed === 0 || next.source === file.content) continue;
    await writeChanged({ kind: "diagram", path: file.path, name: file.path, source: next.source }, file.hash, result);
  }
  if (kind === "circuit" && changes.some((change) => change.paths?.some(isCableMapPath))) {
    for (const source of await readLibrarySources(["cablemap"])) {
      if (source.kind !== "cablemap") continue;
      const moves = new Map(changesFor(changes, source.path, false).map((change) => [circuitKey(change.from), change.to]));
      const document = rewriteMapCircuits(source.document, moves);
      if (document) await writeChanged({ ...source, document }, source.hash, result);
    }
  }
  return retagResult(result, changes);
}

/** A call that names no `paths` keeps the three lists it has always had, unless a document could not be saved. */
export function retagResult(result: LibraryWriteResult, changes: readonly { paths?: string[] }[]): RetagResult {
  const { skippedInvalid, ...rest } = result;
  return skippedInvalid.length > 0 || changes.some((change) => change.paths) ? { ...rest, skippedInvalid } : rest;
}
