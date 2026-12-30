import { useCallback, useEffect, useState } from "react";
import { api, type SiteListItem } from "../api";
import { bookmarkPaths, EMPTY_BOOKMARKS, normalizeBookmarks, type BookmarkState } from "../lib/bookmarks";
import { onLibraryChange } from "../lib/libraryChange";
import type { TreeNode } from "../types";

export type CableMapIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  runs: number;
  labels: string[];
  /** Fiber cable and splice point labels, circuit IDs, and services. */
  fiber?: string[];
  preview?: string;
  tags?: string[];
};

export type CircuitInventoryIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  circuits: number;
  circuitIds: string[];
  carriers: string[];
  preview?: string;
  tags?: string[];
};

export type RunbookIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  steps: number;
  changeNumber: string;
  changeType: string;
  state: string;
  plannedStart: string;
  tasks: string[];
  targets: string[];
  preview?: string;
  tags?: string[];
};

export type RacksIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  racks: number;
  devices: number;
  pdus: number;
  site: string;
  room: string;
  tenant: string;
  rackNames: string[];
  deviceNames: string[];
  preview?: string;
  tags?: string[];
};

export type IpPlanIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  subnets: number;
  vlans: number;
  site: string;
  owner: string;
  subnetNames: string[];
  vlanNames: string[];
  preview?: string;
  tags?: string[];
};

export type SiteIndex = SiteListItem;

export function useWorkspace() {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [cableMaps, setCableMaps] = useState<CableMapIndex[]>([]);
  const [circuitInventories, setCircuitInventories] = useState<CircuitInventoryIndex[]>([]);
  const [runbooks, setRunbooks] = useState<RunbookIndex[]>([]);
  const [rackElevations, setRackElevations] = useState<RacksIndex[]>([]);
  const [ipPlans, setIpPlans] = useState<IpPlanIndex[]>([]);
  const [sites, setSites] = useState<SiteIndex[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkState>(EMPTY_BOOKMARKS);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyTree = useCallback(async () => {
    const mapsPromise = api.listCableMaps
      ? api.listCableMaps().catch(() => ({ maps: [] as CableMapIndex[] }))
      : Promise.resolve({ maps: [] as CableMapIndex[] });
    const circuitsPromise = api.listCircuitInventories
      ? api.listCircuitInventories().catch(() => ({ inventories: [] as CircuitInventoryIndex[] }))
      : Promise.resolve({ inventories: [] as CircuitInventoryIndex[] });
    const runbooksPromise = api.listRunbooks
      ? api.listRunbooks().catch(() => ({ runbooks: [] as RunbookIndex[] }))
      : Promise.resolve({ runbooks: [] as RunbookIndex[] });
    const racksPromise = api.listRackElevations
      ? api.listRackElevations().catch(() => ({ elevations: [] as RacksIndex[] }))
      : Promise.resolve({ elevations: [] as RacksIndex[] });
    const ipPlansPromise = api.listIpPlans
      ? api.listIpPlans().catch(() => ({ plans: [] as IpPlanIndex[] }))
      : Promise.resolve({ plans: [] as IpPlanIndex[] });
    const sitesPromise = api.listSites
      ? api.listSites().catch(() => ({ sites: [] as SiteIndex[] }))
      : Promise.resolve({ sites: [] as SiteIndex[] });
    const [treeRes, bookRes, mapsRes, circuitsRes, runbooksRes, racksRes, ipPlansRes, sitesRes] = await Promise.all([
      api.tree(),
      api.bookmarks(),
      mapsPromise,
      circuitsPromise,
      runbooksPromise,
      racksPromise,
      ipPlansPromise,
      sitesPromise,
    ]);
    setTree(treeRes.tree);
    setCableMaps(mapsRes.maps);
    setCircuitInventories(circuitsRes.inventories);
    setRunbooks(runbooksRes.runbooks);
    setRackElevations(racksRes.elevations);
    setIpPlans(ipPlansRes.plans);
    setSites(sitesRes.sites);
    setBookmarks(normalizeBookmarks(bookRes));
    setRevision((value) => value + 1);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await applyTree();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load workspace");
    } finally {
      setLoading(false);
    }
  }, [applyTree]);

  /** Re-read the list without the loading state, so the open view stays put. */
  const refreshQuiet = useCallback(async () => {
    await applyTree();
  }, [applyTree]);

  useEffect(() => {
    let dead = false;
    // The library list is loaded once. State updates after the requests finish.
    // eslint-disable-next-line react/set-state-in-effect -- fetch the library, then store it
    void applyTree()
      .then(() => {
        if (!dead) setError(null);
      })
      .catch((err: unknown) => {
        if (!dead) setError(err instanceof Error ? err.message : "Failed to load workspace");
      })
      .finally(() => {
        if (!dead) setLoading(false);
      });
    return () => {
      dead = true;
    };
  }, [applyTree]);

  // A menu outside the page that owns the list changed a file or folder.
  useEffect(() => onLibraryChange(() => void applyTree().catch(() => undefined)), [applyTree]);

  const toggleFavorite = useCallback(async (path: string) => {
    const result = await api.toggleFavorite(path);
    if (result.bookmarks) setBookmarks(normalizeBookmarks(result.bookmarks));
    return result.favorited;
  }, []);

  const saveBookmarks = useCallback(async (next: BookmarkState) => {
    const saved = normalizeBookmarks(await api.setBookmarks(next));
    setBookmarks(saved);
    return saved;
  }, []);

  return {
    tree,
    cableMaps,
    circuitInventories,
    runbooks,
    rackElevations,
    ipPlans,
    sites,
    bookmarks,
    favorites: bookmarkPaths(bookmarks),
    revision,
    loading,
    error,
    refresh,
    refreshQuiet,
    toggleFavorite,
    saveBookmarks,
  };
}
