import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { MoreButton } from "./MoreButton";
import { useLibraryActions } from "../lib/libraryActionsContext";
import { libraryContextMenu } from "../lib/libraryMenu";
import { listedFileItems } from "../lib/libraryMenuItems";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import {
  BOOKMARK_FOLDERS_KEY,
  BOOKMARKS_OPEN_KEY,
  bookmarkDropIndex,
  bookmarkFolderChoices,
  bookmarkFolderNameIssue,
  createBookmarkFolder,
  deleteBookmarkFolder,
  ensureBookmark,
  folderParentId,
  moveBookmark,
  moveBookmarkFolder,
  readFlag,
  readIdSet,
  removeBookmark,
  renameBookmarkFolder,
  reorderBookmark,
  reorderBookmarkFolder,
  writeFlag,
  writeIdSet,
  type BookmarkState,
} from "../lib/bookmarks";
import { bookmarkInsertIsNoOp, folderDropBand, useBookmarkAutoScroll, useBookmarkFolderDrag } from "../lib/bookmarkDrag";
import { isCableMapPath } from "../lib/cablePaths";
import { isCircuitInventoryPath, libraryEditHref } from "../lib/circuitPaths";
import { isRunbookPath } from "../lib/runbookPaths";
import { isRacksPath } from "../lib/rackPaths";
import { isIpPlanPath } from "../lib/ipPlanPaths";
import { isSitePath } from "../lib/sitePaths";
import { ITEM_DRAG_TYPE, readDragItem } from "../lib/drag";
import { displayName } from "../lib/paths";

type BookmarksSectionProps = {
  state: BookmarkState;
  knownPaths: ReadonlySet<string>;
  onChange: (next: BookmarkState) => void;
  /** Themed buttons for the Bookmarks dialog. Settings and the compact list keep their own controls. */
  dialog?: boolean;
};

type DropSpot = {
  folderId: string | null;
  beforePath: string | null;
};

const BOOKMARK_DRAG = "text/bookmark-path";

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function newFolderId(): string {
  return `f${Math.random().toString(16).slice(2, 10)}`;
}

function commandClass(dialog: boolean, compact: string, themed: string): string {
  return dialog ? themed : compact;
}

