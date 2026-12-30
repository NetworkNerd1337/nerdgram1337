/**
 * Site packages read from the library: the site page, its suggestions and
 * warnings, and the original bytes for an export. Every linked path goes
 * through `readableFile`, so a package edited by hand cannot reach a file
 * outside the library, a file under `.meta`, or one that is not a document.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { existingCompanions } from "../diagramCompanions.js";
import { listDocumentFiles } from "../documentLibrary.js";
import { readDiagramSourcesWithHash } from "../fsStore.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { warnUnreadable, type UnreadableDiagram } from "../readError.js";
import { hashContent, httpFail } from "../storage.js";
import { parseSiteContent } from "./content.js";
import { siteCrossLinks } from "./crossLinks.js";
import { isSitePath, linkName, normalizeSite, SITE_LINK_INFO, siteLinkKind, siteLinkPath, type SiteDocument, type SiteLink } from "./model.js";
import { contentReferences, isUpcoming, siteItemWarnings, sitePage, siteSuggestions, type LibraryDocument, type LibraryRunbook, type LoadedLink, type SiteOverview } from "./page.js";
import { readSite } from "./store.js";

/** Most rows the site page lists in one table. The rest are counted. */
export const SITE_PAGE_ROWS = 500;

/**
 * The absolute path of a linked file, or null when nothing is there. The file
 * has to be a regular file whose real location is inside the library, so a
 * symbolic link cannot lead out of it.
 */
async function readableFile(relativePath: string): Promise<string | null> {
  const abs = resolveSafePath(relativePath);
  let real: string;
  let root: string;
  try {
    const stat = await fs.lstat(abs);
    if (!stat.isFile()) return null;
    real = await fs.realpath(abs);
    root = await fs.realpath(ensureDataRoot());
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw err;
  }
  const inside = path.relative(root, real);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside) || inside.split(path.sep).some((part) => part.startsWith("."))) return null;
  return abs;
}

async function loadLink(link: SiteLink): Promise<LoadedLink> {
  const kind = siteLinkKind(link.path)!;
  const missing: LoadedLink = { link, kind, status: "missing", message: "This document is not in the library." };
  try {
    const abs = siteLinkPath(link.path) ? await readableFile(link.path) : null;
    if (!abs) return missing;
    const [text, stat] = await Promise.all([fs.readFile(abs, "utf8"), fs.stat(abs)]);
    const content = parseSiteContent(kind, text);
    if (!content) return { link, kind, status: "invalid", message: `This file is not a valid ${SITE_LINK_INFO[kind].one}.` };
    return { link, kind, status: "ok", hash: hashContent(text), mtimeMs: stat.mtimeMs, content };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return missing;
    return { link, kind, status: "invalid", message: "This file could not be read." };
  }
}

/** Read every document a package links, a few at a time, in package order. */
export async function loadSiteLinks(doc: Pick<SiteDocument, "links">): Promise<LoadedLink[]> {
  const out = new Array<LoadedLink>(doc.links.length);
  let next = 0;
  const worker = async () => {
    while (next < doc.links.length) {
      const index = next;
      next += 1;
      out[index] = await loadLink(doc.links[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, doc.links.length) }, worker));
  return out;
}

/** Every document in the library that a package can link, with what it links itself. One that cannot be read is skipped. */
async function readLibrary(): Promise<{ documents: LibraryDocument[]; runbooks: LibraryRunbook[] }> {
  const documents: LibraryDocument[] = [];
  const runbooks: LibraryRunbook[] = [];
  const unreadable: UnreadableDiagram[] = [];
  for (const file of await readDiagramSourcesWithHash(unreadable)) {
    const content = parseSiteContent("diagrams", file.content)!;
    documents.push({ path: file.path, kind: "diagrams", name: (content.kind === "diagrams" && content.title) || linkName(file.path), references: contentReferences(file.path, content) });
  }
  warnUnreadable(unreadable);
  for (const file of await listDocumentFiles()) {
    const kind = siteLinkKind(file.path);
    if (!kind || isSitePath(file.path)) continue;
    const loaded = await loadLink({ path: file.path });
    if (!loaded.content || loaded.content.kind === "diagrams") continue;
    const { content } = loaded;
    const upcoming = content.kind === "runbooks" && isUpcoming(content.document);
    if (content.kind === "runbooks") runbooks.push({ path: file.path, document: content.document });
    documents.push({ path: file.path, kind, name: content.document.name.trim() || linkName(file.path), references: contentReferences(file.path, content), ...(upcoming ? { upcoming } : {}) });
  }
  return { documents, runbooks };
}

