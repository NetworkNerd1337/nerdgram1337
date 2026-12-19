export { isIpPlanPath, ipPlanFileName } from "../../../server/src/ipplans/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";
import type { IpPlanIndex } from "../hooks/useWorkspace";

/** Stable empty list so a missing index does not change every render. */
export const NO_IPPLANS: IpPlanIndex[] = [];

export const IPPLAN_HOME = "/tools/ipplans";
export const IPPLAN_NEW_HREF = "/tools/ipplans/new";

export function ipPlanEditHref(filePath: string): string {
  return `/tools/ipplans/edit/${filePath}`;
}

export function ipPlanPresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Suggest the next free IP and VLAN plan path for `desired` among `taken` full paths in `folder`. */
export function nextFreeIpPlanPath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = desired.replace(/\.ipplan\.json$/i, "").trim() || "IP and VLAN plan";
  const takenStems = new Set(taken.map((path) => displayName(path).toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.ipplan.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
