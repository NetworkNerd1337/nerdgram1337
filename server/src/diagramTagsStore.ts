/**
 * Read and write a saved diagram's element tags and linked documents, for
 * `/api/v1` and MCP. The text edits are the editor's own, from
 * `diagramTags.ts`. Each save goes through `fsStore.writeFile`, so the
 * conflict check, the editor lock, and the revision snapshot apply as they do
 * to any other diagram write.
 */
import { INSPECT_KINDS, inspectTags, type InspectDocuments, type InspectEntry, type PathDocument } from "./diagramInspect.js";
import {
  addElementTags,
  diagramTagElements,
  isTagRef,
  isTagToken,
  linkDocumentInSource,
  linkedDocumentLists,
  linkedKeyOfPath,
  linkedPath,
  MAX_TAG_LENGTH,
  refKey,
  removeElementTag,
  tagsForRef,
  unlinkDocumentInSource,
  type TagElement,
} from "./diagramTags.js";
import { parseDiagram } from "./frontMatter.js";
import * as store from "./fsStore.js";
import { readLinkedDoc } from "./linkedDocLoader.js";
import { LINKED_DOCUMENT_KEYS, type LinkedDocumentKey } from "./linkedDocuments.js";
import { httpFail } from "./storage.js";
import { readToolDocument } from "./toolDocuments.js";
import { toolKindOfPath } from "./toolKinds.js";

/** Most refs one tag edit may change. */
export const MAX_TAG_CHANGES = 500;

export type TagChange = { ref: string; add: string[]; remove: string[] };

type Linked = Record<LinkedDocumentKey, string[]>;

type SaveResult = {
  path: string;
  hash: string;
  mtimeMs: number;
  /** Set when the edit left the file as it was, so nothing was written. */
  unchanged?: true;
  /** The revision that keeps the previous text, when a save replaced it. */
  revisionId?: string;
};

export type DiagramTagsView = {
  path: string;
  hash: string;
  mtimeMs: number;
  layers: boolean;
  linked: Linked;
  elements: TagElement[];
};

export type DiagramInspectView = {
  path: string;
  hash: string;
  ref: string;
  kind: "node" | "link";
  label: string | null;
  found: boolean;
  tags: string[];
  /** What the linked documents say about each tagged value, in lens order: physical, switching, routing, wan. */
  entries: InspectEntry[];
  linked: Linked;
  /** Linked documents that are not in the library, or could not be read. Their values show as `known: false`. */
  unavailable: { path: string; source: LinkedDocumentKey }[];
};

function readExpectedHash(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" || !value) throw httpFail(400, "expectedHash must be a string", "invalid");
  return value;
}

function readDocumentPath(value: unknown): { key: LinkedDocumentKey; path: string } {
  if (typeof value !== "string" || !value.trim()) throw httpFail(400, "document is required", "invalid");
  const key = linkedKeyOfPath(value);
  if (!key) {
    const runbook = toolKindOfPath(value) === "runbooks";
    throw httpFail(
      400,
      runbook
        ? "A change runbook is not linked from a diagram. Name the diagram in a step's Target instead."
        : "document must end in .ipplan.json, .cablemap.json, .circuits.json, or .racks.json.",
      "invalid",
    );
  }
  return { key, path: linkedPath(value) };
}

/** Tag edits from a request body. Each names a `ref` and tags to `add`, `remove`, or both. */
export function parseTagChanges(value: unknown): TagChange[] {
  if (!Array.isArray(value) || value.length === 0) throw httpFail(400, "changes must be a non-empty array", "invalid");
  if (value.length > MAX_TAG_CHANGES) throw httpFail(400, `changes can hold at most ${MAX_TAG_CHANGES} entries`, "invalid");
  return value.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw httpFail(400, `changes[${index}] must be an object`, "invalid");
    const entry = item as Record<string, unknown>;
    if (typeof entry.ref !== "string" || !isTagRef(entry.ref)) {
      throw httpFail(400, `changes[${index}].ref must be a node id, or a link as from>to or from>to#n`, "invalid");
    }
    const add = readTagList(entry.add, `changes[${index}].add`);
    const remove = readTagList(entry.remove, `changes[${index}].remove`);
    if (add.length === 0 && remove.length === 0) throw httpFail(400, `changes[${index}] needs add or remove`, "invalid");
    return { ref: entry.ref, add, remove };
  });
}

