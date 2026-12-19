/**
 * Links between a diagram and IP and VLAN plans, on the client.
 *
 * A diagram names its plans in `nerdgram.ipPlans`. Its nodes and links carry
 * `vlan:<id>` and `subnet:<prefix>` layer tags. These helpers read and write
 * that text for the editor. They make no requests.
 */
import { parseElementTags, subnetTagPrefix, vlanIds } from "../../../server/src/diagramLayers.ts";
import type { AstFacts } from "../../../server/src/diagramLint.ts";
import { canonicalPrefix } from "../../../server/src/ipplans/address.ts";
import { readVlanId } from "../../../server/src/ipplans/grid.ts";
import { subnetTagKey, vlanTag } from "../../../server/src/ipplans/links.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import type { IpPlanListItem } from "../api";
import { applyDiagramPatch, parseDiagram } from "./frontMatter";
import type { LinkedDocState } from "./linkedDocs";
import { displayName } from "./paths";

const TAG_LINE = /^(\s*)%%[ \t]+nerdgram:tag[ \t]+(\S+)((?:[ \t]+\S+)*)[ \t]*$/;

/** A node or a link the chooser can tag. `ref` is the token a tag line uses. */
export type TagTarget = { ref: string; kind: "node" | "link"; label: string };

export type PlanVlanChoice = { key: string; id: number; name: string; vrf: string; detail: string };
export type PlanSubnetChoice = { key: string; prefix: string; name: string; vrf: string; detail: string };

/** Nodes, then links, in diagram order. Links use `from>to#n`. */
export function tagTargets(facts: AstFacts | null): TagTarget[] {
  if (!facts || facts.kind !== "flowchart") return [];
  const targets: TagTarget[] = [];
  for (const node of facts.nodes) {
    const label = node.label && node.label.trim() && node.label.trim() !== node.id ? `${node.label.trim()} (${node.id})` : node.id;
    targets.push({ ref: node.id, kind: "node", label });
  }
  const seen = new Map<string, number>();
  for (const edge of facts.edges) {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    targets.push({ ref: `${pair}#${n}`, kind: "link", label: `${edge.from} → ${edge.to}${n > 0 ? ` (link ${n + 1})` : ""}` });
  }
  return targets;
}

/**
 * Links whose two ends are both picked nodes, and that are not picked
 * themselves. Tagging them puts the values on the line between those nodes.
 */
export function linksBetween(targets: readonly TagTarget[], picked: ReadonlySet<string>): string[] {
  const nodes = new Set(targets.filter((target) => target.kind === "node" && picked.has(target.ref)).map((target) => target.ref));
  return targets
    .filter((target) => {
      if (target.kind !== "link" || picked.has(target.ref)) return false;
      const match = /^(.*)>(.*)#\d+$/.exec(target.ref);
      return match != null && nodes.has(match[1] ?? "") && nodes.has(match[2] ?? "");
    })
    .map((target) => target.ref);
}

/** The plan's VLANs and subnets, sorted, without blanks or duplicates. */
export function planChoices(plan: IpPlanDocument): { vlans: PlanVlanChoice[]; subnets: PlanSubnetChoice[] } {
  const vlans: PlanVlanChoice[] = [];
  const seenVlans = new Set<number>();
  for (const row of plan.vlans) {
    const id = readVlanId(row.vlanId);
    if (id == null || seenVlans.has(id)) continue;
    seenVlans.add(id);
    const name = row.name.trim();
    const vrf = row.vrf.trim();
    vlans.push({ key: `vlan:${id}`, id, name, vrf, detail: [name, vrf ? `VRF ${vrf}` : ""].filter(Boolean).join(" · ") });
  }
  vlans.sort((a, b) => a.id - b.id);
  const subnets: PlanSubnetChoice[] = [];
  const seenSubnets = new Set<string>();
  for (const row of plan.subnets) {
    const prefix = canonicalPrefix(row.prefix);
    if (!prefix || seenSubnets.has(prefix)) continue;
    seenSubnets.add(prefix);
    const name = row.name.trim();
    const vrf = row.vrf.trim();
    const vlan = row.vlan.trim();
    subnets.push({
      key: `subnet:${prefix}`,
      prefix,
      name,
      vrf,
      detail: [name, vlan ? `VLAN ${vlan}` : "", vrf ? `VRF ${vrf}` : ""].filter(Boolean).join(" · "),
    });
  }
  return { vlans, subnets };
}

