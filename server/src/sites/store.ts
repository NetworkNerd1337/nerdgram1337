import fs from "node:fs/promises";
import path from "node:path";
import { addFavorites } from "../favorites.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { readRevision, snapshotPrevious } from "../history.js";
import { atomicWriteText, hashContent, httpFail } from "../storage.js";
import { assertWriteAllowed } from "../locks.js";
import { moveToTrash } from "../trash.js";
import { sitePreviewSvg } from "./preview.js";
import {
  SITE_EXT,
  linkName,
  siteStem,
  emptySite,
  isSitePath,
  normalizeSite,
  type SiteDocument,
  type SiteSummary,
} from "./model.js";
import { noteSync } from "../sync/note.js";

const MAX_BYTES = 8_000_000;
const SEARCH_CAP = 200;

export async function listSites(): Promise<SiteSummary[]> {
  const root = ensureDataRoot();
  const found: SiteSummary[] = [];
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

async function walk(dir: string, prefix: string, out: SiteSummary[]): Promise<void> {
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
    if (!entry.isFile() || !isSitePath(entry.name)) continue;
    const fileTitle = siteStem(entry.name);
    try {
      const stat = await fs.stat(abs);
      const raw = await fs.readFile(abs, "utf8");
      const document = normalizeSite(JSON.parse(raw) as unknown);
      out.push({
        path: rel,
        name: document?.name || entry.name,
        mtimeMs: stat.mtimeMs,
        documents: document?.links.length ?? 0,
        siteName: document?.fields.siteName.trim() ?? "",
        siteCode: document?.fields.siteCode.trim() ?? "",
        details: uniqueValues(
          document
            ? [document.fields.address, document.fields.contact, document.fields.contactDetails, document.fields.notes, ...document.links.map((link) => linkName(link.path))]
            : [],
        ),
        links: (document?.links ?? []).map((link) => link.path),
        preview: sitePreviewSvg(document ? { ...document, name: fileTitle } : emptySite(fileTitle)),
        tags: document?.tags ?? [],
      });
    } catch {
      out.push({
        path: rel,
        name: entry.name,
        mtimeMs: (await fs.stat(abs).catch(() => null))?.mtimeMs ?? 0,
        documents: 0,
        siteName: "",
        siteCode: "",
        details: [],
        links: [],
        preview: sitePreviewSvg(emptySite(fileTitle)),
        tags: [],
      });
    }
  }
}

export async function readSite(relativePath: string): Promise<{
  path: string;
  hash: string;
  document: SiteDocument;
}> {
  const normalized = requireSite(relativePath);
  const abs = resolveSafePath(normalized);
  let raw: string;
  try {
    raw = await fs.readFile(abs, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Site package not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw httpFail(400, "That site package file is not valid JSON.", "invalid");
  }
  const document = normalizeSite(parsed);
  if (!document) throw httpFail(400, "That file is not a site package.", "invalid");
  return { path: toRelativePath(abs), hash: hashContent(raw), document };
}

/**
 * Write a package. A new file needs no hash. Replacing a file needs the hash
 * the editor last read, or force, which moves the previous file to the trash.
 */
export async function writeSite(
  relativePath: string,
  value: unknown,
  options: { expectedHash?: string; force?: boolean; lockToken?: string | null } = {},
): Promise<{ path: string; hash: string; mtimeMs: number }> {
  const document = normalizeSite(value);
  if (!document) throw httpFail(400, "That site package is not valid.", "invalid");
  const normalized = requireSite(relativePath);
  await assertWriteAllowed(normalized, options.lockToken);
  const text = `${JSON.stringify(document)}\n`;
  if (Buffer.byteLength(text) > MAX_BYTES) throw httpFail(413, "That site package is larger than 8 MB.", "too_large");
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
      throw httpFail(409, "This site package changed on disk.", "conflict", { currentHash: current });
    }
    if (!options.force && !options.expectedHash) {
      throw httpFail(409, "A site package already exists at that path. Choose a different name.", "exists", {
        path: toRelativePath(abs),
        suggestedPath: await nextFreeSitePath(normalized),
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

export async function restoreSiteRevision(relativePath: string, id: string, lockToken?: string | null) {
  const revision = await readRevision(relativePath, id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(revision.content);
  } catch {
    throw httpFail(400, "That revision is not a site package.", "invalid");
  }
  const document = normalizeSite(parsed);
  if (!document) throw httpFail(400, "That revision is not a site package.", "invalid");
  const current = await readSite(relativePath);
  const written = await writeSite(relativePath, document, { expectedHash: current.hash, lockToken });
  const content = `${JSON.stringify(document)}\n`;
  return { ...written, content, size: Buffer.byteLength(content) };
}

export async function trashSite(relativePath: string, lockToken?: string | null) {
  const normalized = requireSite(relativePath);
  return moveToTrash(normalized, { lockToken });
}

function requireSite(relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  if (normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "Site packages are not .mmd files.", "invalid");
  if (/\.cablemap\.json$/i.test(normalized)) throw httpFail(400, "Site packages are not cable maps.", "invalid");
  if (/\.circuits\.json$/i.test(normalized)) throw httpFail(400, "Site packages are not circuit inventories.", "invalid");
  if (/\.racks\.json$/i.test(normalized)) throw httpFail(400, "Site packages are not rack elevations.", "invalid");
  if (/\.runbook\.json$/i.test(normalized)) throw httpFail(400, "Site packages are not change runbooks.", "invalid");
  if (/\.ipplan\.json$/i.test(normalized)) throw httpFail(400, "Site packages are not IP and VLAN plans.", "invalid");
  const withExt = isSitePath(normalized) ? normalized : `${normalized}${SITE_EXT}`;
  if (!isSitePath(withExt)) throw httpFail(400, "Site packages use the .site.json extension.", "invalid");
  return withExt;
}

export async function nextFreeSitePath(desired: string): Promise<string> {
  const base = requireSite(desired);
  if (!(await exists(base))) return base;
  const stem = base.replace(/\.site\.json$/i, "");
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${stem} ${suffix}${SITE_EXT}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw httpFail(409, "Could not find a free site package name.", "collision");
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
