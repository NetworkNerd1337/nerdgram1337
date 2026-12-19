import { readDiagramSourcesWithHash, writeFile } from "../fsStore.js";
import { isPathLocked } from "../locks.js";
import { httpFail } from "../storage.js";
import { warnUnreadable, type UnreadableDiagram } from "../readError.js";
import { canonicalPrefix } from "./address.js";
import { readVlanId } from "./grid.js";
import { diagramLinksPlan, ipPlanUsage, retagDiagram, type IpPlanRetag, type IpPlanUsage } from "./links.js";
import { readIpPlan } from "./store.js";
import { readRunbooksTargeting } from "../runbooks/targetLinks.js";

const MAX_CHANGES = 500;

/** Diagrams that link the plan, with the elements that carry its VLANs and subnets. */
export async function readIpPlanUsage(planPath: string): Promise<IpPlanUsage> {
  const plan = await readIpPlan(planPath);
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  return { ...ipPlanUsage(plan.path, plan.document, sources), runbooks: await readRunbooksTargeting(plan.path) };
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
    if (record.kind === "vlan") {
      const fromId = readVlanId(from);
      const toId = readVlanId(to);
      if (fromId == null || toId == null) throw httpFail(400, "A VLAN change needs two VLAN IDs from 1 to 4094.", "invalid");
      if (fromId !== toId) changes.push({ kind: "vlan", from: fromId, to: toId });
    } else if (record.kind === "subnet") {
      const fromPrefix = canonicalPrefix(from);
      const toPrefix = canonicalPrefix(to);
      if (!fromPrefix || !toPrefix) throw httpFail(400, "A subnet change needs two valid prefixes.", "invalid");
      if (fromPrefix !== toPrefix) changes.push({ kind: "subnet", from: fromPrefix, to: toPrefix });
    } else {
      throw httpFail(400, "Each change is a vlan or a subnet.", "invalid");
    }
  }
  return changes;
}

/**
 * Rewrite VLAN and subnet tags in every diagram that links the plan. Each
 * write keeps a revision. A diagram someone else is editing is skipped and
 * listed, and so is one that changed while this ran.
 */
export async function retagIpPlanDiagrams(
  planPath: string,
  changes: readonly IpPlanRetag[],
): Promise<{ updated: string[]; skippedLocked: string[]; skippedChanged: string[] }> {
  const plan = await readIpPlan(planPath);
  const updated: string[] = [];
  const skippedLocked: string[] = [];
  const skippedChanged: string[] = [];
  if (changes.length === 0) return { updated, skippedLocked, skippedChanged };
  const unreadable: UnreadableDiagram[] = [];
  const sources = await readDiagramSourcesWithHash(unreadable);
  warnUnreadable(unreadable);
  for (const file of sources) {
    if (!diagramLinksPlan(file.content, plan.path)) continue;
    const next = retagDiagram(file.content, changes);
    if (next.changed === 0 || next.source === file.content) continue;
    if (await isPathLocked(file.path, false)) {
      skippedLocked.push(file.path);
      continue;
    }
    try {
      const written = await writeFile(file.path, next.source, { expectedHash: file.hash });
      updated.push(written.path);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "conflict" || code === "missing" || code === "locked") {
        skippedChanged.push(file.path);
        continue;
      }
      throw err;
    }
  }
  return { updated, skippedLocked, skippedChanged };
}
