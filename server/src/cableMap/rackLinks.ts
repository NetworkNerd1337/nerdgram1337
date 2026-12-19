/**
 * Rack elevations a cable map links, for the schedule's rack and RU checks.
 * Renaming or moving a rack elevation, or a folder that holds one, rewrites
 * the paths in the cable maps that link it, the way IP and VLAN plans do.
 */
import { rewriteRackLinks } from "../ipplans/rackLinks.js";
import { isRackElevationPath, normalizeRackPath } from "../ipplans/model.js";
import type { CableMapDocument } from "./model.js";
import { listCableMaps, readCableMap, writeCableMap } from "./store.js";
import { patchPanelPortUse, type RackCableUse } from "./rackCheck.js";

export type { RackCableUse } from "./rackCheck.js";
import { readRackElevation } from "../racks/store.js";
import { readRunbooksTargeting } from "../runbooks/targetLinks.js";

/** One cable map whose rack links change. `nextPath` is where the map is after the rename. */
export type CableRackRewrite = { path: string; nextPath: string; document: CableMapDocument };

function moved(path: string, fromRel: string, toRel: string, isDir: boolean): string | null {
  if (path === fromRel) return toRel;
  if (isDir && path.startsWith(`${fromRel}/`)) return `${toRel}${path.slice(fromRel.length)}`;
  return null;
}

/** Whether a cable map lists the rack elevation, compared as stored paths with case ignored. */
export function cableMapLinksElevation(doc: Pick<CableMapDocument, "rackElevations">, elevationPath: string): boolean {
  const wanted = normalizeRackPath(elevationPath).toLowerCase();
  return (doc.rackElevations ?? []).some((link) => normalizeRackPath(link).toLowerCase() === wanted);
}

/**
 * Cable maps whose rack links point at the renamed file or into the renamed
 * folder. Only a rack elevation or a folder can change a link. A map that
 * cannot be read is skipped.
 */
export async function cableMapRackRewrites(fromRel: string, toRel: string, isDir: boolean): Promise<CableRackRewrite[]> {
  if (!isDir && !isRackElevationPath(fromRel)) return [];
  const out: CableRackRewrite[] = [];
  for (const summary of await listCableMaps()) {
    let document: CableMapDocument;
    try {
      document = (await readCableMap(summary.path)).document;
    } catch {
      continue;
    }
    const links = rewriteRackLinks(document.rackElevations ?? [], fromRel, toRel, isDir);
    if (!links) continue;
    out.push({
      path: summary.path,
      nextPath: moved(summary.path, fromRel, toRel, isDir) ?? summary.path,
      document: { ...document, rackElevations: links },
    });
  }
  return out;
}

/** Write each rewrite at its new path, keeping a revision. Returns the paths written; a map that fails to save is skipped. */
export async function applyCableMapRackRewrites(rewrites: readonly CableRackRewrite[]): Promise<string[]> {
  const written: string[] = [];
  for (const rewrite of rewrites) {
    try {
      const current = await readCableMap(rewrite.nextPath);
      await writeCableMap(rewrite.nextPath, rewrite.document, { expectedHash: current.hash });
      written.push(rewrite.nextPath);
    } catch {
      // Skipped: the map changed, is locked, or no longer saves. Its old link shows as missing.
    }
  }
  return written;
}


/** Reads the rack elevation and every cable map that links it. A map that cannot be read is skipped. */
export async function readRackCableUse(elevationPath: string): Promise<RackCableUse> {
  const elevation = await readRackElevation(elevationPath);
  const maps: { path: string; document: CableMapDocument }[] = [];
  for (const summary of await listCableMaps()) {
    try {
      const map = await readCableMap(summary.path);
      if (cableMapLinksElevation(map.document, elevation.path)) maps.push({ path: map.path, document: map.document });
    } catch {
      // An unreadable cable map is reported where it is listed.
    }
  }
  return {
    path: elevation.path,
    maps: maps.map((map) => ({ path: map.path, name: map.document.name })),
    panels: patchPanelPortUse(elevation.document, maps),
    runbooks: await readRunbooksTargeting(elevation.path),
  };
}
