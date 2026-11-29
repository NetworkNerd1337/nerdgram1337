import type { TreeNode } from "../types";

/** A hit stays when the filter is off, or when that diagram has layers on. */
export function includeWhenLayered(layers: boolean | undefined, only: boolean): boolean {
  return !only || layers === true;
}

/**
 * Keep layered diagrams and the folders that still contain one.
 * A folder with no layered diagram is dropped.
 */
export function pruneLayeredTree(nodes: readonly TreeNode[]): TreeNode[] {
  const kept: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "file") {
      if (node.layers === true) kept.push(node);
      continue;
    }
    const children = pruneLayeredTree(node.children ?? []);
    if (children.length > 0) kept.push({ ...node, children });
  }
  return kept;
}
