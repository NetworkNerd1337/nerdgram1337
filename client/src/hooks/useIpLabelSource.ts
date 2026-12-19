import { useMemo } from "react";
import type { DiagramTitles } from "../../../server/src/diagramTitles.ts";
import { api } from "../api";
import { parseDiagram } from "../lib/frontMatter";
import { labeledSource, titlesFor, type LabelDocStates } from "../lib/ipLabels";
import { useLinkedDocuments } from "./useLinkedDocuments";
import { useLinkedIpPlans } from "./useLinkedIpPlans";

/** The text to draw, from linked documents the caller already loaded. */
export function useIpLabelSource(source: string, docs: LabelDocStates): string {
  const { ipPlans, cableMaps, circuitInventories } = docs;
  return useMemo(() => labeledSource(source, { ipPlans, cableMaps, circuitInventories }), [source, ipPlans, cableMaps, circuitInventories]);
}

/** Hover text for tagged nodes and links, from linked documents the caller already loaded. */
export function useDiagramTitles(source: string | null, docs: LabelDocStates): DiagramTitles | null {
  const { ipPlans, cableMaps, circuitInventories } = docs;
  return useMemo(
    () => (source == null ? null : titlesFor(source, { ipPlans, cableMaps, circuitInventories })),
    [source, ipPlans, cableMaps, circuitInventories],
  );
}

const NO_LINKS = { ipPlans: [] as string[], cableMaps: [] as string[], circuitInventories: [] as string[] };

/**
 * Loads every document the diagram links, and returns the text to draw (with
 * the labels it turns on) and the hover text for its tagged nodes and links.
 */
export function useLabeledDiagram(source: string | null): { draw: string | null; titles: DiagramTitles | null } {
  const paths = useMemo(() => (source == null ? NO_LINKS : parseDiagram(source)), [source]);
  const ipPlans = useLinkedIpPlans(paths.ipPlans);
  const cableMaps = useLinkedDocuments(paths.cableMaps, api.readCableMap);
  const circuitInventories = useLinkedDocuments(paths.circuitInventories, api.readCircuitInventory);
  const draw = useMemo(
    () => (source == null ? null : labeledSource(source, { ipPlans, cableMaps, circuitInventories })),
    [source, ipPlans, cableMaps, circuitInventories],
  );
  const titles = useDiagramTitles(source, { ipPlans, cableMaps, circuitInventories });
  return { draw, titles };
}
