/**
 * Links between diagrams and IP and VLAN plans.
 *
 * A diagram links a plan with `nerdgram.ipPlans` in its front matter, a list
 * of library paths. Its elements carry `vlan:<id>` and `subnet:<prefix>`
 * layer tags. These functions read and rewrite that text. They touch no disk.
 */
import { mapLayerTags, parseElementTags, subnetTagPrefix, vlanIds } from "../diagramLayers.js";
import { normalizeWorkspacePath, relocateDiagramPath } from "../diagramLinks.js";
import { applyDiagramPatch, parseDiagram } from "../frontMatter.js";
import { canonicalPrefix } from "./address.js";
import { readVlanId } from "./grid.js";
import type { IpPlanDocument } from "./model.js";

export type DiagramSource = { path: string; content: string };

export type IpPlanElementUse = {
  kind: "node" | "link";
  /** A node id, or `source>target#n` for a link. */
  ref: string;
  vlans: number[];
  subnets: string[];
};

export type IpPlanDiagramUse = {
  path: string;
  title: string;
  /** Elements that carry a VLAN or subnet from this plan. */
  elements: IpPlanElementUse[];
  vlans: number[];
  subnets: string[];
};

export type IpPlanUsage = {
  path: string;
  /** Every diagram that links this plan, tagged or not, by path. */
  diagrams: IpPlanDiagramUse[];
  /** VLAN ID to the diagrams that use it. */
  vlans: Record<string, string[]>;
  /** Canonical prefix to the diagrams that use it. */
  subnets: Record<string, string[]>;
};

export type IpPlanRetag =
  | { kind: "vlan"; from: number; to: number }
  | { kind: "subnet"; from: string; to: string };

export type IpPlanLinkRewrite = { path: string; nextPath: string; content: string };

/** Library paths a diagram links with `nerdgram.ipPlans`. */
export function linkedIpPlans(source: string): string[] {
  return parseDiagram(source).ipPlans.map((plan) => normalizeWorkspacePath(plan)).filter(Boolean);
}

export function diagramLinksPlan(source: string, planPath: string): boolean {
  const wanted = normalizeWorkspacePath(planPath);
  return linkedIpPlans(source).includes(wanted);
}

/** VLAN IDs and canonical prefixes the plan defines. */
export function planKeys(plan: IpPlanDocument): { vlans: Set<number>; subnets: Set<string> } {
  const vlans = new Set<number>();
  for (const vlan of plan.vlans) {
    const id = readVlanId(vlan.vlanId);
    if (id != null) vlans.add(id);
  }
  const subnets = new Set<string>();
  for (const subnet of plan.subnets) {
    const prefix = canonicalPrefix(subnet.prefix);
    if (prefix) subnets.add(prefix);
  }
  return { vlans, subnets };
}

/** The canonical prefix of a `subnet:` tag, or null. */
export function subnetTagKey(tag: string): string | null {
  const prefix = subnetTagPrefix(tag);
  if (!prefix) return null;
  return canonicalPrefix(prefix) ?? prefix.toLowerCase();
}

/** Where a plan's VLANs and subnets appear in the diagrams that link it. */
export function ipPlanUsage(planPath: string, plan: IpPlanDocument, sources: readonly DiagramSource[]): IpPlanUsage {
  const keys = planKeys(plan);
  const diagrams: IpPlanDiagramUse[] = [];
  const vlanUse = new Map<number, string[]>();
  const subnetUse = new Map<string, string[]>();
  for (const file of sources) {
    if (!diagramLinksPlan(file.content, planPath)) continue;
    const tags = parseElementTags(file.content);
    const elements: IpPlanElementUse[] = [];
    const diagramVlans = new Set<number>();
    const diagramSubnets = new Set<string>();
    const visit = (kind: "node" | "link", ref: string, list: readonly string[]) => {
      const vlans = new Set<number>();
      const subnets = new Set<string>();
      for (const tag of list) {
        for (const id of vlanIds(tag) ?? []) if (keys.vlans.has(id)) vlans.add(id);
        const prefix = subnetTagKey(tag);
        if (prefix && keys.subnets.has(prefix)) subnets.add(prefix);
      }
      if (vlans.size === 0 && subnets.size === 0) return;
      for (const id of vlans) diagramVlans.add(id);
      for (const prefix of subnets) diagramSubnets.add(prefix);
      elements.push({ kind, ref, vlans: [...vlans].sort((a, b) => a - b), subnets: [...subnets] });
    };
    for (const [ref, list] of tags.nodes) visit("node", ref, list);
    for (const [ref, list] of tags.links) visit("link", ref, list);
    const path = normalizeWorkspacePath(file.path);
    for (const id of diagramVlans) pushUse(vlanUse, id, path);
    for (const prefix of diagramSubnets) pushUse(subnetUse, prefix, path);
    const parsed = parseDiagram(file.content);
    diagrams.push({
      path,
      title: parsed.title?.trim() || path.split("/").pop()?.replace(/\.mmd$/i, "") || path,
      elements,
      vlans: [...diagramVlans].sort((a, b) => a - b),
      subnets: [...diagramSubnets],
    });
  }
  diagrams.sort((a, b) => a.path.localeCompare(b.path));
  return {
    path: normalizeWorkspacePath(planPath),
    diagrams,
    vlans: Object.fromEntries([...vlanUse].sort((a, b) => a[0] - b[0]).map(([id, paths]) => [String(id), paths.sort()])),
    subnets: Object.fromEntries([...subnetUse].map(([prefix, paths]) => [prefix, paths.sort()])),
  };
}

