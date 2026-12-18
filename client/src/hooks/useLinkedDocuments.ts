import { useEffect, useMemo, useState } from "react";
import { ApiError } from "../api";
import { normalizePlanPath } from "../lib/ipPlanLink";
import type { LinkedDocState } from "../lib/linkedDocs";

/**
 * Library documents a diagram links in its front matter, such as IP plans,
 * cable maps, or circuit inventories. Documents load when the list of linked
 * paths changes, or when `reloadKey` changes. Nothing polls, and nothing here
 * changes the diagram text.
 */
export function useLinkedDocuments<T>(
  paths: readonly string[],
  read: (path: string) => Promise<{ document: T }>,
  reloadKey = 0,
): LinkedDocState<T>[] {
  const key = useMemo(() => [...new Set(paths.map(normalizePlanPath).filter(Boolean))].join("\n"), [paths]);
  const [loaded, setLoaded] = useState<{ key: string; reloadKey: number; docs: LinkedDocState<T>[] }>({ key: "", reloadKey, docs: [] });

  useEffect(() => {
    const list = key ? key.split("\n") : [];
    if (list.length === 0) return;
    let cancelled = false;
    void Promise.all(
      list.map(async (path): Promise<LinkedDocState<T>> => {
        try {
          const file = await read(path);
          return { path, status: "ready", document: file.document };
        } catch (err) {
          // A document that cannot be read for another reason is not reported as missing.
          if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return { path, status: "missing" };
          return { path, status: "loading" };
        }
      }),
    ).then((docs) => {
      if (!cancelled) setLoaded({ key, reloadKey, docs });
    });
    return () => {
      cancelled = true;
    };
    // `read` is a stable api method for each caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reloadKey]);

  return useMemo(() => {
    if (!key) return [];
    if (loaded.key === key && loaded.reloadKey === reloadKey) return loaded.docs;
    return key.split("\n").map((path) => loaded.docs.find((doc) => doc.path === path) ?? { path, status: "loading" as const });
  }, [key, loaded, reloadKey]);
}
