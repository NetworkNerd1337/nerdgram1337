import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { browserStorage } from "../components/DashboardSection";
import { RUNBOOK_START_PAGE_KEY, PagedDashboardSection } from "../components/SectionPager";
import { DashboardAutoRefresh } from "../components/DashboardAutoRefresh";
import { TagCombobox } from "../components/TagCombobox";
import { useDashboardAutoRefresh } from "../hooks/useDashboardAutoRefresh";
import { RunbookCards } from "../pages/DashboardPage";
import { useCableMapActions, type CableFolderDrag, type LibraryCardKind } from "../cable/CableMapActions";
import { readFlag, writeFlag } from "../lib/bookmarks";
import {
  runbooksMatching,
  runbookRenameMessage,
  runbookRenameTarget,
  runbookSectionStorageKey,
  runbookTagSections,
  type RunbookTagSection,
} from "../lib/runbookLibrary";
import { RUNBOOKS_HOME, runbookPresentHref } from "../lib/runbookPaths";
import { downloadRunbookShareHtml } from "./shareRunbooks";
import { runbookTemplatesHref } from "../lib/templateGallery";
import { folderTagCounts, tagsKeptInFolder } from "../lib/folderTags";
import type { RunbookIndex } from "../hooks/useWorkspace";
import type { TreeNode } from "../types";

export const RUNBOOK_CARD_KIND: LibraryCardKind = {
  noun: "change runbook",
  renameMessage: runbookRenameMessage,
  renameTarget: runbookRenameTarget,
  presentHref: runbookPresentHref,
  share: downloadRunbookShareHtml,
  renameFieldId: "runbook-rename-name",
};

function sectionDomId(section: RunbookTagSection, index: number): string {
  return section.untagged ? "runbook-section-untagged" : `runbook-section-${index}`;
}

