import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { DashboardBanner } from "../components/DashboardBanner";
import { browserStorage } from "../components/DashboardSection";
import { CABLE_START_PAGE_KEY, PagedDashboardSection } from "../components/SectionPager";
import { DashboardAutoRefresh } from "../components/DashboardAutoRefresh";
import { TagCombobox } from "../components/TagCombobox";
import { useDashboardAutoRefresh } from "../hooks/useDashboardAutoRefresh";
import { CableMapCards } from "../pages/DashboardPage";
import { useCableMapActions, type CableFolderDrag } from "./CableMapActions";
import { readFlag, writeFlag } from "../lib/bookmarks";
import {
  CABLE_TEMPLATES_HREF,
  cableMapsMatching,
  cableSectionStorageKey,
  cableTagSections,
  type CableTagSection,
} from "../lib/cableLibrary";
import { folderTagCounts, tagsKeptInFolder } from "../lib/folderTags";
import type { CableMapIndex } from "../hooks/useWorkspace";
import type { TreeNode } from "../types";

function sectionDomId(section: CableTagSection, index: number): string {
  return section.untagged ? "cable-section-untagged" : `cable-section-${index}`;
}

export function CableStart({
  maps,
  query,
  namesOnly = false,
  onQuery,
  onDraft,
  tree,
  favorites = [],
  onChanged,
  loading = false,
  error = null,
  onFolderDrag,
}: {
  maps: CableMapIndex[];
  query: string;
  namesOnly?: boolean;
  onQuery: (value: string) => void;
  onDraft: (doc: CableMapDocument) => void;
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
  const cablePaths = useMemo(() => maps.map((map) => map.path), [maps]);
  const actions = useCableMapActions(tree, favorites, () => {
    void onChanged();
  }, cablePaths);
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
  const tags = useMemo(() => folderTagCounts(maps.map((map) => ({ tags: map.tags ?? [] }))), [maps]);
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

  const matched = useMemo(() => cableMapsMatching(maps, query, namesOnly), [maps, namesOnly, query]);
  const sections = useMemo(() => cableTagSections(matched, tagFilter), [matched, tagFilter]);

  const sectionOpen = (section: CableTagSection) => {
    const key = cableSectionStorageKey(section);
    if (key in openOverride) return openOverride[key] !== false;
    return readFlag(browserStorage(), key, true);
  };

  const setSectionOpen = (section: CableTagSection, next: boolean) => {
    const key = cableSectionStorageKey(section);
    setOpenOverride((current) => ({ ...current, [key]: next }));
    writeFlag(browserStorage(), key, next);
  };

  const foldAll = (next: boolean) => {
    const storage = browserStorage();
    const patch: Record<string, boolean> = {};
    for (const section of sections) {
      const key = cableSectionStorageKey(section);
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
  const noMaps = libraryReady && maps.length === 0;
  const noMatches = libraryReady && maps.length > 0 && sections.length === 0;

  return (
    <div className="cable-start">
      <p className="reference-meta">A cable map is its own file. It is not a Mermaid diagram, and it does not change your .mmd files.</p>
      <div className="cable-choices">
        <Link className="btn btn-primary" to="/tools/cables/from-data">Generate from data</Link>
        <button type="button" className="btn" onClick={() => onDraft(emptyCableMap("Cable map"))}>Start a cable schedule</button>
      </div>
      <h2>Open a cable map</h2>
      <div className="cable-library-bar">
        <label className="cable-field">
          Search cable maps
          <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Name, path, cable ID, or tag" />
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
      {loading ? <p>Loading cable maps…</p> : null}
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
      <div className="tree-fold-control" role="group" aria-label="Cable map sections">
        <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(true)}>
          Expand all
        </button>
        <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(false)}>
          Collapse all
        </button>
      </div>
      ) : null}
      {noMaps ? (
        <div className="empty-state">
          No cable maps here yet. Generate one from data, start a cable schedule, or browse{" "}
          <Link to={CABLE_TEMPLATES_HREF}>templates</Link>.
        </div>
      ) : null}
      {noMatches ? <p className="empty-state">No cable maps match that search.</p> : null}
      {libraryReady
        ? sections.map((section, index) => {
        const id = sectionDomId(section, index);
        return (
          <PagedDashboardSection
            key={cableSectionStorageKey(section)}
            id={id}
            title={section.title}
            items={section.maps}
            storageKey={cableSectionStorageKey(section)}
            pageSizeKey={CABLE_START_PAGE_KEY}
            resetKey={pageResetKey}
            selectLabel="Cable maps per page"
            navLabel="Cable map pages"
            open={sectionOpen(section)}
            onToggle={(next) => setSectionOpen(section, next)}
          >
            {(pageItems) => (
              <CableMapCards
                maps={pageItems}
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
        );
      })
        : null}
      {actions.dialogs}
    </div>
  );
}
