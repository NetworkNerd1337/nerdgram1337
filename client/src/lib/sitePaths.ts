export { isSitePath, siteFileName } from "../../../server/src/sites/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";
import type { SiteIndex } from "../hooks/useWorkspace";

/** Stable empty list so a missing index does not change every render. */
export const NO_SITES: SiteIndex[] = [];

export const SITES_HOME = "/tools/sites";
export const SITE_NEW_HREF = "/tools/sites/new";

export function siteEditHref(filePath: string): string {
  return `/tools/sites/edit/${filePath}`;
}

export function sitePresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Suggest the next free site package path for `desired` among `taken` full paths in `folder`. */
export function nextFreeSitePath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = desired.replace(/\.site\.json$/i, "").trim() || "Site package";
  const takenStems = new Set(taken.map((path) => displayName(path).toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.site.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
