import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { dragLeftTarget, type DragPayload } from "../lib/drag";
import type { TreeNode } from "../types";
import { Brand } from "./Brand";
import { ReleaseNotice } from "./ReleaseNotice";
import { BookmarksDialog } from "./BookmarksDialog";
import { FolderTree } from "./FolderTree";
import { NavIcon, type NavIconName } from "./NavIcon";
import { RecentDialog } from "./RecentDialog";
import { StorageMeter } from "./StorageMeter";
import { SyncPanel } from "./SyncPanel";
import { readFlag, writeFlag, type BookmarkState } from "../lib/bookmarks";
import type { RecentEntry } from "../lib/recent";
import { useTrashCount } from "../hooks/useTrashCount";

function diagramHealthLinkLabel(count: number | null): string {
  if (count == null || count <= 0) return "Diagram health";
  return `Diagram health, ${count} ${count === 1 ? "issue" : "issues"}`;
}

const WORKSPACE_NAMES_KEY = "nerdgram.sidebar.workspaceNames";
const TOOLS_NAMES_KEY = "nerdgram.sidebar.toolsNames";

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function NavLabel({ icon, children }: { icon: NavIconName; children: ReactNode }) {
  return (
    <>
      <NavIcon name={icon} />
      <span className="nav-text">{children}</span>
    </>
  );
}

/** A number at the end of a row. It reads as `Recent (3)`. */
function NavCount({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="nav-count">
      <span className="visually-hidden"> (</span>
      {count}
      <span className="visually-hidden">)</span>
    </span>
  );
}

/** A section of links. Its heading switches between named rows and a row of icons, and every link stays in reach. */
function NavBlock({ id, title, storageKey, children }: { id: string; title: string; storageKey: string; children: ReactNode }) {
  const [names, setNames] = useState(() => readFlag(browserStorage(), storageKey, true));
  const toggle = () => {
    writeFlag(browserStorage(), storageKey, !names);
    setNames(!names);
  };
  return (
    <section className={`sidebar-block${names ? "" : " is-icons"}`} aria-labelledby={`${id}-heading`}>
      <div className="sidebar-block-head">
        <h2 id={`${id}-heading`} className="sidebar-block-title sidebar-section-title">
          {title}
        </h2>
        <button
          type="button"
          className="tree-chevron"
          aria-expanded={names}
          aria-controls={`${id}-links`}
          aria-label={`${title} names`}
          title={names ? "Show icons only" : "Show names"}
          onClick={toggle}
        />
      </div>
      <div className="nav-links" id={`${id}-links`}>
        {children}
      </div>
    </section>
  );
}

type SidebarProps = {
  tree: TreeNode[];
  bookmarks: BookmarkState;
  onBookmarks: (next: BookmarkState) => void;
  knownPaths: ReadonlySet<string>;
  recent: RecentEntry[];
  onClearRecent: () => void;
  onRemoveRecent: (path: string) => void;
  /** Cable maps in the library, so Recent can draw the same preview as the dashboard. */
  cableMaps?: readonly { path: string; preview?: string }[];
  /** Null until a check has run. A count is shown only when it is greater than zero. */
  attentionCount: number | null;
  currentFolder: string;
  search: string;
  onSearch: (value: string) => void;
  namesOnly?: boolean;
  onNamesOnly?: (value: boolean) => void;
  onSelectFolder: (path: string) => void;
  onNewFolder?: () => void;
  /** Items in the trash. Leave it out and the sidebar loads the count itself. */
  trashCount?: number;
  trashActive?: boolean;
  onOpenTrash?: () => void;
  dropHighlight?: { path: string; valid: boolean } | null;
  onFolderDragOver?: (path: string, event: DragPayload) => void;
  onFolderDragLeave?: () => void;
  onFolderDrop?: (path: string, event: DragPayload) => void;
  /** True while a dragged item is over Trash. */
  trashHighlight?: boolean;
  onTrashDragOver?: (event: DragPayload) => void;
  onTrashDragLeave?: () => void;
  onTrashDrop?: (event: DragPayload) => void;
  healthActive?: boolean;
  /** Direct cable maps in each folder. The tree shows a count only when a folder has one. */
  cableCounts?: ReadonlyMap<string, number>;
  /** Circuit inventories in the library, so Recent can draw their card preview. */
  circuitInventories?: readonly { path: string; preview?: string }[];
  /** Direct circuit inventories in each folder. */
  circuitCounts?: ReadonlyMap<string, number>;
  /** Change runbooks in the library, so Recent can draw their card preview. */
  runbooks?: readonly { path: string; preview?: string }[];
  /** Direct change runbooks in each folder. */
  runbookCounts?: ReadonlyMap<string, number>;
  /** Rack elevations in the library, so Recent can draw their card preview. */
  rackElevations?: readonly { path: string; preview?: string }[];
  /** Direct rack elevations in each folder. */
  rackCounts?: ReadonlyMap<string, number>;
  /** IP and VLAN plans in the library, so Recent can draw their card preview. */
  ipPlans?: readonly { path: string; preview?: string }[];
  sites?: readonly { path: string; preview?: string }[];
  /** Direct IP and VLAN plans in each folder. */
  ipPlanCounts?: ReadonlyMap<string, number>;
  siteCounts?: ReadonlyMap<string, number>;
};

