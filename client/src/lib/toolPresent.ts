import { isCableMapPath } from "./cablePaths";
import { isCircuitInventoryPath } from "./circuitPaths";
import { isIpPlanPath } from "./ipPlanPaths";
import { isRacksPath } from "./rackPaths";
import { isRunbookPath } from "./runbookPaths";

export type ToolPresentKind = "cable" | "circuits" | "runbook" | "racks" | "ipplan";

/** Which tool's Present view `/present/<path>` shows, or null for a Mermaid diagram. */
export function toolPresentKind(path: string): ToolPresentKind | null {
  if (isCableMapPath(path)) return "cable";
  if (isCircuitInventoryPath(path)) return "circuits";
  if (isRunbookPath(path)) return "runbook";
  if (isRacksPath(path)) return "racks";
  if (isIpPlanPath(path)) return "ipplan";
  return null;
}
