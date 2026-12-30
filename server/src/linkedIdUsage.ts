/**
 * Where a cable map's Cable IDs and a circuit inventory's circuit IDs are used.
 *
 * A diagram links a cable map with `nerdgram.cableMaps` and a circuit
 * inventory with `nerdgram.circuitInventories`. Its elements carry
 * `cable:<Cable ID>` and `circuit:<Circuit ID>` layer tags. These functions
 * read and rewrite that text. They touch no disk.
 */
import type { IdDocumentUse } from "./idDocuments.js";
import type { RunbookTargetUse } from "./runbooks/targets.js";
import { cableIndex } from "./cableMap/diagramLabels.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { circuitIndex } from "./circuits/diagramLabels.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { cableTag, cableTagId, circuitTag, circuitTagId, mapLayerTags, parseElementTags } from "./diagramLayers.js";
import { normalizeWorkspacePath } from "./diagramLinks.js";
import { parseDiagram } from "./frontMatter.js";
import { linkedDocuments, type DiagramSource, type LinkedDocumentKey } from "./linkedDocuments.js";
import type { RunCircuitUse, StrandCircuitUse } from "./strandCircuits.js";

/** `cable` for cable maps, `circuit` for circuit inventories. */
export type LinkedIdKind = "cable" | "circuit";

export type LinkedIdElementUse = {
  kind: "node" | "link";
  /** A node id, or `source>target#n` for a link. */
  ref: string;
  /** IDs from this document that the element carries, as the document writes them. */
  ids: string[];
};

export type LinkedIdDiagramUse = {
  path: string;
  title: string;
  /** Elements that carry an ID from this document. */
  elements: LinkedIdElementUse[];
  ids: string[];
};

export type LinkedIdUsage = {
  path: string;
  /** Every diagram that links this document, tagged or not, by path. */
  diagrams: LinkedIdDiagramUse[];
  /** Each ID, as the document writes it, to the diagrams that use it. */
  ids: Record<string, string[]>;
  /** For a circuit inventory: the fiber strands in the library's cable maps that carry one of its circuit IDs. */
  strands?: StrandCircuitUse[];
  /** For a circuit inventory: the cable runs in the library's cable maps that carry one of its circuit IDs, directly or through a strand. */
  runs?: RunCircuitUse[];
  /** For a circuit inventory: the cable maps a changed circuit ID can be carried into, one entry for each ID. */
  documents?: IdDocumentUse[];
  /** Change runbooks with a step that targets this document. */
  runbooks?: RunbookTargetUse[];
};

/**
 * One ID a document changed. Tags match `from` with case ignored. `paths`
 * limits the change to those documents, and is the only way to reach a cable
 * map. Without it, the change covers every linked diagram and nothing else.
 */
export type LinkedIdRetag = { from: string; to: string; paths?: string[] };

/** What a retag wrote, and what it skipped. `skippedInvalid` is a document that has a problem to fix first. */
export type RetagResult = { updated: string[]; skippedLocked: string[]; skippedChanged: string[]; skippedInvalid?: string[] };

const LINK_KEY: Record<LinkedIdKind, LinkedDocumentKey> = { cable: "cableMaps", circuit: "circuitInventories" };

/** The front matter list that links a document of this kind. */
export function linkedIdKey(kind: LinkedIdKind): LinkedDocumentKey {
  return LINK_KEY[kind];
}

/** The ID in a tag of this kind, decoded, or null. */
export function linkedTagId(kind: LinkedIdKind, tag: string): string | null {
  return kind === "cable" ? cableTagId(tag) : circuitTagId(tag);
}

/** The tag for an ID of this kind. */
export function linkedIdTag(kind: LinkedIdKind, id: string): string {
  return kind === "cable" ? cableTag(id) : circuitTag(id);
}

/** Whether a diagram lists the document under the key for its kind. */
export function diagramLinksDocument(source: string, kind: LinkedIdKind, documentPath: string): boolean {
  const wanted = normalizeWorkspacePath(documentPath);
  return linkedDocuments(source, LINK_KEY[kind]).includes(wanted);
}

/** IDs a cable map defines: run Cable IDs and fiber trunk labels, keyed by lower-case ID. */
export function cableMapIds(map: CableMapDocument): Map<string, string> {
  return new Map([...cableIndex([map])].map(([key, info]) => [key, info.id]));
}

/** Circuit IDs an inventory defines, keyed by lower-case ID. */
export function circuitInventoryIds(inventory: CircuitInventoryDocument): Map<string, string> {
  return new Map([...circuitIndex([inventory])].map(([key, circuit]) => [key, circuit.circuitId.trim()]));
}

/**
 * Where a document's IDs appear in the diagrams that link it. `ids` maps a
 * lower-case ID to the spelling the document uses. A tag for an ID the
 * document does not define is left out: the linked-data checks report it.
 */
export function linkedIdUsage(
  kind: LinkedIdKind,
  documentPath: string,
  ids: ReadonlyMap<string, string>,
  sources: readonly DiagramSource[],
): LinkedIdUsage {
  const diagrams: LinkedIdDiagramUse[] = [];
  const use = new Map<string, string[]>();
  for (const file of sources) {
    if (!diagramLinksDocument(file.content, kind, documentPath)) continue;
    const tags = parseElementTags(file.content);
    const elements: LinkedIdElementUse[] = [];
    const diagramIds = new Set<string>();
    const visit = (elementKind: "node" | "link", ref: string, list: readonly string[]) => {
      const found = new Set<string>();
      for (const tag of list) {
        const id = linkedTagId(kind, tag);
        const known = id == null ? undefined : ids.get(id.toLowerCase());
        if (known) found.add(known);
      }
      if (found.size === 0) return;
      for (const id of found) diagramIds.add(id);
      elements.push({ kind: elementKind, ref, ids: [...found] });
    };
    for (const [ref, list] of tags.nodes) visit("node", ref, list);
    for (const [ref, list] of tags.links) visit("link", ref, list);
    const path = normalizeWorkspacePath(file.path);
    for (const id of diagramIds) {
      const list = use.get(id) ?? [];
      if (!list.includes(path)) list.push(path);
      use.set(id, list);
    }
    const parsed = parseDiagram(file.content);
    diagrams.push({
      path,
      title: parsed.title?.trim() || path.split("/").pop()?.replace(/\.mmd$/i, "") || path,
      elements,
      ids: [...diagramIds].sort(compareIds),
    });
  }
  diagrams.sort((a, b) => a.path.localeCompare(b.path));
  return {
    path: normalizeWorkspacePath(documentPath),
    diagrams,
    ids: Object.fromEntries([...use].sort((a, b) => compareIds(a[0], b[0])).map(([id, paths]) => [id, paths.sort()])),
  };
}

function compareIds(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Rewrite `cable:` or `circuit:` tags after a document changes an ID. The
 * old ID matches with case ignored. Tags of the other kind are left alone.
 */
export function retagLinkedIds(
  kind: LinkedIdKind,
  source: string,
  changes: readonly LinkedIdRetag[],
): { source: string; changed: number } {
  const moves = new Map<string, string>();
  for (const change of changes) {
    const from = change.from.trim().toLowerCase();
    const to = change.to.trim();
    if (from && to) moves.set(from, to);
  }
  if (moves.size === 0) return { source, changed: 0 };
  return mapLayerTags(source, (tag) => {
    const id = linkedTagId(kind, tag);
    const next = id == null ? undefined : moves.get(id.toLowerCase());
    return next ? linkedIdTag(kind, next) : tag;
  });
}