function readTagList(value: unknown, field: string): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw httpFail(400, `${field} must be an array of tags`, "invalid");
  for (const tag of value) {
    if (typeof tag !== "string" || !isTagToken(tag)) {
      throw httpFail(400, `${field} holds a tag that is empty, has a space, or is longer than ${MAX_TAG_LENGTH} characters`, "invalid");
    }
  }
  return [...new Set(value as string[])];
}

async function readForEdit(diagramPath: unknown, expected: unknown) {
  if (typeof diagramPath !== "string" || !diagramPath.trim()) throw httpFail(400, "path is required", "invalid");
  const expectedHash = readExpectedHash(expected);
  const file = await store.readFile(diagramPath);
  if (expectedHash && expectedHash !== file.hash) {
    throw httpFail(409, "This diagram changed on disk since it was last loaded.", "conflict", {
      current: { path: file.path, mtimeMs: file.mtimeMs, size: file.size, hash: file.hash },
    });
  }
  return file;
}

/** Write `next` when it differs, with the hash just read, so an edit made between the read and the write is a conflict. */
async function save(file: { path: string; content: string; hash: string; mtimeMs: number }, next: string): Promise<SaveResult> {
  if (next === file.content) return { path: file.path, hash: file.hash, mtimeMs: file.mtimeMs, unchanged: true };
  const written = await store.writeFile(file.path, next, { expectedHash: file.hash });
  return {
    path: written.path,
    hash: written.hash,
    mtimeMs: written.mtimeMs,
    ...(written.unchanged ? { unchanged: true as const } : {}),
    ...(written.revisionId ? { revisionId: written.revisionId } : {}),
  };
}

/** Every node and link of a saved diagram with its tags, and the documents it links. */
export async function readDiagramTags(diagramPath: unknown): Promise<DiagramTagsView> {
  if (typeof diagramPath !== "string" || !diagramPath.trim()) throw httpFail(400, "path is required", "invalid");
  const file = await store.readFile(diagramPath);
  return {
    path: file.path,
    hash: file.hash,
    mtimeMs: file.mtimeMs,
    layers: parseDiagram(file.content).layers === true,
    linked: linkedDocumentLists(file.content),
    elements: diagramTagElements(file.content),
  };
}

/**
 * Add and remove tags on nodes and links, with the inspector's edits. In
 * each change, `remove` runs before `add`. A ref must be drawn by the diagram
 * or already carry a tag line.
 */
export async function updateDiagramTags(
  diagramPath: unknown,
  changes: readonly TagChange[],
  expected?: unknown,
): Promise<SaveResult & { added: number; removed: number; elements: { ref: string; tags: string[] }[] }> {
  const file = await readForEdit(diagramPath, expected);
  const known = new Set(diagramTagElements(file.content).map((element) => refKey(element.ref)));
  for (const change of changes) {
    if (!known.has(refKey(change.ref))) {
      throw httpFail(400, `This diagram has no node or link ${change.ref}. GET /api/v1/diagrams/tags lists them.`, "unknown_ref", {
        ref: change.ref,
      });
    }
  }
  let source = file.content;
  let added = 0;
  let removed = 0;
  for (const change of changes) {
    for (const tag of change.remove) {
      const result = removeElementTag(source, change.ref, tag);
      source = result.source;
      removed += result.removed;
    }
    const result = addElementTags(source, change.ref, change.add);
    source = result.source;
    added += result.added;
  }
  const saved = await save(file, source);
  const refs = [...new Map(changes.map((change) => [refKey(change.ref), change.ref])).values()];
  return { ...saved, added, removed, elements: refs.map((ref) => ({ ref, tags: tagsForRef(source, ref) })) };
}

