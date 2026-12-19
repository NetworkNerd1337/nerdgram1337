import { useEffect, useState } from "react";
import { api } from "../api";

/**
 * The library documents a runbook step can target, read on mount and again
 * when the window regains focus, so a document added in another tab is seen.
 * Empty while off, and while the library cannot be read.
 */
export function useStepTargets(enabled = true): readonly string[] {
  const [targets, setTargets] = useState<readonly string[]>(NO_TARGETS);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const pull = () => {
      api.listStepTargets().then(
        (result) => {
          if (alive) setTargets(result.targets);
        },
        () => {
          if (alive) setTargets(NO_TARGETS);
        },
      );
    };
    pull();
    window.addEventListener("focus", pull);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
    };
  }, [enabled]);
  return enabled ? targets : NO_TARGETS;
}

const NO_TARGETS: readonly string[] = [];
