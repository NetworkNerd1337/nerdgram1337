import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { CableEditor } from "../cable/CableEditor";
import { CableFromData } from "../cable/CableFromData";
import { CableStart } from "../cable/CableStart";
import type { CableFolderDrag } from "../cable/CableMapActions";
import { HeaderActions } from "../components/HeaderActions";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { LibraryHealthContext } from "../lib/libraryHealth";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useWorkspace } from "../hooks/useWorkspace";
import { flushCableLeave, setCableLeaveGuard } from "../lib/cableLeave";
import { cableCountsByFolder } from "../lib/cableLibrary";
import { circuitCountsByFolder } from "../lib/circuitLibrary";
import { runbookCountsByFolder } from "../lib/runbookLibrary";
import { NO_RUNBOOKS } from "../lib/runbookPaths";
import { racksCountsByFolder } from "../lib/rackLibrary";
import { NO_RACKS } from "../lib/rackPaths";
import { ipPlanCountsByFolder } from "../lib/ipPlanLibrary";
import { siteCountsByFolder } from "../lib/siteLibrary";
import { NO_IPPLANS } from "../lib/ipPlanPaths";
import { NO_SITES } from "../lib/sitePaths";
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { guardDirtyClick } from "../lib/unsavedLeave";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { editorExitHref } from "../lib/editorBreadcrumb";
import { parentPath } from "../lib/paths";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, removeRecent, writeRecent } from "../lib/recent";
import { normalizeDocument, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { TreeNode } from "../types";

function RestoredNotice({ name }: { name: string }) {
  return (
    <div className="status-banner" role="status">
      Restored &quot;{name}&quot;.
    </div>
  );
}

function restoredNoticeFrom(state: unknown): string | null {
  if (!state || typeof state !== "object" || !("restoredNotice" in state)) return null;
  const name = (state as { restoredNotice?: unknown }).restoredNotice;
  return typeof name === "string" && name ? name : null;
}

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
  const { tree, cableMaps, circuitInventories: loadedInventories, runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites, bookmarks, favorites, saveBookmarks, loading, error, revision, refreshQuiet } = useWorkspace();
  const circuitInventories = loadedInventories ?? NO_CIRCUIT_INVENTORIES;
  const runbooks = loadedRunbooks ?? NO_RUNBOOKS;
  const rackElevations = loadedRacks ?? NO_RACKS;
  const ipPlans = loadedIpPlans ?? NO_IPPLANS;
  const sites = loadedSites ?? NO_SITES;
  const { attentionCount, health } = useDiagramLintSummary(revision);
  const [query, setQuery] = useState("");
  const [folderDrag, setFolderDrag] = useState<CableFolderDrag | null>(null);
  const onFolderDrag = useCallback((drag: CableFolderDrag | null) => setFolderDrag(drag), []);
  const [namesOnly, setNamesOnly] = useState(false);
  const [draft, setDraft] = useState<CableMapDocument | null>(null);
  const [recentCleared, setRecentCleared] = useState(false);
  const [recentRevision, setRecentRevision] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const diagrams = useMemo(() => filePaths(tree), [tree]);
  const knownPaths = useMemo(() => {
    const paths = new Set(diagrams);
    for (const map of cableMaps) paths.add(map.path);
    for (const inventory of circuitInventories) paths.add(inventory.path);
    for (const runbook of runbooks) paths.add(runbook.path);
    for (const elevation of rackElevations) paths.add(elevation.path);
    for (const plan of ipPlans) paths.add(plan.path);
    for (const site of sites) paths.add(site.path);
    return paths;
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, diagrams]);

  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const circuitCounts = useMemo(() => circuitCountsByFolder(circuitInventories), [circuitInventories]);
  const runbookCounts = useMemo(() => runbookCountsByFolder(runbooks), [runbooks]);
  const rackCounts = useMemo(() => racksCountsByFolder(rackElevations), [rackElevations]);
  const ipPlanCounts = useMemo(() => ipPlanCountsByFolder(ipPlans), [ipPlans]);
  const siteCounts = useMemo(() => siteCountsByFolder(sites), [sites]);
  const recent = useMemo(() => {
    if (recentCleared) return [];
    const stored = readRecent(localStorage);
    // recentRevision only changes after one item is removed. It is never negative.
    if (loading || recentRevision < 0) return stored;
    return pruneRecent(
      stored,
      diagrams,
      new Set(cableMaps.map((map) => map.path)),
      new Set(circuitInventories.map((inventory) => inventory.path)),
      new Set(runbooks.map((runbook) => runbook.path)),
      new Set(rackElevations.map((elevation) => elevation.path)),
      new Set(ipPlans.map((plan) => plan.path)),
      new Set(sites.map((site) => site.path)),
    );
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, diagrams, loading, recentCleared, recentRevision]);

  useEffect(() => {
    if (loading || recentCleared) return;
    writeRecent(localStorage, recent);
  }, [loading, recent, recentCleared]);

  const templateEditId = location.pathname.startsWith("/tools/cables/template/")
    ? decodeURIComponent(location.pathname.slice("/tools/cables/template/".length)).split("/")[0]
    : "";
  const [templateReady, setTemplateReady] = useState("");
  useEffect(() => {
    if (!templateEditId) return;
    let dead = false;
    void api.readCableTemplate(templateEditId).then(
      (loaded) => {
        const doc = normalizeDocument(loaded.document);
        if (dead) return;
        if (doc) setDraft(doc);
        setTemplateReady(templateEditId);
      },
      () => {
        if (!dead) setTemplateReady(templateEditId);
      },
    );
    return () => {
      dead = true;
    };
  }, [templateEditId]);

  const mode = templateEditId
    ? "edit"
    : location.pathname.startsWith("/tools/cables/from-data")
      ? "data"
      : location.pathname.startsWith("/tools/cables/edit/")
        ? "edit"
        : "start";
  const filePath = mode === "edit" && location.pathname.startsWith("/tools/cables/edit/")
    ? decodeURIComponent(location.pathname.slice("/tools/cables/edit/".length))
    : "";
  usePageTitle(mode === "edit" ? null : pageTitle(mode === "data" ? "Cable map from data" : "Cable map"));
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

  const allowBack = useRef(false);
  const depart = (href: string) => {
    void (async () => {
      if (dirty) {
        const clean = await flushCableLeave();
        if (!clean) {
          setLeaveHref(href);
          return;
        }
      }
      setDirty(false);
      if (href === "__back__") {
        allowBack.current = true;
        window.setTimeout(() => window.history.go(-2), 0);
        return;
      }
      navigate(href);
    })();
  };

  const go = (href: string) => depart(href);

  const openCreate = (doc: CableMapDocument) => {
    navigate("/tools/cables/new", { state: { cableMap: doc } });
  };

  useEffect(() => {
    if (!dirty) {
      setCableLeaveGuard(null);
      return;
    }
    const leave = (href: string) => {
      void (async () => {
        const clean = await flushCableLeave();
        if (!clean) {
          setLeaveHref(href);
          return;
        }
        setDirty(false);
        if (href === "__back__") {
          allowBack.current = true;
          window.setTimeout(() => window.history.go(-2), 0);
          return;
        }
        navigate(href);
      })();
    };
    setCableLeaveGuard(leave);
    const onClick = (event: MouseEvent) => guardDirtyClick(event, leave);
    window.addEventListener("click", onClick, true);
    window.history.pushState({ cableGuard: true }, "");
    const onPop = () => {
      window.history.pushState({ cableGuard: true }, "");
      leave("__back__");
    };
    window.addEventListener("popstate", onPop);
    return () => {
      setCableLeaveGuard(null);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      if (!allowBack.current && window.history.state?.cableGuard) window.history.back();
    };
  }, [dirty, location.pathname, location.search, navigate]);

  const leaveDialog = leaveHref ? (
    <ConfirmDialog
      title="Leave this cable map?"
      message="This schedule has unsaved edits. Leave without saving them?"
      confirmLabel="Leave"
      danger
      onConfirm={() => {
        const href = leaveHref;
        setLeaveHref(null);
        setDirty(false);
        if (href === "__back__") {
          allowBack.current = true;
          window.setTimeout(() => window.history.go(-2), 0);
          return;
        }
        navigate(href);
      }}
      onCancel={() => setLeaveHref(null)}
    />
  ) : null;

  if (templateEditId && templateReady !== templateEditId) {
    return <p className="cable-page">Loading template…</p>;
  }
  if (templateEditId && !draft) {
    return <p className="cable-page">Template not found.</p>;
  }

  if (mode === "edit") {
    return (
      <>
        <CableEditor
          key={templateEditId || filePath || "draft"}
          filePath={filePath}
          draft={draft}
          templateId={templateEditId}
          bookmarked={(favorites ?? []).includes(filePath)}
          exitHref={
            templateEditId
              ? "/templates?category=User%20created"
              : filePath && parentPath(filePath)
                ? editorExitHref(filePath, tree)
                : "/tools/cables"
          }
          onSaved={() => void refreshQuiet()}
          onDirty={setDirty}
          tree={tree}
        />
        {leaveDialog}
      </>
    );
  }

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
            setRecentCleared(true);
          }}
          onRemoveRecent={(path) => {
            writeRecent(localStorage, removeRecent(readRecent(localStorage), path));
            setRecentRevision((value) => value + 1);
          }}
          cableMaps={cableMaps}
          circuitInventories={circuitInventories}
          attentionCount={attentionCount}
          currentFolder="__cables__"
          search={query}
          namesOnly={namesOnly}
          onNamesOnly={setNamesOnly}
          onSearch={setQuery}
          onSelectFolder={(path) => go(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => go("/?trash=1")}
          cableCounts={cableCounts}
          circuitCounts={circuitCounts}
          runbooks={runbooks}
          rackElevations={rackElevations}
          runbookCounts={runbookCounts}
          rackCounts={rackCounts}
          ipPlans={ipPlans}
          sites={sites}
          ipPlanCounts={ipPlanCounts}
          siteCounts={siteCounts}
          dropHighlight={folderDrag?.dropHighlight ?? null}
          onFolderDragOver={folderDrag?.onFolderDragOver}
          onFolderDragLeave={folderDrag?.onFolderDragLeave}
          onFolderDrop={folderDrag?.onFolderDrop}
          trashHighlight={folderDrag?.trashHighlight}
          onTrashDragOver={folderDrag?.onTrashDragOver}
          onTrashDragLeave={folderDrag?.onTrashDragLeave}
          onTrashDrop={folderDrag?.onTrashDrop}
        />
      }
    >
      <main className="cable-page">
        <header className="page-header">
          <h1>{mode === "data" ? "Generate a cable map from data" : "Cable map"}</h1>
          <HeaderActions className="page-header-actions" docs="cables" backToDashboard />
        </header>
        {mode === "start" && restoredNoticeFrom(location.state) ? (
          <RestoredNotice name={restoredNoticeFrom(location.state)!} />
        ) : null}
        {mode === "start" ? (
          <LibraryHealthContext.Provider value={health}>
            <CableStart
              maps={cableMaps}
              query={query}
              namesOnly={namesOnly}
              onQuery={setQuery}
              onDraft={openCreate}
              tree={tree}
              favorites={favorites}
              loading={loading}
              error={error}
              onChanged={() => refreshQuiet()}
              onFolderDrag={onFolderDrag}
            />
          </LibraryHealthContext.Provider>
        ) : null}
        {mode === "data" ? <CableFromData onDraft={openCreate} /> : null}
      </main>
      {leaveDialog}
    </WorkspaceShell>
  );
}