/** Link an IP and VLAN plan, cable map, circuit inventory, or rack elevation, and turn layers on, as the editor's Link dialogs do. */
export async function linkDiagramDocument(
  diagramPath: unknown,
  documentPath: unknown,
  expected?: unknown,
): Promise<SaveResult & { document: string; source: LinkedDocumentKey; linked: Linked; layers: boolean }> {
  const target = readDocumentPath(documentPath);
  const file = await readForEdit(diagramPath, expected);
  try {
    await readToolDocument(target.path);
  } catch (err) {
    if ((err as { status?: number }).status === 404) {
      throw httpFail(404, `${target.path} is not in the library.`, "document_not_found", { document: target.path });
    }
    throw err;
  }
  const next = linkDocumentInSource(file.content, target.key, target.path);
  const linked = linkedDocumentLists(next);
  if (!linked[target.key].includes(target.path) || parseDiagram(next).layers !== true) {
    throw httpFail(400, "The diagram's front matter could not be changed. Fix it in the editor, then try again.", "front_matter");
  }
  const saved = await save(file, next);
  return { ...saved, document: target.path, source: target.key, linked, layers: true };
}

/** Unlink one document. Its tags stay on the diagram. The last document of a kind also turns that kind's labels off. */
export async function unlinkDiagramDocument(
  diagramPath: unknown,
  documentPath: unknown,
  expected?: unknown,
): Promise<SaveResult & { document: string; source: LinkedDocumentKey; linked: Linked }> {
  const target = readDocumentPath(documentPath);
  const file = await readForEdit(diagramPath, expected);
  const before = linkedDocumentLists(file.content);
  if (!before[target.key].includes(target.path)) {
    return { path: file.path, hash: file.hash, mtimeMs: file.mtimeMs, unchanged: true, document: target.path, source: target.key, linked: before };
  }
  const next = unlinkDocumentInSource(file.content, target.key, target.path);
  const linked = linkedDocumentLists(next);
  if (linked[target.key].includes(target.path)) {
    throw httpFail(400, "The diagram's front matter could not be changed. Fix it in the editor, then try again.", "front_matter");
  }
  const saved = await save(file, next);
  return { ...saved, document: target.path, source: target.key, linked };
}

/** What the editor's inspector shows for one node or link: its tags, and what each linked document says about them. */
export async function inspectDiagramElement(diagramPath: unknown, ref: unknown, today?: number): Promise<DiagramInspectView> {
  if (typeof diagramPath !== "string" || !diagramPath.trim()) throw httpFail(400, "path is required", "invalid");
  if (typeof ref !== "string" || !isTagRef(ref)) throw httpFail(400, "ref must be a node id, or a link as from>to or from>to#n", "invalid");
  const file = await store.readFile(diagramPath);
  const element = diagramTagElements(file.content).find((item) => refKey(item.ref) === refKey(ref));
  if (!element) {
    throw httpFail(404, `This diagram has no node or link ${ref}. GET /api/v1/diagrams/tags lists them.`, "unknown_ref", { ref });
  }
  const linked = linkedDocumentLists(file.content);
  const documents: InspectDocuments = { ...(today != null ? { today } : {}) };
  const unavailable: DiagramInspectView["unavailable"] = [];
  for (const key of LINKED_DOCUMENT_KEYS) {
    const ready: PathDocument<unknown>[] = [];
    for (const path of linked[key]) {
      const state = await readLinkedDoc(key, path);
      if (state.status === "ready") ready.push({ path, document: state.document });
      else unavailable.push({ path, source: key });
    }
    (documents as Record<LinkedDocumentKey, PathDocument<unknown>[]>)[key] = ready;
  }
  const entries = inspectTags(element.tags, documents);
  entries.sort((a, b) => INSPECT_KINDS.indexOf(a.kind) - INSPECT_KINDS.indexOf(b.kind));
  return {
    path: file.path,
    hash: file.hash,
    ref: element.ref,
    kind: element.kind,
    label: element.label,
    found: element.found,
    tags: element.tags,
    entries,
    linked,
    unavailable,
  };
}
