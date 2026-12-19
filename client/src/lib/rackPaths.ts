export { isRacksPath, racksFileName } from "../../../server/src/racks/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";
import type { RacksIndex } from "../hooks/useWorkspace";

/** Stable empty list so a missing index does not change every render. */
export const NO_RACKS: RacksIndex[] = [];

export const RACKS_HOME = "/tools/racks";
export const RACKS_NEW_HREF = "/tools/racks/new";

export function racksEditHref(filePath: string): string {
  return `/tools/racks/edit/${filePath}`;
}

export function racksPresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Suggest the next free rack elevation path for `desired` among `taken` full paths in `folder`. */
export function nextFreeRacksPath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = desired.replace(/\.racks\.json$/i, "").trim() || "Rack elevation";
  const takenStems = new Set(taken.map((path) => displayName(path).toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.racks.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