function pushUse<K>(map: Map<K, string[]>, key: K, path: string): void {
  const list = map.get(key) ?? [];
  if (!list.includes(path)) list.push(path);
  map.set(key, list);
}

/** `vlan:` tag text for a set of IDs. Runs of three or more become ranges. */
export function vlanTag(ids: readonly number[]): string {
  const sorted = [...new Set(ids)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === (sorted[end] ?? 0) + 1) end += 1;
    const first = sorted[index] ?? 0;
    const last = sorted[end] ?? 0;
    if (end - index >= 2) parts.push(`${first}-${last}`);
    else for (let at = index; at <= end; at += 1) parts.push(String(sorted[at]));
    index = end + 1;
  }
  return `vlan:${parts.join(",")}`;
}

/** Rewrite VLAN and subnet tags after a plan changes an ID or a prefix. */
export function retagDiagram(source: string, changes: readonly IpPlanRetag[]): { source: string; changed: number } {
  const vlanMoves = new Map<number, number>();
  const subnetMoves = new Map<string, string>();
  for (const change of changes) {
    if (change.kind === "vlan") vlanMoves.set(change.from, change.to);
    else {
      const from = canonicalPrefix(change.from);
      const to = canonicalPrefix(change.to);
      if (from && to) subnetMoves.set(from, to);
    }
  }
  return mapLayerTags(source, (tag) => {
    const ids = vlanIds(tag);
    if (ids && ids.some((id) => vlanMoves.has(id))) return vlanTag(ids.map((id) => vlanMoves.get(id) ?? id));
    const prefix = subnetTagKey(tag);
    const next = prefix ? subnetMoves.get(prefix) : undefined;
    return next ? `subnet:${next}` : tag;
  });
}

/**
 * Add `nerdgram.ipPlans` rewrites to the click-link rewrites of a rename or
 * move. A diagram in both lists gets one rewrite with both changes.
 */
export function withIpPlanRewrites(
  sources: readonly DiagramSource[],
  rewrites: readonly IpPlanLinkRewrite[],
  from: string,
  to: string,
  isDirectory: boolean,
): IpPlanLinkRewrite[] {
  const byPath = new Map(rewrites.map((rewrite) => [rewrite.path, rewrite]));
  const out = new Map<string, IpPlanLinkRewrite>(byPath);
  for (const file of sources) {
    const path = normalizeWorkspacePath(file.path);
    const base = byPath.get(path)?.content ?? file.content;
    const plans = linkedIpPlans(base);
    if (plans.length === 0) continue;
    const next = plans.map((plan) => relocateDiagramPath(plan, from, to, isDirectory));
    if (next.every((plan, index) => plan === plans[index])) continue;
    const patched = applyDiagramPatch(base, { ipPlans: next });
    if (!patched.ok || patched.source === base) continue;
    out.set(path, {
      path,
      nextPath: byPath.get(path)?.nextPath ?? relocateDiagramPath(path, from, to, isDirectory),
      content: patched.source,
    });
  }
  return [...out.values()].sort((a, b) => a.path.localeCompare(b.path));
}
