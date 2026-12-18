import { useEffect, useMemo, useState } from "react";
import { ApiError, api } from "../api";
import type { LinkedPlanState } from "../lib/ipPlanLink";
import { normalizePlanPath } from "../lib/ipPlanLink";

/**
 * The IP and VLAN plans a diagram links in `nerdgram.ipPlans`. Plans load when
 * the list of linked paths changes, or when `reloadKey` changes. Nothing polls,
 * and nothing here changes the diagram text.
 */
export function useLinkedIpPlans(paths: readonly string[], reloadKey = 0): LinkedPlanState[] {
  const key = useMemo(() => [...new Set(paths.map(normalizePlanPath).filter(Boolean))].join("\n"), [paths]);
  const [loaded, setLoaded] = useState<{ key: string; reloadKey: number; plans: LinkedPlanState[] }>({ key: "", reloadKey, plans: [] });

  useEffect(() => {
    const list = key ? key.split("\n") : [];
    if (list.length === 0) return;
    let cancelled = false;
    void Promise.all(
      list.map(async (path): Promise<LinkedPlanState> => {
        try {
          const file = await api.readIpPlan(path);
          return { path, status: "ready", document: file.document };
        } catch (err) {
          // A plan that cannot be read for another reason is not reported as missing.
          if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return { path, status: "missing" };
          return { path, status: "loading" };
        }
      }),
    ).then((plans) => {
      if (!cancelled) setLoaded({ key, reloadKey, plans });
    });
    return () => {
      cancelled = true;
    };
  }, [key, reloadKey]);

  if (!key) return [];
  if (loaded.key === key && loaded.reloadKey === reloadKey) return loaded.plans;
  return key.split("\n").map((path) => loaded.plans.find((plan) => plan.path === path) ?? { path, status: "loading" });
}
