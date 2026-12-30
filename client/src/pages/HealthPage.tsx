import { useEffect, useMemo, useState } from "react";
import { MoreButton } from "../components/MoreButton";
import { useLibraryActions } from "../lib/libraryActionsContext";
import { onLibraryChange } from "../lib/libraryChange";
import { libraryContextMenu } from "../lib/libraryMenu";
import { listedFileItems } from "../lib/libraryMenuItems";
import { libraryEditHref } from "../lib/circuitPaths";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api";
import { HeaderActions } from "../components/HeaderActions";
import { RepairLinksDialog } from "../components/RepairLinksDialog";
import { Sidebar } from "../components/Sidebar";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { useCommandHost } from "../components/commandPaletteContext";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useWorkspace } from "../hooks/useWorkspace";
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
import { NO_CIRCUIT_INVENTORIES } from "../lib/circuitPaths";
import { findingsFromDocuments, findingsFromLint, groupDiagramChecks, mutedWarningNote, type DiagramCheckFinding } from "../lib/diagramChecks";
import { formatProblem } from "../lib/problemText";
import { DASHBOARD_FIND_KINDS, KIND_LABELS, fileKind, targetSearch } from "../lib/valueFindMatches";
import type { FindKind } from "../../../server/src/valueFind.ts";
import { usePageTitle } from "../hooks/usePageTitle";
import { pageTitle } from "../lib/pageTitle";
import { editorHref } from "../lib/diagramSearch";
import { displayName } from "../lib/paths";
import { readRecent, writeRecent, pruneRecent, removeRecent, type RecentEntry } from "../lib/recent";
import { EMPTY_BOOKMARKS } from "../lib/bookmarks";
import type { UnreadableDiagram } from "../../../server/src/readError.ts";
import { infoIssues } from "../lib/dataFolderNotice";
import type { DataHealthIssue } from "../types";
import { DataFolderNotes } from "../components/DataHealthNotice";
import { formatDateTime, relativeAgo } from "../lib/formatTime";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";

/** The kinds in the Type filter, in the order the dashboard lists them. */
const HEALTH_KINDS: readonly FindKind[] = ["diagram", ...DASHBOARD_FIND_KINDS];

/** Where a finding opens: a diagram on its line, a document on its row. */
function findingHref(item: DiagramCheckFinding): string {
  return item.where === undefined ? editorHref(item.path, item.line, "") : libraryEditHref(item.path) + targetSearch(item.target);
}

type SeverityFilter = "all" | "errors" | "warnings" | "unreadable" | "muted";

function browserStore(): Storage {
  return window.localStorage;
}

