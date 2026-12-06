import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CableEditor } from "../cable/CableEditor";
import { CableFromData } from "../cable/CableFromData";
import { CableStart } from "../cable/CableStart";
import { HeaderActions } from "../components/HeaderActions";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useWorkspace } from "../hooks/useWorkspace";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, writeRecent, type RecentEntry } from "../lib/recent";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { TreeNode } from "../types";

function filePaths(nodes: TreeNode[]): Set<string> {
  const paths = new Set<string>();
  const walk = (items: TreeNode[]) => {
    for (const node of items) {
      if (node.type === "file") paths.add(node.path);
      if (node.children) walk(node.children);
    }
  };
  walk(nodes);
  return paths;
}

export function CableMapPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const { tree, cableMaps, bookmarks, saveBookmarks, loading, refreshQuiet } = useWorkspace();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<CableMapDocument | null>(null);
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(localStorage));
  const diagrams = useMemo(() => filePaths(tree), [tree]);
  const knownPaths = useMemo(() => {
    const paths = new Set(diagrams);
    for (const map of cableMaps) paths.add(map.path);
    return paths;
  }, [cableMaps, diagrams]);

  useEffect(() => {
    if (loading) return;
    const pruned = pruneRecent(readRecent(localStorage), diagrams, new Set(cableMaps.map((map) => map.path)));
    writeRecent(localStorage, pruned);
    setRecent(pruned);
  }, [cableMaps, diagrams, loading]);

  const mode = location.pathname.startsWith("/tools/cables/from-data")
    ? "data"
    : location.pathname.startsWith("/tools/cables/edit/") || location.pathname === "/tools/cables/new"
      ? "edit"
      : "start";
  const filePath = mode === "edit" && location.pathname.startsWith("/tools/cables/edit/")
    ? decodeURIComponent(location.pathname.slice("/tools/cables/edit/".length))
    : "";
  usePageTitle(pageTitle(mode === "data" ? "Cable map from data" : "Cable map"));
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const openDraft = (doc: CableMapDocument) => {
    setDraft(doc);
    navigate("/tools/cables/new");
  };

  return (
    <WorkspaceShell
      docs="cables"
      width={sidebar}
      sidebar={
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
          attentionCount={null}
          currentFolder="__cables__"
          search={query}
          onSearch={setQuery}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/?trash=1")}
        />
      }
    >
      <main className="cable-page">
        <header className="config-head">
          <HeaderActions className="header-actions" docs="cables" backToDashboard />
        </header>
        {mode === "start" ? <CableStart maps={cableMaps} query={query} onQuery={setQuery} onDraft={openDraft} /> : null}
        {mode === "data" ? <CableFromData onDraft={openDraft} /> : null}
        {mode === "edit" ? <CableEditor filePath={filePath} draft={draft} onSaved={() => void refreshQuiet()} /> : null}
      </main>
    </WorkspaceShell>
  );
}
