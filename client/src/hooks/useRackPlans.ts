import { useEffect, useState } from "react";
import { api } from "../api";
import type { PlanForRack } from "../../../server/src/ipplans/rackAddresses.ts";

/**
 * The IP and VLAN plans that link this rack elevation, read once for the
 * file and again when the window regains focus, so a plan edited in another
 * tab is seen. Empty for a rack elevation with no file yet, and while the
 * plans cannot be read.
 */
export function useRackPlans(path: string): readonly PlanForRack[] {
  const [state, setState] = useState<{ path: string; plans: PlanForRack[] } | null>(null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const pull = () => {
      api.readRackPlans(path).then(
        (result) => {
          if (alive) setState({ path, plans: result.plans });
        },
        () => {
          if (alive) setState({ path, plans: [] });
        },
      );
    };
    pull();
    window.addEventListener("focus", pull);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
    };
  }, [path]);
  return state && state.path === path ? state.plans : NO_PLANS;
}

const NO_PLANS: readonly PlanForRack[] = [];
