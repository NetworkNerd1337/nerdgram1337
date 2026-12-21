import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { dragLeftTarget, type DragPayload } from "../lib/drag";
import type { TreeNode } from "../types";
import { Brand } from "./Brand";
import { ReleaseNotice } from "./ReleaseNotice";
import { BookmarksDialog } from "./BookmarksDialog";
import { FolderTree } from "./FolderTree";
import { RecentDialog } from "./RecentDialog";
import { type BookmarkState } from "../lib/bookmarks";
import type { RecentEntry } from "../lib/recent";
import { useTrashCount } from "../hooks/useTrashCount";

function diagramHealthLinkLabel(count: number | null): string {
  if (count == null || count <= 0) return "Diagram health";
  return `Diagram health, ${count} ${count === 1 ? "issue" : "issues"}`;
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
  onTrashDragOver?: (event: DragPayload) => void;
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
  /** Direct IP and VLAN plans in each folder. */
  ipPlanCounts?: ReadonlyMap<string, number>;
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
  onTrashDragOver,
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
  ipPlanCounts,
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
  const settingsActive = pathname === "/settings";
  const templatesActive = pathname === "/templates";
  const referenceActive = pathname === "/reference";
  const dashboardActive = pathname === "/" && currentFolder === "" && !trashActive && !healthActive;
  const [recentDialogOpen, setRecentDialogOpen] = useState(false);
  const [bookmarksDialogOpen, setBookmarksDialogOpen] = useState(false);
  const recentWas = useRef(recent.length);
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
    return previews;
  }, [cableMaps, circuitInventories, ipPlans, rackElevations, runbooks]);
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
        <section className="sidebar-block" aria-labelledby="workspace-heading">
          <div className="sidebar-block-head">
            <h2 id="workspace-heading" className="sidebar-block-title sidebar-section-title">Workspace</h2>
          </div>
        <button
          type="button"
          className={`nav-link${dashboardActive ? " active" : ""}${rootDrop}`}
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
          Dashboard
        </button>
        <button
          type="button"
          className="nav-link"
          aria-haspopup="dialog"
          aria-expanded={recentDialogOpen}
          onClick={() => setRecentDialogOpen(true)}
        >
          Recent{recent.length > 0 ? ` (${recent.length})` : ""}
        </button>
        <button
          type="button"
          className="nav-link"
          aria-haspopup="dialog"
          aria-expanded={bookmarksDialogOpen}
          onClick={() => setBookmarksDialogOpen(true)}
        >
          Bookmarks{bookmarks.items.length > 0 ? ` (${bookmarks.items.length})` : ""}
        </button>
        <Link className={`nav-link${templatesActive ? " active" : ""}`} to="/templates">
          Template gallery
        </Link>
        <Link className={`nav-link${referenceActive ? " active" : ""}`} to="/reference" target="_blank" rel="noopener">
          Syntax reference
        </Link>
        <Link className={`nav-link${settingsActive ? " active" : ""}`} to="/settings">
          Settings
        </Link>
        <button
          type="button"
          className={`nav-link${trashActive ? " active" : ""}`}
          onClick={() => onOpenTrash?.()}
          onDragOver={onTrashDragOver}
          onDrop={onTrashDrop}
        >
          Trash{shownTrashCount > 0 ? ` (${shownTrashCount})` : ""}
        </button>
        </section>
        <section className="sidebar-block" aria-labelledby="tools-heading">
          <div className="sidebar-block-head">
            <h2 id="tools-heading" className="sidebar-block-title sidebar-section-title">Tools</h2>
          </div>
          <Link className={`nav-link${cableActive ? " active" : ""}`} to="/tools/cables">
            Cable map
          </Link>
          <Link className={`nav-link${circuitsActive ? " active" : ""}`} to="/tools/circuits">
            Circuit inventory
          </Link>
          <Link className={`nav-link${runbooksActive ? " active" : ""}`} to="/tools/runbooks">
            Change runbook
          </Link>
          <Link className={`nav-link${racksActive ? " active" : ""}`} to="/tools/racks">
            Rack elevation
          </Link>
          <Link className={`nav-link${ipPlansActive ? " active" : ""}`} to="/tools/ipplans">
            IP and VLAN plan
          </Link>
          <Link className={`nav-link${configActive ? " active" : ""}`} to="/tools/config">
            Config explorer
          </Link>
          <Link className={`nav-link${impactActive ? " active" : ""}`} to="/impact">
            Impact view
          </Link>
          <Link
            className={`nav-link nav-link-health${healthActive ? " active" : ""}`}
            to="/health"
            aria-label={diagramHealthLinkLabel(attentionCount)}
          >
            Diagram health
            {attentionCount != null && attentionCount > 0 ? (
              <span className="attention-badge" aria-hidden="true">{` (${attentionCount})`}</span>
            ) : null}
          </Link>
          <Link className={`nav-link${editingActive ? " active" : ""}`} to="/editing">
            Who's editing
          </Link>
        </section>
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
      />

      {recentDialogOpen && (
        <RecentDialog
          recent={recent}
          cablePreviews={cablePreviews}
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
