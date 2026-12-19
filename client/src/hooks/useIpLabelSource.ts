import { useMemo } from "react";
import type { LabelShow } from "../../../server/src/diagramLabels.ts";
import type { DiagramTitles } from "../../../server/src/diagramTitles.ts";
import { api } from "../api";
import { parseDiagram } from "../lib/frontMatter";
import { labeledSource, titlesFor, type LabelDocStates } from "../lib/ipLabels";
import { useLinkedDocuments } from "./useLinkedDocuments";
import { useLinkedIpPlans } from "./useLinkedIpPlans";

/** The text to draw, from linked documents the caller already loaded. `show` narrows the label kinds for a lens. */
export function useIpLabelSource(source: string, docs: LabelDocStates, show?: LabelShow): string {
  const { ipPlans, cableMaps, circuitInventories } = docs;
  const ip = show?.ip;
  const cable = show?.cable;
  const circuit = show?.circuit;
  return useMemo(
    () => labeledSource(source, { ipPlans, cableMaps, circuitInventories }, ip === undefined && cable === undefined && circuit === undefined ? undefined : { ip, cable, circuit }),
    [source, ipPlans, cableMaps, circuitInventories, ip, cable, circuit],
  );
}

/** Hover text for tagged nodes and links, from linked documents the caller already loaded. */
export function useDiagramTitles(source: string | null, docs: LabelDocStates): DiagramTitles | null {
  const { ipPlans, cableMaps, circuitInventories, rackElevations } = docs;
  return useMemo(
    () => (source == null ? null : titlesFor(source, { ipPlans, cableMaps, circuitInventories, rackElevations })),
    [source, ipPlans, cableMaps, circuitInventories, rackElevations],
  );
}

const NO_LINKS = { ipPlans: [] as string[], cableMaps: [] as string[], circuitInventories: [] as string[], rackElevations: [] as string[] };

/**
 * Loads every document the diagram links, and returns the text to draw (with
 * the labels it turns on) and the hover text for its tagged nodes and links.
 */
export function useLabeledDiagram(
  source: string | null,
  /** Present this lens: only the label kinds the lens draws. Null or left out keeps the file's. */
  show?: LabelShow | null,
): { draw: string | null; titles: DiagramTitles | null } {
  const paths = useMemo(() => (source == null ? NO_LINKS : parseDiagram(source)), [source]);
  const ipPlans = useLinkedIpPlans(paths.ipPlans);
  const cableMaps = useLinkedDocuments(paths.cableMaps, api.readCableMap);
  const circuitInventories = useLinkedDocuments(paths.circuitInventories, api.readCircuitInventory);
  const rackElevations = useLinkedDocuments(paths.rackElevations, api.readRackElevation);
  const draw = useMemo(
    () => (source == null ? null : labeledSource(source, { ipPlans, cableMaps, circuitInventories }, show ?? undefined)),
    [source, ipPlans, cableMaps, circuitInventories, show],
  );
  const titles = useDiagramTitles(source, { ipPlans, cableMaps, circuitInventories, rackElevations });
  return { draw, titles };
}
