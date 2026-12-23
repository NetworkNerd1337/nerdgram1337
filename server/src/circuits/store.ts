import fs from "node:fs/promises";
import path from "node:path";
import { addFavorites } from "../favorites.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { readRevision, snapshotPrevious } from "../history.js";
import { atomicWriteText, hashContent, httpFail } from "../storage.js";
import { assertWriteAllowed } from "../locks.js";
import { moveToTrash } from "../trash.js";
import { circuitPreviewSvg } from "./preview.js";
import {
  CIRCUITS_EXT,
  circuitInventoryStem,
  emptyCircuitInventory,
  isCircuitInventoryPath,
  normalizeCircuitInventory,
  type CircuitInventoryDocument,
} from "./model.js";
import { noteSync } from "../sync/note.js";

export type CircuitInventorySummary = {
  path: string;
  name: string;
  mtimeMs: number;
  circuits: number;
  /** Circuit IDs and carriers, for dashboard search. */
  circuitIds: string[];
  carriers: string[];
  preview: string;
  tags: string[];
};

const MAX_BYTES = 8_000_000;
const SEARCH_CAP = 200;

export async function listCircuitInventories(): Promise<CircuitInventorySummary[]> {
  const root = ensureDataRoot();
  const found: CircuitInventorySummary[] = [];
  await walk(root, "", found);
  found.sort((a, b) => a.path.localeCompare(b.path));
  return found;
}

function uniqueValues(values: readonly string[], cap = SEARCH_CAP): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
    if (out.length >= cap) break;
  }
  return out;
}

async function walk(dir: string, prefix: string, out: CircuitInventorySummary[]): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(abs, rel, out);
      continue;
    }
    if (!entry.isFile() || !isCircuitInventoryPath(entry.name)) continue;
    const fileTitle = circuitInventoryStem(entry.name);
    try {
      const stat = await fs.stat(abs);
      const raw = await fs.readFile(abs, "utf8");
      const document = normalizeCircuitInventory(JSON.parse(raw) as unknown);
      out.push({
        path: rel,
        name: document?.name || entry.name,
        mtimeMs: stat.mtimeMs,
        circuits: document?.circuits.length ?? 0,
        // Every ID, not a search sample: cable maps check their circuits against this list.
        circuitIds: uniqueValues((document?.circuits ?? []).map((circuit) => circuit.circuitId), Infinity),
        carriers: uniqueValues((document?.circuits ?? []).map((circuit) => circuit.carrier)),
        preview: circuitPreviewSvg(document ? { ...document, name: fileTitle } : emptyCircuitInventory(fileTitle)),
        tags: document?.tags ?? [],
      });
    } catch {
      out.push({
        path: rel,
        name: entry.name,
        mtimeMs: (await fs.stat(abs).catch(() => null))?.mtimeMs ?? 0,
        circuits: 0,
        circuitIds: [],
        carriers: [],
        preview: circuitPreviewSvg(emptyCircuitInventory(fileTitle)),
        tags: [],
      });
    }
  }
}

