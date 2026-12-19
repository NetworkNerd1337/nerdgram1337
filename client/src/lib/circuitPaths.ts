export { isCircuitInventoryPath, circuitInventoryFileName } from "../../../server/src/circuits/model.ts";
import { isCableMapPath } from "../../../server/src/cableMap/model.ts";
import { isCircuitInventoryPath } from "../../../server/src/circuits/model.ts";
import { isRunbookPath } from "../../../server/src/runbooks/model.ts";
import { isRacksPath } from "../../../server/src/racks/model.ts";
import { isIpPlanPath } from "../../../server/src/ipplans/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";

/** Stable empty list so a missing index does not change every render. */
export const NO_CIRCUIT_INVENTORIES: {
  path: string;
  name: string;
  mtimeMs: number;
  circuits: number;
  circuitIds: string[];
  carriers: string[];
}[] = [];

export const CIRCUITS_HOME = "/tools/circuits";

export function circuitInventoryEditHref(filePath: string): string {
  return `/tools/circuits/edit/${filePath}`;
}

export function circuitInventoryPresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Where a library file opens: the IP plan, rack, runbook, circuit, cable, or diagram editor. */
export function libraryEditHref(filePath: string): string {
  if (isRacksPath(filePath)) return `/tools/racks/edit/${filePath}`;
  if (isIpPlanPath(filePath)) return `/tools/ipplans/edit/${filePath}`;
  if (isRunbookPath(filePath)) return `/tools/runbooks/edit/${filePath}`;
  if (isCircuitInventoryPath(filePath)) return circuitInventoryEditHref(filePath);
  if (isCableMapPath(filePath)) return `/tools/cables/edit/${filePath}`;
  return `/edit/${filePath}`;
}

/** Suggest the next free inventory path for `desired` among `taken` full paths in `folder`. */
export function nextFreeCircuitPath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = desired.replace(/\.circuits\.json$/i, "").trim() || "Circuit inventory";
  const takenStems = new Set(taken.map((path) => displayName(path).toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.circuits.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
