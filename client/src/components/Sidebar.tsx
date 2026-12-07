import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import type { DragPayload } from "../lib/drag";
import type { TreeNode } from "../types";
import { Brand } from "./Brand";
import { ReleaseNotice } from "./ReleaseNotice";
import { BookmarksSection } from "./BookmarksSection";
import { FolderTree } from "./FolderTree";
import { cableMapEditHref, isCableMapPath } from "../lib/cablePaths";
import { displayName } from "../lib/paths";
import { RECENT_OPEN_KEY } from "../lib/recent";
import { readFlag, writeFlag, type BookmarkState } from "../lib/bookmarks";
import type { RecentEntry } from "../lib/recent";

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
  /** Null until a check has run. A count is shown only when it is greater than zero. */
  attentionCount: number | null;
  currentFolder: string;
  search: string;
  onSearch: (value: string) => void;
  namesOnly?: boolean;
  onNamesOnly?: (value: boolean) => void;
  onSelectFolder: (path: string) => void;
  onNewFolder?: () => void;
  trashCount?: number;
  trashActive?: boolean;
  onOpenTrash?: () => void;
  dropHighlight?: { path: string; valid: boolean } | null;
  onFolderDragOver?: (path: string, event: DragPayload) => void;
  onFolderDrop?: (path: string, event: DragPayload) => void;
  onTrashDragOver?: (event: DragPayload) => void;
  onTrashDrop?: (event: DragPayload) => void;
  healthActive?: boolean;
  /** Direct cable maps in each folder. The tree shows a count only when a folder has one. */
  cableCounts?: ReadonlyMap<string, number>;
};

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function Sidebar({
  tree,
  bookmarks,
  onBookmarks,
  knownPaths,
  recent,
  onClearRecent,
  attentionCount,
  currentFolder,
  search,
  onSearch,
  namesOnly = false,
  onNamesOnly,
  onSelectFolder,
  onNewFolder,
  trashCount = 0,
  trashActive = false,
  onOpenTrash,
  dropHighlight = null,
  onFolderDragOver,
  onFolderDrop,
  onTrashDragOver,
  onTrashDrop,
  healthActive = false,
  cableCounts,
}: SidebarProps) {
  const pathname = useLocation().pathname;
  const editingActive = pathname === "/editing";
  const configActive = pathname === "/tools/config";
  const cableActive = pathname.startsWith("/tools/cables");
  const [recentOpen, setRecentOpen] = useState(() => readFlag(browserStorage(), RECENT_OPEN_KEY, true));
  const rootDrop =
    dropHighlight?.path === ""
      ? dropHighlight.valid
        ? " drop-valid"
        : " drop-invalid"
      : "";
  const toggleRecent = () => {
    const next = !recentOpen;
    setRecentOpen(next);
    writeFlag(browserStorage(), RECENT_OPEN_KEY, next);
  };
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
          placeholder="Search diagrams"
          aria-label="Search diagrams"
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
          className={`nav-link${currentFolder === "" && !trashActive && !healthActive ? " active" : ""}${rootDrop}`}
          onClick={() => onSelectFolder("")}
          onDragOver={onFolderDragOver ? (event) => onFolderDragOver("", event) : undefined}
          onDrop={onFolderDrop ? (event) => onFolderDrop("", event) : undefined}
        >
          Dashboard
        </button>
        <section className="sidebar-block" aria-label="Recent">
          <div className="sidebar-block-head">
            <button
              type="button"
              className="tree-chevron"
              aria-expanded={recentOpen}
              aria-controls="recent-list"
              onClick={toggleRecent}
            >
              <span className="visually-hidden">{recentOpen ? "Collapse recent" : "Expand recent"}</span>
            </button>
            <span className="sidebar-block-title">Recent</span>
            {recent.length > 0 ? (
              <button type="button" className="tree-collapse-all" onClick={onClearRecent}>
                Clear
              </button>
            ) : null}
          </div>
          {recentOpen ? (
            <div id="recent-list" className="sidebar-block-body">
              {recent.length === 0 ? (
                <p className="sidebar-hint">Diagrams you open show up here.</p>
              ) : (
                <ul className="sidebar-rows">
                  {recent.map((item) => (
                    <li key={item.path}>
                      <Link
                        className="sidebar-row-label"
                        to={isCableMapPath(item.path) ? cableMapEditHref(item.path) : `/edit/${item.path}`}
                        title={displayName(item.path) === item.path ? item.path : `${displayName(item.path)} (${item.path})`}
                      >
                        {displayName(item.path)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>
        <BookmarksSection state={bookmarks} knownPaths={knownPaths} onChange={onBookmarks} />
        <Link className="nav-link" to="/templates">
          Template gallery
        </Link>
        <Link className="nav-link" to="/reference" target="_blank" rel="noopener">
          Syntax reference
        </Link>
        <Link className="nav-link" to="/settings">
          Settings
        </Link>
        <button
          type="button"
          className={`nav-link${trashActive ? " active" : ""}`}
          onClick={() => onOpenTrash?.()}
          onDragOver={onTrashDragOver}
          onDrop={onTrashDrop}
        >
          Trash{trashCount > 0 ? ` (${trashCount})` : ""}
        </button>
        </section>
        <section className="sidebar-block" aria-labelledby="tools-heading">
          <div className="sidebar-block-head">
            <h2 id="tools-heading" className="sidebar-block-title sidebar-section-title">Tools</h2>
          </div>
          <Link className={`nav-link${cableActive ? " active" : ""}`} to="/tools/cables">
            Cable map
          </Link>
          <Link className={`nav-link${configActive ? " active" : ""}`} to="/tools/config">
            Config explorer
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
        onFolderDrop={onFolderDrop}
        cableCounts={cableCounts}
      />

    </aside>
  );
}
