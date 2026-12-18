import { useMemo } from "react";
import { api } from "../api";
import { labelDocumentPaths, labeledSource, type LabelDocStates } from "../lib/ipLabels";
import { useLinkedDocuments } from "./useLinkedDocuments";
import { useLinkedIpPlans } from "./useLinkedIpPlans";

/** The text to draw, from linked documents the caller already loaded. */
export function useIpLabelSource(source: string, docs: LabelDocStates): string {
  const { ipPlans, cableMaps, circuitInventories } = docs;
  return useMemo(() => labeledSource(source, { ipPlans, cableMaps, circuitInventories }), [source, ipPlans, cableMaps, circuitInventories]);
}

/** Loads the documents the diagram's labels read, and returns the text to draw. */
export function useIpLabelSourceLoaded(source: string | null): string | null {
  const paths = useMemo(() => labelDocumentPaths(source), [source]);
  const ipPlans = useLinkedIpPlans(paths.ipPlans);
  const cableMaps = useLinkedDocuments(paths.cableMaps, api.readCableMap);
  const circuitInventories = useLinkedDocuments(paths.circuitInventories, api.readCircuitInventory);
  return useMemo(
    () => (source == null ? null : labeledSource(source, { ipPlans, cableMaps, circuitInventories })),
    [source, ipPlans, cableMaps, circuitInventories],
  );
}