export async function readCircuitInventory(relativePath: string): Promise<{
  path: string;
  hash: string;
  document: CircuitInventoryDocument;
}> {
  const normalized = requireCircuitInventory(relativePath);
  const abs = resolveSafePath(normalized);
  let raw: string;
  try {
    raw = await fs.readFile(abs, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Circuit inventory not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw httpFail(400, "That circuit inventory file is not valid JSON.", "invalid");
  }
  const document = normalizeCircuitInventory(parsed);
  if (!document) throw httpFail(400, "That file is not a circuit inventory.", "invalid");
  return { path: toRelativePath(abs), hash: hashContent(raw), document };
}

/**
 * Write an inventory. A new file needs no hash. Replacing a file needs the hash
 * the editor last read, or force, which moves the previous file to the trash.
 */
export async function writeCircuitInventory(
  relativePath: string,
  value: unknown,
  options: { expectedHash?: string; force?: boolean; lockToken?: string | null } = {},
): Promise<{ path: string; hash: string; mtimeMs: number }> {
  const document = normalizeCircuitInventory(value);
  if (!document) throw httpFail(400, "That circuit inventory is not valid.", "invalid");
  const normalized = requireCircuitInventory(relativePath);
  await assertWriteAllowed(normalized, options.lockToken);
  const text = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(text) > MAX_BYTES) throw httpFail(413, "That circuit inventory is larger than 8 MB.", "too_large");
  const abs = resolveSafePath(normalized);
  let existing = "";
  let exists = false;
  try {
    existing = await fs.readFile(abs, "utf8");
    exists = true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw err;
  }
  if (exists) {
    const current = hashContent(existing);
    const statBefore = await fs.stat(abs);
    if (current === hashContent(text)) return { path: toRelativePath(abs), hash: current, mtimeMs: statBefore.mtimeMs };
    const replacing = options.force || (options.expectedHash != null && options.expectedHash === current);
    if (replacing) {
      await snapshotPrevious(normalized, {
        content: existing,
        mtimeMs: statBefore.mtimeMs,
        size: Buffer.byteLength(existing),
        hash: current,
      });
    }
    if (!options.force && options.expectedHash && options.expectedHash !== current) {
      throw httpFail(409, "This circuit inventory changed on disk.", "conflict", { currentHash: current });
    }
    if (!options.force && !options.expectedHash) {
      throw httpFail(409, "A circuit inventory already exists at that path. Choose a different name.", "exists", {
        path: toRelativePath(abs),
        suggestedPath: await nextFreeCircuitPath(normalized),
      });
    }
    if (options.force) {
      const trashed = await moveToTrash(normalized, { lockToken: options.lockToken, keepLock: true });
      if (trashed.favorites.length > 0) await addFavorites(trashed.favorites);
    }
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await atomicWriteText(abs, text);
  const stat = await fs.stat(abs);
  noteSync({ kind: "content", summary: `Update ${toRelativePath(abs)}` });
  return { path: toRelativePath(abs), hash: hashContent(text), mtimeMs: stat.mtimeMs };
}

export async function restoreCircuitRevision(relativePath: string, id: string, lockToken?: string | null) {
  const revision = await readRevision(relativePath, id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(revision.content);
  } catch {
    throw httpFail(400, "That revision is not a circuit inventory.", "invalid");
  }
  const document = normalizeCircuitInventory(parsed);
  if (!document) throw httpFail(400, "That revision is not a circuit inventory.", "invalid");
  const current = await readCircuitInventory(relativePath);
  const written = await writeCircuitInventory(relativePath, document, { expectedHash: current.hash, lockToken });
  const content = `${JSON.stringify(document)}\n`;
  return { ...written, content, size: Buffer.byteLength(content) };
}

export async function trashCircuitInventory(relativePath: string, lockToken?: string | null) {
  const normalized = requireCircuitInventory(relativePath);
  return moveToTrash(normalized, { lockToken });
}

function requireCircuitInventory(relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  if (normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "Circuit inventories are not .mmd files.", "invalid");
  if (/\.cablemap\.json$/i.test(normalized)) throw httpFail(400, "Circuit inventories are not cable maps.", "invalid");
  if (/\.racks\.json$/i.test(normalized)) throw httpFail(400, "Circuit inventories are not rack elevations.", "invalid");
  if (/\.ipplan\.json$/i.test(normalized)) throw httpFail(400, "Circuit inventories are not IP and VLAN plans.", "invalid");
  const withExt = isCircuitInventoryPath(normalized) ? normalized : `${normalized}${CIRCUITS_EXT}`;
  if (!isCircuitInventoryPath(withExt)) throw httpFail(400, "Circuit inventories use the .circuits.json extension.", "invalid");
  return withExt;
}

export async function nextFreeCircuitPath(desired: string): Promise<string> {
  const base = requireCircuitInventory(desired);
  if (!(await exists(base))) return base;
  const stem = base.replace(/\.circuits\.json$/i, "");
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${stem} ${suffix}${CIRCUITS_EXT}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw httpFail(409, "Could not find a free circuit inventory name.", "collision");
}

async function exists(relativePath: string): Promise<boolean> {
  try {
    await fs.lstat(resolveSafePath(relativePath));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}
