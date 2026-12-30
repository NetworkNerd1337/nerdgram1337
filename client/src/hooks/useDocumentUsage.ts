import { useCallback, useEffect, useRef, useState } from "react";

type UsageState<T> = { path: string; usage: T | null; loading: boolean; error: string };

/**
 * Where a document's rows are used elsewhere in the library. It reads when
 * the document opens, and again on each `refresh`: after a save, after a
 * change to the other documents, and from the panel's Refresh button. It
 * reads only. `read` must keep its identity between renders.
 */
export function useDocumentUsage<T>(read: (path: string) => Promise<T>, path: string) {
  const [state, setState] = useState<UsageState<T>>({ path: "", usage: null, loading: false, error: "" });
  const usageRef = useRef<T | null>(null);
  const lastTarget = useRef("");
  const ticket = useRef(0);

  /** Read the library for one path. State changes only when the answer arrives. */
  const load = useCallback(
    (target: string) => {
      const mine = ++ticket.current;
      if (lastTarget.current !== target) usageRef.current = null;
      lastTarget.current = target;
      void read(target).then(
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
    [read],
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
  const current = state.path === path ? state : { usage: null, loading: Boolean(path), error: "" };
  /** The first read for this path has answered or failed. A document with no file yet is used nowhere. */
  const settled = !path || current.usage !== null || current.error !== "";
  return { usage: current.usage, loading: current.loading, error: current.error, settled, refresh, usageRef };
}