export function BookmarksSection({ state, knownPaths, onChange, dialog = false }: BookmarksSectionProps) {
  const store = storage();
  const navigate = useNavigate();
  const [open, setOpen] = useState(() => readFlag(store, BOOKMARKS_OPEN_KEY, true));
  const [collapsed, setCollapsed] = useState(() => readIdSet(store, BOOKMARK_FOLDERS_KEY));
  const [draft, setDraft] = useState<string | null>(null);
  const [draftParent, setDraftParent] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [draggingPath, setDraggingPath] = useState<string | null>(null);
  const [dropSpot, setDropSpot] = useState<DropSpot | null>(null);
  const draggingRef = useRef<string | null>(null);
  const dragFrame = useRef<number | null>(null);
  const dragGuard = useRef<Event | null>(null);
  const { track: trackScroll, stop: stopScroll } = useBookmarkAutoScroll();
  const folderDrag = useBookmarkFolderDrag(state, onChange);
  const newFolderRef = useRef<HTMLButtonElement>(null);
  const draftAnchor = useRef<HTMLElement | null>(null);

  const cancelDragFrame = useCallback(() => {
    if (dragFrame.current != null) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = null;
    }
  }, []);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    writeFlag(store, BOOKMARKS_OPEN_KEY, next);
  };

  const toggleFolder = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
    writeIdSet(store, BOOKMARK_FOLDERS_KEY, next);
  };

  const finishDrag = useCallback(() => {
    cancelDragFrame();
    stopScroll();
    draggingRef.current = null;
    setDraggingPath(null);
    setDropSpot(null);
  }, [stopScroll, cancelDragFrame]);

  useEffect(() => cancelDragFrame, [cancelDragFrame]);

  useEffect(() => {
    if (!draggingPath) return;
    window.addEventListener("dragend", finishDrag);
    return () => window.removeEventListener("dragend", finishDrag);
  }, [draggingPath, finishDrag]);

  const itemsIn = (folderId: string | null) => state.items.filter((item) => item.folderId === folderId);
  const choices = bookmarkFolderChoices(state.folders);

  const isBookmarkDrag = (event: DragEvent) => {
    if (draggingRef.current) return true;
    const types = [...event.dataTransfer.types];
    return types.includes(BOOKMARK_DRAG) || types.includes(ITEM_DRAG_TYPE);
  };

  const draggedPath = (event: DragEvent) => {
    const bookmark = event.dataTransfer.getData(BOOKMARK_DRAG);
    if (bookmark) return bookmark;
    if (draggingRef.current) return draggingRef.current;
    const item = readDragItem(event.dataTransfer);
    return item?.type === "file" ? item.path : "";
  };

  const claimDrag = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const native = event.nativeEvent;
    if (dragGuard.current === native) return false;
    dragGuard.current = native;
    return true;
  };

  const hoverAt = (event: DragEvent, folderId: string | null, beforePath: string | null) => {
    if (!isBookmarkDrag(event)) return;
    if (draggingPath && event.currentTarget instanceof Element) trackScroll(event.currentTarget, event.clientY);
    if (!claimDrag(event)) return;
    const moving = draggedPath(event);
    if (bookmarkInsertIsNoOp(state.items, folderId, beforePath, moving)) {
      setDropSpot((current) => (current == null ? current : null));
      return;
    }
    setDropSpot((current) =>
      current && current.folderId === folderId && current.beforePath === beforePath ? current : { folderId, beforePath },
    );
  };

  const dropAt = (event: DragEvent, folderId: string | null, beforePath: string | null) => {
    const path = draggedPath(event);
    if (!path) return;
    if (!claimDrag(event)) return;
    if (path !== beforePath) {
      onChange(ensureBookmark(state, path, folderId, bookmarkDropIndex(state.items, folderId, beforePath, path)));
    }
    finishDrag();
  };

  const onDragStart = (event: DragEvent, path: string) => {
    event.dataTransfer.setData(BOOKMARK_DRAG, path);
    event.dataTransfer.effectAllowed = "move";
    draggingRef.current = path;
    cancelDragFrame();
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = null;
      setDraggingPath(path);
    });
  };

  const startDraft = (parentId: string | null, anchor?: HTMLElement | null) => {
    draftAnchor.current = anchor ?? newFolderRef.current;
    setDraft("");
    setDraftError(null);
    setDraftParent(parentId);
    if (parentId && collapsed.has(parentId)) toggleFolder(parentId);
  };

  const closeDraft = () => {
    setDraft(null);
    setDraftError(null);
    const back = draftAnchor.current ?? newFolderRef.current;
    requestAnimationFrame(() => back?.focus());
  };

  const submitDraft = (parentId: string | null) => {
    const issue = bookmarkFolderNameIssue(state, draft ?? "", parentId);
    if (issue) {
      setDraftError(issue);
      return;
    }
    const next = createBookmarkFolder(state, draft ?? "", newFolderId(), parentId);
    if (next !== state) onChange(next);
    closeDraft();
  };

  const renderItems = (folderId: string | null) => {
    const items = itemsIn(folderId);
    return (
      <ul className="sidebar-rows bookmark-drop-zone">
        {items.map((item) => (
          <BookmarkRow
            key={item.path}
            path={item.path}
            missing={!knownPaths.has(item.path)}
            insert={dropSpot?.folderId === folderId && dropSpot.beforePath === item.path}
            choices={choices}
            onDragStart={onDragStart}
            onDragEnd={finishDrag}
            onDragOver={(event) => hoverAt(event, folderId, item.path)}
            onDrop={(event) => dropAt(event, folderId, item.path)}
            onRemove={() => onChange(removeBookmark(state, item.path))}
            onUp={() => onChange(reorderBookmark(state, item.path, -1))}
            onDown={() => onChange(reorderBookmark(state, item.path, 1))}
            onMove={(nextFolder) => onChange(moveBookmark(state, item.path, nextFolder))}
            dialog={dialog}
          />
        ))}
        <li
          className="bookmark-end"
          data-bookmark-end={folderId ?? ""}
          onDragOver={(event) => hoverAt(event, folderId, null)}
          onDrop={(event) => dropAt(event, folderId, null)}
        >
          {folderId === null && state.items.length === 0 && state.folders.length === 0
            ? null
            : dropSpot?.folderId === folderId && dropSpot.beforePath == null ? (
              <span className="bookmark-insert" aria-hidden="true" />
            ) : null}
        </li>
      </ul>
    );
  };

  const renderFolders = (parentId: string | null): ReactNode => {
    const folders = state.folders.filter((folder) => folderParentId(folder) === parentId);
    if (folders.length === 0) return null;
    const lastId = folders[folders.length - 1]?.id;
    return (
      <>
        {folders.map((folder) => {
          const folderOpen = !collapsed.has(folder.id);
          const hovered = dropSpot?.folderId === folder.id || folderDrag.inside(folder.id);
          return (
            <div
              key={folder.id}
              className={`bookmark-folder${hovered ? " is-drop-over" : ""}`}
              data-folder-id={folder.id}
              onDragOver={(event) => {
                if (folderDrag.hover(event, folder.id, "inside")) return;
                hoverAt(event, folder.id, null);
              }}
              onDrop={(event) => {
                if (folderDrag.drop(event, folder.id, "inside")) return;
                dropAt(event, folder.id, null);
              }}
            >
              <div
                className="sidebar-row"
                draggable
                data-bookmark-folder={folder.id}
                onDragStart={(event) => folderDrag.onDragStart(event, folder.id)}
                onDragEnd={folderDrag.onDragEnd}
                onDragOver={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const band = folderDropBand(event.clientY, rect.top, rect.height, folderDrag.stickyBand(folder.id));
                  folderDrag.hover(event, folder.id, band);
                }}
                onDrop={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  const band = folderDropBand(event.clientY, rect.top, rect.height, folderDrag.stickyBand(folder.id));
                  folderDrag.drop(event, folder.id, band);
                }}
              >
                {folderDrag.before(folder.id) ? <span className="bookmark-insert" aria-hidden="true" /> : null}
                <span className="bookmark-drag-handle" aria-label={`Drag folder ${folder.name}`} title="Drag to move">
                  <DragGrip />
                </span>
                <button
                  type="button"
                  className="tree-chevron"
                  aria-expanded={folderOpen}
                  aria-label={folderOpen ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                  onClick={() => toggleFolder(folder.id)}
                />
                {renaming === folder.id ? (
                  <div className="sidebar-rename">
                    <input
                      aria-label={`Rename folder ${folder.name}`}
                      value={renameValue}
                      autoFocus
                      onChange={(event) => {
                        setRenameValue(event.target.value);
                        setRenameError(null);
                      }}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        const issue = bookmarkFolderNameIssue(state, renameValue, folderParentId(folder), folder.id);
                        if (issue) {
                          setRenameError(issue);
                          return;
                        }
                        onChange(renameBookmarkFolder(state, folder.id, renameValue));
                        setRenaming(null);
                        setRenameError(null);
                      }}
                    />
                    {renameError ? (
                      <p className="bookmark-name-error" role="alert">
                        {renameError}
                      </p>
                    ) : null}
                  </div>
                ) : dialog ? (
                  <span className="sidebar-row-label bookmark-folder-name" title={folder.name}>
                    <span className="bookmark-folder-chip">
                      <FolderMark />
                      <span>{folder.name}</span>
                    </span>
                  </span>
                ) : (
                  <span className="sidebar-row-label" title={folder.name}>
                    {folder.name}
                  </span>
                )}
                <RowActions label={`Actions for ${folder.name}`} dialog={dialog}>
                  <button type="button" className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")} aria-label={`Move ${folder.name} up`} onClick={() => onChange(reorderBookmarkFolder(state, folder.id, -1))}>
                    Up
                  </button>
                  <button type="button" className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")} aria-label={`Move ${folder.name} down`} onClick={() => onChange(reorderBookmarkFolder(state, folder.id, 1))}>
                    Down
                  </button>
                  <label className="visually-hidden" htmlFor={`move-folder-${folder.id}`}>
                    Move {folder.name}
                  </label>
                  <select
                    id={`move-folder-${folder.id}`}
                    className={commandClass(dialog, "sidebar-mini", "bookmark-menu-select")}
                    aria-label={`Move folder ${folder.name}`}
                    value=""
                    onChange={(event) => {
                      const value = event.target.value;
                      if (!value) return;
                      const next = moveBookmarkFolder(state, folder.id, value === "__root__" ? null : value);
                      if (next !== state) onChange(next);
                      event.target.value = "";
                    }}
                  >
                    <option value="">Move to folder</option>
                    <option value="__root__">Top level</option>
                    {bookmarkFolderChoices(state.folders, folder.id).map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")}
                    aria-label={`New subfolder in ${folder.name}`}
                    onClick={(event) => startDraft(folder.id, event.currentTarget)}
                  >
                    New subfolder
                  </button>
                  <button
                    type="button"
                    className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")}
                    aria-label={`Rename ${folder.name}`}
                    onClick={() => {
                      setRenaming(folder.id);
                      setRenameValue(folder.name);
                      setRenameError(null);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item is-danger")}
                    aria-label={`Delete folder ${folder.name}`}
                    onClick={() => onChange(deleteBookmarkFolder(state, folder.id))}
                  >
                    Delete
                  </button>
                </RowActions>
              </div>
              {folderDrag.end(parentId) && folder.id === lastId ? <span className="bookmark-insert is-after" aria-hidden="true" /> : null}
              {folderOpen ? (
                <div className="tree-children">
                  {renderItems(folder.id)}
                  {renderFolders(folder.id)}
                  {draft != null && draftParent === folder.id ? (
                    <FolderDraft
                      dialog={dialog}
                      value={draft}
                      error={draftError}
                      onChange={(value) => {
                        setDraft(value);
                        setDraftError(null);
                      }}
                      onCancel={closeDraft}
                      onSubmit={() => submitDraft(folder.id)}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </>
    );
  };

  const rootHovered = dropSpot?.folderId === null;
  const folderRoot = folderDrag.dragging && folderDrag.inside(null);
  const listOpen = dialog || open;

  return (
    <section className={dialog ? "sidebar-block bookmark-dialog" : "sidebar-block"} aria-label="Bookmarks">
      {dialog ? (
        <div className="bookmark-dialog-toolbar">
          <button type="button" className="btn btn-ghost bookmark-command" onClick={() => navigate("/settings#bookmarks")}>
            Manage
          </button>
        </div>
      ) : (
        <div className="sidebar-block-head">
          <button
            type="button"
            className="tree-chevron"
            aria-expanded={open}
            aria-controls="bookmark-list"
            onClick={toggleOpen}
          >
            <span className="visually-hidden">{open ? "Collapse bookmarks" : "Expand bookmarks"}</span>
          </button>
          <span className="sidebar-block-title">Bookmarks</span>
          <button type="button" className="tree-collapse-all" onClick={() => navigate("/settings#bookmarks")}>
            Manage
          </button>
        </div>
      )}
      {listOpen ? (
        <div
          id={dialog ? "bookmark-dialog-list" : "bookmark-list"}
          className={`sidebar-block-body${draggingPath || folderDrag.dragging ? " is-dragging" : ""}${rootHovered ? " is-drop-over" : ""}${folderRoot ? " is-folder-drop" : ""}`}
          onDragOver={(event) => {
            if (folderDrag.hover(event, null, "inside")) return;
            hoverAt(event, null, null);
          }}
          onDragLeave={(event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && event.currentTarget.contains(next)) return;
            setDropSpot((current) => (current?.folderId === null ? null : current));
          }}
          onDrop={(event) => {
            if (folderDrag.drop(event, null, "inside")) return;
            dropAt(event, null, null);
          }}
        >
          {state.items.length === 0 && state.folders.length === 0 ? (
            dialog ? (
              <div className="empty-state dialog-empty-state">
                No bookmarks yet. Bookmark a diagram, cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, or site package to see it here.
              </div>
            ) : (
              <p className="sidebar-hint">Bookmarked items appear here.</p>
            )
          ) : null}
          {renderItems(null)}
          {renderFolders(null)}
          {draft != null && draftParent == null ? (
            <FolderDraft
              dialog={dialog}
              value={draft}
              error={draftError}
              onChange={(value) => {
                setDraft(value);
                setDraftError(null);
              }}
              onCancel={closeDraft}
              onSubmit={() => submitDraft(null)}
            />
          ) : (
            <button
              ref={newFolderRef}
              type="button"
              className={commandClass(dialog, "sidebar-action", "btn btn-ghost bookmark-command")}
              onClick={(event) => startDraft(null, event.currentTarget)}
            >
              New folder
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}

function FolderDraft({
  dialog,
  value,
  error,
  onChange,
  onCancel,
  onSubmit,
}: {
  dialog: boolean;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="sidebar-rename bookmark-draft">
      <input
        aria-label="New bookmark folder name"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "bookmark-folder-name-error" : undefined}
        value={value}
        placeholder="Folder name"
        autoFocus
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onSubmit();
        }}
      />
      <button type="button" className={commandClass(dialog, "sidebar-mini", "btn btn-primary bookmark-command")} onClick={onSubmit}>
        Add
      </button>
      <button type="button" className={commandClass(dialog, "sidebar-mini", "btn btn-ghost bookmark-command")} onClick={onCancel}>
        Cancel
      </button>
      {error ? (
        <p id="bookmark-folder-name-error" className="bookmark-name-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function DragGrip() {
  return (
    <svg className="bookmark-grip" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <circle cx="5" cy="3.5" r="1.15" fill="currentColor" />
      <circle cx="11" cy="3.5" r="1.15" fill="currentColor" />
      <circle cx="5" cy="8" r="1.15" fill="currentColor" />
      <circle cx="11" cy="8" r="1.15" fill="currentColor" />
      <circle cx="5" cy="12.5" r="1.15" fill="currentColor" />
      <circle cx="11" cy="12.5" r="1.15" fill="currentColor" />
    </svg>
  );
}

function FolderMark() {
  return (
    <svg className="bookmark-kind" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M1.6 4.2A1.4 1.4 0 0 1 3 2.8h2.9l1.15 1.35H13a1.4 1.4 0 0 1 1.4 1.4v6.15A1.4 1.4 0 0 1 13 13.1H3a1.4 1.4 0 0 1-1.4-1.4V4.2Z"
      />
    </svg>
  );
}

function ItemMark({
  cable,
  circuits = false,
  runbook = false,
  racks = false,
  ipplan = false,
  site = false,
}: {
  cable: boolean;
  circuits?: boolean;
  runbook?: boolean;
  racks?: boolean;
  ipplan?: boolean;
  site?: boolean;
}) {
  if (site) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M8 14S3.4 9.8 3.4 6.5a4.6 4.6 0 0 1 9.2 0C12.6 9.8 8 14 8 14z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
        <circle cx="8" cy="6.5" r="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (ipplan) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect x="2" y="2.5" width="12" height="11" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M2 6.2h12M6 6.2v7.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      </svg>
    );
  }
  if (racks) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect x="3" y="1.8" width="10" height="12.4" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5.4 5h5.2M5.4 8h5.2M5.4 11h5.2" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (runbook) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <rect x="3" y="2" width="10" height="12" rx="1.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5.6 5.6h4.8M5.6 8h4.8M5.6 10.4h3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (circuits) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="3.2" cy="8" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="12.8" cy="8" r="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M5 8h6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="1.6 1.4" />
      </svg>
    );
  }
  if (cable) {
    return (
      <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          d="M2.5 8h11M5.2 5.4 2.5 8l2.7 2.6M10.8 5.4 13.5 8l-2.7 2.6"
        />
      </svg>
    );
  }
  return (
    <svg className="bookmark-kind is-item" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect x="3.2" y="2.2" width="9.6" height="11.6" rx="1.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.6 6.1h4.8M5.6 8.5h4.8M5.6 10.9h3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function BookmarkRow({
  path,
  missing,
  insert,
  choices,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onRemove,
  onUp,
  onDown,
  onMove,
  dialog,
}: {
  path: string;
  missing: boolean;
  insert: boolean;
  choices: { id: string; label: string }[];
  onDragStart: (event: DragEvent, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent) => void;
  onRemove: () => void;
  onUp: () => void;
  onDown: () => void;
  onMove: (folderId: string | null) => void;
  dialog: boolean;
}) {
  const name = displayName(path);
  const tip = name === path ? name : `${name} (${path})`;
  const navigate = useNavigate();
  const library = useLibraryActions();
  // A missing file has nothing to open or rename, so its row keeps only Actions.
  const fileMenu = library !== null && !missing;
  const menuItems = () => (fileMenu ? listedFileItems(library, path, true, () => navigate(libraryEditHref(path))) : []);
  return (
    <li
      className="sidebar-row"
      onContextMenu={libraryContextMenu(name, menuItems)}
      draggable
      data-bookmark-path={path}
      onDragStart={(event) => onDragStart(event, path)}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {insert ? <span className="bookmark-insert" aria-hidden="true" /> : null}
      {missing ? (
        <span className="sidebar-row-label is-missing" title={`${tip} (missing)`}>
          {dialog ? <ItemMark cable={isCableMapPath(path)} circuits={isCircuitInventoryPath(path)} runbook={isRunbookPath(path)} racks={isRacksPath(path)} ipplan={isIpPlanPath(path)} site={isSitePath(path)} /> : null}
          {name}
          <span className="sidebar-missing"> Missing</span>
        </span>
      ) : (
        <Link className="sidebar-row-label" to={libraryEditHref(path)} title={tip}>
          {dialog ? <ItemMark cable={isCableMapPath(path)} circuits={isCircuitInventoryPath(path)} runbook={isRunbookPath(path)} racks={isRacksPath(path)} ipplan={isIpPlanPath(path)} site={isSitePath(path)} /> : null}
          {name}
        </Link>
      )}
      {fileMenu ? <MoreButton label={name} items={menuItems} /> : null}
      <RowActions label={`Actions for ${name}`} dialog={dialog}>
        <button type="button" className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")} aria-label={`Move ${name} up`} onClick={onUp}>
          Up
        </button>
        <button type="button" className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item")} aria-label={`Move ${name} down`} onClick={onDown}>
          Down
        </button>
        <label className="visually-hidden" htmlFor={`move-${path}`}>
          Move {name} to a folder
        </label>
        <select
          id={`move-${path}`}
          className={commandClass(dialog, "sidebar-mini", "bookmark-menu-select")}
          aria-label={`Folder for ${name}`}
          value=""
          onChange={(event) => {
            const value = event.target.value;
            if (!value) return;
            onMove(value === "__root__" ? null : value);
            event.target.value = "";
          }}
        >
          <option value="">Move to folder</option>
          <option value="__root__">Top level</option>
          {choices.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.label}
            </option>
          ))}
        </select>
        <button type="button" className={commandClass(dialog, "sidebar-mini", "bookmark-menu-item is-danger")} aria-label={`Remove bookmark ${name}`} onClick={onRemove}>
          Remove
        </button>
      </RowActions>
    </li>
  );
}

function placeActionsMenu(button: HTMLButtonElement, panel: HTMLElement) {
  const rect = button.getBoundingClientRect();
  const footer = button.closest(".modal")?.querySelector(".modal-actions")?.getBoundingClientRect();
  const bottomLimit = Math.min(window.innerHeight - 8, footer ? footer.top - 8 : window.innerHeight - 8);
  const maxHeight = Math.max(80, bottomLimit - 8);
  const maxWidth = Math.max(120, window.innerWidth - 16);
  panel.style.maxHeight = `${maxHeight}px`;
  panel.style.maxWidth = `${maxWidth}px`;
  panel.style.overflow = "auto";
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  let left = rect.right - width;
  if (left < 8) left = 8;
  if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
  let top = rect.bottom + 4;
  if (top + height > bottomLimit) top = Math.max(8, rect.top - height - 4);
  if (top + height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - height - 8);
  panel.style.top = `${top}px`;
  panel.style.left = `${left}px`;
}

function menuItems(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return [...panel.querySelectorAll<HTMLElement>("button, select")].filter((item) => !item.hasAttribute("disabled"));
}

function RowActions({ label, dialog, children }: { label: string; dialog: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open || !buttonRef.current || !panelRef.current) return;
    const place = () => {
      if (buttonRef.current && panelRef.current) placeActionsMenu(buttonRef.current, panelRef.current);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("button, select")?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      if (event.target instanceof HTMLSelectElement) return;
      const items = menuItems(panelRef.current);
      if (items.length === 0) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === "ArrowDown" ? index + 1 : index - 1;
      items[(next + items.length) % items.length]?.focus();
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  const panel = open ? (
    <div
      ref={panelRef}
      id={panelId}
      className={`sidebar-menu-panel bookmark-actions-menu${dialog ? " is-above-modal" : ""}`}
      role="menu"
      aria-label={label}
      onClick={(event) => {
        const button = event.target instanceof Element ? event.target.closest("button") : null;
        const name = button?.getAttribute("aria-label") ?? "";
        if (name.startsWith("Move ") && (name.endsWith(" up") || name.endsWith(" down"))) close(true);
      }}
    >
      {children}
    </div>
  ) : null;

  return (
    <div className="sidebar-menu" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className={commandClass(dialog, "sidebar-mini", "btn btn-ghost bookmark-command")}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={panelId}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
      >
        Actions
      </button>
      {panel && typeof document !== "undefined" ? createPortal(panel, document.body) : panel}
    </div>
  );
}
