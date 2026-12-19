import type { IpPlanOverviewMode } from "./IpPlanOverview";

const OVERVIEW_MODE_KEY = "nerdgram.ipPlanOverview.mode";

/** The Overview's Tree or Map choice, kept in this browser. Tree when nothing is stored. */
export function readOverviewMode(): IpPlanOverviewMode {
  try {
    return localStorage.getItem(OVERVIEW_MODE_KEY) === "map" ? "map" : "tree";
  } catch {
    return "tree";
  }
}

export function writeOverviewMode(mode: IpPlanOverviewMode): void {
  try {
    localStorage.setItem(OVERVIEW_MODE_KEY, mode);
  } catch {
    // Private windows can refuse storage. The switch still works for this visit.
  }
}
