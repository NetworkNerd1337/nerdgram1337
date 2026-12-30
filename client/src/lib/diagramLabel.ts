import type { TreeNode } from "../types";
import { displayName } from "./paths";

/** File name is the primary label. A different front matter title is a second line. */
export function diagramCardLabel(
  path: string,
  title: string | null | undefined,
): { name: string; subtitle: string | null } {
  const name = displayName(path);
  const subtitle = title?.trim() ?? "";
  if (!subtitle || subtitle === name) return { name, subtitle: null };
  return { name, subtitle };
}

/** Direct children only. A zero folder count is omitted. Cable maps, circuit inventories, change runbooks, rack elevations, and IP and VLAN plans in that folder are counted when there is at least one. */
export function folderCountLabel(node: Pick<TreeNode, "children">, cableMaps = 0, circuitInventories = 0, runbooks = 0, rackElevations = 0, ipPlans = 0, sites = 0): string {
  const children = node.children ?? [];
  const diagrams = children.filter((child) => child.type === "file").length;
  const folders = children.filter((child) => child.type === "folder").length;
  const parts = [`${diagrams} diagram${diagrams === 1 ? "" : "s"}`];
  if (cableMaps > 0) parts.push(`${cableMaps} cable map${cableMaps === 1 ? "" : "s"}`);
  if (circuitInventories > 0) parts.push(`${circuitInventories} circuit ${circuitInventories === 1 ? "inventory" : "inventories"}`);
  if (runbooks > 0) parts.push(`${runbooks} change ${runbooks === 1 ? "runbook" : "runbooks"}`);
  if (rackElevations > 0) parts.push(`${rackElevations} rack ${rackElevations === 1 ? "elevation" : "elevations"}`);
  if (ipPlans > 0) parts.push(`${ipPlans} IP ${ipPlans === 1 ? "plan" : "plans"}`);
  if (sites > 0) parts.push(`${sites} site ${sites === 1 ? "package" : "packages"}`);
  if (folders > 0) parts.push(`${folders} folder${folders === 1 ? "" : "s"}`);
  return parts.join(" · ");
}
