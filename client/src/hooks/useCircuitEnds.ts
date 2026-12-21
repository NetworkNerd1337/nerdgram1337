import { useEffect, useState } from "react";
import { api } from "../api";
import { NO_CIRCUIT_ENDS, type CircuitEnds } from "../../../server/src/circuits/ends.ts";

/**
 * Rack devices and cabling for a circuit inventory's A and Z ends. Read when
 * the inventory opens and again when the window regains focus, so a rack
 * elevation edited in another tab is seen. Empty until the first answer, and
 * the last answer stays when a later read fails.
 */
export function useCircuitEnds(path: string): CircuitEnds {
  const [ends, setEnds] = useState<CircuitEnds>(NO_CIRCUIT_ENDS);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const pull = () => {
      Promise.resolve()
        .then(() => api.readCircuitEnds())
        .then(
          (next) => {
            if (alive) setEnds(next);
          },
          () => undefined,
        );
    };
    pull();
    window.addEventListener("focus", pull);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
    };
  }, [path]);
  return ends;
}