export function HealthPage() {
  useDateTimeFormat();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const sidebar = useSidebarWidth();
  const { tree, cableMaps: loadedMaps, circuitInventories: loadedInventories, runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites, bookmarks, saveBookmarks, loading } = useWorkspace();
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
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(browserStore()));
  const [findings, setFindings] = useState<DiagramCheckFinding[] | null>(null);
  const [unreadable, setUnreadable] = useState<UnreadableDiagram[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [checked, setChecked] = useState<number | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [checkedNow, setCheckedNow] = useState<number | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [folder, setFolder] = useState("");
  const [kind, setKind] = useState<FindKind | "">("");
  const [query, setQuery] = useState(params.get("path") ?? "");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [repairOpen, setRepairOpen] = useState(false);
  const [pass, setPass] = useState(0);
  const [folderNotes, setFolderNotes] = useState<DataHealthIssue[]>([]);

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

  useEffect(() => {
    let cancelled = false;
    void api
      .doctor()
      .then((report) => {
        if (!cancelled) setFolderNotes(infoIssues(report.issues));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setChecking(true);
    void api.diagramLint().then(
      (result) => {
        if (cancelled) return;
        const documents = result.documents;
        setFindings([...findingsFromLint(result), ...findingsFromDocuments(documents?.items ?? [])]);
        setUnreadable([...(result.unreadable ?? []), ...(documents?.unreadable ?? [])]);
        setMuted([...(result.muted ?? []), ...(documents?.muted ?? [])]);
        setChecked(result.checked + (documents?.checked ?? 0));
        const stamp = result.cachedAt ?? new Date().toISOString();
        setCheckedAt(stamp);
        setCheckedNow(Date.now());
        setError(null);
        setChecking(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not check the library");
        setChecking(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pass]);

  const knownPaths = useMemo(() => {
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
    return paths;
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks, tree]);

  useEffect(() => {
    if (loading) return;
    const pruned = pruneRecent(readRecent(browserStore()), knownPaths);
    writeRecent(browserStore(), pruned);
    setRecent(pruned);
  }, [knownPaths, loading]);

  const folders = useMemo(() => {
    const names: string[] = [];
    const walk = (nodes: typeof tree) => {
      for (const node of nodes) {
        if (node.type === "folder") {
          names.push(node.path);
          if (node.children) walk(node.children);
        }
      }
    };
    walk(tree);
    return names.sort();
  }, [tree]);

  const library = useLibraryActions();
  const bookmarked = new Set((bookmarks ?? EMPTY_BOOKMARKS).items.map((item) => item.path));
  const menuItems = (path: string) => () =>
    library ? listedFileItems(library, path, bookmarked.has(path), () => navigate(libraryEditHref(path))) : [];
  useEffect(() => onLibraryChange(() => setPass((value) => value + 1)), []);

  const inFolder = (filePath: string) => !folder || filePath === folder || filePath.startsWith(`${folder}/`);
  const matchesName = (filePath: string) => {
    if (kind && fileKind(filePath) !== kind) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return filePath.toLowerCase().includes(needle) || displayName(filePath).toLowerCase().includes(needle);
  };

  const visibleFindings = (findings ?? []).filter((item) => {
    if (!inFolder(item.path) || !matchesName(item.path)) return false;
    if (severity === "errors") return item.severity === "error";
    if (severity === "warnings") return item.severity === "warning";
    if (severity === "unreadable" || severity === "muted") return false;
    return true;
  });
  const groups = groupDiagramChecks(visibleFindings).sort((a, b) => {
    const rank = (items: DiagramCheckFinding[]) => (items.some((item) => item.severity === "error") ? 0 : 1);
    const score = rank(a.findings) - rank(b.findings);
    return score !== 0 ? score : a.path.localeCompare(b.path);
  });
  const visibleUnreadable = unreadable.filter((item) => inFolder(item.path) && matchesName(item.path));
  const visibleMuted = muted.filter((item) => inFolder(item) && matchesName(item));
  const errorCount = (findings ?? []).filter((item) => item.severity === "error").length;
  const warningCount = (findings ?? []).filter((item) => item.severity === "warning").length;
  const attentionFiles = new Set((findings ?? []).map((item) => item.path)).size;
  usePageTitle(pageTitle("Diagram health"));
  const showUnreadable = severity === "all" || severity === "unreadable";
  const showMuted = severity === "all" || severity === "muted";
  const showFindings = severity !== "unreadable" && severity !== "muted";
  const nothing =
    findings != null &&
    visibleFindings.length === 0 &&
    (severity === "unreadable" ? visibleUnreadable.length === 0 : true) &&
    (severity === "muted" ? visibleMuted.length === 0 : true) &&
    (severity === "all" ? visibleUnreadable.length === 0 : true);
  const canRepair = (findings ?? []).some((item) => item.ruleId === "broken-click");
  const allCollapsed = groups.length > 0 && groups.every((group) => collapsed.has(group.path));
  const noneCollapsed = collapsed.size === 0;

  return (
    <WorkspaceShell
      docs="health"
      width={sidebar}
      sidebar={
        <Sidebar
          tree={tree}
          bookmarks={bookmarks ?? EMPTY_BOOKMARKS}
          onBookmarks={(next) => void saveBookmarks(next)}
          knownPaths={knownPaths}
          recent={recent}
          onClearRecent={() => {
            writeRecent(browserStore(), []);
            setRecent([]);
          }}
          onRemoveRecent={(path) => {
            setRecent((current) => {
              const next = removeRecent(current, path);
              writeRecent(browserStore(), next);
              return next;
            });
          }}
          cableMaps={cableMaps}
          attentionCount={findings == null ? null : attentionFiles}
          currentFolder="__health__"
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
          healthActive
          search=""
          onSearch={() => navigate("/")}
          onSelectFolder={(path) => navigate(path ? `/?folder=${encodeURIComponent(path)}` : "/")}
          onOpenTrash={() => navigate("/")}
        />
      }
    >
      <main className="health-page">
        <header className="health-head">
          <div>
            <h1>Diagram health</h1>
            <p className="reference-meta">Every diagram and document in the library, checked when you open this page.</p>
          </div>
          <HeaderActions className="header-actions" docs="health" backToDashboard />
        </header>
        <DataFolderNotes notes={folderNotes} />
        <div className="health-toolbar">
          <Link className="btn btn-ghost" to="/settings#diagram-checks">
            Rule settings
          </Link>
        </div>
        <section className="health-strip" aria-label="Check summary">
          <span>{checked == null ? "—" : checked} checked</span>
          <span>{findings == null ? "—" : `${errorCount} ${errorCount === 1 ? "error" : "errors"}`}</span>
          <span>{findings == null ? "—" : `${warningCount} ${warningCount === 1 ? "warning" : "warnings"}`}</span>
          <span>{findings == null ? "—" : unreadable.length} unreadable</span>
          <span>{findings == null ? "—" : muted.length} muted</span>
          <span
            title={checkedAt ? formatDateTime(checkedAt) : undefined}
          >
            {checking
              ? "Checking…"
              : checkedAt && checkedNow != null
                ? relativeAgo(checkedNow, new Date(checkedAt).getTime(), "Checked")
                : "Not checked yet"}
          </span>
          <button type="button" className="btn btn-primary" onClick={() => setPass((value) => value + 1)} disabled={checking}>
            Check again
          </button>
        </section>
        <div className="health-filters">
          <label>
            Severity
            <select aria-label="Severity" value={severity} onChange={(event) => setSeverity(event.target.value as SeverityFilter)}>
              <option value="all">All</option>
              <option value="errors">Errors</option>
              <option value="warnings">Warnings</option>
              <option value="unreadable">Unreadable</option>
              <option value="muted">Muted</option>
            </select>
          </label>
          <label>
            Type
            <select aria-label="Type" value={kind} onChange={(event) => setKind(event.target.value as FindKind | "")}>
              <option value="">All types</option>
              {HEALTH_KINDS.map((item) => (
                <option key={item} value={item}>
                  {KIND_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Folder
            <select aria-label="Folder" value={folder} onChange={(event) => setFolder(event.target.value)}>
              <option value="">All folders</option>
              {folders.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="health-search">
            Name
            <input aria-label="Filter by name" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by name" />
          </label>
        </div>
        {error ? <div className="error-banner">{error}</div> : null}
        {findings == null && !checking ? (
          <div className="empty-state">
            <p>Not checked yet.</p>
          </div>
        ) : null}
        {findings != null && nothing && !checking ? (
          <div className="empty-state attention-clear">
            <span className="attention-check" aria-hidden="true">
              ✓
            </span>
            <p>{kind || folder || query.trim() || severity !== "all" ? "Nothing to show with these filters." : "Everything looks good."}</p>
          </div>
        ) : null}
        {groups.length > 0 && showFindings ? (
          <div className="health-groups-head">
            <div className="tree-fold-control" role="group" aria-label="Finding groups">
              <button
                type="button"
                className="tree-fold-button"
                aria-disabled={noneCollapsed}
                onClick={() => {
                  if (!noneCollapsed) setCollapsed(new Set());
                }}
              >
                Expand all
              </button>
              <button
                type="button"
                className="tree-fold-button"
                aria-disabled={allCollapsed}
                onClick={() => {
                  if (!allCollapsed) setCollapsed(new Set(groups.map((group) => group.path)));
                }}
              >
                Collapse all
              </button>
            </div>
            {canRepair ? (
              <button type="button" className="btn btn-ghost" onClick={() => setRepairOpen(true)}>
                Repair links
              </button>
            ) : null}
          </div>
        ) : null}
        {showUnreadable && visibleUnreadable.length > 0 ? (
          <ul className="diagram-checks-unreadable">
            {visibleUnreadable.map((item) => (
              <li key={item.path}>{item.message}</li>
            ))}
          </ul>
        ) : null}
        {showMuted && visibleMuted.length > 0 ? (
          <p className="muted-warnings-note">
            {mutedWarningNote(visibleMuted.length)}{" "}
            {visibleMuted.map((item) => (
              <span key={item} className="health-muted-file" onContextMenu={libraryContextMenu(displayName(item), menuItems(item))}>
                <Link to={libraryEditHref(item)}>{displayName(item)}</Link>
                {library ? <MoreButton label={displayName(item)} items={menuItems(item)} /> : null}
              </span>
            ))}
          </p>
        ) : null}
        {showFindings
          ? groups.map((group) => {
              const open = !collapsed.has(group.path);
              return (
                <section
                  key={group.path}
                  className="health-group"
                  onContextMenu={libraryContextMenu(displayName(group.path), menuItems(group.path))}
                >
                  <div className="health-group-head">
                  <button
                    type="button"
                    className="health-group-toggle"
                    aria-expanded={open}
                    onClick={() =>
                      setCollapsed((current) => {
                        const next = new Set(current);
                        if (next.has(group.path)) next.delete(group.path);
                        else next.add(group.path);
                        return next;
                      })
                    }
                  >
                    {displayName(group.path)}
                    <span>
                      {KIND_LABELS[fileKind(group.path)]} · {group.path}
                    </span>
                  </button>
                  {library ? <MoreButton label={displayName(group.path)} items={menuItems(group.path)} /> : null}
                  </div>
                  {open ? (
                    <ul>
                      {group.findings.map((item, index) => {
                        const view = formatProblem(item);
                        return (
                        <li key={`${item.ruleId}-${item.line}-${index}`}>
                          <Link className="health-finding" to={findingHref(item)} title={view.title || undefined}>
                            <span className={`diagram-checks-severity ${item.severity}`}>
                              {item.severity === "error" ? "Error" : "Warning"}
                            </span>
                            {item.where === "" ? null : (
                              <span className="health-finding-where">{item.where === undefined ? view.where : `${item.where}:`}</span>
                            )}
                            <span className="health-finding-message">{view.message}</span>
                          </Link>
                        </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </section>
              );
            })
          : null}
        {repairOpen ? (
          <RepairLinksDialog
            onClose={() => setRepairOpen(false)}
            onApplied={() => {
              setRepairOpen(false);
              setPass((value) => value + 1);
            }}
          />
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
