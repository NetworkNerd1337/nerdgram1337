import fs from "node:fs/promises";
import path from "node:path";
import { addFavorites } from "../favorites.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { readRevision, snapshotPrevious } from "../history.js";
import { atomicWriteText, hashContent, httpFail } from "../storage.js";
import { assertWriteAllowed } from "../locks.js";
import { moveToTrash } from "../trash.js";
import { runbookPreviewSvg } from "./preview.js";
import {
  RUNBOOK_EXT,
  runbookStem,
  emptyRunbook,
  isRunbookPath,
  normalizeRunbook,
  type RunbookDocument,
} from "./model.js";
import { noteSync } from "../sync/note.js";

export type RunbookSummary = {
  path: string;
  name: string;
  mtimeMs: number;
  steps: number;
  changeNumber: string;
  changeType: string;
  state: string;
  plannedStart: string;
  /** Step tasks, targets, and owners, for dashboard search. */
  tasks: string[];
  targets: string[];
  preview: string;
  tags: string[];
};

const MAX_BYTES = 8_000_000;
const SEARCH_CAP = 200;

export async function listRunbooks(): Promise<RunbookSummary[]> {
  const root = ensureDataRoot();
  const found: RunbookSummary[] = [];
  await walk(root, "", found);
  found.sort((a, b) => a.path.localeCompare(b.path));
  return found;
}

function uniqueValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
    if (out.length >= SEARCH_CAP) break;
  }
  return out;
}

async function walk(dir: string, prefix: string, out: RunbookSummary[]): Promise<void> {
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
    if (!entry.isFile() || !isRunbookPath(entry.name)) continue;
    const fileTitle = runbookStem(entry.name);
    try {
      const stat = await fs.stat(abs);
      const raw = await fs.readFile(abs, "utf8");
      const document = normalizeRunbook(JSON.parse(raw) as unknown);
      out.push({
        path: rel,
        name: document?.name || entry.name,
        mtimeMs: stat.mtimeMs,
        steps: document?.steps.length ?? 0,
        changeNumber: document?.fields.changeNumber.trim() ?? "",
        changeType: document?.fields.changeType.trim() ?? "",
        state: document?.fields.state.trim() ?? "",
        plannedStart: document?.fields.plannedStart.trim() ?? "",
        tasks: uniqueValues((document?.steps ?? []).map((step) => step.task)),
        targets: uniqueValues((document?.steps ?? []).flatMap((step) => [step.target, step.owner])),
        preview: runbookPreviewSvg(document ? { ...document, name: fileTitle } : emptyRunbook(fileTitle)),
        tags: document?.tags ?? [],
      });
    } catch {
      out.push({
        path: rel,
        name: entry.name,
        mtimeMs: (await fs.stat(abs).catch(() => null))?.mtimeMs ?? 0,
        steps: 0,
        changeNumber: "",
        changeType: "",
        state: "",
        plannedStart: "",
        tasks: [],
        targets: [],
        preview: runbookPreviewSvg(emptyRunbook(fileTitle)),
        tags: [],
      });
    }
  }
}

export async function readRunbook(relativePath: string): Promise<{
  path: string;
  hash: string;
  document: RunbookDocument;
}> {
  const normalized = requireRunbook(relativePath);
  const abs = resolveSafePath(normalized);
  let raw: string;
  try {
    raw = await fs.readFile(abs, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Change runbook not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw httpFail(400, "That change runbook file is not valid JSON.", "invalid");
  }
  const document = normalizeRunbook(parsed);
  if (!document) throw httpFail(400, "That file is not a change runbook.", "invalid");
  return { path: toRelativePath(abs), hash: hashContent(raw), document };
}

/**
 * Write a runbook. A new file needs no hash. Replacing a file needs the hash
 * the editor last read, or force, which moves the previous file to the trash.
 */
export async function writeRunbook(
  relativePath: string,
  value: unknown,
  options: { expectedHash?: string; force?: boolean; lockToken?: string | null } = {},
): Promise<{ path: string; hash: string; mtimeMs: number }> {
  const document = normalizeRunbook(value);
  if (!document) throw httpFail(400, "That change runbook is not valid.", "invalid");
  const normalized = requireRunbook(relativePath);
  await assertWriteAllowed(normalized, options.lockToken);
  const text = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(text) > MAX_BYTES) throw httpFail(413, "That change runbook is larger than 8 MB.", "too_large");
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
      throw httpFail(409, "This change runbook changed on disk.", "conflict", { currentHash: current });
    }
    if (!options.force && !options.expectedHash) {
      throw httpFail(409, "A change runbook already exists at that path. Choose a different name.", "exists", {
        path: toRelativePath(abs),
        suggestedPath: await nextFreeRunbookPath(normalized),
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

export async function restoreRunbookRevision(relativePath: string, id: string, lockToken?: string | null) {
  const revision = await readRevision(relativePath, id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(revision.content);
  } catch {
    throw httpFail(400, "That revision is not a change runbook.", "invalid");
  }
  const document = normalizeRunbook(parsed);
  if (!document) throw httpFail(400, "That revision is not a change runbook.", "invalid");
  const current = await readRunbook(relativePath);
  const written = await writeRunbook(relativePath, document, { expectedHash: current.hash, lockToken });
  const content = `${JSON.stringify(document)}\n`;
  return { ...written, content, size: Buffer.byteLength(content) };
}

export async function trashRunbook(relativePath: string, lockToken?: string | null) {
  const normalized = requireRunbook(relativePath);
  return moveToTrash(normalized, { lockToken });
}

function requireRunbook(relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  if (normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "Change runbooks are not .mmd files.", "invalid");
  if (/\.cablemap\.json$/i.test(normalized)) throw httpFail(400, "Change runbooks are not cable maps.", "invalid");
  if (/\.circuits\.json$/i.test(normalized)) throw httpFail(400, "Change runbooks are not circuit inventories.", "invalid");
  if (/\.racks\.json$/i.test(normalized)) throw httpFail(400, "Change runbooks are not rack elevations.", "invalid");
  if (/\.ipplan\.json$/i.test(normalized)) throw httpFail(400, "Change runbooks are not IP and VLAN plans.", "invalid");
  const withExt = isRunbookPath(normalized) ? normalized : `${normalized}${RUNBOOK_EXT}`;
  if (!isRunbookPath(withExt)) throw httpFail(400, "Change runbooks use the .runbook.json extension.", "invalid");
  return withExt;
}

export async function nextFreeRunbookPath(desired: string): Promise<string> {
  const base = requireRunbook(desired);
  if (!(await exists(base))) return base;
  const stem = base.replace(/\.runbook\.json$/i, "");
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${stem} ${suffix}${RUNBOOK_EXT}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw httpFail(409, "Could not find a free change runbook name.", "collision");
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
