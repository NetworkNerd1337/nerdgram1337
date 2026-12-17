import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { bookmarkPaths, EMPTY_BOOKMARKS, normalizeBookmarks, type BookmarkState } from "../lib/bookmarks";
import type { TreeNode } from "../types";

export type CableMapIndex = {
  path: string;
  name: string;
  mtimeMs: number;
  runs: number;
  labels: string[];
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

export function useWorkspace() {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [cableMaps, setCableMaps] = useState<CableMapIndex[]>([]);
  const [circuitInventories, setCircuitInventories] = useState<CircuitInventoryIndex[]>([]);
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
    const [treeRes, bookRes, mapsRes, circuitsRes] = await Promise.all([api.tree(), api.bookmarks(), mapsPromise, circuitsPromise]);
    setTree(treeRes.tree);
    setCableMaps(mapsRes.maps);
    setCircuitInventories(circuitsRes.inventories);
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
