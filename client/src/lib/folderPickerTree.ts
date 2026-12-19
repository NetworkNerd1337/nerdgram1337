import type { TreeNode } from "../types";

/** One visible row of the folder chooser. Workspace root is the row with path "". */
export type FolderRow = {
  path: string;
  name: string;
  depth: number;
  /** The folder has subfolders, so it shows a chevron. */
  hasChildren: boolean;
  expanded: boolean;
};

export const WORKSPACE_ROOT_LABEL = "Workspace root";

/** The folders above a path, outermost first: "A/B/C" gives ["A", "A/B"]. */
export function folderAncestors(path: string): string[] {
  const parts = path.split("/").filter(Boolean);
  const out: string[] = [];
  for (let i = 1; i < parts.length; i += 1) out.push(parts.slice(0, i).join("/"));
  return out;
}

function childFolders(nodes: readonly TreeNode[] | undefined): TreeNode[] {
  return (nodes ?? []).filter((node) => node.type === "folder");
}

/** Workspace root, then every folder whose parent folders are all open. */
export function visibleFolderRows(tree: readonly TreeNode[], expanded: ReadonlySet<string>): FolderRow[] {
  const rows: FolderRow[] = [{ path: "", name: WORKSPACE_ROOT_LABEL, depth: 0, hasChildren: false, expanded: true }];
  const walk = (nodes: readonly TreeNode[] | undefined, depth: number) => {
    for (const folder of childFolders(nodes)) {
      const hasChildren = childFolders(folder.children).length > 0;
      const open = hasChildren && expanded.has(folder.path);
      rows.push({ path: folder.path, name: folder.name, depth, hasChildren, expanded: open });
      if (open) walk(folder.children, depth + 1);
    }
  };
  walk(tree, 1);
  return rows;
}

export type FolderTreeMove = {
  /** The row to focus, an index into the rows the move was made on. */
  index: number;
  expanded: Set<string>;
};

/**
 * Arrow keys, Home, and End for the folder chooser, as in the Link to diagram tree.
 * Right opens a closed folder or steps into an open one. Left closes an open folder
 * or steps to its parent, and from a top-level folder to Workspace root.
 */
export function moveFolderTree(
  rows: readonly FolderRow[],
  index: number,
  key: string,
  expanded: ReadonlySet<string>,
): FolderTreeMove {
  const next = new Set(expanded);
  const current = rows[index];
  if (!current || rows.length === 0) return { index: 0, expanded: next };
  if (key === "ArrowDown") return { index: Math.min(rows.length - 1, index + 1), expanded: next };
  if (key === "ArrowUp") return { index: Math.max(0, index - 1), expanded: next };
  if (key === "Home") return { index: 0, expanded: next };
  if (key === "End") return { index: rows.length - 1, expanded: next };
  if (key === "ArrowRight" && current.hasChildren) {
    if (!current.expanded) {
      next.add(current.path);
      return { index, expanded: next };
    }
    return { index: Math.min(rows.length - 1, index + 1), expanded: next };
  }
  if (key === "ArrowLeft") {
    if (current.expanded && current.path) {
      next.delete(current.path);
      return { index, expanded: next };
    }
    if (current.depth > 0) {
      const parent = folderAncestors(current.path).at(-1) ?? "";
      const parentIndex = rows.findIndex((row) => row.path === parent);
      return { index: parentIndex >= 0 ? parentIndex : index, expanded: next };
    }
  }
  return { index, expanded: next };
}
