import type { TreeNode } from "../types";

export type LinkTreeRow = {
  path: string;
  name: string;
  depth: number;
  kind: "folder" | "file";
  expanded: boolean;
  current: boolean;
};

/** Build a folder tree from workspace paths when the live tree has not loaded. */
export function treeFromPaths(paths: readonly string[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const filePath of [...paths].sort((a, b) => a.localeCompare(b))) {
    const parts = filePath.split("/").filter(Boolean);
    let level = root;
    let acc = "";
    parts.forEach((part, index) => {
      acc = acc ? `${acc}/${part}` : part;
      const last = index === parts.length - 1;
      let node = level.find((item) => item.name === part && item.type === (last ? "file" : "folder"));
      if (!node) {
        node = { name: part, path: acc, type: last ? "file" : "folder", mtimeMs: 0, children: last ? undefined : [] };
        level.push(node);
      }
      if (!last) level = node.children ?? (node.children = []);
    });
  }
  return root;
}

/** Keep folders that still contain a matching diagram. `null` means the whole library. */
export function filterLibraryTree(nodes: readonly TreeNode[], paths: ReadonlySet<string> | null): TreeNode[] {
  if (!paths) return [...nodes];
  const out: TreeNode[] = [];
  for (const node of nodes) {
    if (node.type === "file") {
      if (paths.has(node.path)) out.push(node);
      continue;
    }
    const children = filterLibraryTree(node.children ?? [], paths);
    if (children.length > 0) out.push({ ...node, children });
  }
  return out;
}

export function visibleLinkRows(
  nodes: readonly TreeNode[],
  collapsed: ReadonlySet<string>,
  currentPath: string,
  depth = 0,
): LinkTreeRow[] {
  const rows: LinkTreeRow[] = [];
  for (const node of nodes) {
    const expanded = node.type === "folder" && !collapsed.has(node.path) && (node.children?.length ?? 0) > 0;
    rows.push({
      path: node.path,
      name: node.name,
      depth,
      kind: node.type,
      expanded,
      current: node.type === "file" && node.path === currentPath,
    });
    if (expanded && node.children) rows.push(...visibleLinkRows(node.children, collapsed, currentPath, depth + 1));
  }
  return rows;
}

export type LinkTreeMove = {
  index: number;
  collapsed: Set<string>;
  pick: string | null;
};

/** Arrow keys, Home, End, and Enter for the library tree. Enter picks a diagram that is not the current file. */
export function moveLinkTree(
  rows: readonly LinkTreeRow[],
  index: number,
  key: string,
  collapsed: ReadonlySet<string>,
): LinkTreeMove {
  const next = new Set(collapsed);
  const current = rows[index];
  if (!current || rows.length === 0) return { index: 0, collapsed: next, pick: null };
  if (key === "ArrowDown") return { index: Math.min(rows.length - 1, index + 1), collapsed: next, pick: null };
  if (key === "ArrowUp") return { index: Math.max(0, index - 1), collapsed: next, pick: null };
  if (key === "Home") return { index: 0, collapsed: next, pick: null };
  if (key === "End") return { index: rows.length - 1, collapsed: next, pick: null };
  if (key === "ArrowRight" && current.kind === "folder" && !current.expanded) {
    next.delete(current.path);
    return { index, collapsed: next, pick: null };
  }
  if (key === "ArrowRight" && current.kind === "folder" && current.expanded) {
    return { index: Math.min(rows.length - 1, index + 1), collapsed: next, pick: null };
  }
  if (key === "ArrowLeft" && current.kind === "folder" && current.expanded) {
    next.add(current.path);
    return { index, collapsed: next, pick: null };
  }
  if (key === "ArrowLeft" && current.depth > 0) {
    const parent = current.path.split("/").slice(0, -1).join("/");
    const parentIndex = rows.findIndex((row) => row.kind === "folder" && row.path === parent);
    return { index: parentIndex >= 0 ? parentIndex : index, collapsed: next, pick: null };
  }
  if (key === "Enter" && current.kind === "file" && !current.current) {
    return { index, collapsed: next, pick: current.path };
  }
  return { index, collapsed: next, pick: null };
}
