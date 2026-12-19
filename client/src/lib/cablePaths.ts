export { isCableMapPath, cableMapFileName } from "../../../server/src/cableMap/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";

/** Stable empty list so a missing index does not change every render. */
export const NO_CABLE_MAPS: { path: string; name: string; mtimeMs: number; runs: number; labels: string[] }[] = [];

export function cableMapEditHref(filePath: string): string {
  return `/tools/cables/edit/${filePath}`;
}

export function cableMapPresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Suggest the next free cable map path for `desired` among `taken` full paths in `folder`. */
export function nextFreeCablePath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = (desired.replace(/\.cablemap\.json$/i, "").trim() || "Cable map");
  const takenStems = new Set(taken.map((path) => displayName(path)).map((name) => name.toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.cablemap.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
