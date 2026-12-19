import { useCallback, useEffect, useRef, useState } from "react";
import type { LinkedIdKind, LinkedIdUsage } from "../../../server/src/linkedIdUsage.ts";
import { api } from "../api";

type UsageState = { path: string; usage: LinkedIdUsage | null; loading: boolean; error: string };

const EMPTY: UsageState = { path: "", usage: null, loading: false, error: "" };

/**
 * Where a cable map's or circuit inventory's IDs are used. It reads the
 * library when the document opens, and again on each `refresh`: after a save,
 * after a retag, and from the panel's Refresh button. It reads only.
 */
export function useLinkedIdUsage(kind: LinkedIdKind, path: string) {
  const [state, setState] = useState<UsageState>(EMPTY);
  const usageRef = useRef<LinkedIdUsage | null>(null);
  const lastTarget = useRef("");
  const ticket = useRef(0);

  /** Read the library for one path. State changes only when the answer arrives. */
  const load = useCallback(
    (target: string) => {
      const mine = ++ticket.current;
      if (lastTarget.current !== target) usageRef.current = null;
      lastTarget.current = target;
      void api.linkedIdUsage(kind, target).then(
        (result) => {
          if (mine !== ticket.current) return;
          usageRef.current = result;
          setState({ path: target, usage: result, loading: false, error: "" });
        },
        (err: unknown) => {
          if (mine !== ticket.current) return;
          const error = err instanceof Error ? err.message : "Could not read where this document is used.";
          setState((current) => ({ path: target, usage: current.path === target ? current.usage : null, loading: false, error }));
        },
      );
    },
    [kind],
  );

  const refresh = useCallback(
    (target: string = path) => {
      if (!target) return;
      setState((current) => ({ path: target, usage: current.path === target ? current.usage : null, loading: true, error: "" }));
      load(target);
    },
    [load, path],
  );

  useEffect(() => {
    if (path) load(path);
  }, [load, path]);

  // A result for another path, such as before a rename, is not shown. Until the
  // first answer for this path arrives, the panel says it is looking.
  const current = state.path === path ? state : { ...EMPTY, loading: Boolean(path) };
  return { usage: current.usage, loading: current.loading, error: current.error, refresh, usageRef };
}