/** Plans the diagram links come first, then the rest by name. */
export function orderPlansForDiagram(plans: readonly IpPlanListItem[], linked: readonly string[]): { linked: IpPlanListItem[]; other: IpPlanListItem[] } {
  const wanted = new Set(linked.map(normalizePlanPath));
  const byName = (a: IpPlanListItem, b: IpPlanListItem) =>
    (a.name || displayName(a.path)).localeCompare(b.name || displayName(b.path), undefined, { sensitivity: "base" }) || a.path.localeCompare(b.path);
  return {
    linked: plans.filter((plan) => wanted.has(plan.path)).sort(byName),
    other: plans.filter((plan) => !wanted.has(plan.path)).sort(byName),
  };
}

/** Name, path, site, owner, and VLAN or subnet names. Case is ignored. */
export function planMatchesQuery(plan: IpPlanListItem, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [plan.name, plan.path, plan.site, plan.owner, ...plan.subnetNames, ...plan.vlanNames, ...(plan.tags ?? [])];
  return haystack.some((value) => value.toLowerCase().includes(needle));
}

export function choiceMatchesQuery(choice: { key: string; detail: string }, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return choice.key.toLowerCase().includes(needle) || choice.detail.toLowerCase().includes(needle);
}

export function normalizePlanPath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\/+/, "");
}

/**
 * Add VLAN and subnet tags to nodes and links. A target that already has a
 * tag line gets the new tokens on its first line. VLAN IDs merge into one
 * `vlan:` token, and a value the target already carries is skipped. A target
 * with no line gets a new line after the last tag line, or at the end.
 */
export function addPlanTags(
  source: string,
  refs: readonly string[],
  values: { vlans: readonly number[]; subnets: readonly string[] },
): { source: string; added: number } {
  if (refs.length === 0 || (values.vlans.length === 0 && values.subnets.length === 0)) return { source, added: 0 };
  return addTagTokens(source, refs, (current) => {
    const haveVlans = new Set(current.flatMap((tag) => vlanIds(tag) ?? []));
    const haveSubnets = new Set(current.map((tag) => (subnetTagPrefix(tag) ? subnetTagKey(tag) : null)).filter(Boolean));
    const newVlans = values.vlans.filter((id) => !haveVlans.has(id));
    const newSubnets = values.subnets.filter((prefix) => !haveSubnets.has(canonicalPrefix(prefix) ?? prefix.toLowerCase()));
    return {
      tokens: [...(newVlans.length > 0 ? [vlanTag(newVlans)] : []), ...newSubnets.map((prefix) => `subnet:${prefix}`)],
      added: newVlans.length + newSubnets.length,
    };
  });
}

/**
 * Add tag tokens to nodes and links. `tokensFor` gets the tags a target
 * already carries and returns the tokens to add and how many values they
 * count as. A target that already has a tag line gets them on its first
 * line. A target with no line gets a new line after the last tag line, or at
 * the end. Every other line stays byte-for-byte.
 */
