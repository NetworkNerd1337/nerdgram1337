import { withIpLabels } from "../../../server/src/ipplans/diagramLabels.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { api } from "../api";
import { parseDiagram } from "./frontMatter";
import type { LinkedPlanState } from "./ipPlanLink";

/** Plans that have loaded. A missing or loading plan adds no names. */
export function readyPlanDocuments(plans: readonly LinkedPlanState[]): IpPlanDocument[] {
  return plans.flatMap((plan) => (plan.status === "ready" ? [plan.document] : []));
}

/**
 * The text to draw. With `nerdgram.ipLabels` on, tagged VLANs and subnets are
 * added as labels. The file text itself never changes.
 */
export function labeledSource(source: string, plans: readonly LinkedPlanState[]): string {
  return withIpLabels(source, readyPlanDocuments(plans));
}

/** Plan paths to load for labels: none unless the diagram turns labels on. */
export function ipLabelPlanPaths(source: string | null): string[] {
  if (source == null) return [];
  const parsed = parseDiagram(source);
  return parsed.ipLabels ? parsed.ipPlans : [];
}

/** Reads the linked plans once and returns the text to draw. A plan that cannot be read adds no names. */
export async function loadLabeledSource(source: string): Promise<string> {
  const paths = ipLabelPlanPaths(source);
  if (paths.length === 0) return source;
  const plans = await Promise.all(
    paths.map(async (path): Promise<LinkedPlanState> => {
      try {
        return { path, status: "ready", document: (await api.readIpPlan(path)).document };
      } catch {
        return { path, status: "missing" };
      }
    }),
  );
  return labeledSource(source, plans);
}
