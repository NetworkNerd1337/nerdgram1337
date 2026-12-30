import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LayeredTag } from "./LayeredTag";
import { MoreButton } from "./MoreButton";
import { useLibraryActions } from "../lib/libraryActionsContext";
import { libraryContextMenu } from "../lib/libraryMenu";
import { listedFileItems, listedFolderItems } from "../lib/libraryMenuItems";
import { dragLeftTarget, type DragPayload } from "../lib/drag";
import { readFlag, writeFlag } from "../lib/bookmarks";
import {
  collapseAllFolders,
  countFolders,
  expandAllFolders,
  expandAncestors,
  FOLDERS_OPEN_KEY,
  hasChildren,
  readCollapsedFolders,
  toggleCollapsed,
  writeCollapsedFolders,
} from "../lib/folderTreeState";
import { folderCountLabel } from "../lib/diagramLabel";
import { displayName } from "../lib/paths";
import type { TreeNode } from "../types";

type FolderTreeProps = {
  nodes: TreeNode[];
  currentPath: string;
  onSelectFolder: (path: string) => void;
  onNewFolder?: () => void;
  dropHighlight?: { path: string; valid: boolean } | null;
  onFolderDragOver?: (path: string, event: DragPayload) => void;
  onFolderDragLeave?: () => void;
  onFolderDrop?: (path: string, event: DragPayload) => void;
  cableCounts?: ReadonlyMap<string, number>;
  circuitCounts?: ReadonlyMap<string, number>;
  runbookCounts?: ReadonlyMap<string, number>;
  rackCounts?: ReadonlyMap<string, number>;
  ipPlanCounts?: ReadonlyMap<string, number>;
  siteCounts?: ReadonlyMap<string, number>;
  /** Paths of bookmarked files, so a menu says Bookmark or Remove bookmark. */
  bookmarked?: ReadonlySet<string>;
};

function browserStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function FolderTree({
  nodes,
  currentPath,
  onSelectFolder,
  onNewFolder,
  dropHighlight = null,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
  cableCounts,
  circuitCounts,
  runbookCounts,
  rackCounts,
  ipPlanCounts,
  siteCounts,
  bookmarked,
}: FolderTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() =>
    expandAncestors(readCollapsedFolders(window.localStorage), currentPath),
  );
  const [trackedPath, setTrackedPath] = useState(currentPath);
  const [foldersOpen, setFoldersOpen] = useState(() => readFlag(browserStorage(), FOLDERS_OPEN_KEY, true));
  if (trackedPath !== currentPath) {
    setTrackedPath(currentPath);
    setCollapsed((current) => expandAncestors(current, currentPath));
  }

  useEffect(() => {
    writeCollapsedFolders(window.localStorage, collapsed);
  }, [collapsed]);

  const folderCount = countFolders(nodes);
  const onLibraryTop = useLocation().pathname === "/" && currentPath === "";
  const nested = nodes.some((node) => node.type === "folder" && hasChildren(node));
  const expandDisabled = collapsed.size === 0;
  const fullyCollapsed = collapseAllFolders(nodes, currentPath);
  const collapseDisabled = fullyCollapsed.size === collapsed.size && [...fullyCollapsed].every((path) => collapsed.has(path));
  const toggleFolders = () => {
    const next = !foldersOpen;
    setFoldersOpen(next);
    writeFlag(browserStorage(), FOLDERS_OPEN_KEY, next);
  };

  if (folderCount === 0) return null;

  return (
    <section className="folders-section" aria-labelledby="folders-heading">
      <div className="folders-head">
        <button
          type="button"
          className="tree-chevron"
          aria-expanded={foldersOpen}
          aria-controls="folder-tree"
          onClick={toggleFolders}
        >
          <span className="visually-hidden">{foldersOpen ? "Collapse folders" : "Expand folders"}</span>
        </button>
        <span className="folder-glyph" aria-hidden="true" />
        <span id="folders-heading" className="folders-title">
          <span className="folders-word">Folders</span>
          <span className="folders-count">{folderCount}</span>
        </span>
        {onNewFolder ? (
          <button type="button" className="folders-add" aria-label="New folder" title="New folder" onClick={onNewFolder}>
            +
          </button>
        ) : null}
      </div>
      {foldersOpen ? (
    <div className="tree" id="folder-tree" role="region" aria-labelledby="folders-heading">
      {nested ? (
        <div className="tree-toolbar">
          <div className="tree-fold-control" role="group" aria-label="Folder tree">
            <button
              type="button"
              className="tree-fold-button"
              aria-disabled={expandDisabled}
              onClick={() => {
                if (expandDisabled) return;
                setCollapsed(expandAllFolders());
              }}
            >
              Expand all
            </button>
            <button
              type="button"
              className="tree-fold-button"
              aria-disabled={collapseDisabled}
              onClick={() => {
                if (collapseDisabled) return;
                setCollapsed(collapseAllFolders(nodes, currentPath));
              }}
            >
              Collapse all
            </button>
          </div>
        </div>
      ) : null}
      <div className="tree-level">
        <LibraryRoot
          active={onLibraryTop}
          dropHighlight={dropHighlight}
          onSelectFolder={onSelectFolder}
          onFolderDragOver={onFolderDragOver}
          onFolderDragLeave={onFolderDragLeave}
          onFolderDrop={onFolderDrop}
        />
        <FolderLevel
          nodes={nodes}
          currentPath={currentPath}
          onSelectFolder={onSelectFolder}
          depth={1}
          collapsed={collapsed}
          onToggle={(path) => setCollapsed((current) => toggleCollapsed(current, path))}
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
      </div>
    </div>
      ) : null}
    </section>
  );
}

