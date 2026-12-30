import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { IpPlanEditor } from "../ipplans/IpPlanEditor";
import { IpPlanImport } from "../ipplans/IpPlanImport";
import { IpPlanStart } from "../ipplans/IpPlanStart";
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
import { runbookCountsByFolder } from "../lib/runbookLibrary";
import { NO_RUNBOOKS } from "../lib/runbookPaths";
import { racksCountsByFolder } from "../lib/rackLibrary";
import { NO_RACKS } from "../lib/rackPaths";
import { ipPlanCountsByFolder } from "../lib/ipPlanLibrary";
import { IPPLAN_HOME, NO_IPPLANS } from "../lib/ipPlanPaths";
import { siteCountsByFolder } from "../lib/siteLibrary";
import { NO_SITES } from "../lib/sitePaths";
import { circuitCountsByFolder } from "../lib/circuitLibrary";
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { NO_CABLE_MAPS } from "../lib/cablePaths";
import { guardDirtyClick } from "../lib/unsavedLeave";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { editorExitHref } from "../lib/editorBreadcrumb";
import { parentPath } from "../lib/paths";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, removeRecent, writeRecent } from "../lib/recent";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import type { RacksIndex, RunbookIndex } from "../hooks/useWorkspace";
import type { TreeNode } from "../types";

const EDIT_PREFIX = `${IPPLAN_HOME}/edit/`;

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

/** IP and VLAN plan routes: the library, Import CSV, and one editor per file. */
export function IpPlanPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const {
    tree,
    cableMaps: loadedMaps,
    circuitInventories: loadedInventories,
    runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites,
    bookmarks,
    favorites,
    saveBookmarks,
    loading,
    error,
    revision,
    refreshQuiet,
  } = useWorkspace();
  const cableMaps = loadedMaps ?? NO_CABLE_MAPS;
  const circuitInventories = loadedInventories ?? NO_CIRCUIT_INVENTORIES;
  const runbooks = (loadedRunbooks ?? NO_RUNBOOKS) as RunbookIndex[];
  const rackElevations = (loadedRacks ?? NO_RACKS) as RacksIndex[];
  const ipPlans = loadedIpPlans ?? NO_IPPLANS;
  const sites = loadedSites ?? NO_SITES;
  const { attentionCount, health } = useDiagramLintSummary(revision);
  const [query, setQuery] = useState("");
  const [folderDrag, setFolderDrag] = useState<CableFolderDrag | null>(null);
  const onFolderDrag = useCallback((drag: CableFolderDrag | null) => setFolderDrag(drag), []);
  const [namesOnly, setNamesOnly] = useState(false);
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
  }, [cableMaps, circuitInventories, diagrams, ipPlans, sites, rackElevations, runbooks]);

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
  }, [cableMaps, circuitInventories, diagrams, ipPlans, sites, rackElevations, runbooks, loading, recentCleared, recentRevision]);

  useEffect(() => {
    if (loading || recentCleared) return;
    writeRecent(localStorage, recent);
  }, [loading, recent, recentCleared]);

  const mode = location.pathname.startsWith(`${IPPLAN_HOME}/import`)
    ? "import"
    : location.pathname.startsWith(EDIT_PREFIX)
      ? "edit"
      : "start";
  const filePath = mode === "edit" ? decodeURIComponent(location.pathname.slice(EDIT_PREFIX.length)) : "";
  usePageTitle(mode === "edit" ? null : pageTitle(mode === "import" ? "Import an IP and VLAN plan" : "IP and VLAN plans"));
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

  const openCreate = (doc: IpPlanDocument) => {
    navigate(`${IPPLAN_HOME}/new`, { state: { ipPlan: doc } });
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
      title="Leave this IP and VLAN plan?"
      message="This IP and VLAN plan has unsaved edits. Leave without saving them?"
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

  if (mode === "edit") {
    return (
      <>
        <IpPlanEditor
          key={filePath}
          filePath={filePath}
          bookmarked={(favorites ?? []).includes(filePath)}
          exitHref={filePath && parentPath(filePath) ? editorExitHref(filePath, tree) : IPPLAN_HOME}
          onSaved={() => void refreshQuiet()}
          onDirty={setDirty}
        />
        {leaveDialog}
      </>
    );
  }

  return (
    <WorkspaceShell
      docs="ipplans"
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
          runbooks={runbooks}
          rackElevations={rackElevations}
          attentionCount={attentionCount}
          currentFolder="__ipplans__"
          search={query}
          namesOnly={namesOnly}
          onNamesOnly={setNamesOnly}
          onSearch={setQuery}
          onSelectFolder={(path) => depart(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => depart("/?trash=1")}
          cableCounts={cableCounts}
          circuitCounts={circuitCounts}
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
          <h1>{mode === "import" ? "Import an IP and VLAN plan from a table" : "IP and VLAN plans"}</h1>
          <HeaderActions className="page-header-actions" docs="ipplans" backToDashboard />
        </header>
        {mode === "start" && restoredNoticeFrom(location.state) ? <RestoredNotice name={restoredNoticeFrom(location.state)!} /> : null}
        {mode === "start" ? (
          <LibraryHealthContext.Provider value={health}>
            <IpPlanStart
              plans={ipPlans}
              query={query}
              namesOnly={namesOnly}
              onQuery={setQuery}
              tree={tree}
              favorites={favorites}
              loading={loading}
              error={error}
              onChanged={() => refreshQuiet()}
              onFolderDrag={onFolderDrag}
            />
          </LibraryHealthContext.Provider>
        ) : null}
        {mode === "import" ? <IpPlanImport onDraft={openCreate} /> : null}
      </main>
      {leaveDialog}
    </WorkspaceShell>
  );
}
