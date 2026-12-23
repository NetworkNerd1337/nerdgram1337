import fs from "node:fs/promises";
import path from "node:path";
import { addFavorites } from "../favorites.js";
import * as store from "../fsStore.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { readRevision, snapshotPrevious } from "../history.js";
import { hashContent, httpFail } from "../storage.js";
import { trimTrailingSlashes } from "../trim.js";
import { assertWriteAllowed } from "../locks.js";
import { moveToTrash } from "../trash.js";
import { cablePreviewSvg } from "./views.js";
import { cableMapFileName, emptyCableMap, isCableMapPath, normalizeDocument, type CableMapDocument } from "./model.js";
import { noteSync } from "../sync/note.js";

export type CableMapSummary = {
  path: string;
  name: string;
  mtimeMs: number;
  runs: number;
  labels: string[];
  /** Fiber cable and splice point labels, strand and run circuit IDs, and services, for library search. Omitted when empty. */
  fiber?: string[];
  preview: string;
  tags: string[];
};

function fiberLabels(document: CableMapDocument | null): string[] {
  if (!document) return [];
  const labels = [
    ...document.trunks.map((trunk) => trunk.label),
    ...(document.closures ?? []).map((closure) => closure.label),
    ...(document.strands ?? []).flatMap((strand) => [strand.circuit, strand.service]),
    ...document.runs.map((run) => run.circuit ?? ""),
  ]
    .map((label) => label.trim())
    .filter(Boolean);
  return [...new Set(labels)].slice(0, 80);
}

const MAX_BYTES = 8_000_000;

export async function listCableMaps(): Promise<CableMapSummary[]> {
  const root = ensureDataRoot();
  const found: CableMapSummary[] = [];
  await walk(root, "", found);
  found.sort((a, b) => a.path.localeCompare(b.path));
  return found;
}

/** The card heading is the file name. The preview uses that same name. */
function cablePreviewTitle(fileName: string): string {
  return fileName.replace(/\.cablemap\.json$/i, "") || "Cable map";
}

async function walk(dir: string, prefix: string, out: CableMapSummary[]): Promise<void> {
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
    if (!entry.isFile() || !isCableMapPath(entry.name)) continue;
    try {
      const stat = await fs.stat(abs);
      const raw = await fs.readFile(abs, "utf8");
      const document = normalizeDocument(JSON.parse(raw) as unknown);
      const name = document?.name || entry.name;
      const fileTitle = cablePreviewTitle(entry.name);
      out.push({
        path: rel,
        name,
        mtimeMs: stat.mtimeMs,
        runs: document?.runs.length ?? 0,
        labels: (document?.runs ?? []).map((run) => run.label).filter(Boolean).slice(0, 80),
        ...(fiberLabels(document).length > 0 ? { fiber: fiberLabels(document) } : {}),
        preview: cablePreviewSvg(document ? { ...document, name: fileTitle } : emptyCableMap(fileTitle)),
        tags: document?.tags ?? [],
      });
    } catch {
      const fileTitle = cablePreviewTitle(entry.name);
      out.push({
        path: rel,
        name: entry.name,
        mtimeMs: (await fs.stat(abs).catch(() => null))?.mtimeMs ?? 0,
        runs: 0,
        labels: [],
        preview: cablePreviewSvg(emptyCableMap(fileTitle)),
        tags: [],
      });
    }
  }
}

