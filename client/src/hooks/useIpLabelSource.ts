import { useMemo } from "react";
import { ipLabelPlanPaths, labeledSource } from "../lib/ipLabels";
import type { LinkedPlanState } from "../lib/ipPlanLink";
import { useLinkedIpPlans } from "./useLinkedIpPlans";

/** The text to draw, from plans the caller already loaded. */
export function useIpLabelSource(source: string, plans: readonly LinkedPlanState[]): string {
  return useMemo(() => labeledSource(source, plans), [source, plans]);
}

/** Loads the diagram's linked plans when labels are on, and returns the text to draw. */
export function useIpLabelSourceLoaded(source: string | null): string | null {
  const paths = useMemo(() => ipLabelPlanPaths(source), [source]);
  const plans = useLinkedIpPlans(paths);
  return useMemo(() => (source == null ? null : labeledSource(source, plans)), [source, plans]);
}