export function Sidebar({
  tree,
  bookmarks,
  onBookmarks,
  knownPaths,
  recent,
  onClearRecent,
  onRemoveRecent,
  cableMaps,
  attentionCount,
  currentFolder,
  search,
  onSearch,
  namesOnly = false,
  onNamesOnly,
  onSelectFolder,
  onNewFolder,
  trashCount,
  trashActive = false,
  onOpenTrash,
  dropHighlight = null,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
  trashHighlight = false,
  onTrashDragOver,
  onTrashDragLeave,
  onTrashDrop,
  healthActive = false,
  cableCounts,
  circuitInventories,
  circuitCounts,
  runbooks,
  runbookCounts,
  rackElevations,
  rackCounts,
  ipPlans,
  sites,
  ipPlanCounts,
  siteCounts,
}: SidebarProps) {
  const pathname = useLocation().pathname;
  // The dashboard passes its own count. Every other page with this sidebar loads it here.
  const loadedTrashCount = useTrashCount(trashCount === undefined, tree);
  const shownTrashCount = trashCount ?? loadedTrashCount;
  const impactActive = pathname === "/impact";
  const editingActive = pathname === "/editing";
  const configActive = pathname === "/tools/config";
  const cableActive = pathname.startsWith("/tools/cables");
  const circuitsActive = pathname.startsWith("/tools/circuits");
  const runbooksActive = pathname.startsWith("/tools/runbooks");
  const racksActive = pathname.startsWith("/tools/racks");
  const ipPlansActive = pathname.startsWith("/tools/ipplans");
  const sitesActive = pathname.startsWith("/tools/sites");
  const settingsActive = pathname === "/settings";
  const templatesActive = pathname === "/templates";
  const referenceActive = pathname === "/reference";
  const dashboardActive = pathname === "/" && currentFolder === "" && !trashActive && !healthActive;
  const [recentDialogOpen, setRecentDialogOpen] = useState(false);
  const [bookmarksDialogOpen, setBookmarksDialogOpen] = useState(false);
  const recentWas = useRef(recent.length);
  const bookmarked = useMemo(() => new Set(bookmarks.items.map((item) => item.path)), [bookmarks.items]);
  const cablePreviews = useMemo(() => {
    const previews = new Map<string, string>();
    for (const map of cableMaps ?? []) {
      if (map.preview) previews.set(map.path, map.preview);
    }
    for (const inventory of circuitInventories ?? []) {
      if (inventory.preview) previews.set(inventory.path, inventory.preview);
    }
    for (const runbook of runbooks ?? []) {
      if (runbook.preview) previews.set(runbook.path, runbook.preview);
    }
    for (const elevation of rackElevations ?? []) {
      if (elevation.preview) previews.set(elevation.path, elevation.preview);
    }
    for (const plan of ipPlans ?? []) {
      if (plan.preview) previews.set(plan.path, plan.preview);
    }
    for (const site of sites ?? []) {
      if (site.preview) previews.set(site.path, site.preview);
    }
    return previews;
  }, [cableMaps, circuitInventories, ipPlans, sites, rackElevations, runbooks]);
  useEffect(() => {
    if (recentDialogOpen && recentWas.current > 0 && recent.length === 0) {
      setRecentDialogOpen(false);
    }
    recentWas.current = recent.length;
  }, [recent.length, recentDialogOpen]);
  const rootDrop =
    dropHighlight?.path === ""
      ? dropHighlight.valid
        ? " drop-valid"
        : " drop-invalid"
      : "";
  return (
    <aside className="sidebar">
      <Link to="/" onClick={() => onSelectFolder("")}>
        <Brand />
      </Link>
      <ReleaseNotice />

      <div className="search-box">
        <span aria-hidden="true">⌕</span>
        <input
          id="diagram-search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search"
          aria-label="Search"
        />
      </div>
      <label className="search-option">
        <input
          type="checkbox"
          checked={namesOnly}
          onChange={(event) => onNamesOnly?.(event.target.checked)}
        />
        Names only
      </label>
      <nav className="nav-section" aria-label="Navigation">
        <NavBlock id="workspace" title="Workspace" storageKey={WORKSPACE_NAMES_KEY}>
          <button
            type="button"
            className={`nav-link${dashboardActive ? " active" : ""}${rootDrop}`}
            title="Dashboard"
            onClick={() => onSelectFolder("")}
            onDragOver={onFolderDragOver ? (event) => onFolderDragOver("", event) : undefined}
            onDragLeave={
              onFolderDragLeave
                ? (event) => {
                    if (dragLeftTarget(event)) onFolderDragLeave();
                  }
                : undefined
            }
            onDrop={onFolderDrop ? (event) => onFolderDrop("", event) : undefined}
          >
            <NavLabel icon="dashboard">Dashboard</NavLabel>
          </button>
          <button
            type="button"
            className="nav-link"
            title="Recent"
            aria-haspopup="dialog"
            aria-expanded={recentDialogOpen}
            onClick={() => setRecentDialogOpen(true)}
          >
            <NavLabel icon="recent">Recent</NavLabel>
            <NavCount count={recent.length} />
          </button>
          <button
            type="button"
            className="nav-link"
            title="Bookmarks"
            aria-haspopup="dialog"
            aria-expanded={bookmarksDialogOpen}
            onClick={() => setBookmarksDialogOpen(true)}
          >
            <NavLabel icon="bookmarks">Bookmarks</NavLabel>
            <NavCount count={bookmarks.items.length} />
          </button>
          <Link className={`nav-link${templatesActive ? " active" : ""}`} to="/templates" title="Template gallery">
            <NavLabel icon="templates">Template gallery</NavLabel>
          </Link>
        </NavBlock>
        <NavBlock id="tools" title="Tools" storageKey={TOOLS_NAMES_KEY}>
          <Link className={`nav-link${cableActive ? " active" : ""}`} to="/tools/cables" title="Cable map">
            <NavLabel icon="cables">Cable map</NavLabel>
          </Link>
          <Link className={`nav-link${circuitsActive ? " active" : ""}`} to="/tools/circuits" title="Circuit inventory">
            <NavLabel icon="circuits">Circuit inventory</NavLabel>
          </Link>
          <Link className={`nav-link${runbooksActive ? " active" : ""}`} to="/tools/runbooks" title="Change runbook">
            <NavLabel icon="runbooks">Change runbook</NavLabel>
          </Link>
          <Link className={`nav-link${racksActive ? " active" : ""}`} to="/tools/racks" title="Rack elevation">
            <NavLabel icon="racks">Rack elevation</NavLabel>
          </Link>
          <Link className={`nav-link${ipPlansActive ? " active" : ""}`} to="/tools/ipplans" title="IP and VLAN plan">
            <NavLabel icon="ipplans">IP and VLAN plan</NavLabel>
          </Link>
          <Link className={`nav-link${sitesActive ? " active" : ""}`} to="/tools/sites" title="Site package">
            <NavLabel icon="sites">Site package</NavLabel>
          </Link>
          <Link className={`nav-link${configActive ? " active" : ""}`} to="/tools/config" title="Config explorer">
            <NavLabel icon="config">Config explorer</NavLabel>
          </Link>
          <Link className={`nav-link${impactActive ? " active" : ""}`} to="/impact" title="Impact view">
            <NavLabel icon="impact">Impact view</NavLabel>
          </Link>
          <Link
            className={`nav-link nav-link-health${healthActive ? " active" : ""}`}
            to="/health"
            title="Diagram health"
            aria-label={diagramHealthLinkLabel(attentionCount)}
          >
            <NavLabel icon="health">Diagram health</NavLabel>
            {attentionCount != null && attentionCount > 0 ? (
              <span className="attention-badge" aria-hidden="true">
                <NavCount count={attentionCount} />
              </span>
            ) : null}
          </Link>
          <Link className={`nav-link${editingActive ? " active" : ""}`} to="/editing" title="Who's editing">
            <NavLabel icon="editing">Who's editing</NavLabel>
          </Link>
        </NavBlock>
      </nav>
      <div className="sidebar-split" role="separator" />
      <FolderTree
        nodes={tree}
        currentPath={currentFolder}
        onSelectFolder={onSelectFolder}
        onNewFolder={onNewFolder}
        dropHighlight={dropHighlight}
        onFolderDragOver={onFolderDragOver}
        onFolderDragLeave={onFolderDragLeave}
        onFolderDrop={onFolderDrop}
        cableCounts={cableCounts}
        circuitCounts={circuitCounts}
        runbookCounts={runbookCounts}
        rackCounts={rackCounts}
        ipPlanCounts={ipPlanCounts}
        siteCounts={siteCounts}
        bookmarked={bookmarked}
      />
      <SyncPanel />

      <nav className="sidebar-foot" aria-label="Storage, reference, settings, and trash">
        <StorageMeter reloadKey={tree} />
        <Link className={`nav-link${referenceActive ? " active" : ""}`} to="/reference" target="_blank" rel="noopener" title="Syntax reference">
          <NavIcon name="reference" />
          <span className="nav-text">
            Syntax<span className="visually-hidden"> reference</span>
          </span>
        </Link>
        <Link className={`nav-link${settingsActive ? " active" : ""}`} to="/settings">
          <NavLabel icon="settings">Settings</NavLabel>
        </Link>
        <button
          type="button"
          className={`nav-link${trashActive ? " active" : ""}${trashHighlight ? " drop-valid" : ""}`}
          onClick={() => onOpenTrash?.()}
          onDragOver={onTrashDragOver}
          onDragLeave={
            onTrashDragLeave
              ? (event) => {
                  if (dragLeftTarget(event)) onTrashDragLeave();
                }
              : undefined
          }
          onDrop={onTrashDrop}
        >
          <NavLabel icon="trash">Trash{shownTrashCount > 0 ? ` (${shownTrashCount})` : ""}</NavLabel>
        </button>
      </nav>

      {recentDialogOpen && (
        <RecentDialog
          recent={recent}
          cablePreviews={cablePreviews}
          bookmarked={bookmarked}
          onClear={onClearRecent}
          onRemove={onRemoveRecent}
          onClose={() => setRecentDialogOpen(false)}
        />
      )}
      {bookmarksDialogOpen && (
        <BookmarksDialog
          bookmarks={bookmarks}
          knownPaths={knownPaths}
          onChange={onBookmarks}
          onClose={() => setBookmarksDialogOpen(false)}
        />
      )}

    </aside>
  );
}
