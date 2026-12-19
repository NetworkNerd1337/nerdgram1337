/**
 * Every label a diagram turns on, written into a copy of its source just
 * before it renders: IP plan labels (`nerdgram.ipLabels`), cable labels
 * (`nerdgram.cableLabels`), and circuit labels (`nerdgram.circuitLabels`).
 * Lines from each are combined, in that order, on the node or link they
 * belong to. The file on disk never changes.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import type { CableMapDocument } from "./cableMap/model.js";
import { planCableLabels } from "./cableMap/diagramLabels.js";
import { planCircuitLabels } from "./circuits/diagramLabels.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { flowchartStatements } from "./diagramLint.js";
import { applyDiagramPatch, parseDiagram } from "./frontMatter.js";
import { planIpLabels, type IpLabelValues } from "./ipplans/diagramLabels.js";
import type { IpPlanDocument } from "./ipplans/model.js";
import { applyLabelPlan, mergeLabelPlans, type LabelPlan } from "./labelEdits.js";

/** The linked documents labels read. A list that is missing or empty adds only the tag values. */
export type LabelDocuments = {
  ipPlans?: readonly IpPlanDocument[];
  /** Null while linked maps are still loading: IDs show with no "not found" mark. */
  cableMaps?: readonly CableMapDocument[] | null;
  /** Null while linked inventories are still loading. */
  circuitInventories?: readonly CircuitInventoryDocument[] | null;
  /** Day number for contract warnings, from `todayDay`. Tests pin it. */
  today?: number;
  /**
   * Narrow the label kinds the file turns on, for a lens in the editor
   * preview. A kind left out or true keeps the file's setting. False drops
   * that kind. `ip: "vlans"` draws VLANs and leaves out subnets. A kind the
   * file turns off stays off.
   */
  show?: LabelShow;
};

/** Which of the file's label kinds to draw. See `LabelDocuments.show`. */
export type LabelShow = { ip?: boolean | IpLabelValues; cable?: boolean; circuit?: boolean };

/** Which label kinds a diagram turns on. */
export function labelKinds(source: string): { ip: boolean; cable: boolean; circuit: boolean } {
  const parsed = parseDiagram(source);
  return { ip: parsed.ipLabels != null, cable: parsed.cableLabels, circuit: parsed.circuitLabels };
}

/**
 * The source Mermaid should render. With no label setting on, or for a
 * diagram that is not a flowchart, the source comes back unchanged.
 */
export function withDiagramLabels(source: string, documents: LabelDocuments): string {
  const parsed = parseDiagram(source);
  if (!parsed.ipLabels && !parsed.cableLabels && !parsed.circuitLabels) return source;
  if (!flowchartStatements(source)) return source;
  const show = documents.show ?? {};
  const ipShow = show.ip ?? true;
  const plans: LabelPlan[] = [];
  if (parsed.ipLabels && ipShow !== false) {
    plans.push(planIpLabels(source, documents.ipPlans ?? [], parsed.ipLabels, ipShow === "vlans" ? "vlans" : "all"));
  }
  if (parsed.cableLabels && show.cable !== false) {
    plans.push(planCableLabels(source, documents.cableMaps === undefined ? [] : documents.cableMaps));
  }
  if (parsed.circuitLabels && show.circuit !== false) {
    plans.push(planCircuitLabels(source, documents.circuitInventories === undefined ? [] : documents.circuitInventories, documents.today));
  }
  return applyLabelPlan(source, mergeLabelPlans(plans));
}

/** The result of writing labels into the file text. */
export type BakedLabels =
  | { ok: true; source: string; changed: boolean }
  | { ok: false; error: string; source: string };

/**
 * Write the labels a diagram turns on into its text for good, for a file
 * shared outside NerdGram. The label settings (`ipLabels`, `cableLabels`,
 * `circuitLabels`) are removed so the labels are not added twice. Links to
 * documents, layered views, and tags stay. A diagram with no label setting
 * comes back unchanged.
 */
export function bakeDiagramLabels(source: string, documents: LabelDocuments): BakedLabels {
  const kinds = labelKinds(source);
  if (!kinds.ip && !kinds.cable && !kinds.circuit) return { ok: true, source, changed: false };
  const labeled = withDiagramLabels(source, documents);
  const patched = applyDiagramPatch(labeled, { ipLabels: null, cableLabels: null, circuitLabels: null });
  if (!patched.ok) return { ok: false, error: patched.error, source };
  return { ok: true, source: patched.source, changed: patched.source !== source };
}