/** The site page for a document in hand, saved or not. */
export async function siteOverview(sitePath: string, document: SiteDocument, now = new Date()): Promise<SiteOverview> {
  const [entries, library] = await Promise.all([loadSiteLinks(document), readLibrary()]);
  const page = sitePage(document, entries, { runbooks: library.runbooks, cap: SITE_PAGE_ROWS, now });
  // A runbook already listed under Upcoming changes has its own Add there.
  const shown = new Set(page.changes.map((change) => change.path.toLowerCase()));
  return { path: sitePath, ...page, suggestions: siteSuggestions(entries, library.documents, shown), unlinked: siteCrossLinks(entries).slice(0, SITE_PAGE_ROWS) };
}

/** The site page for a saved package. */
export async function readSiteOverview(sitePath: unknown): Promise<SiteOverview & { hash: string; name: string }> {
  if (typeof sitePath !== "string" || !sitePath.trim()) throw httpFail(400, "path is required", "invalid");
  if (!isSitePath(sitePath)) throw httpFail(400, "A site package path ends in .site.json.", "invalid");
  const site = await readSite(sitePath);
  return { hash: site.hash, name: site.document.name, ...(await siteOverview(site.path, site.document)) };
}

/** The site page for the editor, which can hold edits that are not saved yet. */
export async function previewSiteOverview(sitePath: unknown, value: unknown): Promise<SiteOverview> {
  const document = normalizeSite(value);
  if (!document) throw httpFail(400, "That site package is not valid.", "invalid");
  return siteOverview(typeof sitePath === "string" ? sitePath : "", document);
}

/** Links that do not work and picked rows that are gone, for the document checks. */
export async function siteWarnings(document: SiteDocument): Promise<{ message: string; linkPath: string }[]> {
  return siteItemWarnings(sitePage(document, await loadSiteLinks(document), { cap: 0 }).items);
}

export type SiteOriginal = { path: string; mtimeMs: number; bytes: Buffer };

/** The saved bytes of a document a package can link. */
export async function readOriginal(value: unknown): Promise<SiteOriginal> {
  const link = siteLinkPath(value);
  if (!link) throw httpFail(400, "path must be a diagram or a tool document in the library.", "invalid");
  const abs = await readableFile(link);
  if (!abs) throw httpFail(404, "Not found", "not_found");
  const [bytes, stat] = await Promise.all([fs.readFile(abs), fs.stat(abs)]);
  return { path: toRelativePath(abs), mtimeMs: stat.mtimeMs, bytes };
}

/** The data files beside a diagram that it was made from, by path. */
export async function listCompanions(value: unknown): Promise<string[]> {
  const original = await readOriginal(value);
  if (siteLinkKind(original.path) !== "diagrams") return [];
  const found = await existingCompanions([{ path: original.path, content: original.bytes.toString("utf8") }], original.path, false);
  const out: string[] = [];
  for (const file of found) if (await readableFile(file)) out.push(file);
  return out;
}

/** The bytes of one data file. It has to belong to the diagram named with it. */
export async function readCompanion(diagram: unknown, file: unknown): Promise<SiteOriginal> {
  if (typeof file !== "string" || !(await listCompanions(diagram)).includes(file)) throw httpFail(404, "Not found", "not_found");
  const abs = await readableFile(file);
  if (!abs) throw httpFail(404, "Not found", "not_found");
  const [bytes, stat] = await Promise.all([fs.readFile(abs), fs.stat(abs)]);
  return { path: toRelativePath(abs), mtimeMs: stat.mtimeMs, bytes };
}
