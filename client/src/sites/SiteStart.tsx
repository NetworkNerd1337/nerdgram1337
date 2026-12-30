import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { browserStorage } from "../components/DashboardSection";
import { SITE_START_PAGE_KEY, PagedDashboardSection } from "../components/SectionPager";
import { DashboardAutoRefresh } from "../components/DashboardAutoRefresh";
import { TagCombobox } from "../components/TagCombobox";
import { useDashboardAutoRefresh } from "../hooks/useDashboardAutoRefresh";
import { SiteCards } from "../pages/DashboardPage";
import { useCableMapActions, type CableFolderDrag, type LibraryCardKind } from "../cable/CableMapActions";
import { readFlag, writeFlag } from "../lib/bookmarks";
import {
  sitesMatching,
  siteRenameMessage,
  siteRenameTarget,
  siteSectionStorageKey,
  siteTagSections,
  type SiteTagSection,
} from "../lib/siteLibrary";
import { SITES_HOME, sitePresentHref } from "../lib/sitePaths";
import { downloadSiteShareHtml } from "./shareSite";
import { folderTagCounts, tagsKeptInFolder } from "../lib/folderTags";
import type { SiteIndex } from "../hooks/useWorkspace";
import type { TreeNode } from "../types";

export const SITE_CARD_KIND: LibraryCardKind = {
  noun: "site package",
  renameMessage: siteRenameMessage,
  renameTarget: siteRenameTarget,
  presentHref: sitePresentHref,
  share: downloadSiteShareHtml,
  renameFieldId: "site-rename-name",
};

function sectionDomId(section: SiteTagSection, index: number): string {
  return section.untagged ? "site-section-untagged" : `site-section-${index}`;
}

export function SiteStart({
  sites,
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
  sites: SiteIndex[];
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
  const sitePaths = useMemo(() => sites.map((site) => site.path), [sites]);
  const actions = useCableMapActions(
    tree,
    favorites,
    () => {
      void onChanged();
    },
    sitePaths,
    SITE_CARD_KIND,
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
    () => folderTagCounts(sites.map((site) => ({ tags: site.tags ?? [] }))),
    [sites],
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

  const matched = useMemo(() => sitesMatching(sites, query, namesOnly), [sites, namesOnly, query]);
  const sections = useMemo(() => siteTagSections(matched, tagFilter), [matched, tagFilter]);

  const sectionOpen = (section: SiteTagSection) => {
    const key = siteSectionStorageKey(section);
    if (key in openOverride) return openOverride[key] !== false;
    return readFlag(browserStorage(), key, true);
  };

  const setSectionOpen = (section: SiteTagSection, next: boolean) => {
    const key = siteSectionStorageKey(section);
    setOpenOverride((current) => ({ ...current, [key]: next }));
    writeFlag(browserStorage(), key, next);
  };

  const foldAll = (next: boolean) => {
    const storage = browserStorage();
    const patch: Record<string, boolean> = {};
    for (const section of sections) {
      const key = siteSectionStorageKey(section);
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
  const noSites = libraryReady && sites.length === 0;
  const noMatches = libraryReady && sites.length > 0 && sections.length === 0;

  return (
    <div className="cable-start">
      <p className="reference-meta">
        A site package puts one site on one page: its diagrams, cable maps, racks, circuits, subnets, and upcoming
        changes. It links the documents already in your library, so an edit to a document shows here too. Make one for
        each site, and add a shared document to as many as you like. Export one as a .zip or .tar.gz when someone needs
        the files.
      </p>
      <div className="cable-choices">
        <Link className="btn btn-primary" to={`${SITES_HOME}/new`}>Start a site package</Link>
      </div>
      <h2>Open a site package</h2>
      <div className="cable-library-bar">
        <label className="cable-field">
          Search site packages
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="Name, path, site code, address, linked document, or tag"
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
      {loading ? <p>Loading site packages…</p> : null}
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
        <div className="tree-fold-control" role="group" aria-label="Site package sections">
          <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(true)}>
            Expand all
          </button>
          <button type="button" className="tree-fold-button" disabled={sections.length === 0} onClick={() => foldAll(false)}>
            Collapse all
          </button>
        </div>
      ) : null}
      {noSites ? (
        <div className="empty-state">
          No site packages here yet. Start one, then add documents from your library.
        </div>
      ) : null}
      {noMatches ? <p className="empty-state">No site packages match that search.</p> : null}
      {libraryReady
        ? sections.map((section, index) => (
            <PagedDashboardSection
              key={siteSectionStorageKey(section)}
              id={sectionDomId(section, index)}
              title={section.title}
              items={section.sites}
              storageKey={siteSectionStorageKey(section)}
              pageSizeKey={SITE_START_PAGE_KEY}
              resetKey={pageResetKey}
              selectLabel="Site packages per page"
              navLabel="Site package pages"
              open={sectionOpen(section)}
              onToggle={(next) => setSectionOpen(section, next)}
            >
              {(pageItems) => (
                <SiteCards
                  sites={pageItems}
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
