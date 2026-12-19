import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { withDiagramLabels, type LabelShow } from "../../../server/src/diagramLabels.ts";
import { diagramTitles, type DiagramTitles } from "../../../server/src/diagramTitles.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import { api } from "../api";
import { parseDiagram } from "./frontMatter";
import type { LinkedPlanState } from "./ipPlanLink";
import { readyDocuments, type LinkedDocState } from "./linkedDocs";

/** Linked documents labels can read. A missing or loading document adds no names. */
export type LabelDocStates = {
  ipPlans?: readonly LinkedPlanState[];
  cableMaps?: readonly LinkedDocState<CableMapDocument>[];
  circuitInventories?: readonly LinkedDocState<CircuitInventoryDocument>[];
  /** Hover text only. Rack elevations add no labels. */
  rackElevations?: readonly LinkedDocState<RackElevationDocument>[];
};

/** Linked document paths to load for labels, per kind. A kind whose labels are off loads nothing. */
export type LabelDocPaths = { ipPlans: string[]; cableMaps: string[]; circuitInventories: string[] };

/** Plans that have loaded. A missing or loading plan adds no names. */
export function readyPlanDocuments(plans: readonly LinkedPlanState[]): IpPlanDocument[] {
  return readyDocuments(plans);
}

/**
 * The text to draw. With `nerdgram.ipLabels`, `nerdgram.cableLabels`, or
 * `nerdgram.circuitLabels` on, tagged values are added as labels. The file
 * text itself never changes. `show` narrows the kinds for a lens.
 */
export function labeledSource(source: string, docs: LabelDocStates, show?: LabelShow): string {
  return withDiagramLabels(source, {
    ipPlans: readyDocuments(docs.ipPlans ?? []),
    cableMaps: settled(docs.cableMaps ?? []),
    circuitInventories: settled(docs.circuitInventories ?? []),
    show,
  });
}

/**
 * Hover text for tagged nodes and links, from every linked document that has
 * loaded. A kind with a document still loading adds nothing yet.
 */
export function titlesFor(source: string, docs: LabelDocStates): DiagramTitles {
  return diagramTitles(source, {
    ipPlans: settled(docs.ipPlans ?? []),
    cableMaps: settled(docs.cableMaps ?? []),
    circuitInventories: settled(docs.circuitInventories ?? []),
    rackElevations: settled(docs.rackElevations ?? []),
  });
}

/** Ready documents, or null while one is still loading, so an ID is not marked "not found" before its document arrives. */
function settled<T>(docs: readonly LinkedDocState<T>[]): T[] | null {
  return docs.some((doc) => doc.status === "loading") ? null : readyDocuments(docs);
}

const NO_PATHS: LabelDocPaths = { ipPlans: [], cableMaps: [], circuitInventories: [] };

/** Document paths to load for labels: none for a kind whose labels are off. */
export function labelDocumentPaths(source: string | null): LabelDocPaths {
  if (source == null) return NO_PATHS;
  const parsed = parseDiagram(source);
  return {
    ipPlans: parsed.ipLabels ? parsed.ipPlans : [],
    cableMaps: parsed.cableLabels ? parsed.cableMaps : [],
    circuitInventories: parsed.circuitLabels ? parsed.circuitInventories : [],
  };
}

/** Plan paths to load for IP labels: none unless the diagram turns them on. */
export function ipLabelPlanPaths(source: string | null): string[] {
  return labelDocumentPaths(source).ipPlans;
}

async function readAll<T>(paths: readonly string[], read: (path: string) => Promise<{ document: T }>): Promise<LinkedDocState<T>[]> {
  return Promise.all(
    paths.map(async (path): Promise<LinkedDocState<T>> => {
      try {
        return { path, status: "ready", document: (await read(path)).document };
      } catch {
        return { path, status: "missing" };
      }
    }),
  );
}

/** Reads the linked documents once and returns the text to draw. A document that cannot be read adds no names. */
export async function loadLabeledSource(source: string): Promise<string> {
  const paths = labelDocumentPaths(source);
  if (paths.ipPlans.length + paths.cableMaps.length + paths.circuitInventories.length === 0) {
    // Labels can be on with nothing linked: tags still give the IP values and the "not found" marks.
    return labeledSource(source, {});
  }
  const [ipPlans, cableMaps, circuitInventories] = await Promise.all([
    readAll(paths.ipPlans, api.readIpPlan),
    readAll(paths.cableMaps, api.readCableMap),
    readAll(paths.circuitInventories, api.readCircuitInventory),
  ]);
  return labeledSource(source, { ipPlans, cableMaps, circuitInventories });
}
