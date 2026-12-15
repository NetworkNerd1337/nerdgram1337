import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { useWorkspace } from "../hooks/useWorkspace";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { NO_CABLE_MAPS } from "../lib/cablePaths";
import { cableCountsByFolder } from "../lib/cableLibrary";
import { pruneRecent, readRecent, removeRecent, writeRecent, type RecentEntry } from "../lib/recent";
import type { TreeNode } from "../types";
import { Sidebar } from "./Sidebar";

function knownPathsFrom(tree: TreeNode[], maps: readonly { path: string }[]): Set<string> {
  const paths = new Set<string>();
  const walk = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.type === "file") paths.add(node.path);
      if (node.children) walk(node.children);
    }
  };
  walk(tree);
  for (const map of maps) paths.add(map.path);
  return paths;
}

/** The library sidebar for Settings, the Template gallery, and Syntax reference. */
export function WorkspaceSidebar() {
  const navigate = useNavigate();
  const { tree, cableMaps: loadedMaps, bookmarks, saveBookmarks, loading, revision } = useWorkspace();
  const { attentionCount } = useDiagramLintSummary(revision);
  const cableMaps = loadedMaps ?? NO_CABLE_MAPS;
  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const knownPaths = useMemo(() => knownPathsFrom(tree, cableMaps), [cableMaps, tree]);
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(localStorage));

  useEffect(() => {
    if (loading) return;
    const pruned = pruneRecent(readRecent(localStorage), knownPaths);
    writeRecent(localStorage, pruned);
    setRecent(pruned);
  }, [knownPaths, loading]);

  return (
    <Sidebar
      tree={tree}
      bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
      onBookmarks={(next) => void saveBookmarks(next)}
      knownPaths={knownPaths}
      recent={recent}
      onClearRecent={() => {
        writeRecent(localStorage, []);
        setRecent([]);
      }}
      onRemoveRecent={(path) => {
        setRecent((current) => {
          const next = removeRecent(current, path);
          writeRecent(localStorage, next);
          return next;
        });
      }}
      cableMaps={cableMaps}
      attentionCount={attentionCount}
      currentFolder=""
      cableCounts={cableCounts}
      search=""
      onSearch={() => navigate("/")}
      onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
      onOpenTrash={() => navigate("/")}
    />
  );
}