export function RunbookStart({
  runbooks,
  query,
  namesOnly = false,
  onQuery,
  tree,
  favorites = [],
  onChanged,
  loading = false,
  error = null,
  onFolderDrag,
}: {
  runbooks: RunbookIndex[];
  query: string;
  namesOnly?: boolean;
  onQuery: (value: string) => void;
  tree: TreeNode[];
  favorites?: readonly string[];
  onChanged: () => void | Promise<void>;
  loading?: boolean;
  error?: string | null;
  onFolderDrag?: (drag: CableFolderDrag | null) => void;
}) {
  const [view, setView] = useState<"grid" | "list">("grid");
  const [hiddenLoadError, setHiddenLoadError] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const pageResetKey = [query, namesOnly ? "names" : "all", ...tagFilter].join("\n");
  const [openOverride, setOpenOverride] = useState<Record<string, boolean>>({});
  const runbookPaths = useMemo(() => runbooks.map((runbook) => runbook.path), [runbooks]);
  const actions = useCableMapActions(
    tree,
    favorites,
    () => {
      void onChanged();
    },
    runbookPaths,
    RUNBOOK_CARD_KIND,
  );
  const folderDragRef = useRef({
    dropHighlight: actions.dropHighlight,
    onFolderDragOver: actions.onFolderDragOver,
    onFolderDragLeave: actions.onFolderDragLeave,
    onFolderDrop: actions.onFolderDrop,
    trashHighlight: actions.trashHighlight,
    onTrashDragOver: actions.onTrashDragOver,
    onTrashDragLeave: actions.onTrashDragLeave,
    onTrashDrop: actions.onTrashDrop,
  });
  useEffect(() => {
    folderDragRef.current = {
      dropHighlight: actions.dropHighlight,
      onFolderDragOver: actions.onFolderDragOver,
      onFolderDragLeave: actions.onFolderDragLeave,
      onFolderDrop: actions.onFolderDrop,
      trashHighlight: actions.trashHighlight,
      onTrashDragOver: actions.onTrashDragOver,
      onTrashDragLeave: actions.onTrashDragLeave,
      onTrashDrop: actions.onTrashDrop,
    };
  });
  useEffect(() => {
    onFolderDrag?.({
      dropHighlight: folderDragRef.current.dropHighlight,
      onFolderDragOver: (path, event) => folderDragRef.current.onFolderDragOver(path, event),
      onFolderDragLeave: () => folderDragRef.current.onFolderDragLeave(),
      onFolderDrop: (path, event) => folderDragRef.current.onFolderDrop(path, event),
      trashHighlight: folderDragRef.current.trashHighlight,
      onTrashDragOver: (event) => folderDragRef.current.onTrashDragOver(event),
      onTrashDragLeave: () => folderDragRef.current.onTrashDragLeave(),
      onTrashDrop: (event) => folderDragRef.current.onTrashDrop(event),
    });
  }, [actions.dropHighlight, actions.trashHighlight, onFolderDrag]);
  useEffect(() => () => onFolderDrag?.(null), [onFolderDrag]);
  const tags = useMemo(
    () => folderTagCounts(runbooks.map((runbook) => ({ tags: runbook.tags ?? [] }))),
    [runbooks],
  );
  const tagKey = tags.map((item) => item.tag).join("\0");
  useEffect(() => {
    const available = tagKey.length > 0 ? tagKey.split("\0") : [];
    setTagFilter((current) => {
      const next = tagsKeptInFolder(current, available);
      if (next.length === current.length && next.every((tag, index) => tag === current[index])) return current;
      return next;
    });
  }, [tagKey]);

  const toggleTag = (tag: string) => {
    setTagFilter((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]));
  };

  const matched = useMemo(() => runbooksMatching(runbooks, query, namesOnly), [runbooks, namesOnly, query]);
  const sections = useMemo(() => runbookTagSections(matched, tagFilter), [matched, tagFilter]);

  const sectionOpen = (section: RunbookTagSection) => {
    const key = runbookSectionStorageKey(section);
    if (key in openOverride) return openOverride[key] !== false;
    return readFlag(browserStorage(), key, true);
  };

  const setSectionOpen = (section: RunbookTagSection, next: boolean) => {
    const key = runbookSectionStorageKey(section);
    setOpenOverride((current) => ({ ...current, [key]: next }));
    writeFlag(browserStorage(), key, next);
  };

  const foldAll = (next: boolean) => {
    const storage = browserStorage();
    const patch: Record<string, boolean> = {};
    for (const section of sections) {
      const key = runbookSectionStorageKey(section);
      patch[key] = next;
      writeFlag(storage, key, next);
    }
    setOpenOverride((current) => ({ ...current, ...patch }));
  };

  const refreshList = useCallback(async () => {
    const main = document.querySelector("main.cable-page");
    const scrollTop = main instanceof HTMLElement ? main.scrollTop : window.scrollY;
    const scrollLeft = main instanceof HTMLElement ? main.scrollLeft : window.scrollX;
    const focus = document.activeElement;
    await onChanged();
    if (main instanceof HTMLElement) {
      main.scrollTop = scrollTop;
      main.scrollLeft = scrollLeft;
    } else {
      window.scrollTo(scrollLeft, scrollTop);
    }
    if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
  }, [onChanged]);

  const refreshBlocked = useCallback(
    () => ({
      dialogOpen: actions.dialogOpen || document.querySelector("[role='dialog'], [role='menu']") !== null,
      renameOpen: actions.dialogOpen,
      dragActive: actions.dragPath !== null,
      bulkBusy: false,
    }),
    [actions.dialogOpen, actions.dragPath],
  );

  const autoRefresh = useDashboardAutoRefresh({
    active: true,
    blocked: refreshBlocked,
    refresh: refreshList,
  });

  const loadError = error && error !== hiddenLoadError ? error : null;
  const libraryReady = !loading && !loadError;
  const noRunbooks = libraryReady && runbooks.length === 0;
  const noMatches = libraryReady && runbooks.length > 0 && sections.length === 0;

  return (
    <div className="cable-start">
      <p className="reference-meta">
        A change runbook is its own file. It is a method of procedure: the change record, then the pre-checks,
        implementation, validation, and rollback steps. It does not change your .mmd files, cable maps, or circuit
        inventories.
      </p>
      <div className="cable-choices">
        <Link className="btn btn-primary" to={`${RUNBOOKS_HOME}/new`}>Start a change runbook</Link>
        <Link className="btn" to={`${RUNBOOKS_HOME}/import`}>Import CSV</Link>
      </div>
      <h2>Open a change runbook</h2>
      <div className="cable-library-bar">
        <label className="cable-field">
          Search change runbooks
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Name, path, change number, step, target, or tag"
          />
        </label>
        <div className="toolbar-end">
          <div className="view-toggle" role="group" aria-label="View mode">
            <button type="button" className={view === "grid" ? "active" : ""} aria-pressed={view === "grid"} onClick={() => setView("grid")}>Grid</button>
            <button type="button" className={view === "list" ? "active" : ""} aria-pressed={view === "list"} onClick={() => setView("list")}>List</button>
          </div>
          <DashboardAutoRefresh
            choice={autoRefresh.choice}
            onChange={autoRefresh.setChoice}
            updatedAt={autoRefresh.updatedAt}
            note={autoRefresh.note}
          />
        </div>
      </div>
      {loading ? <p>Loading change runbooks…</p> : null}
      {loadError ? (
        <DashboardBanner tone="error" text={loadError} onDismiss={() => setHiddenLoadError(loadError)} />
      ) : null}
      {actions.notices}
      {libraryReady && tags.length > 0 ? (
        <div className="tag-filter" role="group" aria-label="Filter by tag">
          <TagCombobox
            catalog={tags}
            exclude={tagFilter}
            allowCreate={false}
            label="Filter by tag"
            placeholder="Filter by tag"
            onAdd={toggleTag}
          />
          <button type="button" className={tagFilter.length === 0 ? "active" : ""} onClick={() => setTagFilter([])}>
            All tags
          </button>
          {tags.map((item) => (
            <button
              key={item.tag}
              type="button"
              className={tagFilter.includes(item.tag) ? "active" : ""}
              aria-pressed={tagFilter.includes(item.tag)}
              aria-label={`${item.tag}, ${item.count}`}
              onClick={() => toggleTag(item.tag)}
            >
              {item.tag}
              <span className="tag-filter-count"> ({item.count})</span>
            </button>
          ))}
        </div>
      ) : libraryReady ? (
        <p className="tag-filter-empty">No tags in this folder</p>
      ) : null}
      {libraryReady ? (
        <div className="tree-fold-control" role="group" aria-label="Change runbook sections">
          <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(true)}>
            Expand all
          </button>
          <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(false)}>
            Collapse all
          </button>
        </div>
      ) : null}
      {noRunbooks ? (
        <div className="empty-state">
          No change runbooks here yet. Start one, import a CSV or TSV export from a spreadsheet, or
          browse <Link to={runbookTemplatesHref()}>templates</Link>.
        </div>
      ) : null}
      {noMatches ? <p className="empty-state">No change runbooks match that search.</p> : null}
      {libraryReady
        ? sections.map((section, index) => (
            <PagedDashboardSection
              key={runbookSectionStorageKey(section)}
              id={sectionDomId(section, index)}
              title={section.title}
              items={section.runbooks}
              storageKey={runbookSectionStorageKey(section)}
              pageSizeKey={RUNBOOK_START_PAGE_KEY}
              resetKey={pageResetKey}
              selectLabel="Change runbooks per page"
              navLabel="Change runbook pages"
              open={sectionOpen(section)}
              onToggle={(next) => setSectionOpen(section, next)}
            >
              {(pageItems) => (
                <RunbookCards
                  runbooks={pageItems}
                  query={query}
                  namesOnly={namesOnly}
                  view={view}
                  favorited={actions.favorited}
                  dragPath={actions.dragPath}
                  onDragStart={actions.onDragStart}
                  onDragEnd={actions.onDragEnd}
                  onDragOver={actions.onDragOver}
                  onDrop={actions.onDrop}
                  onFavorite={actions.onFavorite}
                  onPresent={actions.onPresent}
                  onRename={actions.onRename}
                  onMove={actions.onMove}
                  onDuplicate={actions.onDuplicate}
                  onDelete={actions.onDelete}
                  onShare={actions.onShare}
                  onTag={toggleTag}
                />
              )}
            </PagedDashboardSection>
          ))
        : null}
      {actions.dialogs}
    </div>
  );
}
