import { useEffect, useState } from "react";
import { api } from "../api";
import { circuitDirectory, type CircuitHome } from "../../../server/src/strandCircuits.ts";

/** Circuit IDs in the library's circuit inventories, for the fiber strand Circuit field. */
export type CircuitDirectory = {
  /** Keyed by trimmed, lower-case circuit ID. */
  ids: ReadonlyMap<string, CircuitHome>;
  /** The IDs as the inventories write them, sorted, for suggestions. */
  list: readonly string[];
  /** How many circuit inventories the library has. With none, strand circuits are not checked. */
  inventories: number;
};

/**
 * Reads the circuit inventory list once for this screen, and again when the
 * window regains focus, so an inventory edited in another tab is seen.
 * Null until the first read, and while the list cannot be read.
 */
export function useCircuitDirectory(enabled = true): CircuitDirectory | null {
  const [directory, setDirectory] = useState<CircuitDirectory | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const pull = () => {
      // Inside the promise, so a list that cannot be read leaves the directory unread instead of throwing.
      Promise.resolve()
        .then(() => api.listCircuitInventories())
        .then((result) => {
          if (!alive) return;
          const ids = circuitDirectory(result.inventories);
          const list = [...ids.values()].map((home) => home.id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
          setDirectory({ ids, list, inventories: result.inventories.length });
        })
        .catch(() => {
          if (alive) setDirectory(null);
        });
    };
    pull();
    window.addEventListener("focus", pull);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
    };
  }, [enabled]);
  return enabled ? directory : null;
}
