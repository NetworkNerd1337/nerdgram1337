/**
 * Links from site packages in the library: the packages that link a
 * document, and the rewrites a rename or move of a linked document makes.
 */
import { isPathLocked } from "../locks.js";
import { httpFail } from "../storage.js";
import { addSiteLinks, isSitePath, readSiteLinks, siteLinkPath, siteStem, type SiteDocument, type SiteUse } from "./model.js";
import { listSites, readSite, writeSite } from "./store.js";

type Move = { fromRel: string; toRel: string; isDir: boolean };

/** One package whose links change. `nextPath` is where the package is after the rename. */
export type SiteLinkRewrite = { path: string; nextPath: string; move: Move };

function moved(path: string, { fromRel, toRel, isDir }: Move): string | null {
  if (path.toLowerCase() === fromRel.toLowerCase()) return toRel;
  if (isDir && path.toLowerCase().startsWith(`${fromRel.toLowerCase()}/`)) return `${toRel}${path.slice(fromRel.length)}`;
  return null;
}

/** The package with its links moved, or null when it links nothing that was renamed. */
export function rewriteSiteLinks(doc: SiteDocument, fromRel: string, toRel: string, isDir: boolean): SiteDocument | null {
  let changed = false;
  const links = doc.links.map((link) => {
    const next = moved(link.path, { fromRel, toRel, isDir });
    if (next == null || next === link.path) return link;
    changed = true;
    return { ...link, path: next };
  });
  return changed ? { ...doc, links: readSiteLinks(links) } : null;
}

/** Packages that link the renamed document or one in the renamed folder. A package that cannot be read is skipped. */
export async function siteLinkRewrites(fromRel: string, toRel: string, isDir: boolean): Promise<SiteLinkRewrite[]> {
  if (!isDir && !siteLinkPath(fromRel)) return [];
  const move = { fromRel, toRel, isDir };
  const out: SiteLinkRewrite[] = [];
  for (const site of await listSites()) {
    if (site.links.some((path) => moved(path, move) !== null)) out.push({ path: site.path, nextPath: moved(site.path, move) ?? site.path, move });
  }
  return out;
}

/** Write each rewrite at its new path, with a revision of the old text. Returns the paths written; a package that fails to save is skipped. */
export async function applySiteLinkRewrites(rewrites: readonly SiteLinkRewrite[]): Promise<string[]> {
  const written: string[] = [];
  for (const { nextPath, move } of rewrites) {
    try {
      // Rewrite the text on disk now, so an edit saved since the confirmation is kept.
      const current = await readSite(nextPath);
      const next = rewriteSiteLinks(current.document, move.fromRel, move.toRel, move.isDir);
      if (!next) continue;
      await writeSite(nextPath, next, { expectedHash: current.hash });
      written.push(nextPath);
    } catch {
      // Skipped: the package changed, is locked, or no longer saves. Its old link shows as missing.
    }
  }
  return written;
}

/**
 * The packages that link a document, or any document in a folder, sorted by
 * path. A package inside the folder itself is left out, because it goes
 * wherever the folder goes.
 */
export async function sitesLinking(path: string, isDir = false): Promise<SiteUse[]> {
  if (!isDir && isSitePath(path)) return [];
  const wanted = path.toLowerCase();
  const prefix = `${wanted}/`;
  return (await listSites())
    .filter((site) => site.links.some((link) => (isDir ? link.toLowerCase().startsWith(prefix) : link.toLowerCase() === wanted)))
    .filter((site) => !isDir || !site.path.toLowerCase().startsWith(prefix))
    .map((site) => ({ path: site.path, name: linkedSiteName(site) }));
}

function linkedSiteName(site: { path: string; name: string }): string {
  return site.name.trim() || siteStem(site.path);
}

const MAX_ADD = 500;

/** Add documents to a saved package from the library. The package's own editor adds them itself. */
export async function addToSite(sitePath: unknown, paths: unknown): Promise<{ path: string; hash: string; mtimeMs: number; added: string[]; already: string[] }> {
  if (typeof sitePath !== "string" || !sitePath.trim()) throw httpFail(400, "path is required", "invalid");
  if (!isSitePath(sitePath)) throw httpFail(400, "A site package path ends in .site.json.", "invalid");
  if (!Array.isArray(paths) || paths.length === 0) throw httpFail(400, "documents must be a list of library paths", "invalid");
  if (paths.length > MAX_ADD) throw httpFail(400, `Add ${MAX_ADD} documents or fewer at a time.`, "invalid");
  const wanted = paths.map((path) => {
    const link = siteLinkPath(path);
    if (!link) throw httpFail(400, `${typeof path === "string" ? path.slice(0, 200) : "A document"} is not a document a site package can link.`, "invalid");
    return link;
  });
  const current = await readSite(sitePath);
  if (await isPathLocked(current.path, false)) throw httpFail(423, `${siteStem(current.path)} is open in an editor. Close it, or add the documents there.`, "locked");
  const before = new Set(current.document.links.map((link) => link.path.toLowerCase()));
  const next = addSiteLinks(current.document, wanted);
  const saved = await writeSite(current.path, next, { expectedHash: current.hash });
  const after = new Set(next.links.map((link) => link.path.toLowerCase()));
  return {
    ...saved,
    added: wanted.filter((path) => !before.has(path.toLowerCase()) && after.has(path.toLowerCase())),
    already: wanted.filter((path) => before.has(path.toLowerCase())),
  };
}