export function addTagTokens(
  source: string,
  refs: readonly string[],
  tokensFor: (current: readonly string[]) => { tokens: string[]; added: number },
): { source: string; added: number } {
  if (refs.length === 0) return { source, added: 0 };
  const breakText = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const existing = parseElementTags(source);
  let added = 0;
  let lastTagLine = -1;
  let indent: string | null = null;
  lines.forEach((line, index) => {
    const match = TAG_LINE.exec(line);
    if (!match) return;
    lastTagLine = index;
    if (indent == null) indent = match[1] ?? "";
  });
  const fresh: string[] = [];
  for (const ref of refs) {
    const key = refKey(ref);
    const current = (ref.includes(">") ? existing.links.get(key) : existing.nodes.get(key)) ?? [];
    const next = tokensFor(current);
    if (next.tokens.length === 0) continue;
    added += next.added;
    const lineIndex = lines.findIndex((line) => {
      const match = TAG_LINE.exec(line);
      return match?.[2] != null && refKey(match[2]) === key && (match[3] ?? "").trim() !== "";
    });
    if (lineIndex >= 0) {
      const line = lines[lineIndex] ?? "";
      lines[lineIndex] = `${line.replace(/[ \t]+$/, "")} ${next.tokens.join(" ")}`;
    } else {
      fresh.push(`${ref} ${next.tokens.join(" ")}`);
    }
  }
  if (fresh.length > 0) {
    const lead: string = indent ?? guessIndent(lines);
    const block = fresh.map((text) => `${lead}%% nerdgram:tag ${text}`);
    if (lastTagLine >= 0) lines.splice(lastTagLine + 1, 0, ...block);
    else {
      let end = lines.length;
      while (end > 0 && (lines[end - 1] ?? "").trim() === "") end -= 1;
      lines.splice(end, 0, ...block);
    }
  }
  return { source: lines.join(breakText), added };
}

/** Link the plan and turn layers on, in one front matter write. */
export function linkPlanInSource(source: string, planPath: string): string {
  const parsed = parseDiagram(source);
  const wanted = normalizePlanPath(planPath);
  const plans = parsed.ipPlans.map(normalizePlanPath);
  const patch: { ipPlans?: string[]; layers?: boolean } = {};
  if (!plans.includes(wanted)) patch.ipPlans = [...plans, wanted];
  if (parsed.layers !== true) patch.layers = true;
  if (Object.keys(patch).length === 0) return source;
  const next = applyDiagramPatch(source, patch);
  return next.ok ? next.source : source;
}

/** Drop one plan from `nerdgram.ipPlans`. The tags stay. The last plan also takes `ipLabels` with it. */
export function unlinkPlanInSource(source: string, planPath: string): string {
  const wanted = normalizePlanPath(planPath);
  const plans = parseDiagram(source).ipPlans.map(normalizePlanPath).filter((path) => path !== wanted);
  const next = applyDiagramPatch(source, plans.length > 0 ? { ipPlans: plans } : { ipPlans: null, ipLabels: null });
  return next.ok ? next.source : source;
}

/** VLAN IDs and subnet prefixes (canonical) that a plan defines. */
export type PlanValues = { vlans: ReadonlySet<number>; subnets: ReadonlySet<string> };

export function planValues(plan: IpPlanDocument): PlanValues {
  const choices = planChoices(plan);
  return { vlans: new Set(choices.vlans.map((choice) => choice.id)), subnets: new Set(choices.subnets.map((choice) => choice.prefix)) };
}

/**
 * The values unlinking `plan` takes out: everything it defines, less what a
 * plan that stays linked also defines.
 */
export function valuesOnlyIn(plan: IpPlanDocument, others: readonly IpPlanDocument[]): PlanValues {
  const own = planValues(plan);
  const kept = others.map(planValues);
  return {
    vlans: new Set([...own.vlans].filter((id) => !kept.some((other) => other.vlans.has(id)))),
    subnets: new Set([...own.subnets].filter((prefix) => !kept.some((other) => other.subnets.has(prefix)))),
  };
}

/**
 * Take `vlan:` and `subnet:` values out of every tag line. A VLAN token keeps
 * the IDs not listed. A tag line left with no tokens is removed. Other tags,
 * such as layers, stay. `removed` counts values taken out, `elements` the
 * nodes and links that lost one.
 */
