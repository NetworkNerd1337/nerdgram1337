import { useEffect, useMemo, useState } from "react";
import { MoreButton } from "../components/MoreButton";
import { useLibraryActions } from "../lib/libraryActionsContext";
import { onLibraryChange } from "../lib/libraryChange";
import { libraryContextMenu } from "../lib/libraryMenu";
import { listedFileItems } from "../lib/libraryMenuItems";
import { displayName } from "../lib/paths";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { useWorkspace } from "../hooks/useWorkspace";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import { NO_CABLE_MAPS } from "../lib/cablePaths";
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
import { NO_CIRCUIT_INVENTORIES, libraryEditHref } from "../lib/circuitPaths";
import { formatDateTime } from "../lib/formatTime";
import { pageTitle } from "../lib/pageTitle";
import { pruneRecent, readRecent, removeRecent, writeRecent } from "../lib/recent";

type EditorRow = {
  path: string;
  instanceName: string;
  hostname: string;
  instanceId: string;
  /** Empty when the lock was written by 3.2.10 or earlier. */
  appVersion?: string;
  acquiredAt: string;
  stale: boolean;
};

export function EditorsPage() {
  useDateTimeFormat();
  usePageTitle(pageTitle("Who's editing"));
  const navigate = useNavigate();
  const sidebar = useSidebarWidth();
  const { tree, cableMaps: loadedMaps, circuitInventories: loadedInventories, runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites, bookmarks, saveBookmarks, loading, revision } = useWorkspace();
  const { attentionCount } = useDiagramLintSummary(revision);
  const cableMaps = loadedMaps ?? NO_CABLE_MAPS;
  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const circuitInventories = loadedInventories ?? NO_CIRCUIT_INVENTORIES;
  const runbooks = loadedRunbooks ?? NO_RUNBOOKS;
  const rackElevations = loadedRacks ?? NO_RACKS;
  const ipPlans = loadedIpPlans ?? NO_IPPLANS;
  const sites = loadedSites ?? NO_SITES;
  const circuitCounts = useMemo(() => circuitCountsByFolder(circuitInventories), [circuitInventories]);
  const runbookCounts = useMemo(() => runbookCountsByFolder(runbooks), [runbooks]);
  const rackCounts = useMemo(() => racksCountsByFolder(rackElevations), [rackElevations]);
  const ipPlanCounts = useMemo(() => ipPlanCountsByFolder(ipPlans), [ipPlans]);
  const siteCounts = useMemo(() => siteCountsByFolder(sites), [sites]);
  const [recentCleared, setRecentCleared] = useState(false);
  const [recentRevision, setRecentRevision] = useState(0);
  const [rows, setRows] = useState<EditorRow[] | null>(null);
  const [error, setError] = useState("");
  const library = useLibraryActions();
  const bookmarked = new Set((bookmarks ?? EMPTY_BOOKMARKS).items.map((item) => item.path));
  useCommandHost({
    route: "other",
    actions: {},
    items: [],
    trashItems: [],
    hasPreview: false,
    autoUpdate: false,
    readOnly: true,
    conflictOpen: false,
  });

  const recent = useMemo(() => {
    if (recentCleared) return [];
    const stored = readRecent(window.localStorage);
    // recentRevision only changes after one item is removed. It is never negative.
    if (loading || recentRevision < 0) return stored;
    const paths = new Set<string>();
    const walk = (nodes: typeof tree) => {
      for (const node of nodes) {
        if (node.type === "file") paths.add(node.path);
        if (node.children) walk(node.children);
      }
    };
    walk(tree);
    for (const map of cableMaps) paths.add(map.path);
    for (const inventory of circuitInventories) paths.add(inventory.path);
    for (const runbook of runbooks) paths.add(runbook.path);
    for (const elevation of rackElevations) paths.add(elevation.path);
    for (const plan of ipPlans) paths.add(plan.path);
    for (const site of sites) paths.add(site.path);
    return pruneRecent(stored, paths);
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, loading, recentCleared, recentRevision, tree]);

  useEffect(() => {
    if (loading || recentCleared) return;
    writeRecent(window.localStorage, recent);
  }, [loading, recent, recentCleared]);

  useEffect(() => {
    let timer = 0;
    let cancelled = false;
    const load = () => {
      void api
        .editors()
        .then((result) => {
          if (!cancelled) {
            setRows(result.editors);
            setError("");
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not read editor locks.");
        });
    };
    load();
    timer = window.setInterval(load, 15_000);
    const stopListening = onLibraryChange(load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stopListening();
    };
  }, []);

  return (
    <WorkspaceShell
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={new Set<string>()}
          recent={recent}
          onClearRecent={() => {
            writeRecent(window.localStorage, []);
            setRecentCleared(true);
          }}
          onRemoveRecent={(path) => {
            writeRecent(window.localStorage, removeRecent(readRecent(window.localStorage), path));
            setRecentRevision((value) => value + 1);
          }}
          cableMaps={cableMaps}
          attentionCount={attentionCount}
          currentFolder="__editing__"
          search=""
          onSearch={() => navigate("/")}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/")}
          cableCounts={cableCounts}
          circuitInventories={circuitInventories}
          circuitCounts={circuitCounts}
          runbooks={runbooks}
          rackElevations={rackElevations}
          runbookCounts={runbookCounts}
          rackCounts={rackCounts}
          ipPlans={ipPlans}
          sites={sites}
          ipPlanCounts={ipPlanCounts}
          siteCounts={siteCounts}
        />
      }
      width={sidebar}
      docs="editing"
    >
      <main className="main editors-page">
        <header className="page-header">
          <h1>Who's editing</h1>
          <HeaderActions docs="editing" backToDashboard />
        </header>
        <p className="sidebar-hint">
          Open diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages in this library. The list is read from the editor locks and does not take or break a lock.
        </p>
        {error ? <p className="error-banner">{error}</p> : null}
        {rows && rows.length === 0 ? <div className="empty-state">Nothing is open.</div> : null}
        {rows && rows.length > 0 ? (
          <table className="editors-table">
            <thead>
              <tr>
                <th>File</th>
                <th>Instance</th>
                <th>Release</th>
                <th>Opened</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const name = displayName(row.path);
                const menuItems = () =>
                  library
                    ? listedFileItems(library, row.path, bookmarked.has(row.path), () => navigate(libraryEditHref(row.path)))
                    : [];
                return (
                <tr key={`${row.path}:${row.instanceId}:${row.acquiredAt}`} onContextMenu={libraryContextMenu(name, menuItems)}>
                  <td className="editors-file">
                    <Link to={libraryEditHref(row.path)}>
                      {row.path.replace(/\.cablemap\.json$/i, "").replace(/\.circuits\.json$/i, "").replace(/\.runbook\.json$/i, "").replace(/\.mmd$/i, "")}
                    </Link>
                    {library ? <MoreButton label={name} items={menuItems} /> : null}
                  </td>
                  <td>
                    {row.instanceName}
                    {row.hostname && row.hostname !== row.instanceName ? ` (${row.hostname})` : ""}
                  </td>
                  <td>{row.appVersion || "Older release"}</td>
                  <td>{formatDateTime(row.acquiredAt)}</td>
                  <td>{row.stale ? "Stale" : "Editing"}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
