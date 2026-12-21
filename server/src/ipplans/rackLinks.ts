/**
 * Rack elevations an IP and VLAN plan links, for host device names. Renaming
 * or moving a rack elevation, or a folder that holds one, rewrites the paths
 * in the plans that link it.
 */
import { listIpPlans, readIpPlan, writeIpPlan } from "./store.js";
import { isRackElevationPath, normalizeRackPath, type IpPlanDocument } from "./model.js";
import type { PlanForRack } from "./rackAddresses.js";

/** One plan whose rack links change. `nextPath` is where the plan is after the rename. */
export type PlanRackRewrite = { path: string; nextPath: string; document: IpPlanDocument };

function moved(path: string, fromRel: string, toRel: string, isDir: boolean): string | null {
  if (path === fromRel) return toRel;
  if (isDir && path.startsWith(`${fromRel}/`)) return `${toRel}${path.slice(fromRel.length)}`;
  return null;
}

/** The plan's rack links after a rename, or null when none change. */
export function rewriteRackLinks(links: readonly string[], fromRel: string, toRel: string, isDir: boolean): string[] | null {
  let changed = false;
  const next = links.map((link) => {
    const target = moved(normalizeRackPath(link), fromRel, toRel, isDir);
    if (target == null) return link;
    changed = true;
    return target;
  });
  return changed ? next : null;
}

/**
 * Plans whose rack links point at the renamed file or into the renamed
 * folder. Only a rack elevation or a folder can change a link, so any other
 * rename reads nothing. A plan that cannot be read is skipped.
 */
export async function planRackRewrites(fromRel: string, toRel: string, isDir: boolean): Promise<PlanRackRewrite[]> {
  if (!isDir && !isRackElevationPath(fromRel)) return [];
  const out: PlanRackRewrite[] = [];
  for (const summary of await listIpPlans()) {
    let document: IpPlanDocument;
    try {
      document = (await readIpPlan(summary.path)).document;
    } catch {
      continue;
    }
    const links = rewriteRackLinks(document.rackElevations, fromRel, toRel, isDir);
    if (!links) continue;
    out.push({
      path: summary.path,
      nextPath: moved(summary.path, fromRel, toRel, isDir) ?? summary.path,
      document: { ...document, rackElevations: links },
    });
  }
  return out;
}

/** Write each rewrite at its new path, with a revision of the old text. Returns the paths written; a plan that fails to save is skipped. */
export async function applyPlanRackRewrites(rewrites: readonly PlanRackRewrite[]): Promise<string[]> {
  const written: string[] = [];
  for (const rewrite of rewrites) {
    try {
      const current = await readIpPlan(rewrite.nextPath);
      await writeIpPlan(rewrite.nextPath, rewrite.document, { expectedHash: current.hash });
      written.push(rewrite.nextPath);
    } catch {
      // Skipped: the plan changed, is locked, or no longer saves. Its old link shows as missing.
    }
  }
  return written;
}

/** Whether the plan links this rack elevation. Paths compare with case ignored. */
export function planLinksElevation(doc: Pick<IpPlanDocument, "rackElevations">, elevationPath: string): boolean {
  const wanted = normalizeRackPath(elevationPath).toLowerCase();
  return doc.rackElevations.some((link) => normalizeRackPath(link).toLowerCase() === wanted);
}

/** The plans that link a rack elevation, sorted by path. A plan that cannot be read is skipped. */
export async function readPlansForRack(elevationPath: string): Promise<PlanForRack[]> {
  const out: PlanForRack[] = [];
  for (const summary of await listIpPlans()) {
    try {
      const { document } = await readIpPlan(summary.path);
      if (!planLinksElevation(document, elevationPath)) continue;
      out.push({ path: summary.path, name: document.name.trim() || summary.path, subnets: document.subnets, hosts: document.hosts, vlans: document.vlans });
    } catch {
      // An unreadable plan is reported where it is listed.
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