export function removePlanTags(source: string, values: PlanValues): { source: string; removed: number; elements: number } {
  if (values.vlans.size === 0 && values.subnets.size === 0) return { source, removed: 0, elements: 0 };
  const breakText = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const touched = new Set<string>();
  let removed = 0;
  const out: string[] = [];
  for (const line of lines) {
    const match = TAG_LINE.exec(line);
    if (!match?.[2]) {
      out.push(line);
      continue;
    }
    const tokens = (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean);
    const kept: string[] = [];
    let changed = false;
    for (const token of tokens) {
      const ids = vlanIds(token);
      if (ids) {
        const rest = ids.filter((id) => !values.vlans.has(id));
        if (rest.length === ids.length) {
          kept.push(token);
          continue;
        }
        removed += new Set(ids).size - new Set(rest).size;
        changed = true;
        if (rest.length > 0) kept.push(vlanTag(rest));
        continue;
      }
      const key = subnetTagPrefix(token) ? subnetTagKey(token) : null;
      if (key && values.subnets.has(key)) {
        removed += 1;
        changed = true;
        continue;
      }
      kept.push(token);
    }
    if (!changed) {
      out.push(line);
      continue;
    }
    touched.add(refKey(match[2]));
    if (kept.length > 0) out.push(`${match[1] ?? ""}%% nerdgram:tag ${match[2]} ${kept.join(" ")}`);
  }
  return { source: out.join(breakText), removed, elements: touched.size };
}

export type LinkedPlanState = LinkedDocState<IpPlanDocument>;

export type PlanTagCheck = {
  /** Linked plans that are not in the library. */
  missing: string[];
  /** VLAN IDs tagged in the diagram that no linked plan defines. */
  unknownVlans: number[];
  /** Subnet prefixes tagged in the diagram that no linked plan defines. */
  unknownSubnets: string[];
};

/**
 * Compare the diagram's VLAN and subnet tags with its linked plans. Unknown
 * values are only reported once every linked plan has loaded, and only when
 * at least one plan is linked.
 */
export function checkPlanTags(source: string, plans: readonly LinkedPlanState[]): PlanTagCheck {
  const missing = plans.filter((plan) => plan.status === "missing").map((plan) => plan.path);
  const ready = plans.filter((plan): plan is Extract<LinkedPlanState, { status: "ready" }> => plan.status === "ready");
  if (ready.length === 0 || plans.some((plan) => plan.status === "loading")) return { missing, unknownVlans: [], unknownSubnets: [] };
  const knownVlans = new Set<number>();
  const knownSubnets = new Set<string>();
  for (const plan of ready) {
    for (const choice of planChoices(plan.document).vlans) knownVlans.add(choice.id);
    for (const choice of planChoices(plan.document).subnets) knownSubnets.add(choice.prefix);
  }
  const tags = parseElementTags(source);
  const vlans = new Set<number>();
  const subnets = new Set<string>();
  for (const list of [...tags.nodes.values(), ...tags.links.values()]) {
    for (const tag of list) {
      for (const id of vlanIds(tag) ?? []) if (!knownVlans.has(id)) vlans.add(id);
      const prefix = subnetTagPrefix(tag);
      if (prefix) {
        const key = subnetTagKey(tag) ?? prefix;
        if (!knownSubnets.has(key)) subnets.add(prefix);
      }
    }
  }
  return { missing, unknownVlans: [...vlans].sort((a, b) => a - b), unknownSubnets: [...subnets] };
}

/** Plan names for the layer picker. The first linked plan that names a value wins. */
export function planNames(plans: readonly LinkedPlanState[]): { vlans: Map<number, string>; subnets: Map<string, string> } {
  const vlans = new Map<number, string>();
  const subnets = new Map<string, string>();
  for (const plan of plans) {
    if (plan.status !== "ready") continue;
    const choices = planChoices(plan.document);
    for (const vlan of choices.vlans) if (vlan.name && !vlans.has(vlan.id)) vlans.set(vlan.id, vlan.name);
    for (const subnet of choices.subnets) if (subnet.name && !subnets.has(subnet.prefix)) subnets.set(subnet.prefix, subnet.name);
  }
  return { vlans, subnets };
}

/** The canonical key of a subnet layer prefix, for name lookups. */
export function subnetNameKey(prefix: string): string {
  return canonicalPrefix(prefix) ?? prefix.toLowerCase();
}

export function refKey(ref: string): string {
  if (!ref.includes(">")) return ref;
  return /#\d+$/.test(ref) ? ref : `${ref}#0`;
}

function guessIndent(lines: readonly string[]): string {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "" || line.trim() === "---") continue;
    return /^\s+/.exec(line)?.[0] ?? "";
  }
  return "";
}
