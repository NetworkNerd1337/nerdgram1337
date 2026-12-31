import { useCallback, useContext, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, api } from "../api";
import { useCommandHost } from "../components/commandPaletteContext";
import { ImportDialog } from "../components/ImportDialog";
import { ItemActions } from "../components/ItemActions";
import { HighlightedText } from "../components/HighlightedText";
import { MermaidThumbnail, type ThumbnailStatus } from "../components/MermaidThumbnail";
import { DiagramHealthBadge } from "../components/DiagramHealthBadge";
import { LayeredTag } from "../components/LayeredTag";
import { FileNameField } from "../components/FileNameField";
import { StylePresetChoice, type PresetChoice } from "../components/StylePresetChoice";
import { TagCombobox } from "../components/TagCombobox";
import { Modal } from "../components/Modal";
import { Sidebar } from "../components/Sidebar";
import { TrashList } from "../components/TrashList";
import { WorkspaceShell } from "../components/WorkspaceShell";
import { HeaderActions } from "../components/HeaderActions";
import { DashboardAutoRefresh } from "../components/DashboardAutoRefresh";
import { DashboardBanner } from "../components/DashboardBanner";
import { noticeAfterTick } from "../lib/dashboardBanner";
import { DASHBOARD_CABLES_OPEN_KEY, DASHBOARD_CABLES_PAGE_KEY, DASHBOARD_CIRCUITS_OPEN_KEY, DASHBOARD_CIRCUITS_PAGE_KEY, DASHBOARD_SEARCH_CIRCUITS_PAGE_KEY, DASHBOARD_RUNBOOKS_OPEN_KEY, DASHBOARD_RUNBOOKS_PAGE_KEY, DASHBOARD_SEARCH_RUNBOOKS_PAGE_KEY, DASHBOARD_RACKS_OPEN_KEY, DASHBOARD_RACKS_PAGE_KEY, DASHBOARD_SEARCH_RACKS_PAGE_KEY, DASHBOARD_IPPLANS_OPEN_KEY, DASHBOARD_IPPLANS_PAGE_KEY, DASHBOARD_SEARCH_IPPLANS_PAGE_KEY, DASHBOARD_SITES_OPEN_KEY, DASHBOARD_SITES_PAGE_KEY, DASHBOARD_SEARCH_SITES_PAGE_KEY, DASHBOARD_DIAGRAMS_OPEN_KEY, DASHBOARD_DIAGRAMS_PAGE_KEY, DASHBOARD_FOLDERS_OPEN_KEY, DASHBOARD_FOLDERS_PAGE_KEY, DASHBOARD_SEARCH_CABLES_PAGE_KEY, DASHBOARD_SEARCH_DIAGRAMS_PAGE_KEY, DashboardSection, browserStorage, readDashboardPageSize, readDashboardView, writeDashboardPageSize, writeDashboardView, type DashboardView } from "../components/DashboardSection";
import { useListPager, type PageSize } from "../components/ListPager";
import { PagerBar } from "../components/SectionPager";
import { ImportButton } from "../components/ImportButton";
import { confirmChoice } from "../lib/confirmChoice";
import { restoreSummary, restoreTrashSelection, type RestoreChoice } from "../lib/restoreSelection";
import { BulkMoveDialog, BulkTagDialog } from "../components/BulkDialogs";
import { ItemCheckbox, SelectAllButton, SelectionBar } from "../components/SelectionBar";
import { ToastStack } from "../components/ToastStack";
import {
  bulkSummary,
  keepVisible,
  planBulkMove,
  rangeSelect,
  sectionAllSelected,
  selectAll,
  selectionBreakdown,
  selectionCounts,
  settleEach,
  toggleItem,
  type BulkItemOutcome,
  type SelectableItem,
} from "../lib/dashboardSelection";
import {
  bulkMoveToast,
  bulkTagToast,
  bulkTrashToast,
  bulkUndoSteps,
} from "../lib/dashboardUndo";
import { readFlag, writeFlag } from "../lib/bookmarks";
import { useDiagramLintSummary } from "../hooks/useDiagramLintSummary";
import { usePageTitle } from "../hooks/usePageTitle";
import { useSidebarWidth } from "../hooks/useSidebarWidth";
import { useSyncSummary } from "../hooks/useSyncSummary";
import { SyncConflictAlert } from "../components/SyncConflictAlert";
import { useDashboardAutoRefresh } from "../hooks/useDashboardAutoRefresh";
import { useLibraryItemActions } from "../hooks/useLibraryItemActions";
import { useUndoToasts } from "../hooks/useUndoToasts";
import { useWorkspace } from "../hooks/useWorkspace";
import { LibraryActionsContext, useLibraryActions, type LibraryActions } from "../lib/libraryActionsContext";
import { libraryContextMenu, type LibraryMenuItem } from "../lib/libraryMenu";
import { addToSiteAction, fileMenuItems, folderMenuItems } from "../lib/libraryMenuItems";
import { sanitizeSvg } from "../cable/sanitizeSvg";
import { NO_CABLE_MAPS, cableMapEditHref, cableMapPresentHref } from "../lib/cablePaths";
import { CABLE_TEMPLATES_HREF, cableCountsByFolder, cableMapsInFolder, cableMapsMatching, cableMatchReason, isCableMapFile, sortCableMaps } from "../lib/cableLibrary";
import type { CableMapIndex, CircuitInventoryIndex, IpPlanIndex, RacksIndex, RunbookIndex, SiteIndex } from "../hooks/useWorkspace";
import { NO_RUNBOOKS, RUNBOOKS_HOME, runbookEditHref, runbookPresentHref } from "../lib/runbookPaths";
import {
  isRunbookFile,
  runbookCountsByFolder,
  runbookMatchReason,
  runbooksInFolder,
  runbooksMatching,
  sortRunbooks,
} from "../lib/runbookLibrary";
import { NO_RACKS, RACKS_HOME, racksEditHref, racksPresentHref } from "../lib/rackPaths";
import {
  isRacksFile,
  racksCountsByFolder,
  racksInFolder,
  racksMatchReason,
  racksMatching,
  sortRackElevations,
} from "../lib/rackLibrary";
import { IPPLAN_HOME, NO_IPPLANS, ipPlanEditHref, ipPlanPresentHref } from "../lib/ipPlanPaths";
import { isSitePath, SITES_HOME, NO_SITES, siteEditHref, sitePresentHref } from "../lib/sitePaths";
import {
  ipPlanCountsByFolder,
  ipPlanMatchReason,
  ipPlansInFolder,
  ipPlansMatching,
  isIpPlanFile,
  sortIpPlans,
} from "../lib/ipPlanLibrary";
import {
  siteCountsByFolder,
  siteMatchReason,
  sitesInFolder,
  sitesMatching,
  isSiteFile,
  sortSites,
} from "../lib/siteLibrary";
import { NO_CIRCUIT_INVENTORIES, CIRCUITS_HOME, circuitInventoryEditHref, circuitInventoryPresentHref } from "../lib/circuitPaths";
import {
  circuitCountsByFolder,
  circuitInventoriesInFolder,
  circuitInventoriesMatching,
  circuitMatchReason,
  isCircuitInventoryFile,
  sortCircuitInventories,
} from "../lib/circuitLibrary";
import { circuitTemplatesHref, ipPlanTemplatesHref, racksTemplatesHref, runbookTemplatesHref } from "../lib/templateGallery";
import {
  classifyDrag,
  filesFromDataTransfer,
  readDragItem,
  writeDragItem,
  type DragItem,
  type DragPayload,
} from "../lib/drag";
import { applyDiagramPatch, parseDiagram } from "../lib/frontMatter";
import { useDashboardDragScroll } from "../lib/dragScroll";
import { LibraryHealthContext } from "../lib/libraryHealth";
import { draftsFromFiles, type ImportDraft } from "../lib/importDrafts";
import { IMPORT_DATA_KEY, IMPORT_PRESET_KEY } from "../lib/importRecognize";
import {
  collectPaths,
  dropMoveState,
  explainOrganizeError,
  relocatedFolder,
} from "../lib/organize";
import type { WorkspaceItem } from "../lib/commands";
import { editorHref, fetchAllSearchHits, fetchSearchPageIndex } from "../lib/diagramSearch";
import { selectionTagCounts } from "../lib/tagSuggestions";
import { openWorkspaceReplace, setWorkspaceReplaceFolder } from "../lib/workspaceReplace";
import { diagramCardLabel, folderCountLabel } from "../lib/diagramLabel";
import { includeWhenLayered, pruneLayeredTree } from "../lib/layeredDiagrams";
import { SETTINGS_FIX_LINE, diagramHealthClass, diagramSurfaceHealth } from "../lib/diagramCardHealth";
import { contentWithStyle } from "../lib/stylePresets";
import { nearestExistingFolder } from "../lib/editorBreadcrumb";
import { folderTagCounts, tagsKeptInFolder } from "../lib/folderTags";
import { fileNameIssue, sanitizeFileStem } from "../lib/fileName";
import {
  displayName,
  ensureMmd,
  flattenFiles,
  formatRelativeTime,
  joinPath,
  presentHref,
} from "../lib/paths";
import { askAboutLinks, brokenLinksText } from "../lib/linkPrompts";
import { pageTitle } from "../lib/pageTitle";
import {
  DASHBOARD_FIND_KINDS,
  cardValueSearch,
  indexValueFind,
  pickMatchReason,
  valueMatchReason,
  wantsValueFind,
  withValueHits,
} from "../lib/valueFindMatches";
import type { FindDocument, FindResult } from "../../../server/src/valueFind.ts";
import { pruneRecent, readRecent, removeRecent, writeRecent, type RecentEntry } from "../lib/recent";
import { startPresentation } from "../lib/presentationFullscreen";
import type { DiagramMeta, DiagramSearchHit, TrashItem, TreeNode } from "../types";

/** The menu for a card that is part of a selection of two or more. */
type BulkMenu = { title: string; items: readonly LibraryMenuItem[] };

type OverTarget =
  | { kind: "folder"; path: string; valid: boolean }
  | { kind: "pane"; valid: boolean }
  | { kind: "trash"; valid: true };

const TRASH_FILES_MESSAGE = "Trash only takes items that are already in the library. Drop files onto a folder to import them.";

function sameOver(current: OverTarget | null, next: OverTarget | null): boolean {
  if (current === next) return true;
  if (!current || !next || current.kind !== next.kind || current.valid !== next.valid) return false;
  if (current.kind === "folder" && next.kind === "folder") return current.path === next.path;
  return true;
}

