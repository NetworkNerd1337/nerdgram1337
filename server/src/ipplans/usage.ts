import { readDiagramSourcesWithHash } from "../fsStore.js";
import { rewritePortVlans, vlanDocumentUses, type IdDocumentUse } from "../idDocuments.js";
import { emptyWriteResult, readChangePaths, writeChanged } from "../libraryWrites.js";
import type { RetagResult } from "../linkedIdUsage.js";
import { changesFor, retagResult } from "../linkedIdUsageStore.js";
import type { RackElevationDocument } from "../racks/model.js";
import { httpFail } from "../storage.js";
import { warnUnreadable, type UnreadableDiagram } from "../readError.js";
import { canonicalPrefix } from "./address.js";
import { readVlanId } from "./grid.js";
import { diagramLinksPlan, ipPlanUsage, retagDiagram, type IpPlanRetag, type IpPlanUsage } from "./links.js";
import { isRackElevationPath, planLinksElevation, type IpPlanDocument } from "./model.js";
import { readIpPlan } from "./store.js";
import { readLibrarySources } from "../valueFindStore.js";
import { readRunbooksTargeting } from "../runbooks/targetLinks.js";

const MAX_CHANGES = 500;

/** Diagrams that link the plan, with the elements that carry its VLANs and subnets. */
export async function readIpPlanUsage(planPath: string): Promise<IpPlanUsage> {
  const plan = await readIpPlan(planPath);
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  return {
    ...ipPlanUsage(plan.path, plan.document, sources),
    documents: await readVlanDocuments(plan.path, plan.document),
    runbooks: await readRunbooksTargeting(plan.path),
  };
}

/** The linked rack elevations whose ports hold this plan's VLANs, with the other plans that link them. */
async function readVlanDocuments(planPath: string, plan: IpPlanDocument): Promise<IdDocumentUse[]> {
  if (plan.rackElevations.length === 0) return [];
  const plans: { name: string; document: IpPlanDocument }[] = [];
  const elevations: { path: string; name: string; document: RackElevationDocument }[] = [];
  for (const source of await readLibrarySources(["racks", "ipplan"])) {
    const name = source.name.trim() || source.path;
    if (source.kind === "racks") elevations.push({ path: source.path, name, document: source.document });
    else if (source.kind === "ipplan" && source.path !== planPath) plans.push({ name, document: source.document });
  }
  return vlanDocumentUses(plan, plans, elevations);
}

/** Validate retag changes from a request body. */
export function parseRetagChanges(value: unknown): IpPlanRetag[] {
  if (!Array.isArray(value) || value.length === 0) throw httpFail(400, "changes is required", "invalid");
  if (value.length > MAX_CHANGES) throw httpFail(400, `At most ${MAX_CHANGES} changes at a time.`, "invalid");
  const changes: IpPlanRetag[] = [];
  for (const item of value) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const from = String(record.from ?? "");
    const to = String(record.to ?? "");
    const paths = readChangePaths(record.paths);
    const limit = paths ? { paths } : {};
    if (record.kind === "vlan") {
      const fromId = readVlanId(from);
      const toId = readVlanId(to);
      if (fromId == null || toId == null) throw httpFail(400, "A VLAN change needs two VLAN IDs from 1 to 4094.", "invalid");
      if (fromId !== toId) changes.push({ kind: "vlan", from: fromId, to: toId, ...limit });
    } else if (record.kind === "subnet") {
      const fromPrefix = canonicalPrefix(from);
      const toPrefix = canonicalPrefix(to);
      if (!fromPrefix || !toPrefix) throw httpFail(400, "A subnet change needs two valid prefixes.", "invalid");
      if (fromPrefix !== toPrefix) changes.push({ kind: "subnet", from: fromPrefix, to: toPrefix, ...limit });
    } else {
      throw httpFail(400, "Each change is a vlan or a subnet.", "invalid");
    }
  }
  return changes;
}

/**
 * Rewrite VLAN and subnet tags in every diagram that links the plan, or in the
 * ones a change names in `paths`. A changed VLAN ID is also rewritten on the
 * ports of a linked rack elevation that `paths` names. Each write keeps a
 * revision. A document someone else is editing is skipped and listed, and so
 * is one that changed while this ran.
 */
export async function retagIpPlanDiagrams(planPath: string, changes: readonly IpPlanRetag[]): Promise<RetagResult> {
  const plan = await readIpPlan(planPath);
  const result = emptyWriteResult();
  if (changes.length === 0) return retagResult(result, changes);
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  for (const file of sources) {
    if (!diagramLinksPlan(file.content, plan.path)) continue;
    const next = retagDiagram(file.content, changesFor(changes, file.path, true));
    if (next.changed === 0 || next.source === file.content) continue;
    await writeChanged({ kind: "diagram", path: file.path, name: file.path, source: next.source }, file.hash, result);
  }
  if (changes.some((change) => change.kind === "vlan" && change.paths?.some(isRackElevationPath))) {
    for (const source of await readLibrarySources(["racks"])) {
      if (source.kind !== "racks" || !planLinksElevation(plan.document, source.path)) continue;
      const moves = new Map<number, number>();
      for (const change of changesFor(changes, source.path, false)) if (change.kind === "vlan") moves.set(change.from, change.to);
      const document = rewritePortVlans(source.document, moves);
      if (document) await writeChanged({ ...source, document }, source.hash, result);
    }
  }
  return retagResult(result, changes);
}
