/**
 * Reads the IP plans, cable maps, circuit inventories, and rack elevations a diagram links,
 * for the linked-data checks. Each file is read through the tool store, so a
 * path goes through `resolveSafePath` and the document is the same one the
 * editor gets. A file is kept in memory until its size or modification time
 * changes, so the library check does not re-read a plan for every diagram
 * that links it.
 */
import fs from "node:fs/promises";
import type { LinkedDocLoader, LinkedDocState } from "./linkedDataLint.js";
import type { LinkedDocumentKey } from "./linkedDocuments.js";
import { resolveSafePath } from "./paths.js";
import { readToolDocument, type ToolKind } from "./toolDocuments.js";

const KIND_OF: Record<LinkedDocumentKey, ToolKind> = {
  ipPlans: "ipplans",
  cableMaps: "cablemaps",
  circuitInventories: "circuits",
  rackElevations: "racks",
};

type Cached = { stamp: string; state: LinkedDocState<unknown> };

const cache = new Map<string, Cached>();

export function clearLinkedDocCache(): void {
  cache.clear();
}

/**
 * A short text that changes when the file changes: its size and modification
 * time, `missing` when it is not there, or `error` when it cannot be read.
 */
export async function linkedDocStamp(filePath: string): Promise<string> {
  try {
    const stat = await fs.stat(resolveSafePath(filePath));
    if (!stat.isFile()) return "missing";
    return `${stat.size}:${stat.mtimeMs}`;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    const status = (err as { status?: number }).status;
    if (code === "ENOENT" || code === "ENOTDIR" || status === 400 || status === 404) return "missing";
    return "error";
  }
}

/** Read a linked document, or reuse the copy read while the file had the same size and time. */
export const readLinkedDoc: LinkedDocLoader = async (key, filePath) => {
  const id = `${key}\n${filePath}`;
  const stamp = await linkedDocStamp(filePath);
  if (stamp === "missing") {
    cache.delete(id);
    return { path: filePath, status: "missing" };
  }
  const cached = cache.get(id);
  if (cached && stamp !== "error" && cached.stamp === stamp) return cached.state;
  let state: LinkedDocState<unknown>;
  try {
    const read = await readToolDocument(filePath, KIND_OF[key]);
    state = { path: filePath, status: "ready", document: read.document };
  } catch (err) {
    const status = (err as { status?: number }).status;
    // Not in the library, or not that kind of document: the panel calls both missing.
    state = status === 404 || status === 400 ? { path: filePath, status: "missing" } : { path: filePath, status: "loading" };
  }
  if (stamp !== "error" && state.status !== "loading") cache.set(id, { stamp, state });
  else cache.delete(id);
  return state;
};