function browserStore(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

function browseSection(
  section: {
    id: string;
    title: string;
    count: number;
    storageKey: string;
    scrollRef?: (node: HTMLElement | null) => void;
  },
  body: ReactNode,
  open?: boolean,
  onToggle?: (next: boolean) => void,
) {
  return (
    <DashboardSection
      id={section.id}
      title={section.title}
      count={section.count}
      storageKey={section.storageKey}
      open={open}
      onToggle={onToggle}
      scrollRef={section.scrollRef}
    >
      {body}
    </DashboardSection>
  );
}

function rememberPageSize(key: string) {
  return (size: PageSize) => writeDashboardPageSize(browserStorage(), key, size);
}

export function DashboardPage() {
  const navigate = useNavigate();
  const presentFile = (path: string) => {
    startPresentation(() => navigate(presentHref(path)));
  };
  const { tree, cableMaps: loadedMaps, circuitInventories: loadedInventories, runbooks: loadedRunbooks, rackElevations: loadedRacks, ipPlans: loadedIpPlans, sites: loadedSites, favorites, bookmarks, saveBookmarks, revision, loading, error, refresh, refreshQuiet, toggleFavorite } = useWorkspace();
  const cableMaps = loadedMaps ?? NO_CABLE_MAPS;
  const circuitInventories = (loadedInventories ?? NO_CIRCUIT_INVENTORIES) as CircuitInventoryIndex[];
  const runbooks = (loadedRunbooks ?? NO_RUNBOOKS) as RunbookIndex[];
  const rackElevations = (loadedRacks ?? NO_RACKS) as RacksIndex[];
  const ipPlans = (loadedIpPlans ?? NO_IPPLANS) as IpPlanIndex[];
  const sites = (loadedSites ?? NO_SITES) as SiteIndex[];
  const sidebar = useSidebarWidth();
  const [search, setSearch] = useState("");
  const [namesOnly, setNamesOnly] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchState, setSearchState] = useState<{
    query: string;
    namesOnly: boolean;
    hits: DiagramSearchHit[];
    total: number;
    gathered: boolean;
  } | null>(null);
  const searchCache = useRef(new Map<number, { hits: DiagramSearchHit[]; nextCursor: string | null; total: number }>());
  /** Tool documents whose fields hold the query, such as a circuit ID, a VLAN, or an address inside a subnet. */
  const [valueFind, setValueFind] = useState<{ query: string; result: FindResult } | null>(null);
  const searchCacheKey = useRef("");
  const [foldersOpen, setFoldersOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_FOLDERS_OPEN_KEY, true)
  );
  const [diagramsOpen, setDiagramsOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_DIAGRAMS_OPEN_KEY, true)
  );
  const [cablesOpen, setCablesOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_CABLES_OPEN_KEY, true)
  );
  const [circuitsOpen, setCircuitsOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_CIRCUITS_OPEN_KEY, true)
  );
  const [runbooksOpen, setRunbooksOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_RUNBOOKS_OPEN_KEY, true)
  );
  const [racksOpen, setRacksOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_RACKS_OPEN_KEY, true)
  );
  const onRacksToggle = (next: boolean) => {
    setRacksOpen(next);
    writeFlag(browserStorage(), DASHBOARD_RACKS_OPEN_KEY, next);
  };
  const [ipPlansOpen, setIpPlansOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_IPPLANS_OPEN_KEY, true)
  );
  const onIpPlansToggle = (next: boolean) => {
    setIpPlansOpen(next);
    writeFlag(browserStorage(), DASHBOARD_IPPLANS_OPEN_KEY, next);
  };
  const [sitesOpen, setSitesOpen] = useState(() =>
    readFlag(browserStorage(), DASHBOARD_SITES_OPEN_KEY, true)
  );
  const onSitesToggle = (next: boolean) => {
    setSitesOpen(next);
    writeFlag(browserStorage(), DASHBOARD_SITES_OPEN_KEY, next);
  };
  const onRunbooksToggle = (next: boolean) => {
    setRunbooksOpen(next);
    writeFlag(browserStorage(), DASHBOARD_RUNBOOKS_OPEN_KEY, next);
  };
  const onCircuitsToggle = (next: boolean) => {
    setCircuitsOpen(next);
    writeFlag(browserStorage(), DASHBOARD_CIRCUITS_OPEN_KEY, next);
  };
  const onFoldersToggle = (next: boolean) => {
    setFoldersOpen(next);
    writeFlag(browserStorage(), DASHBOARD_FOLDERS_OPEN_KEY, next);
  };
  const onDiagramsToggle = (next: boolean) => {
    setDiagramsOpen(next);
    writeFlag(browserStorage(), DASHBOARD_DIAGRAMS_OPEN_KEY, next);
  };
  const onCablesToggle = (next: boolean) => {
    setCablesOpen(next);
    writeFlag(browserStorage(), DASHBOARD_CABLES_OPEN_KEY, next);
  };
  const foldAll = (open: boolean) => {
    setFoldersOpen(open);
    setDiagramsOpen(open);
    setCablesOpen(open);
    setCircuitsOpen(open);
    setRunbooksOpen(open);
    setRacksOpen(open);
    setIpPlansOpen(open);
    setSitesOpen(open);
    const storage = browserStorage();
    writeFlag(storage, DASHBOARD_FOLDERS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_DIAGRAMS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_CABLES_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_CIRCUITS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_RUNBOOKS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_RACKS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_IPPLANS_OPEN_KEY, open);
    writeFlag(storage, DASHBOARD_SITES_OPEN_KEY, open);
  };
  const [view, setView] = useState<DashboardView>(() => readDashboardView(browserStorage()));
  const chooseView = (next: DashboardView) => {
    setView(next);
    writeDashboardView(browserStorage(), next);
  };
  const [modal, setModal] = useState<
    | null
    | { type: "folder" }
    | { type: "diagram" }
  >(null);
  const [nameValue, setNameValue] = useState("");
  const [preset, setPreset] = useState<PresetChoice>({ id: "", style: null });
  const [actionError, setActionError] = useState<string | null>(null);
  const [graceful, setGraceful] = useState(false);
  const [hiddenWorkspaceError, setHiddenWorkspaceError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const bannerRef = useRef({ actionError: null as string | null, graceful: false, status: null as string | null });
  bannerRef.current = { actionError, graceful, status };
  const clearActionError = () => {
    setGraceful(false);
    setActionError(() => null);
  };
  const showWarning = (text: string) => {
    setStatus(null);
    setGraceful(true);
    setActionError(text);
  };
  const showFailure = (text: string) => {
    setStatus(null);
    setGraceful(false);
    setActionError(text);
  };
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFolder = searchParams.get("folder") ?? "";
  // A folder in the address wins. Opening Trash clears that folder, so Trash
  // is the view only when the address asks for it and names no folder.
  const showTrash = searchParams.get("trash") === "1" && requestedFolder.length === 0;
  const setShowTrash = (open: boolean) => {
    const params = new URLSearchParams(searchParams);
    if (open) {
      params.set("trash", "1");
      params.delete("folder");
    } else params.delete("trash");
    setSearchParams(params);
  };
  const { summary, attentionCount: problemCount, health: healthByPath } = useDiagramLintSummary(revision);
  const [recent, setRecent] = useState<RecentEntry[]>(() => readRecent(browserStore()));
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [collision, setCollision] = useState<{
    id: string;
    path: string;
    suggestedPath?: string;
    resolve?: (choice: RestoreChoice) => void;
  } | null>(null);
  const [diagramMeta, setDiagramMeta] = useState<DiagramMeta[]>([]);
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [layeredOnly, setLayeredOnly] = useState(false);
  const [importDrafts, setImportDrafts] = useState<ImportDraft[] | null>(null);
  const [importFolder, setImportFolder] = useState("");
  const [dragPath, setDragPath] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<SelectableItem[]>([]);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkTagOpen, setBulkTagOpen] = useState(false);
  const selectAnchor = useRef<{ section: string; path: string } | null>(null);
  const dragGroupRef = useRef<DragItem[] | null>(null);
  const lastBulk = useRef<BulkItemOutcome[]>([]);
  useDashboardDragScroll(dragPath !== null);
  const [over, setOver] = useState<OverTarget | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (searchParams.get("attention") === "1") navigate("/health", { replace: true });
  }, [navigate, searchParams]);
  const folder = loading ? requestedFolder : nearestExistingFolder(tree, requestedFolder);
  const setFolder = (value: string | ((current: string) => string)) => {
    const next = typeof value === "function" ? value(folder) : value;
    const params = new URLSearchParams(searchParams);
    if (next) params.set("folder", next);
    else params.delete("folder");
    params.delete("trash");
    setSearchParams(params);
  };
  const movedFolder = useRef<{ from: string; to: string } | null>(null);
  const dragItemRef = useRef<DragItem | null>(null);
  const rejectRef = useRef<string | null>(null);
  const landedRef = useRef(false);
  const taken = useMemo(() => collectPaths(tree), [tree]);
  const takenRef = useRef(taken);
  takenRef.current = taken;

  useEffect(() => {
    setWorkspaceReplaceFolder(showTrash ? "" : folder);
  }, [folder, showTrash]);

  useEffect(() => {
    if (loading) return;
    if (nearestExistingFolder(tree, requestedFolder) === requestedFolder) return;
    // The open folder is gone. If it was just renamed or moved, open it at its new path.
    const moved = movedFolder.current;
    const resolved = nearestExistingFolder(
      tree,
      moved ? relocatedFolder(requestedFolder, moved.from, moved.to, true) : requestedFolder,
    );
    const params = new URLSearchParams(searchParams);
    if (resolved) params.set("folder", resolved);
    else params.delete("folder");
    setSearchParams(params, { replace: true });
  }, [loading, tree, requestedFolder, searchParams, setSearchParams]);

  const loadTrash = async () => {
    const result = await api.trash();
    setTrash(result.items);
  };

  useEffect(() => {
    void loadTrash().catch((err: unknown) => {
      showFailure(err instanceof Error ? err.message : "Could not load trash");
    });
    // Trash is loaded once when the dashboard opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    void api.diagramMeta().then(
      (result) => {
        if (!cancelled) setDiagramMeta(result.diagrams);
      },
      () => {
        if (!cancelled) setDiagramMeta([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [tree]);


  const metaByPath = useMemo(() => {
    const map = new Map<string, DiagramMeta>();
    for (const item of diagramMeta) map.set(item.path, item);
    return map;
  }, [diagramMeta]);

  const commandItems = useMemo(() => {
    const items: WorkspaceItem[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.type === "folder") {
          items.push({ path: node.path, name: node.name, type: "folder", title: null });
          if (node.children) walk(node.children);
        } else {
          items.push({
            path: node.path,
            name: node.name,
            type: "file",
            title: metaByPath.get(node.path)?.title ?? null,
          });
        }
      }
    };
    walk(tree);
    return items;
  }, [tree, metaByPath]);

  const tagAllowed = (itemPath: string) => {
    if (tagFilter.length === 0) return true;
    const tags = metaByPath.get(itemPath)?.tags ?? [];
    return tagFilter.some((tag) => tags.includes(tag));
  };

  const layeredOn = (itemPath: string) =>
    filesByPath.get(itemPath)?.layers === true || metaByPath.get(itemPath)?.layers === true;

  const visibleTree = useMemo(() => (layeredOnly ? pruneLayeredTree(tree) : tree), [layeredOnly, tree]);

  const toggleTag = (tag: string) => {
    setTagFilter((current) =>
      current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
    );
  };

  const folderNodes = useMemo(() => findFolder(visibleTree, folder), [visibleTree, folder]);
  const folders = folderNodes.filter((n) => n.type === "folder");
  const files = folderNodes.filter((n) => n.type === "file");
  const folderTags = useMemo(
    () =>
      folderTagCounts([
        ...files.map((file) => ({ tags: metaByPath.get(file.path)?.tags ?? [] })),
        ...cableMapsInFolder(cableMaps, folder).map((map) => ({ tags: map.tags ?? [] })),
        ...circuitInventoriesInFolder(circuitInventories, folder).map((inventory) => ({ tags: inventory.tags ?? [] })),
        ...runbooksInFolder(runbooks, folder).map((runbook) => ({ tags: runbook.tags ?? [] })),
        ...racksInFolder(rackElevations, folder).map((elevation) => ({ tags: elevation.tags ?? [] })),
        ...ipPlansInFolder(ipPlans, folder).map((plan) => ({ tags: plan.tags ?? [] })),
        ...sitesInFolder(sites, folder).map((site) => ({ tags: site.tags ?? [] })),
      ]),
    [cableMaps, circuitInventories, files, folder, ipPlans, metaByPath, rackElevations, runbooks, sites],
  );
  const folderTagKey = folderTags.map((item) => item.tag).join("\0");
  useEffect(() => {
    const available = folderTagKey.length > 0 ? folderTagKey.split("\0") : [];
    setTagFilter((current) => {
      const next = tagsKeptInFolder(current, available);
      if (next.length === current.length && next.every((tag, index) => tag === current[index])) return current;
      return next;
    });
  }, [folderTagKey]);

  const filesByPath = useMemo(() => {
    const map = new Map<string, TreeNode>();
    const walk = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.type === "file") map.set(node.path, node);
        else if (node.children) walk(node.children);
      }
    };
    walk(tree);
    return map;
  }, [tree]);

  const query = search.trim();
  const freshSearch =
    searchState && searchState.query === query && searchState.namesOnly === namesOnly ? searchState : null;
  const allowDiagram = (itemPath: string) => tagAllowed(itemPath) && includeWhenLayered(layeredOn(itemPath), layeredOnly);
  const gatherSearch = tagFilter.length > 0 || layeredOnly;
  const searchFiltered = freshSearch?.gathered
    ? freshSearch.hits.filter((hit) => allowDiagram(hit.path))
    : null;
  const searchPlaceholders =
    freshSearch && !freshSearch.gathered ? Array.from({ length: freshSearch.total }, (_, index) => index) : [];
  const shownFiles = files.filter((file) => allowDiagram(file.path));
  const cableAllowsTag = (map: { tags?: string[] }) => {
    if (tagFilter.length === 0) return true;
    const tags = map.tags ?? [];
    return tagFilter.some((tag) => tags.includes(tag));
  };
  const valueIndex = useMemo(
    () => indexValueFind(valueFind && valueFind.query === query && wantsValueFind(query, namesOnly) ? valueFind.result : null),
    [valueFind, query, namesOnly],
  );
  const cableValues = valueIndex.get("cablemap");
  const circuitValues = valueIndex.get("circuits");
  const runbookValues = valueIndex.get("runbook");
  const rackValues = valueIndex.get("racks");
  const ipPlanValues = valueIndex.get("ipplan");
  const siteValues = valueIndex.get("site");
  const cableQueryHits = query
    ? sortCableMaps(withValueHits(cableMapsMatching(cableMaps, query, namesOnly), cableMaps, cableValues).filter(cableAllowsTag))
    : [];
  const cableFolderHits = query ? [] : sortCableMaps(cableMapsInFolder(cableMaps, folder).filter(cableAllowsTag));
  const cableCounts = useMemo(() => cableCountsByFolder(cableMaps), [cableMaps]);
  const circuitQueryHits = query
    ? sortCircuitInventories(
        withValueHits(circuitInventoriesMatching(circuitInventories, query, namesOnly), circuitInventories, circuitValues).filter(cableAllowsTag),
      )
    : [];
  const circuitFolderHits = query
    ? []
    : sortCircuitInventories(circuitInventoriesInFolder(circuitInventories, folder).filter(cableAllowsTag));
  const circuitCounts = useMemo(() => circuitCountsByFolder(circuitInventories), [circuitInventories]);
  const runbookQueryHits = query ? sortRunbooks(withValueHits(runbooksMatching(runbooks, query, namesOnly), runbooks, runbookValues).filter(cableAllowsTag)) : [];
  const runbookFolderHits = query ? [] : sortRunbooks(runbooksInFolder(runbooks, folder).filter(cableAllowsTag));
  const runbookCounts = useMemo(() => runbookCountsByFolder(runbooks), [runbooks]);
  const rackQueryHits = query ? sortRackElevations(withValueHits(racksMatching(rackElevations, query, namesOnly), rackElevations, rackValues).filter(cableAllowsTag)) : [];
  const rackFolderHits = query ? [] : sortRackElevations(racksInFolder(rackElevations, folder).filter(cableAllowsTag));
  const rackCounts = useMemo(() => racksCountsByFolder(rackElevations), [rackElevations]);
  const ipPlanQueryHits = query ? sortIpPlans(withValueHits(ipPlansMatching(ipPlans, query, namesOnly), ipPlans, ipPlanValues).filter(cableAllowsTag)) : [];
  const ipPlanFolderHits = query ? [] : sortIpPlans(ipPlansInFolder(ipPlans, folder).filter(cableAllowsTag));
  const siteQueryHits = query ? sortSites(withValueHits(sitesMatching(sites, query, namesOnly), sites, siteValues).filter(cableAllowsTag)) : [];
  const siteFolderHits = query ? [] : sortSites(sitesInFolder(sites, folder).filter(cableAllowsTag));
  const ipPlanCounts = useMemo(() => ipPlanCountsByFolder(ipPlans), [ipPlans]);
  const siteCounts = useMemo(() => siteCountsByFolder(sites), [sites]);
  const folderSelectItems: SelectableItem[] = query ? [] : folders.map((item) => ({ path: item.path, kind: "folder" }));
  const diagramSelectItems: SelectableItem[] = (query ? (searchFiltered ?? freshSearch?.hits ?? []) : shownFiles).map((item) => ({
    path: item.path,
    kind: "diagram" as const,
  }));
  const cableSelectItems: SelectableItem[] = (query ? cableQueryHits : cableFolderHits).map((map) => ({
    path: map.path,
    kind: "cable" as const,
  }));
  const circuitSelectItems: SelectableItem[] = (query ? circuitQueryHits : circuitFolderHits).map((inventory) => ({
    path: inventory.path,
    kind: "circuits" as const,
  }));
  const runbookSelectItems: SelectableItem[] = (query ? runbookQueryHits : runbookFolderHits).map((runbook) => ({
    path: runbook.path,
    kind: "runbooks" as const,
  }));
  const rackSelectItems: SelectableItem[] = (query ? rackQueryHits : rackFolderHits).map((elevation) => ({
    path: elevation.path,
    kind: "racks" as const,
  }));
  const ipPlanSelectItems: SelectableItem[] = (query ? ipPlanQueryHits : ipPlanFolderHits).map((plan) => ({
    path: plan.path,
    kind: "ipplans" as const,
  }));
  const siteSelectItems: SelectableItem[] = (query ? siteQueryHits : siteFolderHits).map((site) => ({
    path: site.path,
    kind: "sites" as const,
  }));
  const visibleSelection = useMemo(() => {
    const paths = new Set<string>();
    for (const item of [...folderSelectItems, ...diagramSelectItems, ...cableSelectItems, ...circuitSelectItems, ...runbookSelectItems, ...rackSelectItems, ...ipPlanSelectItems, ...siteSelectItems]) {
      paths.add(item.path);
    }
    return paths;
  }, [folderSelectItems, diagramSelectItems, cableSelectItems, circuitSelectItems, runbookSelectItems, rackSelectItems, ipPlanSelectItems, siteSelectItems]);
  useEffect(() => {
    setSelected((current) => {
      const next = keepVisible(current, visibleSelection);
      if (next.length === current.length && next.every((item, index) => item.path === current[index]?.path)) return current;
      return next;
    });
  }, [visibleSelection]);
  const previousFolder = useRef(folder);
  useEffect(() => {
    if (previousFolder.current === folder) return;
    previousFolder.current = folder;
    setSelected([]);
  }, [folder]);
  useEffect(() => {
    if (!selectMode && selected.length === 0) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector(".modal-backdrop")) return;
      setSelected([]);
      setSelectMode(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectMode, selected.length]);
  const showSelect = !showTrash && (selectMode || selected.length > 0);
  const selectedPaths = useMemo(() => new Set(selected.map((item) => item.path)), [selected]);
  const clearSelection = () => {
    setSelected([]);
    setSelectMode(false);
    selectAnchor.current = null;
  };
  const modifySelect = (section: string, order: readonly SelectableItem[], item: SelectableItem, gesture: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    if (gesture.shiftKey) {
      const anchor = selectAnchor.current?.section === section ? selectAnchor.current.path : item.path;
      setSelected((current) => rangeSelect(order, anchor, item.path, current));
      setSelectMode(true);
      return;
    }
    setSelected((current) => toggleItem(current, item));
    selectAnchor.current = { section, path: item.path };
    if (gesture.metaKey || gesture.ctrlKey) setSelectMode(true);
  };
  /** The selected documents a site package can link. Folders and packages are left out. */
  const siteSelection = selected.flatMap((item) => (item.kind === "folder" || item.kind === "sites" ? [] : [item.path]));
  /** Right-click on one of several selected items acts on all of them, with what the selection bar offers. */
  const bulkMenu = (path: string) =>
    selected.length > 1 && selectedPaths.has(path)
      ? {
          title: `${selected.length} selected`,
          items: [
            { label: "Move to folder", onSelect: () => setBulkMoveOpen(true) },
            { label: "Tag", onSelect: () => setBulkTagOpen(true) },
            ...(siteSelection.length > 0 ? [{ label: "Add to site package", onSelect: () => itemActions.addToSite(siteSelection) }] : []),
            { label: "Move to trash", onSelect: () => void runBulkTrash(), danger: true, separated: true },
            { label: "Clear selection", onSelect: clearSelection, separated: true },
          ],
        }
      : undefined;
  const selectProps = (section: string, order: readonly SelectableItem[], item: SelectableItem, label: string) => ({
    selected: selectedPaths.has(item.path),
    showSelect,
    selectLabel: label,
    bulkMenu: bulkMenu(item.path),
    onToggleSelect: () => modifySelect(section, order, item, { shiftKey: false, metaKey: false, ctrlKey: false }),
    onModifySelect: (gesture: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => modifySelect(section, order, item, gesture),
  });
  const folderPager = useListPager(folders, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_FOLDERS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_FOLDERS_PAGE_KEY),
  });
  const filePager = useListPager(shownFiles, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_DIAGRAMS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_DIAGRAMS_PAGE_KEY),
  });
  const cablePager = useListPager(cableFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_CABLES_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_CABLES_PAGE_KEY),
  });
  const circuitPager = useListPager(circuitFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_CIRCUITS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_CIRCUITS_PAGE_KEY),
  });
  const runbookPager = useListPager(runbookFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_RUNBOOKS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_RUNBOOKS_PAGE_KEY),
  });
  const rackPager = useListPager(rackFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_RACKS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_RACKS_PAGE_KEY),
  });
  const ipPlanPager = useListPager(ipPlanFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_IPPLANS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_IPPLANS_PAGE_KEY),
  });
  const sitePager = useListPager(siteFolderHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SITES_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SITES_PAGE_KEY),
  });
  const searchPagerSource: readonly (DiagramSearchHit | number)[] = searchFiltered ?? searchPlaceholders;
  const searchDiagramPager = useListPager(searchPagerSource, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_DIAGRAMS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_DIAGRAMS_PAGE_KEY),
  });
  const searchCablePager = useListPager(cableQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_CABLES_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_CABLES_PAGE_KEY),
  });
  const searchCircuitPager = useListPager(circuitQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_CIRCUITS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_CIRCUITS_PAGE_KEY),
  });
  const searchRunbookPager = useListPager(runbookQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_RUNBOOKS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_RUNBOOKS_PAGE_KEY),
  });
  const searchRackPager = useListPager(rackQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_RACKS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_RACKS_PAGE_KEY),
  });
  const searchIpPlanPager = useListPager(ipPlanQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_IPPLANS_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_IPPLANS_PAGE_KEY),
  });
  const searchSitePager = useListPager(siteQueryHits, {
    initialPageSize: readDashboardPageSize(browserStorage(), DASHBOARD_SEARCH_SITES_PAGE_KEY),
    onPageSize: rememberPageSize(DASHBOARD_SEARCH_SITES_PAGE_KEY),
  });
  const visibleSearch: DiagramSearchHit[] = freshSearch?.gathered
    ? searchDiagramPager.items.filter((item): item is DiagramSearchHit => typeof item !== "number")
    : (freshSearch?.hits ?? []);
  const diagramMatchCount = freshSearch?.gathered ? (searchFiltered?.length ?? 0) : (freshSearch?.total ?? 0);
  const searchQueryRef = useRef(query);
  searchQueryRef.current = query;
  const selectSearchDiagrams = async () => {
    let hits = freshSearch?.gathered ? (searchFiltered ?? freshSearch.hits) : null;
    if (!hits) {
      if (!query) return;
      const requested = query;
      const all = await fetchAllSearchHits(query, { namesOnly });
      if (searchQueryRef.current !== requested) return;
      setSearchState({ query, namesOnly, hits: all.hits, total: all.total, gathered: true });
      hits = all.hits.filter((hit) => allowDiagram(hit.path));
    }
    const items = hits.map((hit) => ({ path: hit.path, kind: "diagram" as const }));
    setSelected((current) => selectAll(current, items, !sectionAllSelected(current, items)));
  };
  const searchDiagramsComplete =
    !query || Boolean(freshSearch?.gathered) || (freshSearch ? freshSearch.hits.length >= diagramMatchCount : false);
  const browseKey = `${folder}\0${tagFilter.join("\0")}\0${layeredOnly}`;
  const searchKey = `${query}\0${namesOnly}\0${tagFilter.join("\0")}\0${layeredOnly}`;
  useEffect(() => {
    folderPager.resetPage();
    filePager.resetPage();
    cablePager.resetPage();
    circuitPager.resetPage();
    runbookPager.resetPage();
    rackPager.resetPage();
    ipPlanPager.resetPage();
    sitePager.resetPage();
  }, [browseKey, folderPager.resetPage, filePager.resetPage, cablePager.resetPage, circuitPager.resetPage, runbookPager.resetPage, rackPager.resetPage, ipPlanPager.resetPage, sitePager.resetPage]);
  useEffect(() => {
    searchDiagramPager.resetPage();
    searchCablePager.resetPage();
    searchCircuitPager.resetPage();
    searchRunbookPager.resetPage();
    searchRackPager.resetPage();
    searchIpPlanPager.resetPage();
    searchSitePager.resetPage();
  }, [searchKey, searchDiagramPager.resetPage, searchCablePager.resetPage, searchCircuitPager.resetPage, searchRunbookPager.resetPage, searchRackPager.resetPage, searchIpPlanPager.resetPage, searchSitePager.resetPage]);

  const searchPageSize = searchDiagramPager.pageSize;
  const searchServerPage = gatherSearch || searchPageSize === "all" ? 0 : searchDiagramPager.safePage;
  useEffect(() => {
    if (!query) {
      setSearchState(null);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const pageSize = searchPageSize;
    const serverPage = searchServerPage;
    const cacheKey = `${query}\0${namesOnly}\0${pageSize}\0${gatherSearch}\0${revision}`;
    if (searchCacheKey.current !== cacheKey) {
      searchCacheKey.current = cacheKey;
      searchCache.current = new Map();
    }
    const controller = new AbortController();
    setSearching(true);
    const delay = searchCache.current.size === 0 ? 250 : 0;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          if (gatherSearch || pageSize === "all") {
            const all = await fetchAllSearchHits(query, { namesOnly, signal: controller.signal });
            if (controller.signal.aborted) return;
            setSearchState({ query, namesOnly, hits: all.hits, total: all.total, gathered: true });
          } else {
            const page = await fetchSearchPageIndex(query, {
              namesOnly,
              signal: controller.signal,
              limit: pageSize,
              page: serverPage,
              cache: searchCache.current,
            });
            if (controller.signal.aborted) return;
            setSearchState({ query, namesOnly, hits: page.hits, total: page.total, gathered: false });
          }
          setSearching(false);
          setSearchError(null);
        } catch (err: unknown) {
          if (controller.signal.aborted) return;
          setSearching(false);
          setSearchError(err instanceof Error ? err.message : "Search failed");
        }
      })();
    }, delay);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    query,
    namesOnly,
    revision,
    gatherSearch,
    searchPageSize,
    searchServerPage,
  ]);

  useEffect(() => {
    // An old result is ignored once the query changes, so nothing needs clearing here.
    if (!wantsValueFind(query, namesOnly)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .findValue(query, { kinds: DASHBOARD_FIND_KINDS, signal: controller.signal })
        .then((result) => {
          if (!controller.signal.aborted) setValueFind({ query, result });
        })
        .catch(() => {
          // Value matches add to the name and tag matches. When they fail, the search keeps what it has.
          if (!controller.signal.aborted) setValueFind(null);
        });
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, namesOnly, revision]);

  const openCreateFolder = () => {
    setNameValue("");
    setModal({ type: "folder" });
  };

  const openCreateDiagram = () => {
    setNameValue("");
    setPreset({ id: "", style: null });
    setModal({ type: "diagram" });
  };

  const newFlag = searchParams.get("new");
  useEffect(() => {
    if (newFlag !== "diagram" && newFlag !== "folder") return;
    if (newFlag === "diagram") openCreateDiagram();
    else openCreateFolder();
    const next = new URLSearchParams(searchParams);
    next.delete("new");
    setSearchParams(next, { replace: true });
    // Open the same create modals the toolbar buttons use, once per flag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newFlag]);

  const { toasts, dismissToast, offerUndo, undoLatest } = useUndoToasts({
    onSummary: setStatus,
    onMoved: (from, to) => {
      movedFolder.current = { from, to };
    },
    onUndone: async () => {
      await refresh();
      await loadTrash();
    },
  });
  const itemActions = useLibraryItemActions({
    tree,
    moveFolder: folder,
    titleOf: (path) => metaByPath.get(path)?.title,
    offerUndo,
    onStatus: setStatus,
    onWarning: showWarning,
    onError: showFailure,
    clearError: clearActionError,
    refresh,
    onMoved: (from, to, isFolder) => {
      if (isFolder) movedFolder.current = { from, to };
    },
    onDeleted: (path) => {
      if (folder === path || folder.startsWith(`${path}/`)) setFolder("");
    },
    onTrash: setTrash,
  });
  const libraryActions: LibraryActions = {
    openFolder: (path) => {
      setShowTrash(false);
      setFolder(path);
    },
    newDiagram: (path) => navigate(path ? `/?folder=${encodeURIComponent(path)}&new=diagram` : "/?new=diagram"),
    present: presentFile,
    toggleBookmark: (path) => void toggleFavorite(path),
    share: itemActions.share,
    rename: itemActions.rename,
    move: itemActions.move,
    duplicate: (path) => void itemActions.duplicate(path),
    trash: (path) => void itemActions.trash(path),
    addToSite: itemActions.addToSite,
    offerUndo,
  };

  const handleConfirm = async () => {
    if (!modal) return;
    clearActionError();
    try {
      if (modal.type === "folder") {
        const name = nameValue.trim();
        if (!name) throw new Error("Folder name is required");
        const path = joinPath(folder, name);
        await api.createFolder(path);
        await refresh();
        setFolder(path);
      } else if (modal.type === "diagram") {
        const stem = sanitizeFileStem(nameValue);
        if (!stem) throw new Error("File name is required");
        const filename = ensureMmd(stem);
        const path = joinPath(folder, filename);
        await api.writeFile(path, contentWithStyle("flowchart TD\n  A[Start] --> B[Edit me]\n", preset.style));
        await refresh();
        navigate(`/edit/${path}`);
        return;
      }
      setModal(null);
    } catch (err) {
      showFailure(err instanceof Error ? err.message : "Action failed");
    }
  };

  const restoreItem = async (id: string, options?: { path?: string; overwrite?: boolean }) => {
    clearActionError();
    try {
      await api.restoreTrash(id, options);
      setCollision(null);
      await refresh();
      await loadTrash();
    } catch (err) {
      if (err instanceof ApiError && err.code === "collision") {
        setCollision({
          id,
          path: err.path || "that path",
          suggestedPath: err.suggestedPath,
        });
        return;
      }
      showFailure(err instanceof Error ? err.message : "Restore failed");
    }
  };

  const restoreMany = async (ids: string[]) => {
    clearActionError();
    const result = await restoreTrashSelection(
      ids,
      async (id, options) => {
        await api.restoreTrash(id, options);
      },
      (info) =>
        new Promise((resolve) => {
          setCollision({ ...info, resolve });
        }),
    );
    await refresh();
    await loadTrash();
    setStatus(restoreSummary(result));
    return result;
  };

  const purgeMany = async (ids: string[]) => {
    clearActionError();
    try {
      for (const id of ids) await api.purgeTrash(id);
      await loadTrash();
    } catch (err) {
      showFailure(err instanceof Error ? err.message : "Could not delete those items");
    }
  };

  const purgeItem = async (id: string) => {
    const ok = await confirmChoice({
      title: "Delete permanently",
      message: "Delete this item permanently? This cannot be undone.",
      confirmLabel: "Delete permanently",
      danger: true,
    });
    if (!ok) return;
    clearActionError();
    try {
      await api.purgeTrash(id);
      await loadTrash();
    } catch (err) {
      showFailure(err instanceof Error ? err.message : "Could not delete that item");
    }
  };

  const emptyTrash = async () => {
    const ok = await confirmChoice({
      title: "Empty trash",
      message: "Empty the trash? This permanently deletes everything in it.",
      confirmLabel: "Empty trash",
      danger: true,
    });
    if (!ok) return;
    clearActionError();
    try {
      await api.emptyTrash();
      await loadTrash();
    } catch (err) {
      showFailure(err instanceof Error ? err.message : "Could not empty the trash");
    }
  };

  const beginImport = async (toFolder: string, picked: File[], sawDirectory: boolean) => {
    if (picked.length === 0) {
      showWarning(
        sawDirectory
          ? "Import individual files. Folders are not imported."
          : "Nothing in that drop can be imported.",
      );
      return;
    }
    try {
      const drafts = await draftsFromFiles(picked);
      const only = drafts.length === 1 ? drafts[0] : null;
      if (only?.route === "from-data") {
        sessionStorage.setItem(
          IMPORT_DATA_KEY,
          JSON.stringify({ text: only.text, fileName: only.sourceName, format: only.dataFormat || "auto" }),
        );
        navigate(`/generate?folder=${encodeURIComponent(toFolder)}`);
        return;
      }
      if (only?.route === "style-presets") {
        sessionStorage.setItem(IMPORT_PRESET_KEY, only.text);
        navigate("/settings#style-presets");
        return;
      }
      setImportFolder(toFolder);
      setImportDrafts(drafts);
      setShowTrash(false);
      clearActionError();
      setStatus(
        sawDirectory ? "Folders in that drop were skipped. Review the files before importing." : null,
      );
    } catch (err) {
      setStatus(null);
      showFailure(err instanceof Error ? err.message : "Could not read those files.");
    }
  };

  const finishBulk = async (verb: string, outcomes: BulkItemOutcome[]) => {
    lastBulk.current = outcomes;
    setStatus(bulkSummary(verb, outcomes));
    const failed = new Set(outcomes.filter((item) => !item.ok).map((item) => item.path));
    setSelected((current) => current.filter((item) => failed.has(item.path)));
    await refresh();
  };

  const runBulkMove = async (toFolder: string, items: readonly SelectableItem[]) => {
    const plan = planBulkMove(items, toFolder, collectPaths(tree));
    const outcomes = await settleEach(items, "move", async (item) => {
      const step = plan.find((entry) => entry.path === item.path);
      if (!step?.ok) return { ok: false, reason: step?.reason || "Could not move that item." };
      if (step.withFolder) return { ok: true, from: item.path, reason: step.reason };
      try {
        if (step.copy && step.to) {
          const result = await api.rename(item.path, step.to);
          return { ok: true, from: item.path, to: result.path };
        }
        const result = await api.move(item.path, toFolder);
        return { ok: true, from: item.path, to: result.path };
      } catch (err) {
        if (err instanceof ApiError && err.code === "links" && !(step.copy && step.to)) {
          const result = await api.move(item.path, toFolder, true);
          return { ok: true, from: item.path, to: result.path };
        }
        if (err instanceof ApiError && err.code === "links" && step.to) {
          const result = await api.rename(item.path, step.to, true);
          return { ok: true, from: item.path, to: result.path };
        }
        return { ok: false, reason: explainOrganizeError(err) };
      }
    });
    setBulkMoveOpen(false);
    await finishBulk("Moved", outcomes);
    const steps = bulkUndoSteps("move", outcomes);
    offerUndo(bulkMoveToast(steps.length, toFolder), steps);
  };

  const runBulkTag = async (mode: "add" | "remove", tag: string) => {
    const outcomes = await settleEach(selected, "tag", async (item) => {
      if (item.kind === "folder") return { ok: true, reason: "Folders are not tagged." };
      const same = (value: string) => value.toLowerCase() === tag.toLowerCase();
      if (item.kind === "cable") {
        const file = await api.readCableMap(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeCableMap(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      if (item.kind === "ipplans") {
        const file = await api.readIpPlan(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeIpPlan(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      if (item.kind === "sites") {
        const file = await api.readSite(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeSite(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      if (item.kind === "racks") {
        const file = await api.readRackElevation(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeRackElevation(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      if (item.kind === "runbooks") {
        const file = await api.readRunbook(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeRunbook(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      if (item.kind === "circuits") {
        const file = await api.readCircuitInventory(item.path);
        const previous = file.document.tags ?? [];
        const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
        const document = { ...file.document };
        if (next.length === 0) delete document.tags;
        else document.tags = next;
        const written = await api.writeCircuitInventory(item.path, document, { expectedHash: file.hash });
        return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
      }
      const file = await api.readFile(item.path);
      const previous = parseDiagram(file.content).tags ?? [];
      const next = mode === "add" ? (previous.some(same) ? previous : [...previous, tag]) : previous.filter((value) => !same(value));
      const patched = applyDiagramPatch(file.content, { tags: next });
      if (!patched.ok) return { ok: false, reason: patched.error, previousTags: previous };
      const written = await api.writeFile(item.path, patched.source, { expectedHash: file.hash });
      return { ok: true, previousTags: previous, nextTags: next, hash: written.hash };
    });
    setBulkTagOpen(false);
    await finishBulk("Tagged", outcomes);
    const steps = bulkUndoSteps("tag", outcomes);
    offerUndo(bulkTagToast(steps.length), steps);
  };

  const runBulkTrash = async () => {
    const counts = selectionCounts(selected);
    const ok = await confirmChoice({
      title: "Move to trash",
      message: `Move ${selectionBreakdown(counts)} to the trash? You can restore them later.`,
      confirmLabel: "Move to trash",
      danger: true,
    });
    if (!ok) return;
    const outcomes = await settleEach(selected, "trash", async (item) => {
      try {
        await api.delete(item.path, false);
        return { ok: true, from: item.path };
      } catch (err) {
        if (err instanceof ApiError && err.code === "data") {
          await api.delete(item.path, false, true);
          return { ok: true, from: item.path };
        }
        if (err instanceof ApiError && err.code === "linked") {
          // A package in the same selection goes to the trash too, so only the others are asked about.
          const sites = (err.files ?? []).filter((file) => isSitePath(file) && !selected.some((entry) => entry.path === file));
          if (sites.length > 0 && !(await askAboutLinks(brokenLinksText(sites), sites, "Move to trash anyway"))) {
            return { ok: false, reason: "Kept, because a site package uses it." };
          }
          await api.delete(item.path, true);
          return { ok: true, from: item.path };
        }
        return { ok: false, reason: explainOrganizeError(err) };
      }
    });
    const listed = await api.trash();
    setTrash(listed.items);
    await finishBulk("Trashed", outcomes);
    const steps = bulkUndoSteps("trash", outcomes, listed.items);
    offerUndo(bulkTrashToast(steps.length), steps);
  };

  const startDrag = (event: DragEvent, item: DragItem) => {
    const inSelection = selected.some((entry) => entry.path === item.path);
    const group = inSelection
      ? selected.map((entry) => ({
          path: entry.path,
          type: entry.kind === "folder" ? ("folder" as const) : ("file" as const),
        }))
      : undefined;
    dragGroupRef.current = group && group.length > 1 ? group : null;
    dragItemRef.current = item;
    writeDragItem(event.dataTransfer, group && group.length > 1 ? { ...item, group } : item);
    setDragPath(item.path);
  };

  const endDrag = () => {
    const reason = rejectRef.current;
    const landed = landedRef.current;
    dragItemRef.current = null;
    dragGroupRef.current = null;
    rejectRef.current = null;
    landedRef.current = false;
    setDragPath(null);
    setOver(null);
    // A refused drop sets dropEffect to none, so the browser never fires drop.
    // The reason is reported when the drag ends.
    if (!landed && reason) {
      showWarning(reason);
    }
  };

  const kindOf = (dataTransfer: DataTransfer) =>
    dragItemRef.current ? "item" : classifyDrag(dataTransfer);

  const assignOver = (next: OverTarget | null) => {
    setOver((current) => (sameOver(current, next) ? current : next));
  };

  const markFolder = (toFolder: string, event: DragPayload) => {
    const kind = kindOf(event.dataTransfer);
    if (kind === "unknown") return;
    event.preventDefault();
    event.stopPropagation();
    if (kind === "files") {
      event.dataTransfer.dropEffect = "copy";
      rejectRef.current = null;
      assignOver({ kind: "folder", path: toFolder, valid: true });
      return;
    }
    const item = dragItemRef.current;
    if (!item) {
      event.dataTransfer.dropEffect = "none";
      rejectRef.current = "That item cannot be moved.";
      assignOver({ kind: "folder", path: toFolder, valid: false });
      return;
    }
    const decision = dropMoveState(item, toFolder, takenRef.current);
    event.dataTransfer.dropEffect = decision.ok ? "move" : "none";
    rejectRef.current = decision.ok ? null : decision.reason;
    assignOver({ kind: "folder", path: toFolder, valid: decision.ok });
  };

  const dropOnFolder = (toFolder: string, event: DragPayload) => {
    const kind = kindOf(event.dataTransfer);
    if (kind === "unknown") return;
    landedRef.current = true;
    event.preventDefault();
    event.stopPropagation();
    setOver(null);
    if (kind === "files") {
      const { files, sawDirectory } = filesFromDataTransfer(event.dataTransfer);
      void beginImport(toFolder, files, sawDirectory);
      return;
    }
    const group = dragGroupRef.current;
    const item = dragItemRef.current ?? readDragItem(event.dataTransfer);
    dragItemRef.current = null;
    dragGroupRef.current = null;
    setDragPath(null);
    if (group && group.length > 1) {
      const moving: SelectableItem[] = group.map((entry) => ({
        path: entry.path,
        kind:
          entry.type === "folder"
            ? "folder"
            : isCableMapFile(entry.path)
              ? "cable"
              : isCircuitInventoryFile(entry.path)
                ? "circuits"
                : isRunbookFile(entry.path)
                  ? "runbooks"
                  : isRacksFile(entry.path)
                    ? "racks"
                    : isIpPlanFile(entry.path)
                      ? "ipplans"
                      : isSiteFile(entry.path)
                        ? "sites"
                        : "diagram",
      }));
      void runBulkMove(toFolder, moving);
      return;
    }
    if (!item) return;
    const decision = dropMoveState(item, toFolder, takenRef.current);
    if (!decision.ok) {
      setStatus(null);
      showWarning(decision.reason);
      return;
    }
    void itemActions.moveTo(item.path, toFolder, item.type === "folder");
  };

  const markTrash = (event: DragPayload) => {
    const kind = kindOf(event.dataTransfer);
    if (kind === "unknown") return;
    event.preventDefault();
    event.stopPropagation();
    if (kind === "files" || !dragItemRef.current) {
      event.dataTransfer.dropEffect = "none";
      rejectRef.current = TRASH_FILES_MESSAGE;
      assignOver(null);
      return;
    }
    event.dataTransfer.dropEffect = "move";
    rejectRef.current = null;
    assignOver({ kind: "trash", valid: true });
  };

  const leaveTrash = () => setOver((current) => (current?.kind === "trash" ? null : current));

  // A drop asks the same questions as Delete, or as Move to trash for a selection.
  const dropOnTrash = (event: DragPayload) => {
    const kind = kindOf(event.dataTransfer);
    if (kind === "unknown") return;
    landedRef.current = true;
    event.preventDefault();
    event.stopPropagation();
    setOver(null);
    const group = dragGroupRef.current;
    const item = dragItemRef.current;
    dragItemRef.current = null;
    dragGroupRef.current = null;
    setDragPath(null);
    if (kind === "files" || !item) {
      setStatus(null);
      showWarning(TRASH_FILES_MESSAGE);
      return;
    }
    if (group) void runBulkTrash();
    else void itemActions.trash(item.path);
  };

  const markPane = (event: DragEvent<HTMLElement>) => {
    const kind = kindOf(event.dataTransfer);
    if (kind === "unknown") return;
    event.preventDefault();
    event.stopPropagation();
    if (showTrash) {
      event.dataTransfer.dropEffect = "none";
      rejectRef.current = TRASH_FILES_MESSAGE;
      assignOver(null);
      return;
    }
    if (kind === "files") {
      event.dataTransfer.dropEffect = "copy";
      rejectRef.current = null;
      assignOver({ kind: "pane", valid: true });
      return;
    }
    const item = dragItemRef.current;
    if (!item) {
      event.dataTransfer.dropEffect = "none";
      rejectRef.current = "That item cannot be moved.";
      assignOver({ kind: "pane", valid: false });
      return;
    }
    const decision = dropMoveState(item, folder, takenRef.current);
    event.dataTransfer.dropEffect = decision.ok ? "move" : "none";
    rejectRef.current = decision.ok ? null : decision.reason;
    assignOver({ kind: "pane", valid: decision.ok });
  };

  const dropOnPane = (event: DragEvent<HTMLElement>) => {
    if (kindOf(event.dataTransfer) === "unknown") return;
    landedRef.current = true;
    event.preventDefault();
    event.stopPropagation();
    if (showTrash) {
      setStatus(null);
      showWarning(TRASH_FILES_MESSAGE);
      setOver(null);
      return;
    }
    dropOnFolder(folder, event);
  };

  const rejectFileDrop = (event: DragPayload) => {
    if (kindOf(event.dataTransfer) !== "item") return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "none";
    rejectRef.current = "Drop onto a folder. Diagrams are not drop targets.";
  };

  const dropOnFile = (event: DragPayload) => {
    if (kindOf(event.dataTransfer) !== "item") return;
    landedRef.current = true;
    event.preventDefault();
    event.stopPropagation();
    setOver(null);
    setStatus(null);
    showWarning("Drop onto a folder. Diagrams are not drop targets.");
  };

  useCommandHost({
    route: "dashboard",
    actions: {
      newDiagram: openCreateDiagram,
      newFolder: openCreateFolder,
      focusSearch: () => document.getElementById("diagram-search")?.focus(),
      importFiles: () => fileInputRef.current?.click(),
      openTrash: () => {
        setShowTrash(true);
        setSearch("");
      },
      emptyTrash: () => {
        void emptyTrash();
      },
      openDiagram: (path) => navigate(`/edit/${path}`),
      openFolder: (path) => {
        setShowTrash(false);
        setFolder(path);
      },
      renameItem: itemActions.rename,
      moveItem: (path, isFolder) => itemActions.move(path, isFolder),
      duplicateItem: (itemPath) => {
        void itemActions.duplicate(itemPath);
      },
      trashItem: (path) => {
        void itemActions.trash(path);
      },
      restoreTrash: (id) => {
        void restoreItem(id);
      },
      undo: toasts.length > 0 ? undoLatest : undefined,
    },
    items: commandItems,
    trashItems: trash.map((item) => ({ id: item.id, name: item.name, type: item.type })),
    hasPreview: false,
    autoUpdate: false,
    readOnly: false,
    conflictOpen: false,
  });

  const knownPaths = useMemo(() => {
    const paths = new Set(flattenFiles(tree).map((file) => file.path));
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

  const folderHighlight =
    over?.kind === "folder" ? { path: over.path, valid: over.valid } : null;
  const title = folder ? displayName(folder) : "Dashboard";
  const paneClass = over?.kind === "pane" ? (over.valid ? " drop-valid" : " drop-invalid") : "";

  const folderNames = files.map((file) => file.name);
  const diagramNameIssue = modal?.type === "diagram" ? fileNameIssue(nameValue, folderNames) : null;

  const heading = showTrash ? "Trash" : search.trim() ? "Search" : title;
  usePageTitle(pageTitle(heading));

  const quietRefresh = useCallback(async () => {
    const main = document.querySelector("main.main");
    const scrollTop = main instanceof HTMLElement ? main.scrollTop : window.scrollY;
    const scrollLeft = main instanceof HTMLElement ? main.scrollLeft : window.scrollX;
    const focus = document.activeElement;
    await refreshQuiet();
    if (showTrash) setTrash((await api.trash()).items);
    const current = bannerRef.current;
    const notice = current.actionError
      ? { text: current.actionError, tone: current.graceful ? ("warning" as const) : ("error" as const), graceful: current.graceful }
      : current.status
        ? { text: current.status, tone: "info" as const, graceful: true }
        : null;
    const kept = noticeAfterTick(notice, { refreshOn: true, ran: true });
    if (current.graceful) {
      setActionError(kept && kept.tone === "warning" ? kept.text : null);
      setGraceful(Boolean(kept && kept.tone === "warning"));
    }
    if (current.status) setStatus(kept && kept.tone === "info" ? kept.text : null);
    if (main instanceof HTMLElement) {
      main.scrollTop = scrollTop;
      main.scrollLeft = scrollLeft;
    } else {
      window.scrollTo(scrollLeft, scrollTop);
    }
    if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true });
  }, [refreshQuiet, showTrash]);

  const refreshBlocked = useCallback(
    () => ({
      dialogOpen:
        modal !== null ||
        itemActions.open ||
        collision !== null ||
        importDrafts !== null ||
        document.querySelector("[role='dialog'], [role='menu']") !== null,
      renameOpen: itemActions.renaming,
      dragActive: dragPath !== null,
      bulkBusy: itemActions.busy || importDrafts !== null,
    }),
    [modal, itemActions.open, itemActions.renaming, itemActions.busy, collision, importDrafts, dragPath],
  );

  const autoRefresh = useDashboardAutoRefresh({
    active: true,
    blocked: refreshBlocked,
    refresh: quietRefresh,
  });

  // A pull changed files. Read the list again once nobody is in the middle of something.
  const lastPullAt = useSyncSummary()?.lastPullAt;
  const shownPull = useRef(lastPullAt);
  useEffect(() => {
    if (lastPullAt === undefined || shownPull.current === lastPullAt) return;
    if (shownPull.current === undefined) {
      shownPull.current = lastPullAt;
      return;
    }
    const show = () => {
      if (Object.values(refreshBlocked()).some(Boolean)) return false;
      shownPull.current = lastPullAt;
      void Promise.all([quietRefresh(), loadTrash()]).catch(() => undefined);
      return true;
    };
    if (show()) return;
    const timer = window.setInterval(() => {
      if (show()) window.clearInterval(timer);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [lastPullAt, quietRefresh, refreshBlocked]);
  const workspaceError = error && error !== hiddenWorkspaceError ? error : null;
  const topNotice = actionError
    ? { text: actionError, tone: graceful ? ("warning" as const) : ("error" as const) }
    : workspaceError
      ? { text: workspaceError, tone: "error" as const }
      : null;

  return (
    <LibraryHealthContext.Provider value={healthByPath}>
    <LibraryActionsContext.Provider value={libraryActions}>
    <WorkspaceShell
      docs="dashboard"
      width={sidebar}
      sidebar={
      <Sidebar
        tree={visibleTree}
        bookmarks={bookmarks}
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
        circuitInventories={circuitInventories}
        runbooks={runbooks}
        rackElevations={rackElevations}
        ipPlans={ipPlans}
        sites={sites}
        attentionCount={problemCount}
        currentFolder={showTrash ? "__other__" : folder}
        search={search}
        namesOnly={namesOnly}
        onNamesOnly={setNamesOnly}
        onSearch={(value) => {
          setSearch(value);
          if (value.trim()) setShowTrash(false);
        }}
        onSelectFolder={(path) => {
          setShowTrash(false);
          setFolder(path);
        }}
        onNewFolder={openCreateFolder}
        trashCount={trash.length}
        trashActive={showTrash}
        onOpenTrash={() => {
          setShowTrash(true);
          setSearch("");
        }}
        dropHighlight={folderHighlight}
        onFolderDragOver={markFolder}
        onFolderDrop={dropOnFolder}
        trashHighlight={over?.kind === "trash"}
        onTrashDragOver={markTrash}
        onTrashDragLeave={leaveTrash}
        onTrashDrop={dropOnTrash}
        cableCounts={cableCounts}
        circuitCounts={circuitCounts}
        runbookCounts={runbookCounts}
        rackCounts={rackCounts}
        ipPlanCounts={ipPlanCounts}
        siteCounts={siteCounts}
      />
      }
    >
      <main className={`main${paneClass}${!showTrash && selected.length > 0 ? " has-selection" : ""}${toasts.length > 0 ? " has-toasts" : ""}`} onDragOver={markPane} onDrop={dropOnPane}>
        <header className="page-header">
          <h1>{heading}</h1>
          <HeaderActions className="page-header-actions" docs="dashboard" backToDashboard={showTrash} />
        </header>

        <div aria-live="polite">
          <SyncConflictAlert />
          {topNotice ? (
            <DashboardBanner
              tone={topNotice.tone}
              text={topNotice.text}
              onDismiss={() => {
                if (actionError) clearActionError();
                else setHiddenWorkspaceError(topNotice.text);
              }}
            />
          ) : null}
          {status && !topNotice ? (
            <DashboardBanner tone="info" text={status} onDismiss={() => setStatus(null)} />
          ) : null}
        </div>
        <p id="drag-help" className="sr-only">
          Drag a diagram or folder onto a folder to move it, or onto Trash in the sidebar to delete it.
          Move to folder and Delete do the same things from the keyboard.
        </p>

        <div className="toolbar">
          {showTrash ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => void emptyTrash()}
              disabled={trash.length === 0}
            >
              Empty trash
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={openCreateDiagram}>
                New diagram
              </button>
              <button type="button" className="btn btn-ghost" onClick={openCreateFolder}>
                New folder
              </button>
              <Link className="btn btn-ghost" to={`/templates?folder=${encodeURIComponent(folder)}`}>
                Templates
              </Link>
              <Link className="btn btn-ghost" to={`/generate?folder=${encodeURIComponent(folder)}`}>
                From data
              </Link>
              <Link className="btn btn-ghost" to="/new">
                Paste Mermaid
              </Link>
              <ImportButton onClick={() => fileInputRef.current?.click()} />
              <span className="toolbar-split" aria-hidden="true" />
              <button
                type="button"
                className="btn btn-ghost"
                aria-pressed={selectMode}
                onClick={() => {
                  if (selectMode) clearSelection();
                  else setSelectMode(true);
                }}
              >
                Select
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => openWorkspaceReplace({ folder })}>
                Replace across diagrams
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                hidden
                aria-label="Import diagram files"
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  event.target.value = "";
                  if (picked.length === 0) return;
                  void beginImport(folder, picked, false);
                }}
              />
            </>
          )}
          <div className="toolbar-end">
          {!showTrash && (
            <label className="search-option">
              <input
                type="checkbox"
                checked={layeredOnly}
                onChange={(event) => setLayeredOnly(event.target.checked)}
              />
              Layered only
            </label>
          )}
          {!showTrash && (
            <div className="view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={view === "grid" ? "active" : ""}
                aria-pressed={view === "grid"}
                onClick={() => chooseView("grid")}
              >
                Grid
              </button>
              <button
                type="button"
                className={view === "list" ? "active" : ""}
                aria-pressed={view === "list"}
                onClick={() => chooseView("list")}
              >
                List
              </button>
            </div>
          )}
          <DashboardAutoRefresh
            choice={autoRefresh.choice}
            onChange={autoRefresh.setChoice}
            updatedAt={autoRefresh.updatedAt}
            note={autoRefresh.note}
          />
          </div>
        </div>

        {loading ? <p>Loading workspace…</p> : null}
        {!showTrash && folderTags.length > 0 ? (
          <div className="tag-filter" role="group" aria-label="Filter by tag">
            <TagCombobox
              catalog={folderTags}
              exclude={tagFilter}
              allowCreate={false}
              label="Filter by tag"
              placeholder="Filter by tag"
              onAdd={toggleTag}
            />
            <button
              type="button"
              className={tagFilter.length === 0 ? "active" : ""}
              onClick={() => setTagFilter([])}
            >
              All tags
            </button>
            {folderTags.map((item) => (
              <button
                key={item.tag}
                type="button"
                className={tagFilter.includes(item.tag) ? "active" : ""}
                aria-pressed={tagFilter.includes(item.tag)}
                aria-label={`${item.tag}, ${item.count} in this folder`}
                onClick={() => toggleTag(item.tag)}
              >
                {item.tag}
                <span className="tag-filter-count"> ({item.count})</span>
              </button>
            ))}
          </div>
        ) : !showTrash && !loading ? (
          <p className="tag-filter-empty">No tags in this folder</p>
        ) : null}
        {dragPath ? (
          <p className="drop-hint">Drop on a folder to move, or on Trash to delete. A highlighted folder can take the item.</p>
        ) : null}
        {!showTrash && summary?.status === "ready" && summary.stale ? (
          <p className="health-stale">Diagrams have changed since the last check.</p>
        ) : null}

        {showTrash ? (
          <TrashList
            items={trash}
            tree={tree}
            onRestore={(id) => void restoreItem(id)}
            onPurge={(id) => void purgeItem(id)}
            onRestoreMany={(ids) => restoreMany(ids)}
            onPurgeMany={(ids) => purgeMany(ids)}
          />
        ) : query ? (
          <>
            <div className="section-title">
              {freshSearch
                ? `${diagramMatchCount + cableQueryHits.length + circuitQueryHits.length + runbookQueryHits.length + rackQueryHits.length + ipPlanQueryHits.length + siteQueryHits.length} match${diagramMatchCount + cableQueryHits.length + circuitQueryHits.length + runbookQueryHits.length + rackQueryHits.length + ipPlanQueryHits.length + siteQueryHits.length === 1 ? "" : "es"}`
                : "Searching…"}
            </div>
            {searchError ? <div className="error-banner">{searchError}</div> : null}
            {searching && !freshSearch ? <p>Searching…</p> : null}
            {freshSearch && diagramMatchCount === 0 && cableQueryHits.length === 0 && circuitQueryHits.length === 0 && runbookQueryHits.length === 0 && rackQueryHits.length === 0 && ipPlanQueryHits.length === 0 && siteQueryHits.length === 0 ? (
              <div className="empty-state">Nothing matches that search.</div>
            ) : null}
            {diagramMatchCount > 0 ? (
              <DashboardSection
                id="dashboard-diagrams-search"
                title="Diagrams"
                count={diagramMatchCount}
                storageKey={DASHBOARD_DIAGRAMS_OPEN_KEY}
                scrollRef={searchDiagramPager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={diagramMatchCount}
                    checked={searchDiagramsComplete && sectionAllSelected(selected, diagramSelectItems)}
                    onClick={() => void selectSearchDiagrams()}
                  />
                ) : null}
                {view === "grid" ? (
                  <div className="card-grid">
                    {visibleSearch.map((hit) => (
                      <DiagramCard
                        key={hit.path}
                        path={hit.path}
                        href={editorHref(hit.path, hit.line, query)}
                        match={hit}
                        meta={metaByPath.get(hit.path)}
                        onTag={toggleTag}
                        mtimeMs={filesByPath.get(hit.path)?.mtimeMs ?? 0}
                        problems={healthByPath.get(hit.path)}
                        favorited={favorites.includes(hit.path)}
                        dragging={dragPath === hit.path}
                        onDragStart={(event) => startDrag(event, { path: hit.path, type: "file" })}
                        onDragEnd={endDrag}
                        onDragOver={rejectFileDrop}
                        onDrop={dropOnFile}
                        onFavorite={() => void toggleFavorite(hit.path)}
                        onPresent={() => presentFile(hit.path)}
                        onRename={() => itemActions.rename(hit.path, false)}
                        onMove={() => itemActions.move(hit.path, false)}
                        onDuplicate={() => void itemActions.duplicate(hit.path)}
                        onDelete={() => void itemActions.trash(hit.path)}
                        onShare={() => itemActions.share(hit.path)}
                        {...selectProps("search-diagrams", diagramSelectItems, { path: hit.path, kind: "diagram" }, `Select diagram ${displayName(hit.path)}`)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="list-view">
                    {visibleSearch.map((hit) => (
                      <ListRow
                        key={hit.path}
                        path={hit.path}
                        href={editorHref(hit.path, hit.line, query)}
                        match={hit}
                        meta={metaByPath.get(hit.path)}
                        onTag={toggleTag}
                        mtimeMs={filesByPath.get(hit.path)?.mtimeMs ?? 0}
                        problems={healthByPath.get(hit.path)}
                        favorited={favorites.includes(hit.path)}
                        dragging={dragPath === hit.path}
                        onDragStart={(event) => startDrag(event, { path: hit.path, type: "file" })}
                        onDragEnd={endDrag}
                        onDragOver={rejectFileDrop}
                        onDrop={dropOnFile}
                        onFavorite={() => void toggleFavorite(hit.path)}
                        onPresent={() => presentFile(hit.path)}
                        onRename={() => itemActions.rename(hit.path, false)}
                        onMove={() => itemActions.move(hit.path, false)}
                        onDuplicate={() => void itemActions.duplicate(hit.path)}
                        onDelete={() => void itemActions.trash(hit.path)}
                        onShare={() => itemActions.share(hit.path)}
                        {...selectProps("search-diagrams", diagramSelectItems, { path: hit.path, kind: "diagram" }, `Select diagram ${displayName(hit.path)}`)}
                      />
                    ))}
                  </div>
                )}
                <PagerBar
                  pager={searchDiagramPager}
                  count={diagramMatchCount}
                  selectLabel="Search diagrams per page"
                  navLabel="Search diagram pages"
                />
              </DashboardSection>
            ) : null}
            {cableQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-cables-search"
                title="Cable maps"
                count={cableQueryHits.length}
                storageKey={DASHBOARD_CABLES_OPEN_KEY}
                scrollRef={searchCablePager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={cableQueryHits.length}
                    checked={sectionAllSelected(selected, cableSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, cableSelectItems, !sectionAllSelected(current, cableSelectItems)))
                    }
                  />
                ) : null}
                <CableMapCards
                  maps={searchCablePager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={cableValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(cableMapPresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) => selectProps("search-cables", cableSelectItems, { path: item, kind: "cable" }, `Select cable map ${name}`)}
                />
                <PagerBar
                  pager={searchCablePager}
                  count={cableQueryHits.length}
                  selectLabel="Search cable maps per page"
                  navLabel="Search cable map pages"
                />
              </DashboardSection>
            ) : null}
            {circuitQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-circuits-search"
                title="Circuit inventories"
                count={circuitQueryHits.length}
                storageKey={DASHBOARD_CIRCUITS_OPEN_KEY}
                scrollRef={searchCircuitPager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={circuitQueryHits.length}
                    checked={sectionAllSelected(selected, circuitSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, circuitSelectItems, !sectionAllSelected(current, circuitSelectItems)))
                    }
                  />
                ) : null}
                <CircuitInventoryCards
                  inventories={searchCircuitPager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={circuitValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(circuitInventoryPresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) =>
                    selectProps("search-circuits", circuitSelectItems, { path: item, kind: "circuits" }, `Select circuit inventory ${name}`)
                  }
                />
                <PagerBar
                  pager={searchCircuitPager}
                  count={circuitQueryHits.length}
                  selectLabel="Search circuit inventories per page"
                  navLabel="Search circuit inventory pages"
                />
              </DashboardSection>
            ) : null}
            {runbookQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-runbooks-search"
                title="Change runbooks"
                count={runbookQueryHits.length}
                storageKey={DASHBOARD_RUNBOOKS_OPEN_KEY}
                scrollRef={searchRunbookPager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={runbookQueryHits.length}
                    checked={sectionAllSelected(selected, runbookSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, runbookSelectItems, !sectionAllSelected(current, runbookSelectItems)))
                    }
                  />
                ) : null}
                <RunbookCards
                  runbooks={searchRunbookPager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={runbookValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(runbookPresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) =>
                    selectProps("search-runbooks", runbookSelectItems, { path: item, kind: "runbooks" }, `Select change runbook ${name}`)
                  }
                />
                <PagerBar
                  pager={searchRunbookPager}
                  count={runbookQueryHits.length}
                  selectLabel="Search change runbooks per page"
                  navLabel="Search change runbook pages"
                />
              </DashboardSection>
            ) : null}
            {rackQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-racks-search"
                title="Rack elevations"
                count={rackQueryHits.length}
                storageKey={DASHBOARD_RACKS_OPEN_KEY}
                scrollRef={searchRackPager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={rackQueryHits.length}
                    checked={sectionAllSelected(selected, rackSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, rackSelectItems, !sectionAllSelected(current, rackSelectItems)))
                    }
                  />
                ) : null}
                <RackCards
                  elevations={searchRackPager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={rackValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(racksPresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) =>
                    selectProps("search-racks", rackSelectItems, { path: item, kind: "racks" }, `Select rack elevation ${name}`)
                  }
                />
                <PagerBar
                  pager={searchRackPager}
                  count={rackQueryHits.length}
                  selectLabel="Search rack elevations per page"
                  navLabel="Search rack elevation pages"
                />
              </DashboardSection>
            ) : null}
            {ipPlanQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-ipplans-search"
                title="IP and VLAN plans"
                count={ipPlanQueryHits.length}
                storageKey={DASHBOARD_IPPLANS_OPEN_KEY}
                scrollRef={searchIpPlanPager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={ipPlanQueryHits.length}
                    checked={sectionAllSelected(selected, ipPlanSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, ipPlanSelectItems, !sectionAllSelected(current, ipPlanSelectItems)))
                    }
                  />
                ) : null}
                <IpPlanCards
                  plans={searchIpPlanPager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={ipPlanValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(ipPlanPresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) =>
                    selectProps("search-ipplans", ipPlanSelectItems, { path: item, kind: "ipplans" }, `Select IP and VLAN plan ${name}`)
                  }
                />
                <PagerBar
                  pager={searchIpPlanPager}
                  count={ipPlanQueryHits.length}
                  selectLabel="Search IP and VLAN plans per page"
                  navLabel="Search IP and VLAN plan pages"
                />
              </DashboardSection>
            ) : null}
            {siteQueryHits.length > 0 ? (
              <DashboardSection
                id="dashboard-sites-search"
                title="Site packages"
                count={siteQueryHits.length}
                storageKey={DASHBOARD_SITES_OPEN_KEY}
                scrollRef={searchSitePager.attachScroll}
              >
                {showSelect ? (
                  <SelectAllButton
                    count={siteQueryHits.length}
                    checked={sectionAllSelected(selected, siteSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, siteSelectItems, !sectionAllSelected(current, siteSelectItems)))
                    }
                  />
                ) : null}
                <SiteCards
                  sites={searchSitePager.items}
                  query={query}
                  namesOnly={namesOnly}
                  valueMatches={siteValues}
                  view={view}
                  favorited={(item) => favorites.includes(item)}
                  dragPath={dragPath}
                  onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                  onDragEnd={endDrag}
                  onDragOver={rejectFileDrop}
                  onDrop={dropOnFile}
                  onFavorite={(item) => void toggleFavorite(item)}
                  onPresent={(item) => startPresentation(() => navigate(sitePresentHref(item)))}
                  onRename={(item) => itemActions.rename(item, false)}
                  onMove={(item) => itemActions.move(item, false)}
                  onDuplicate={(item) => void itemActions.duplicate(item)}
                  onDelete={(item) => void itemActions.trash(item)}
                  onShare={(item) => itemActions.share(item)}
                  onTag={toggleTag}
                  selectFor={(item, name) =>
                    selectProps("search-sites", siteSelectItems, { path: item, kind: "sites" }, `Select site package ${name}`)
                  }
                />
                <PagerBar
                  pager={searchSitePager}
                  count={siteQueryHits.length}
                  selectLabel="Search site packages per page"
                  navLabel="Search site package pages"
                />
              </DashboardSection>
            ) : null}
          </>
        ) : (
          <>
          <div className="tree-fold-control" role="group" aria-label="Dashboard sections">
            <button
              type="button"
              className="tree-fold-button"
              disabled={folders.length === 0 && shownFiles.length === 0 && cableFolderHits.length === 0 && circuitFolderHits.length === 0 && runbookFolderHits.length === 0 && rackFolderHits.length === 0 && ipPlanFolderHits.length === 0 && siteFolderHits.length === 0}
              onClick={() => foldAll(true)}
            >
              Expand all
            </button>
            <button
              type="button"
              className="tree-fold-button"
              disabled={folders.length === 0 && shownFiles.length === 0 && cableFolderHits.length === 0 && circuitFolderHits.length === 0 && runbookFolderHits.length === 0 && rackFolderHits.length === 0 && ipPlanFolderHits.length === 0 && siteFolderHits.length === 0}
              onClick={() => foldAll(false)}
            >
              Collapse all
            </button>
          </div>
            {folders.length > 0 &&
              browseSection(
                {
                  id: "dashboard-folders",
                  title: "Folders",
                  count: folders.length,
                  storageKey: DASHBOARD_FOLDERS_OPEN_KEY,
                  scrollRef: folderPager.attachScroll,
                },
                <>
                {showSelect ? (
                  <SelectAllButton
                    count={folders.length}
                    checked={sectionAllSelected(selected, folderSelectItems)}
                    onClick={() =>
                      setSelected((current) => selectAll(current, folderSelectItems, !sectionAllSelected(current, folderSelectItems)))
                    }
                  />
                ) : null}
                <div className="card-grid">
                  {folderPager.items.map((item) => {
                    const highlighted = over?.kind === "folder" && over.path === item.path;
                    return (
                      <FolderCard
                        key={item.path}
                        node={item}
                        dragging={dragPath === item.path}
                        dropClass={highlighted ? (over.valid ? " drop-valid" : " drop-invalid") : ""}
                        onOpen={() => setFolder(item.path)}
                        onDragStart={(event) => startDrag(event, { path: item.path, type: "folder" })}
                        onDragEnd={endDrag}
                        onDragOver={(event) => markFolder(item.path, event)}
                        onDrop={(event) => dropOnFolder(item.path, event)}
                        onRename={() => itemActions.rename(item.path, true)}
                        onMove={() => itemActions.move(item.path, true)}
                        onDuplicate={() => void itemActions.duplicate(item.path)}
                        onDelete={() => void itemActions.trash(item.path)}
                        cableMaps={cableCounts.get(item.path) ?? 0}
                        circuitInventories={circuitCounts.get(item.path) ?? 0}
                        runbooks={runbookCounts.get(item.path) ?? 0}
                        rackElevations={rackCounts.get(item.path) ?? 0}
                        ipPlans={ipPlanCounts.get(item.path) ?? 0}
                        sites={siteCounts.get(item.path) ?? 0}
                        {...selectProps("folders", folderSelectItems, { path: item.path, kind: "folder" }, `Select folder ${item.name}`)}
                      />
                    );
                  })}
                </div>
                <PagerBar pager={folderPager} count={folders.length} selectLabel="Folders per page" navLabel="Folder pages" />
                </>,
                foldersOpen,
                onFoldersToggle
              )}

            {browseSection(
              {
                id: "dashboard-diagrams",
                title: "Diagrams",
                count: shownFiles.length,
                storageKey: DASHBOARD_DIAGRAMS_OPEN_KEY,
                scrollRef: filePager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={shownFiles.length}
                  checked={sectionAllSelected(selected, diagramSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, diagramSelectItems, !sectionAllSelected(current, diagramSelectItems)))
                  }
                />
              ) : null}
              {shownFiles.length === 0 ? (
              <div className="empty-state">
                {tagFilter.length > 0 && files.length > 0
                  ? "No diagrams with the selected tags."
                  : layeredOnly && files.length > 0
                    ? "No layered diagrams here."
                    : (
                      <>
                        No diagrams here yet. Create one, import a .mmd file, paste Mermaid markdown, or browse{" "}
                        <Link to="/templates">templates</Link>.
                      </>
                    )}
              </div>
            ) : view === "grid" ? (
              <div className="card-grid">
                {filePager.items.map((file) => (
                  <DiagramCard
                    key={file.path}
                    path={file.path}
                    meta={metaByPath.get(file.path)}
                    onTag={toggleTag}
                    mtimeMs={file.mtimeMs}
                    problems={healthByPath.get(file.path)}
                    favorited={favorites.includes(file.path)}
                    dragging={dragPath === file.path}
                    onDragStart={(event) => startDrag(event, { path: file.path, type: "file" })}
                    onDragEnd={endDrag}
                    onDragOver={rejectFileDrop}
                    onDrop={dropOnFile}
                    onFavorite={() => void toggleFavorite(file.path)}
                    onPresent={() => presentFile(file.path)}
                    onRename={() => itemActions.rename(file.path, false)}
                    onMove={() => itemActions.move(file.path, false)}
                    onDuplicate={() => void itemActions.duplicate(file.path)}
                    onDelete={() => void itemActions.trash(file.path)}
                    onShare={() => itemActions.share(file.path)}
                    {...selectProps("diagrams", diagramSelectItems, { path: file.path, kind: "diagram" }, `Select diagram ${displayName(file.path)}`)}
                  />
                ))}
              </div>
            ) : (
              <div className="list-view">
                {filePager.items.map((file) => (
                  <ListRow
                    key={file.path}
                    path={file.path}
                    meta={metaByPath.get(file.path)}
                    onTag={toggleTag}
                    mtimeMs={file.mtimeMs}
                    problems={healthByPath.get(file.path)}
                    favorited={favorites.includes(file.path)}
                    dragging={dragPath === file.path}
                    onDragStart={(event) => startDrag(event, { path: file.path, type: "file" })}
                    onDragEnd={endDrag}
                    onDragOver={rejectFileDrop}
                    onDrop={dropOnFile}
                    onFavorite={() => void toggleFavorite(file.path)}
                    onPresent={() => presentFile(file.path)}
                    onRename={() => itemActions.rename(file.path, false)}
                    onMove={() => itemActions.move(file.path, false)}
                    onDuplicate={() => void itemActions.duplicate(file.path)}
                    onDelete={() => void itemActions.trash(file.path)}
                    onShare={() => itemActions.share(file.path)}
                    {...selectProps("diagrams", diagramSelectItems, { path: file.path, kind: "diagram" }, `Select diagram ${displayName(file.path)}`)}
                  />
                ))}
              </div>
            )}
              <PagerBar pager={filePager} count={shownFiles.length} selectLabel="Diagrams per page" navLabel="Diagram pages" />
              </>,
            diagramsOpen,
            onDiagramsToggle
          )}
            {browseSection(
              {
                id: "dashboard-cables",
                title: "Cable maps",
                count: cableFolderHits.length,
                storageKey: DASHBOARD_CABLES_OPEN_KEY,
                scrollRef: cablePager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={cableFolderHits.length}
                  checked={sectionAllSelected(selected, cableSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, cableSelectItems, !sectionAllSelected(current, cableSelectItems)))
                  }
                />
              ) : null}
              <CableMapCards
                maps={cablePager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(cableMapPresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) => selectProps("cables", cableSelectItems, { path: item, kind: "cable" }, `Select cable map ${name}`)}
              />
              <PagerBar pager={cablePager} count={cableFolderHits.length} selectLabel="Cable maps per page" navLabel="Cable map pages" />
              </>,
              cablesOpen,
              onCablesToggle
            )}
            {browseSection(
              {
                id: "dashboard-circuits",
                title: "Circuit inventories",
                count: circuitFolderHits.length,
                storageKey: DASHBOARD_CIRCUITS_OPEN_KEY,
                scrollRef: circuitPager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={circuitFolderHits.length}
                  checked={sectionAllSelected(selected, circuitSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, circuitSelectItems, !sectionAllSelected(current, circuitSelectItems)))
                  }
                />
              ) : null}
              <CircuitInventoryCards
                inventories={circuitPager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(circuitInventoryPresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) =>
                  selectProps("circuits", circuitSelectItems, { path: item, kind: "circuits" }, `Select circuit inventory ${name}`)
                }
              />
              <PagerBar
                pager={circuitPager}
                count={circuitFolderHits.length}
                selectLabel="Circuit inventories per page"
                navLabel="Circuit inventory pages"
              />
              </>,
              circuitsOpen,
              onCircuitsToggle
            )}
            {browseSection(
              {
                id: "dashboard-runbooks",
                title: "Change runbooks",
                count: runbookFolderHits.length,
                storageKey: DASHBOARD_RUNBOOKS_OPEN_KEY,
                scrollRef: runbookPager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={runbookFolderHits.length}
                  checked={sectionAllSelected(selected, runbookSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, runbookSelectItems, !sectionAllSelected(current, runbookSelectItems)))
                  }
                />
              ) : null}
              <RunbookCards
                runbooks={runbookPager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(runbookPresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) =>
                  selectProps("runbooks", runbookSelectItems, { path: item, kind: "runbooks" }, `Select change runbook ${name}`)
                }
              />
              <PagerBar
                pager={runbookPager}
                count={runbookFolderHits.length}
                selectLabel="Change runbooks per page"
                navLabel="Change runbook pages"
              />
              </>,
              runbooksOpen,
              onRunbooksToggle
            )}
            {browseSection(
              {
                id: "dashboard-racks",
                title: "Rack elevations",
                count: rackFolderHits.length,
                storageKey: DASHBOARD_RACKS_OPEN_KEY,
                scrollRef: rackPager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={rackFolderHits.length}
                  checked={sectionAllSelected(selected, rackSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, rackSelectItems, !sectionAllSelected(current, rackSelectItems)))
                  }
                />
              ) : null}
              <RackCards
                elevations={rackPager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(racksPresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) =>
                  selectProps("racks", rackSelectItems, { path: item, kind: "racks" }, `Select rack elevation ${name}`)
                }
              />
              <PagerBar
                pager={rackPager}
                count={rackFolderHits.length}
                selectLabel="Rack elevations per page"
                navLabel="Rack elevation pages"
              />
              </>,
              racksOpen,
              onRacksToggle
            )}
            {browseSection(
              {
                id: "dashboard-ipplans",
                title: "IP and VLAN plans",
                count: ipPlanFolderHits.length,
                storageKey: DASHBOARD_IPPLANS_OPEN_KEY,
                scrollRef: ipPlanPager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={ipPlanFolderHits.length}
                  checked={sectionAllSelected(selected, ipPlanSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, ipPlanSelectItems, !sectionAllSelected(current, ipPlanSelectItems)))
                  }
                />
              ) : null}
              <IpPlanCards
                plans={ipPlanPager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(ipPlanPresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) =>
                  selectProps("ipplans", ipPlanSelectItems, { path: item, kind: "ipplans" }, `Select IP and VLAN plan ${name}`)
                }
              />
              <PagerBar
                pager={ipPlanPager}
                count={ipPlanFolderHits.length}
                selectLabel="IP and VLAN plans per page"
                navLabel="IP and VLAN plan pages"
              />
              </>,
              ipPlansOpen,
              onIpPlansToggle
            )}
            {browseSection(
              {
                id: "dashboard-sites",
                title: "Site packages",
                count: siteFolderHits.length,
                storageKey: DASHBOARD_SITES_OPEN_KEY,
                scrollRef: sitePager.attachScroll,
              },
              <>
              {showSelect ? (
                <SelectAllButton
                  count={siteFolderHits.length}
                  checked={sectionAllSelected(selected, siteSelectItems)}
                  onClick={() =>
                    setSelected((current) => selectAll(current, siteSelectItems, !sectionAllSelected(current, siteSelectItems)))
                  }
                />
              ) : null}
              <SiteCards
                sites={sitePager.items}
                view={view}
                favorited={(item) => favorites.includes(item)}
                dragPath={dragPath}
                onDragStart={(event, item) => startDrag(event, { path: item, type: "file" })}
                onDragEnd={endDrag}
                onDragOver={rejectFileDrop}
                onDrop={dropOnFile}
                onFavorite={(item) => void toggleFavorite(item)}
                onPresent={(item) => startPresentation(() => navigate(sitePresentHref(item)))}
                onRename={(item) => itemActions.rename(item, false)}
                onMove={(item) => itemActions.move(item, false)}
                onDuplicate={(item) => void itemActions.duplicate(item)}
                onDelete={(item) => void itemActions.trash(item)}
                onShare={(item) => itemActions.share(item)}
                onTag={toggleTag}
                selectFor={(item, name) =>
                  selectProps("sites", siteSelectItems, { path: item, kind: "sites" }, `Select site package ${name}`)
                }
              />
              <PagerBar
                pager={sitePager}
                count={siteFolderHits.length}
                selectLabel="Site packages per page"
                navLabel="Site package pages"
              />
              </>,
              sitesOpen,
              onSitesToggle
            )}
          </>
        )}
        {!showTrash ? (
          <SelectionBar
            selected={selected}
            onMove={() => setBulkMoveOpen(true)}
            onTag={() => setBulkTagOpen(true)}
            onAddToSite={siteSelection.length > 0 ? () => itemActions.addToSite(siteSelection) : undefined}
            onTrash={() => void runBulkTrash()}
            onClear={clearSelection}
          />
        ) : null}
        <ToastStack toasts={toasts} onDismiss={dismissToast} raised={!showTrash && selected.length > 0} />
      </main>

      {bulkMoveOpen ? (
        <BulkMoveDialog
          items={selected}
          tree={tree}
          onClose={() => setBulkMoveOpen(false)}
          onConfirm={(toFolder) => void runBulkMove(toFolder, selected)}
        />
      ) : null}
      {bulkTagOpen ? (
        <BulkTagDialog
          items={selected}
          selectionTags={selectionTagCounts(
            selected.flatMap((item) => {
              if (item.kind === "folder") return [];
              const tags =
                item.kind === "cable"
                  ? cableMaps.find((map) => map.path === item.path)?.tags ?? []
                  : item.kind === "circuits"
                    ? circuitInventories.find((inventory) => inventory.path === item.path)?.tags ?? []
                    : item.kind === "runbooks"
                      ? runbooks.find((runbook) => runbook.path === item.path)?.tags ?? []
                    : item.kind === "racks"
                      ? rackElevations.find((elevation) => elevation.path === item.path)?.tags ?? []
                    : item.kind === "ipplans"
                      ? ipPlans.find((plan) => plan.path === item.path)?.tags ?? []
                    : item.kind === "sites"
                      ? sites.find((site) => site.path === item.path)?.tags ?? []
                    : metaByPath.get(item.path)?.tags ?? [];
              return [tags];
            }),
          )}
          onClose={() => setBulkTagOpen(false)}
          onApply={(mode, tag) => void runBulkTag(mode, tag)}
        />
      ) : null}
      {collision && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => {
            const resolve = collision.resolve;
            setCollision(null);
            resolve?.("cancel");
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="restore-collision-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="restore-collision-title">That path is taken</h3>
            <p>
              Something is already at <strong>{collision.path}</strong>. You can restore a copy
              beside it, or replace it. Replacing moves the current item to the trash.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  const resolve = collision.resolve;
                  setCollision(null);
                  resolve?.("cancel");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  if (collision.resolve) {
                    const resolve = collision.resolve;
                    setCollision(null);
                    resolve("overwrite");
                    return;
                  }
                  void restoreItem(collision.id, { overwrite: true });
                }}
              >
                Replace
              </button>
              {collision.suggestedPath && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const suggestedPath = collision.suggestedPath;
                    if (collision.resolve) {
                      const resolve = collision.resolve;
                      setCollision(null);
                      resolve("copy");
                      return;
                    }
                    void restoreItem(collision.id, { path: suggestedPath });
                  }}
                >
                  Restore as {displayName(collision.suggestedPath)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {modal && (
        <Modal
          title={
            modal.type === "folder" ? "New folder" : "New diagram"
          }
          confirmLabel="Create"
          confirmDisabled={Boolean(diagramNameIssue?.taken)}
          confirmDescribedBy="name-input-taken"
          onClose={() => setModal(null)}
          onConfirm={() => void handleConfirm()}
        >
          {modal.type === "diagram" ? (
            <>
              <p className="dialog-note">
                This creates a blank flowchart. Browse templates for a network, lab, firewall, rack,
                or sequence starter.
              </p>
              <p>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => navigate(`/templates?folder=${encodeURIComponent(folder)}`)}
                >
                  Browse templates
                </button>
              </p>
            </>
          ) : null}
          {modal.type === "diagram" ? (
            <>
              <FileNameField id="name-input" value={nameValue} taken={folderNames} autoFocus onChange={setNameValue} />
              <StylePresetChoice mode="create" onChange={setPreset} />
            </>
          ) : (
            <>
              <label htmlFor="name-input">Folder name</label>
              <input
                id="name-input"
                autoFocus
                value={nameValue}
                onChange={(e) => setNameValue(e.target.value)}
                placeholder="Projects"
              />
            </>
          )}
          {diagramNameIssue?.empty ? null : diagramNameIssue?.taken ? (
            <p className="file-name-hint" id="name-input-taken">Pick the suggested name, or choose another file name.</p>
          ) : null}
        </Modal>
      )}

      {itemActions.dialogs}

      {importDrafts ? (
        <ImportDialog
          tree={tree}
          folder={importFolder}
          drafts={importDrafts}
          onFolderChange={setImportFolder}
          onClose={() => setImportDrafts(null)}
          onDone={(message, close) => {
            setStatus(message);
            clearActionError();
            void refresh();
            if (close) setImportDrafts(null);
          }}
        />
      ) : null}
    </WorkspaceShell>
    </LibraryActionsContext.Provider>
    </LibraryHealthContext.Provider>
  );
}

