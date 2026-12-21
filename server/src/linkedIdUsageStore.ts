/**
 * Where used and retag for cable maps and circuit inventories, on disk. The
 * usage scan reads diagrams only. A retag writes only the diagrams that link
 * the document and carry a changed ID, and skips any that someone is editing
 * or that changed while it ran.
 */
import { readRunbooksTargeting } from "./runbooks/targetLinks.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { listCableMaps, readCableMap } from "./cableMap/store.js";
import { readCircuitInventory } from "./circuits/store.js";
import { readDiagramSourcesWithHash, writeFile } from "./fsStore.js";
import {
  cableMapIds,
  circuitInventoryIds,
  diagramLinksDocument,
  linkedIdUsage,
  retagLinkedIds,
  type LinkedIdKind,
  type LinkedIdRetag,
  type LinkedIdUsage,
} from "./linkedIdUsage.js";
import { isPathLocked } from "./locks.js";
import { warnUnreadable, type UnreadableDiagram } from "./readError.js";
import { httpFail } from "./storage.js";
import { runCircuitUses, strandCircuitUses } from "./strandCircuits.js";

const MAX_CHANGES = 500;
const MAX_ID_LENGTH = 200;

export type RetagResult = { updated: string[]; skippedLocked: string[]; skippedChanged: string[] };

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
  }
  usage.runbooks = await readRunbooksTargeting(path);
  return usage;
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
    if (from !== to) changes.push({ from, to });
  }
  return changes;
}

/**
 * Rewrite `cable:` or `circuit:` tags in every diagram that links the
 * document. Each write keeps a revision. A diagram someone is editing is
 * skipped and listed, and so is one that changed while this ran.
 */
export async function retagLinkedIdDiagrams(
  kind: LinkedIdKind,
  documentPath: string,
  changes: readonly LinkedIdRetag[],
): Promise<RetagResult> {
  const { path } = await readDocumentIds(kind, documentPath);
  const updated: string[] = [];
  const skippedLocked: string[] = [];
  const skippedChanged: string[] = [];
  if (changes.length === 0) return { updated, skippedLocked, skippedChanged };
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  for (const file of sources) {
    if (!diagramLinksDocument(file.content, kind, path)) continue;
    const next = retagLinkedIds(kind, file.content, changes);
    if (next.changed === 0 || next.source === file.content) continue;
    if (await isPathLocked(file.path, false)) {
      skippedLocked.push(file.path);
      continue;
    }
    try {
      const written = await writeFile(file.path, next.source, { expectedHash: file.hash });
      updated.push(written.path);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "conflict" || code === "missing" || code === "locked") {
        skippedChanged.push(file.path);
        continue;
      }
      throw err;
    }
  }
  return { updated, skippedLocked, skippedChanged };
}