export async function readCableMap(relativePath: string): Promise<{
  path: string;
  hash: string;
  document: CableMapDocument;
}> {
  const normalized = requireCableMap(relativePath);
  const abs = resolveSafePath(normalized);
  let raw: string;
  try {
    raw = await fs.readFile(abs, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Cable map not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw httpFail(400, "That cable map file is not valid JSON.", "invalid");
  }
  const document = normalizeDocument(parsed);
  if (!document) throw httpFail(400, "That file is not a cable map.", "invalid");
  return { path: toRelativePath(abs), hash: hashContent(raw), document };
}

export async function writeCableMap(
  relativePath: string,
  value: unknown,
  options: { expectedHash?: string; force?: boolean; lockToken?: string | null } = {},
): Promise<{ path: string; hash: string; mtimeMs: number }> {
  const document = normalizeDocument(value);
  if (!document) throw httpFail(400, "That cable map is not valid.", "invalid");
  const normalized = requireCableMap(relativePath);
  await assertWriteAllowed(normalized, options.lockToken);
  const text = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(text) > MAX_BYTES) throw httpFail(413, "That cable map is larger than 8 MB.", "too_large");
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
      throw httpFail(409, "This cable map changed on disk.", "conflict", { currentHash: current });
    }
    if (!options.force && !options.expectedHash) {
      throw httpFail(409, "A cable map already exists at that path. Choose a different name.", "exists", {
        path: toRelativePath(abs),
        suggestedPath: await nextFreeCablePath(normalized),
      });
    }
    if (options.force) {
      const trashed = await moveToTrash(normalized, { lockToken: options.lockToken, keepLock: true });
      if (trashed.favorites.length > 0) await addFavorites(trashed.favorites);
      exists = false;
    }
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const temp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(temp, text, "utf8");
  await fs.rename(temp, abs);
  const stat = await fs.stat(abs);
  noteSync({ kind: "content", summary: `Update ${toRelativePath(abs)}` });
  return { path: toRelativePath(abs), hash: hashContent(text), mtimeMs: stat.mtimeMs };
}

export async function restoreCableRevision(relativePath: string, id: string, lockToken?: string | null) {
  const revision = await readRevision(relativePath, id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(revision.content);
  } catch {
    throw httpFail(400, "That revision is not a cable map.", "invalid");
  }
  const document = normalizeDocument(parsed);
  if (!document) throw httpFail(400, "That revision is not a cable map.", "invalid");
  const current = await readCableMap(relativePath);
  const written = await writeCableMap(relativePath, document, { expectedHash: current.hash, lockToken });
  const content = `${JSON.stringify(document)}\n`;
  return { ...written, content, size: Buffer.byteLength(content) };
}

export async function trashCableMap(relativePath: string, lockToken?: string | null) {
  const normalized = requireCableMap(relativePath);
  return moveToTrash(normalized, { lockToken });
}

export async function exportConnectionDiagram(
  name: string,
  folder: string,
  mermaid: string,
): Promise<{ path: string }> {
  const body = mermaid.trim();
  if (!body || body.length > MAX_BYTES) throw httpFail(400, "The connection view is empty.", "invalid");
  if (body.includes("```") || /<script/i.test(body)) throw httpFail(400, "The connection view is not valid Mermaid.", "invalid");
  // The folder is a user pick: refuse escapes and invalid segment names up front.
  resolveSafePath(folder);
  const cleanFolder = trimTrailingSlashes((folder || "").replace(/\\/g, "/"));
  const stem = cableMapFileName(name).replace(/\.cablemap\.json$/i, "") || "Cable map";
  let candidate = cleanFolder ? `${cleanFolder}/${stem}.mmd` : `${stem}.mmd`;
  let suffix = 2;
  while (await exists(candidate)) {
    candidate = `${cleanFolder ? `${cleanFolder}/` : ""}${stem} ${suffix}.mmd`;
    suffix += 1;
    if (suffix > 200) throw httpFail(409, "Could not find a free diagram name.", "collision");
  }
  const written = await store.writeFile(candidate, `${body.endsWith("\n") ? body : `${body}\n`}`);
  return { path: written.path };
}

function requireCableMap(relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  if (normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "Cable maps are not .mmd files.", "invalid");
  const withExt = isCableMapPath(normalized) ? normalized : `${normalized}${".cablemap.json"}`;
  if (!isCableMapPath(withExt)) throw httpFail(400, "Cable maps use the .cablemap.json extension.", "invalid");
  return withExt;
}

export async function nextFreeCablePath(desired: string): Promise<string> {
  const base = requireCableMap(desired);
  if (!(await exists(base))) return base;
  const stem = base.replace(/\.cablemap\.json$/i, "");
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${stem} ${suffix}.cablemap.json`;
    if (!(await exists(candidate))) return candidate;
  }
  throw httpFail(409, "Could not find a free cable map name.", "collision");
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