/** Stand-in for the library top level. Keyed by an empty path, never by the label Root. */
function LibraryRoot({
  active,
  dropHighlight,
  onSelectFolder,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
}: {
  active: boolean;
  dropHighlight?: { path: string; valid: boolean } | null;
  onSelectFolder: (path: string) => void;
  onFolderDragOver?: (path: string, event: DragPayload) => void;
  onFolderDragLeave?: () => void;
  onFolderDrop?: (path: string, event: DragPayload) => void;
}) {
  const highlighted = dropHighlight?.path === "";
  const dropClass = highlighted ? (dropHighlight?.valid ? " drop-valid" : " drop-invalid") : "";
  const library = useLibraryActions();
  const menuItems = () => (library ? listedFolderItems(library, "", () => onSelectFolder("")) : []);
  return (
    <div className="tree-row" onContextMenu={libraryContextMenu("Root", menuItems)}>
      <span className="tree-chevron" aria-expanded="true" aria-hidden="true" />
      <button
        type="button"
        className={`tree-item${active ? " active" : ""}${dropClass}`}
        data-testid="library-root"
        aria-label="Root, diagram library top level"
        title="Root"
        draggable={false}
        onClick={() => onSelectFolder("")}
        onDragStart={(event) => {
          event.preventDefault();
        }}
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
        <span className="folder-glyph" aria-hidden="true" />
        <span className="tree-label">Root</span>
      </button>
      {library ? <MoreButton label="Root" items={menuItems} /> : null}
    </div>
  );
}