function findFolder(nodes: TreeNode[], path: string): TreeNode[] {
  if (!path) return nodes;
  const parts = path.split("/").filter(Boolean);
  let current = nodes;
  for (const part of parts) {
    const next = current.find((n) => n.type === "folder" && n.name === part);
    if (!next?.children) return [];
    current = next.children;
  }
  return current;
}

function SearchMatch({ hit }: { hit: Pick<DiagramSearchHit, "field" | "label" | "snippet" | "matchStart" | "matchLength"> }) {
  const fileMatch = hit.field === "filename" || hit.field === "path";
  return (
    <p className="search-snippet">
      <span className={fileMatch ? "match-chip file" : "match-chip"}>{hit.label}</span>
      <HighlightedText text={hit.snippet} start={hit.matchStart} length={hit.matchLength} />
    </p>
  );
}

export function DiagramCard({
  path,
  href = `/edit/${path}`,
  match,
  meta,
  onTag,
  mtimeMs,
  problems: ownProblems,
  favorited,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  previewSvg,
  folderLabel,
  selected = false,
  showSelect = false,
  selectLabel,
  bulkMenu,
  onToggleSelect,
  onModifySelect,
}: {
  path: string;
  href?: string;
  match?: DiagramSearchHit;
  meta?: DiagramMeta;
  onTag: (tag: string) => void;
  mtimeMs: number;
  problems?: { errors: number; warnings: number; parse?: boolean; muted?: boolean };
  favorited: boolean;
  dragging: boolean;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: () => void;
  onPresent: () => void;
  onRename: () => void;
  onMove: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onShare?: () => void;
  /** Inline SVG for a cable map card. Diagram cards leave this empty and draw Mermaid. */
  previewSvg?: string;
  folderLabel?: string;
  selected?: boolean;
  showSelect?: boolean;
  selectLabel?: string;
  bulkMenu?: BulkMenu;
  onToggleSelect?: () => void;
  onModifySelect?: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
}) {
  const library = useLibraryActions();
  const libraryHealth = useContext(LibraryHealthContext);
  const problems = ownProblems ?? libraryHealth?.get(path);
  const label = diagramCardLabel(path, meta?.title ?? match?.title);
  const navigate = useNavigate();
  const menuTitle = bulkMenu?.title ?? label.name;
  const menuItems = () =>
    bulkMenu?.items ??
    fileMenuItems({ href, onOpen: () => navigate(href), favorited, onPresent, onFavorite, onShare, onAddToSite: addToSiteAction(library, path), onRename, onMove, onDuplicate, onDelete });
  const [thumbStatus, setThumbStatus] = useState<ThumbnailStatus | null>(null);
  const onThumbStatus = useCallback((status: ThumbnailStatus) => {
    setThumbStatus((current) => (current === status ? current : status));
  }, []);
  const parseError = thumbStatus === "failed";
  const health = diagramSurfaceHealth({
    errors: problems?.errors,
    warnings: problems?.warnings,
    muted: problems?.muted,
    malformed: meta?.malformed === true,
    thumbnailFailed: parseError,
    syntaxError: problems?.parse === true,
    frontMatterLine: meta?.errorLine,
  });
  return (
    <article
      className={`card${diagramHealthClass(health)}${meta?.layers === true ? " is-layered" : ""}${dragging ? " is-dragging" : ""}${selected ? " is-selected" : ""}`}
      data-path={path}
      draggable
      aria-describedby="drag-help"
      onContextMenu={libraryContextMenu(menuTitle, menuItems)}
      onClick={(event) => {
        if (!onModifySelect || !(event.shiftKey || event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        onModifySelect(event);
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {showSelect ? (
        <ItemCheckbox label={selectLabel || `Select ${label.name}`} checked={selected} onChange={() => onToggleSelect?.()} />
      ) : null}
      <div className="card-thumb-frame">
        {previewSvg ? (
          <div className="card-thumb cable-card-preview" dangerouslySetInnerHTML={{ __html: sanitizeSvg(previewSvg) }} />
        ) : (
          <MermaidThumbnail
            path={path}
            mtimeMs={mtimeMs}
            cacheKey={meta?.cacheKey ?? null}
            frontMatter={meta?.malformed === true}
            frontMatterLine={meta?.errorLine}
            onStatus={onThumbStatus}
          />
        )}
        <DiagramHealthBadge health={health} thumbnailShowsParseError={parseError} />
        <Link className="card-thumb-open" to={href} draggable={false} aria-label={`Open ${label.name}`} />
      </div>
      <div className="card-body">
        <div className="card-name-line">
          <h3>
            <Link to={href} draggable={false}>
              {label.name}
            </Link>
          </h3>
          {meta?.layers === true ? <LayeredTag /> : null}
        </div>
        {label.subtitle ? (
          <p className="card-title-line" title={label.subtitle}>
            {label.subtitle}
          </p>
        ) : null}
        {folderLabel ? <p className="card-title-line">{folderLabel}</p> : null}
        {match ? <SearchMatch hit={match} /> : null}
        {meta?.description && match?.field !== "description" ? (
          <p className="card-description">{meta.description}</p>
        ) : null}
        {meta?.malformed ? <p className="card-description">{SETTINGS_FIX_LINE}</p> : null}
        <TagList tags={meta?.tags ?? []} onTag={onTag} />
        <p>Updated {formatRelativeTime(mtimeMs)}</p>
        <ItemActions
          label={menuTitle}
          items={menuItems}
          favorited={favorited}
          onFavorite={onFavorite}
          onPresent={onPresent}
        />
      </div>
    </article>
  );
}

export function ListRow({
  path,
  href = `/edit/${path}`,
  match,
  meta,
  onTag,
  mtimeMs,
  problems: ownProblems,
  favorited,
  dragging,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  folderLabel,
  selected = false,
  showSelect = false,
  selectLabel,
  bulkMenu,
  onToggleSelect,
  onModifySelect,
}: {
  path: string;
  href?: string;
  match?: DiagramSearchHit;
  meta?: DiagramMeta;
  onTag: (tag: string) => void;
  mtimeMs: number;
  problems?: { errors: number; warnings: number; parse?: boolean; muted?: boolean };
  favorited: boolean;
  dragging: boolean;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: () => void;
  onPresent: () => void;
  onRename: () => void;
  onMove: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onShare?: () => void;
  folderLabel?: string;
  selected?: boolean;
  showSelect?: boolean;
  selectLabel?: string;
  bulkMenu?: BulkMenu;
  onToggleSelect?: () => void;
  onModifySelect?: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
}) {
  const library = useLibraryActions();
  const libraryHealth = useContext(LibraryHealthContext);
  const problems = ownProblems ?? libraryHealth?.get(path);
  const label = diagramCardLabel(path, meta?.title ?? match?.title);
  const navigate = useNavigate();
  const menuTitle = bulkMenu?.title ?? label.name;
  const menuItems = () =>
    bulkMenu?.items ??
    fileMenuItems({ href, onOpen: () => navigate(href), favorited, onPresent, onFavorite, onShare, onAddToSite: addToSiteAction(library, path), onRename, onMove, onDuplicate, onDelete });
  const health = diagramSurfaceHealth({
    errors: problems?.errors,
    warnings: problems?.warnings,
    muted: problems?.muted,
    malformed: meta?.malformed === true,
    syntaxError: problems?.parse === true,
    frontMatterLine: meta?.errorLine,
  });
  return (
    <div
      className={`list-row${diagramHealthClass(health)}${dragging ? " is-dragging" : ""}${selected ? " is-selected" : ""}`}
      data-path={path}
      draggable
      aria-describedby="drag-help"
      onContextMenu={libraryContextMenu(menuTitle, menuItems)}
      onClick={(event) => {
        if (!onModifySelect || !(event.shiftKey || event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        onModifySelect(event);
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {showSelect ? (
        <ItemCheckbox label={selectLabel || `Select ${label.name}`} checked={selected} onChange={() => onToggleSelect?.()} />
      ) : null}
      <div className="list-row-main">
        <DiagramHealthBadge health={health} />
        <div className="list-name-line">
          <Link to={href} draggable={false}>
            <strong>{label.name}</strong>
          </Link>
          {meta?.layers === true ? <LayeredTag /> : null}
        </div>
        {label.subtitle ? (
          <div className="card-title-line" title={label.subtitle}>
            {label.subtitle}
          </div>
        ) : null}
        {match ? <SearchMatch hit={match} /> : null}
        {meta?.description && match?.field !== "description" ? (
          <div className="card-description">{meta.description}</div>
        ) : null}
        <TagList tags={meta?.tags ?? []} onTag={onTag} />
        <div className="list-meta">
          {folderLabel ? `${folderLabel} · ` : ""}
          {path} · Updated {formatRelativeTime(mtimeMs)}
          {meta?.malformed ? ` · ${SETTINGS_FIX_LINE}` : ""}
        </div>
      </div>
      <ItemActions
        label={menuTitle}
        items={menuItems}
        favorited={favorited}
        onFavorite={onFavorite}
        onPresent={onPresent}
      />
    </div>
  );
}

function TagList({ tags, onTag }: { tags: string[]; onTag: (tag: string) => void }) {
  if (tags.length === 0) return null;
  return (
    <div className="tag-row">
      {tags.map((tag) => (
        <button
          key={tag}
          type="button"
          className="tag-chip"
          draggable={false}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onTag(tag);
          }}
        >
          {tag}
        </button>
      ))}
    </div>
  );
}

function FolderCard({
  node,
  dragging,
  dropClass,
  onOpen,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  cableMaps = 0,
  circuitInventories = 0,
  runbooks = 0,
  rackElevations = 0,
  ipPlans = 0,
  sites = 0,
  selected = false,
  showSelect = false,
  selectLabel,
  bulkMenu,
  onToggleSelect,
  onModifySelect,
}: {
  node: TreeNode;
  dragging: boolean;
  dropClass: string;
  onOpen: () => void;
  onDragStart: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onRename: () => void;
  onMove: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  cableMaps?: number;
  circuitInventories?: number;
  runbooks?: number;
  rackElevations?: number;
  ipPlans?: number;
  sites?: number;
  selected?: boolean;
  showSelect?: boolean;
  selectLabel?: string;
  bulkMenu?: BulkMenu;
  onToggleSelect?: () => void;
  onModifySelect?: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
}) {
  const suppressClick = useRef(false);
  const library = useLibraryActions();
  const menuTitle = bulkMenu?.title ?? node.name;
  const menuItems = () =>
    bulkMenu?.items ??
    folderMenuItems(node.path, {
      onOpen,
      onNewDiagram: library ? () => library.newDiagram(node.path) : undefined,
      onRename,
      onMove,
      onDuplicate,
      onDelete,
    });
  return (
    <article
      className={`card folder-card${dragging ? " is-dragging" : ""}${dropClass}${selected ? " is-selected" : ""}`}
      data-path={node.path}
      draggable
      aria-describedby="drag-help"
      onContextMenu={libraryContextMenu(menuTitle, menuItems)}
      onClick={(event) => {
        if (!onModifySelect || !(event.shiftKey || event.metaKey || event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        onModifySelect(event);
      }}
      onDragStart={(event) => {
        suppressClick.current = true;
        onDragStart(event);
      }}
      onDragEnd={() => {
        onDragEnd();
        window.setTimeout(() => {
          suppressClick.current = false;
        }, 0);
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {showSelect ? (
        <ItemCheckbox label={selectLabel || `Select folder ${node.name}`} checked={selected} onChange={() => onToggleSelect?.()} />
      ) : null}
      <button
        type="button"
        className="folder-open"
        onClick={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
            return;
          }
          // The card selects the folder instead.
          if (onModifySelect && (event.shiftKey || event.metaKey || event.ctrlKey)) return;
          onOpen();
        }}
      >
        <h3>
          <span className="folder-glyph" aria-hidden="true" />
          <span className="folder-card-name">{node.name}</span>
        </h3>
        <p>{folderCountLabel(node, cableMaps, circuitInventories, runbooks, rackElevations, ipPlans, sites)}</p>
      </button>
      <div className="card-body">
        <ItemActions
          label={menuTitle}
          items={menuItems}
        />
      </div>
    </article>
  );
}

export function CableMapCards({
  maps,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  maps: CableMapIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (maps.length === 0) {
    return (
      <div className="empty-state">
        No cable maps here yet. Browse cable map <Link to={CABLE_TEMPLATES_HREF}>templates</Link>
      </div>
    );
  }
  const cards = maps.map((map) => {
    const shared = {
      path: map.path,
      href: cableMapEditHref(map.path) + cardValueSearch(cableMatchReason(map, query, namesOnly), valueMatches?.get(map.path), query),
      meta: {
        path: map.path,
        // File name only. A stored name that does not match is the previous name after a rename or copy, and an untitled diagram is only the file name.
        title: null,
        description: "",
        notes: "",
        tags: map.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${map.path}:${map.mtimeMs}`,
      },
      onTag,
      mtimeMs: map.mtimeMs,
      favorited: favorited(map.path),
      dragging: dragPath === map.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, map.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(map.path),
      onPresent: () => onPresent(map.path),
      onRename: () => onRename(map.path),
      onMove: () => onMove(map.path),
      onDuplicate: () => onDuplicate(map.path),
      onDelete: () => onDelete(map.path),
      onShare: onShare ? () => onShare(map.path) : undefined,
      ...(selectFor ? selectFor(map.path, map.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(cableMatchReason(map, query, namesOnly), valueMatchReason(valueMatches?.get(map.path), query));
            if (!reason) return undefined;
            return {
              path: map.path,
              name: map.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    const previewSvg =
      map.preview ||
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Cable map</text></svg>`;
    return view === "list" ? (
      <ListRow key={map.path} {...shared} />
    ) : (
      <DiagramCard key={map.path} {...shared} previewSvg={previewSvg} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}

const CIRCUIT_PREVIEW =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Circuit inventory</text></svg>`;

export function CircuitInventoryCards({
  inventories,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  inventories: CircuitInventoryIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (inventories.length === 0) {
    return (
      <div className="empty-state">
        No circuit inventories here yet. <Link to={`${CIRCUITS_HOME}/new`}>Start a circuit inventory</Link> or browse circuit
        inventory <Link to={circuitTemplatesHref()}>templates</Link>
      </div>
    );
  }
  const cards = inventories.map((inventory) => {
    const shared = {
      path: inventory.path,
      href: circuitInventoryEditHref(inventory.path) + cardValueSearch(circuitMatchReason(inventory, query, namesOnly), valueMatches?.get(inventory.path), query),
      meta: {
        path: inventory.path,
        // File name only, as on cable map cards.
        title: null,
        description: "",
        notes: "",
        tags: inventory.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${inventory.path}:${inventory.mtimeMs}`,
      },
      onTag,
      mtimeMs: inventory.mtimeMs,
      favorited: favorited(inventory.path),
      dragging: dragPath === inventory.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, inventory.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(inventory.path),
      onPresent: () => onPresent(inventory.path),
      onRename: () => onRename(inventory.path),
      onMove: () => onMove(inventory.path),
      onDuplicate: () => onDuplicate(inventory.path),
      onDelete: () => onDelete(inventory.path),
      onShare: onShare ? () => onShare(inventory.path) : undefined,
      ...(selectFor ? selectFor(inventory.path, inventory.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(circuitMatchReason(inventory, query, namesOnly), valueMatchReason(valueMatches?.get(inventory.path), query));
            if (!reason) return undefined;
            return {
              path: inventory.path,
              name: inventory.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    return view === "list" ? (
      <ListRow key={inventory.path} {...shared} />
    ) : (
      <DiagramCard key={inventory.path} {...shared} previewSvg={inventory.preview || CIRCUIT_PREVIEW} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}

const RUNBOOK_PREVIEW =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Change runbook</text></svg>`;

export function RunbookCards({
  runbooks,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  runbooks: RunbookIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (runbooks.length === 0) {
    return (
      <div className="empty-state">
        No change runbooks here yet. <Link to={`${RUNBOOKS_HOME}/new`}>Start a change runbook</Link> or browse change
        runbook <Link to={runbookTemplatesHref()}>templates</Link>
      </div>
    );
  }
  const cards = runbooks.map((runbook) => {
    const shared = {
      path: runbook.path,
      href: runbookEditHref(runbook.path) + cardValueSearch(runbookMatchReason(runbook, query, namesOnly), valueMatches?.get(runbook.path), query),
      meta: {
        path: runbook.path,
        // File name only, as on cable map cards.
        title: null,
        description: "",
        notes: "",
        tags: runbook.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${runbook.path}:${runbook.mtimeMs}`,
      },
      onTag,
      mtimeMs: runbook.mtimeMs,
      favorited: favorited(runbook.path),
      dragging: dragPath === runbook.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, runbook.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(runbook.path),
      onPresent: () => onPresent(runbook.path),
      onRename: () => onRename(runbook.path),
      onMove: () => onMove(runbook.path),
      onDuplicate: () => onDuplicate(runbook.path),
      onDelete: () => onDelete(runbook.path),
      onShare: onShare ? () => onShare(runbook.path) : undefined,
      ...(selectFor ? selectFor(runbook.path, runbook.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(runbookMatchReason(runbook, query, namesOnly), valueMatchReason(valueMatches?.get(runbook.path), query));
            if (!reason) return undefined;
            return {
              path: runbook.path,
              name: runbook.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    return view === "list" ? (
      <ListRow key={runbook.path} {...shared} />
    ) : (
      <DiagramCard key={runbook.path} {...shared} previewSvg={runbook.preview || RUNBOOK_PREVIEW} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}

const RACKS_PREVIEW =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">Rack elevation</text></svg>`;

export function RackCards({
  elevations,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  elevations: RacksIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (elevations.length === 0) {
    return (
      <div className="empty-state">
        No rack elevations here yet. <Link to={`${RACKS_HOME}/new`}>Start a rack elevation</Link> or browse rack
        elevation <Link to={racksTemplatesHref()}>templates</Link>
      </div>
    );
  }
  const cards = elevations.map((elevation) => {
    const shared = {
      path: elevation.path,
      href: racksEditHref(elevation.path) + cardValueSearch(racksMatchReason(elevation, query, namesOnly), valueMatches?.get(elevation.path), query),
      meta: {
        path: elevation.path,
        // File name only, as on cable map cards.
        title: null,
        description: "",
        notes: "",
        tags: elevation.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${elevation.path}:${elevation.mtimeMs}`,
      },
      onTag,
      mtimeMs: elevation.mtimeMs,
      favorited: favorited(elevation.path),
      dragging: dragPath === elevation.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, elevation.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(elevation.path),
      onPresent: () => onPresent(elevation.path),
      onRename: () => onRename(elevation.path),
      onMove: () => onMove(elevation.path),
      onDuplicate: () => onDuplicate(elevation.path),
      onDelete: () => onDelete(elevation.path),
      onShare: onShare ? () => onShare(elevation.path) : undefined,
      ...(selectFor ? selectFor(elevation.path, elevation.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(racksMatchReason(elevation, query, namesOnly), valueMatchReason(valueMatches?.get(elevation.path), query));
            if (!reason) return undefined;
            return {
              path: elevation.path,
              name: elevation.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    return view === "list" ? (
      <ListRow key={elevation.path} {...shared} />
    ) : (
      <DiagramCard key={elevation.path} {...shared} previewSvg={elevation.preview || RACKS_PREVIEW} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}

const IPPLAN_PREVIEW =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">IP and VLAN plan</text></svg>`;

export function IpPlanCards({
  plans,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  plans: IpPlanIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (plans.length === 0) {
    return (
      <div className="empty-state">
        No IP and VLAN plans here yet. <Link to={`${IPPLAN_HOME}/new`}>Start an IP and VLAN plan</Link> or browse IP and VLAN
        plan <Link to={ipPlanTemplatesHref()}>templates</Link>
      </div>
    );
  }
  const cards = plans.map((plan) => {
    const shared = {
      path: plan.path,
      href: ipPlanEditHref(plan.path) + cardValueSearch(ipPlanMatchReason(plan, query, namesOnly), valueMatches?.get(plan.path), query),
      meta: {
        path: plan.path,
        // File name only, as on cable map cards.
        title: null,
        description: "",
        notes: "",
        tags: plan.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${plan.path}:${plan.mtimeMs}`,
      },
      onTag,
      mtimeMs: plan.mtimeMs,
      favorited: favorited(plan.path),
      dragging: dragPath === plan.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, plan.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(plan.path),
      onPresent: () => onPresent(plan.path),
      onRename: () => onRename(plan.path),
      onMove: () => onMove(plan.path),
      onDuplicate: () => onDuplicate(plan.path),
      onDelete: () => onDelete(plan.path),
      onShare: onShare ? () => onShare(plan.path) : undefined,
      ...(selectFor ? selectFor(plan.path, plan.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(ipPlanMatchReason(plan, query, namesOnly), valueMatchReason(valueMatches?.get(plan.path), query));
            if (!reason) return undefined;
            return {
              path: plan.path,
              name: plan.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    return view === "list" ? (
      <ListRow key={plan.path} {...shared} />
    ) : (
      <DiagramCard key={plan.path} {...shared} previewSvg={plan.preview || IPPLAN_PREVIEW} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}

const SITE_PREVIEW =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24" fill="currentColor">site package</text></svg>`;

export function SiteCards({
  sites,
  view,
  favorited,
  dragPath,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onFavorite,
  onPresent,
  onRename,
  onMove,
  onDuplicate,
  onDelete,
  onShare,
  onTag,
  selectFor,
  query = "",
  namesOnly = false,
  valueMatches,
}: {
  sites: SiteIndex[];
  view: "grid" | "list";
  query?: string;
  namesOnly?: boolean;
  /** Value matches from the library search, by path. */
  valueMatches?: ReadonlyMap<string, FindDocument>;
  favorited: (path: string) => boolean;
  dragPath: string | null;
  onDragStart: (event: DragEvent<HTMLElement>, path: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragPayload) => void;
  onDrop: (event: DragPayload) => void;
  onFavorite: (path: string) => void;
  onPresent: (path: string) => void;
  onRename: (path: string) => void;
  onMove: (path: string) => void;
  onDuplicate: (path: string) => void;
  onDelete: (path: string) => void;
  onShare?: (path: string) => void;
  onTag: (tag: string) => void;
  selectFor?: (path: string, name: string) => {
    selected: boolean;
    showSelect: boolean;
    selectLabel: string;
    bulkMenu?: BulkMenu;
    onToggleSelect: () => void;
    onModifySelect: (event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
  };
}) {
  if (sites.length === 0) {
    return (
      <div className="empty-state">
        No site packages here yet. <Link to={`${SITES_HOME}/new`}>Start a site package</Link>
      </div>
    );
  }
  const cards = sites.map((site) => {
    const shared = {
      path: site.path,
      href: siteEditHref(site.path) + cardValueSearch(siteMatchReason(site, query, namesOnly), valueMatches?.get(site.path), query),
      meta: {
        path: site.path,
        // File name only, as on cable map cards.
        title: null,
        description: "",
        notes: "",
        tags: site.tags ?? [],
        theme: null,
        look: null,
        layout: null,
        malformed: false,
        error: null,
        errorLine: null,
        cacheKey: `${site.path}:${site.mtimeMs}`,
      },
      onTag,
      mtimeMs: site.mtimeMs,
      favorited: favorited(site.path),
      dragging: dragPath === site.path,
      onDragStart: (event: DragEvent<HTMLElement>) => onDragStart(event, site.path),
      onDragEnd,
      onDragOver,
      onDrop,
      onFavorite: () => onFavorite(site.path),
      onPresent: () => onPresent(site.path),
      onRename: () => onRename(site.path),
      onMove: () => onMove(site.path),
      onDuplicate: () => onDuplicate(site.path),
      onDelete: () => onDelete(site.path),
      onShare: onShare ? () => onShare(site.path) : undefined,
      ...(selectFor ? selectFor(site.path, site.name) : {}),
      match: query.trim()
        ? (() => {
            const reason = pickMatchReason(siteMatchReason(site, query, namesOnly), valueMatchReason(valueMatches?.get(site.path), query));
            if (!reason) return undefined;
            return {
              path: site.path,
              name: site.name,
              title: null,
              rank: 0,
              field: reason.field,
              element: null,
              label: reason.label,
              line: null,
              snippet: reason.snippet,
              matchStart: reason.matchStart,
              matchLength: reason.matchLength,
            };
          })()
        : undefined,
    };
    return view === "list" ? (
      <ListRow key={site.path} {...shared} />
    ) : (
      <DiagramCard key={site.path} {...shared} previewSvg={site.preview || SITE_PREVIEW} />
    );
  });
  return view === "list" ? <div className="list-view">{cards}</div> : <div className="card-grid">{cards}</div>;
}
