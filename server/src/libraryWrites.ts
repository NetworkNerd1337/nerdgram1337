/**
 * Writes for a change that reaches many documents, such as a renamed device or
 * a changed ID. Each write keeps a revision. A document that someone is
 * editing, or that changed since it was read, is skipped and named.
 */
import { writeCableMap } from "./cableMap/store.js";
import { writeCircuitInventory } from "./circuits/store.js";
import { writeFile } from "./fsStore.js";
import { writeIpPlan } from "./ipplans/store.js";
import { isPathLocked } from "./locks.js";
import { writeRackElevation } from "./racks/store.js";
import { writeRunbook } from "./runbooks/store.js";
import { httpFail } from "./storage.js";
import type { FindSource } from "./valueFind.js";

/** Most paths one change can name. */
const MAX_PATHS = 5000;

/** Library paths a change is limited to, from a request body. Undefined when the request names none. */
export function readChangePaths(value: unknown): string[] | undefined {
  if (value == null) return undefined;
  if (!Array.isArray(value) || value.length > MAX_PATHS || value.some((path) => typeof path !== "string")) {
    throw httpFail(400, "paths must be a list of library paths.", "invalid");
  }
  return value as string[];
}

export type LibraryWriteResult = { updated: string[]; skippedLocked: string[]; skippedChanged: string[]; skippedInvalid: string[] };

export function emptyWriteResult(): LibraryWriteResult {
  return { updated: [], skippedLocked: [], skippedChanged: [], skippedInvalid: [] };
}

async function writeSource(source: FindSource, expectedHash: string): Promise<void> {
  const options = { expectedHash };
  switch (source.kind) {
    case "diagram":
      await writeFile(source.path, source.source, options);
      return;
    case "cablemap":
      await writeCableMap(source.path, source.document, options);
      return;
    case "circuits":
      await writeCircuitInventory(source.path, source.document, options);
      return;
    case "runbook":
      await writeRunbook(source.path, source.document, options);
      return;
    case "racks":
      await writeRackElevation(source.path, source.document, options);
      return;
    case "ipplan":
      await writeIpPlan(source.path, source.document, options);
  }
}

export type WriteOutcome = { status: "updated" | "locked" | "changed" } | { status: "invalid"; message: string };

/** Write one document over the text it was read from. A document that cannot be written says why; anything else is thrown. */
export async function tryWrite(next: FindSource, readHash: string): Promise<WriteOutcome> {
  if (await isPathLocked(next.path, false)) return { status: "locked" };
  try {
    await writeSource(next, readHash);
    return { status: "updated" };
  } catch (err) {
    const { code, status } = err as { code?: string; status?: number };
    if (code === "conflict" || code === "missing" || code === "locked" || code === "exists" || code === "not_found") return { status: "changed" };
    if (status === 400 || status === 413) return { status: "invalid", message: err instanceof Error ? err.message : "" };
    throw err;
  }
}

/** Write one changed document, and note the outcome in `result`. */
export async function writeChanged(next: FindSource, readHash: string, result: LibraryWriteResult): Promise<void> {
  const { status } = await tryWrite(next, readHash);
  const list = { updated: result.updated, locked: result.skippedLocked, changed: result.skippedChanged, invalid: result.skippedInvalid }[status];
  list.push(next.path);
}