function FolderLevel({
  nodes,
  currentPath,
  onSelectFolder,
  depth,
  collapsed,
  onToggle,
  dropHighlight,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
  cableCounts,
  circuitCounts,
  runbookCounts,
  rackCounts,
  ipPlanCounts,
  siteCounts,
  bookmarked,
}: {
  nodes: TreeNode[];
  currentPath: string;
  onSelectFolder: (path: string) => void;
  depth: number;
  collapsed: Set<string>;
  onToggle: (path: string) => void;
  dropHighlight?: { path: string; valid: boolean } | null;
  onFolderDragOver?: (path: string, event: DragPayload) => void;
  onFolderDragLeave?: () => void;
  onFolderDrop?: (path: string, event: DragPayload) => void;
  cableCounts?: ReadonlyMap<string, number>;
  circuitCounts?: ReadonlyMap<string, number>;
  runbookCounts?: ReadonlyMap<string, number>;
  rackCounts?: ReadonlyMap<string, number>;
  ipPlanCounts?: ReadonlyMap<string, number>;
  siteCounts?: ReadonlyMap<string, number>;
  bookmarked?: ReadonlySet<string>;
}) {
  const library = useLibraryActions();
  const navigate = useNavigate();
  const levelId = useId();
  const folders = nodes.filter((node) => node.type === "folder");
  const files = nodes.filter((node) => node.type === "file");

  return (
    <div className={depth === 0 ? "tree-level" : "tree tree-children"}>
      {folders.map((folder, index) => {
        const expandable = (folder.children ?? []).length > 0;
        const cables = cableCounts?.get(folder.path) ?? 0;
        const circuits = circuitCounts?.get(folder.path) ?? 0;
        const runbooks = runbookCounts?.get(folder.path) ?? 0;
        const racks = rackCounts?.get(folder.path) ?? 0;
        const plans = ipPlanCounts?.get(folder.path) ?? 0;
        const sites = siteCounts?.get(folder.path) ?? 0;
        const countId = `${levelId}-count-${index}`;
        const expanded = expandable && !collapsed.has(folder.path);
        const active = currentPath === folder.path;
        const highlighted = dropHighlight?.path === folder.path;
        const dropClass = highlighted ? (dropHighlight?.valid ? " drop-valid" : " drop-invalid") : "";
        const onArrow = (event: KeyboardEvent<HTMLButtonElement>) => {
          if (!expandable) return;
          if (event.key === "ArrowRight" && !expanded) {
            event.preventDefault();
            onToggle(folder.path);
          } else if (event.key === "ArrowLeft" && expanded) {
            event.preventDefault();
            onToggle(folder.path);
          }
        };
        const menuItems = () => (library ? listedFolderItems(library, folder.path, () => onSelectFolder(folder.path)) : []);
        return (
          <div key={folder.path}>
            <div className="tree-row" onContextMenu={libraryContextMenu(folder.name, menuItems)}>
              {expandable ? (
                <button
                  type="button"
                  className="tree-chevron"
                  aria-expanded={expanded}
                  aria-label={`${expanded ? "Collapse" : "Expand"} ${folder.name}`}
                  data-testid={`folder-toggle-${folder.path}`}
                  onClick={() => onToggle(folder.path)}
                  onKeyDown={onArrow}
                />
              ) : (
                <span className="tree-chevron-spacer" aria-hidden="true" />
              )}
              <button
                type="button"
                className={`tree-item has-count${active ? " active" : ""}${dropClass}`}
                data-testid={`folder-link-${folder.path}`}
                aria-label={folder.name}
                aria-describedby={countId}
                title={folder.name}
                onClick={() => onSelectFolder(folder.path)}
                onKeyDown={onArrow}
                onDragOver={
                  onFolderDragOver ? (event) => onFolderDragOver(folder.path, event) : undefined
                }
                onDragLeave={
                  onFolderDragLeave
                    ? (event) => {
                        if (dragLeftTarget(event)) onFolderDragLeave();
                      }
                    : undefined
                }
                onDrop={onFolderDrop ? (event) => onFolderDrop(folder.path, event) : undefined}
              >
                <span className="folder-glyph" aria-hidden="true" />
                <span className="tree-label">{folder.name}</span>
                <span className="tree-count" id={countId}>{folderCountLabel(folder, cables, circuits, runbooks, racks, plans, sites)}</span>
              </button>
              {library ? <MoreButton label={folder.name} items={menuItems} /> : null}
            </div>
            {expanded && folder.children ? (
              <FolderLevel
                nodes={folder.children}
                currentPath={currentPath}
                onSelectFolder={onSelectFolder}
                depth={depth + 1}
                collapsed={collapsed}
                onToggle={onToggle}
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
            ) : null}
          </div>
        );
      })}
      {files.map((file) => {
        const name = displayName(file.path);
        const menuItems = () =>
          library ? listedFileItems(library, file.path, bookmarked?.has(file.path) ?? false, () => navigate(`/edit/${file.path}`)) : [];
        return (
        <div className="tree-row" key={file.path} onContextMenu={libraryContextMenu(name, menuItems)}>
          <span className="tree-chevron-spacer" aria-hidden="true" />
          <Link className="tree-item" to={`/edit/${file.path}`} data-testid={`diagram-link-${file.path}`}>
            <span className="tree-label">{name}</span>
            {file.layers === true ? <LayeredTag /> : null}
          </Link>
          {library ? <MoreButton label={name} items={menuItems} /> : null}
        </div>
        );
      })}
    </div>
  );
}
