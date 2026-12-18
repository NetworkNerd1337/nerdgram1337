/**
 * IP plan labels on a flowchart.
 *
 * Nodes and links carry `vlan:` and `subnet:` layer tags. When a diagram sets
 * `nerdgram.ipLabels`, this module turns those tags into label text and writes
 * it into a copy of the Mermaid source just before it renders. The file on
 * disk keeps only the setting, so the labels follow the linked plans: a
 * renamed VLAN or a retagged subnet shows on the next render.
 *
 * Placement:
 * - VLANs that both ends of a link carry, and the link's own VLAN tags, go on the link.
 * - A point-to-point subnet (purpose Point-to-point or Transit, or a /30, /31,
 *   or /127) that both ends carry goes on the link. A LAN subnet stays on its
 *   nodes, because it is not the link's addressing. A subnet tagged on the link
 *   itself always goes on the link.
 * - A node shows the values it carries that no link at that node shows.
 * - With `links: false`, nothing moves: nodes show their tags and links show theirs.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { parseElementTags, subnetTagPrefix, vlanIds } from "../diagramLayers.js";
import { applyEdits, flowchartStatements, type FlowArrow, type FlowNode, type LintEdit } from "../diagramLint.js";
import { DEFAULT_IP_LABELS, parseDiagram, type IpLabelOptions } from "../frontMatter.js";
import { canonicalPrefix, comparePrefixes, parsePrefix } from "./address.js";
import { readVlanId } from "./grid.js";
import { subnetTagKey, vlanTag } from "./links.js";
import type { IpPlanDocument } from "./model.js";

/** Longest label line, in characters, before values wrap to the next line. */
export const IP_LABEL_LINE = 30;
/** Most lines one label holds. The last line ends in `+N more` when values are left over. */
export const IP_LABEL_LINES = 2;

const POINT_TO_POINT = new Set(["point-to-point", "transit"]);

type VlanInfo = { name: string; vrf: string };
type SubnetInfo = { name: string; vrf: string; purpose: string };

type Values = { vlans: Set<number>; subnets: Set<string> };

/** One link the source can carry a label on. `ref` matches a link tag, `from>to#n`. */
type LinkSite = { ref: string; from: string; to: string; arrow: FlowArrow | null };

/** Label lines for each node id and each link ref. Elements with nothing to show are left out. */
export type IpLabelPlan = {
  nodes: Map<string, string[]>;
  links: Map<string, string[]>;
};

/** The label options a diagram sets, or null when its IP labels are off or it is not a flowchart. */
export function ipLabelOptions(source: string): IpLabelOptions | null {
  return parseDiagram(source).ipLabels;
}

/**
 * The source Mermaid should render: the diagram with its IP labels written in
 * when `nerdgram.ipLabels` is set. Any other diagram comes back unchanged.
 */
export function withIpLabels(source: string, plans: readonly IpPlanDocument[]): string {
  const options = ipLabelOptions(source);
  if (!options) return source;
  return applyIpLabels(source, plans, options);
}

/** Write IP labels into a copy of `source` with the given options. */
export function applyIpLabels(source: string, plans: readonly IpPlanDocument[], options: IpLabelOptions = DEFAULT_IP_LABELS): string {
  const statements = flowchartStatements(source);
  if (!statements) return source;
  const plan = planIpLabels(source, plans, options);
  if (plan.nodes.size === 0 && plan.links.size === 0) return source;
  const edits: LintEdit[] = [];

  const nodes = statements.flatMap((statement) => statement.groups.flat());
  const shaped = new Set(nodes.filter((node) => node.shape && !(node.shape.meta && node.shape.labelFrom == null)).map((node) => node.id));
  const bare = new Set<string>();
  for (const node of nodes) {
    const lines = plan.nodes.get(node.id);
    if (!lines) continue;
    if (shaped.has(node.id)) {
      const edit = nodeLabelEdit(source, node, lines);
      if (edit) edits.push(edit);
    } else if (!bare.has(node.id) && !node.shape) {
      bare.add(node.id);
      edits.push({ from: node.to, to: node.to, insert: `["${escapeLabel(node.id)}<br/>${lines.map(escapeLabel).join("<br/>")}"]` });
    }
  }

  for (const site of linkSites(statements)) {
    const lines = plan.links.get(site.ref);
    if (!lines || !site.arrow) continue;
    const edit = arrowLabelEdit(site.arrow, lines);
    if (edit) edits.push(edit);
  }
  return edits.length > 0 ? applyEdits(source, edits) : source;
}

/** Work out which values each node and link shows. */
export function planIpLabels(source: string, plans: readonly IpPlanDocument[], options: IpLabelOptions = DEFAULT_IP_LABELS): IpLabelPlan {
  const statements = flowchartStatements(source) ?? [];
  const tags = parseElementTags(source);
  const info = planInfo(plans);

  const nodeValues = new Map<string, Values>();
  for (const [id, list] of tags.nodes) nodeValues.set(id, readValues(list));
  const valuesOf = (id: string): Values => nodeValues.get(id) ?? { vlans: new Set(), subnets: new Set() };

  const links = new Map<string, Values>();
  const shownAt = new Map<string, Values>();
  const note = (id: string, values: Values) => {
    const current = shownAt.get(id) ?? { vlans: new Set<number>(), subnets: new Set<string>() };
    for (const vlan of values.vlans) current.vlans.add(vlan);
    for (const subnet of values.subnets) current.subnets.add(subnet);
    shownAt.set(id, current);
  };

  for (const site of linkSites(statements)) {
    const own = readValues(tags.links.get(site.ref) ?? []);
    const shown: Values = { vlans: new Set(own.vlans), subnets: new Set(own.subnets) };
    if (options.links && site.arrow) {
      const a = valuesOf(site.from);
      const b = valuesOf(site.to);
      for (const vlan of a.vlans) if (b.vlans.has(vlan)) shown.vlans.add(vlan);
      for (const subnet of a.subnets) {
        if (b.subnets.has(subnet) && isPointToPoint(subnet, info.subnets.get(subnet))) shown.subnets.add(subnet);
      }
    }
    if (shown.vlans.size === 0 && shown.subnets.size === 0) continue;
    if (!site.arrow) continue;
    links.set(site.ref, shown);
    if (options.links) {
      note(site.from, shown);
      note(site.to, shown);
    }
  }

  const plan: IpLabelPlan = { nodes: new Map(), links: new Map() };
  for (const [id, values] of nodeValues) {
    const shown = shownAt.get(id);
    const left: Values = {
      vlans: new Set([...values.vlans].filter((vlan) => !shown?.vlans.has(vlan))),
      subnets: new Set([...values.subnets].filter((subnet) => !shown?.subnets.has(subnet))),
    };
    const lines = labelLines(left, info, options);
    if (lines.length > 0) plan.nodes.set(id, lines);
  }
  for (const [ref, values] of links) {
    const lines = labelLines(values, info, options);
    if (lines.length > 0) plan.links.set(ref, lines);
  }
  return plan;
}

/** `10-12, 20` from 10, 11, 12, and 20. */
export function vlanRangeText(ids: Iterable<number>): string {
  const list = [...ids];
  if (list.length === 0) return "";
  return vlanTag(list).slice("vlan:".length).replace(/,/g, ", ");
}

/** True for a subnet that numbers one link: purpose Point-to-point or Transit, or a /30, /31, or /127. */
export function isPointToPoint(prefix: string, subnet?: { purpose: string }): boolean {
  if (subnet && POINT_TO_POINT.has(subnet.purpose.trim().toLowerCase())) return true;
  const parsed = parsePrefix(prefix);
  if (!parsed) return false;
  return parsed.family === 4 ? parsed.length >= 30 && parsed.length < 32 : parsed.length === 127;
}

function planInfo(plans: readonly IpPlanDocument[]): { vlans: Map<number, VlanInfo>; subnets: Map<string, SubnetInfo> } {
  const vlans = new Map<number, VlanInfo>();
  const subnets = new Map<string, SubnetInfo>();
  for (const plan of plans) {
    for (const row of plan.vlans) {
      const id = readVlanId(row.vlanId);
      if (id == null || vlans.has(id)) continue;
      vlans.set(id, { name: row.name.trim(), vrf: row.vrf.trim() });
    }
    for (const row of plan.subnets) {
      const key = canonicalPrefix(row.prefix);
      if (!key || subnets.has(key)) continue;
      subnets.set(key, { name: row.name.trim(), vrf: row.vrf.trim(), purpose: row.purpose.trim() });
    }
  }
  return { vlans, subnets };
}

function readValues(list: readonly string[]): Values {
  const values: Values = { vlans: new Set(), subnets: new Set() };
  for (const tag of list) {
    for (const id of vlanIds(tag) ?? []) values.vlans.add(id);
    if (subnetTagPrefix(tag)) {
      const key = subnetTagKey(tag);
      if (key) values.subnets.add(key);
    }
  }
  return values;
}

/**
 * Value texts in order: VLANs grouped by VRF, then subnets by address. Texts
 * pack into lines of about {@link IP_LABEL_LINE} characters, at most
 * {@link IP_LABEL_LINES} lines.
 */
function labelLines(values: Values, info: ReturnType<typeof planInfo>, options: IpLabelOptions): string[] {
  const items: string[] = [];
  const byVrf = new Map<string, number[]>();
  for (const id of [...values.vlans].sort((a, b) => a - b)) {
    const vrf = options.vrf ? (info.vlans.get(id)?.vrf ?? "") : "";
    byVrf.set(vrf, [...(byVrf.get(vrf) ?? []), id]);
  }
  for (const [vrf, ids] of [...byVrf].sort(([a], [b]) => a.localeCompare(b))) {
    const only = ids.length === 1 ? ids[0] : undefined;
    const name = options.names && only != null ? (info.vlans.get(only)?.name ?? "") : "";
    items.push(`${vrf ? `${vrf}: ` : ""}VLAN ${vlanRangeText(ids)}${name ? ` ${name}` : ""}`);
  }
  const subnets = [...values.subnets].sort((a, b) => {
    const left = parsePrefix(a);
    const right = parsePrefix(b);
    return left && right ? comparePrefixes(left, right) : a.localeCompare(b);
  });
  for (const prefix of subnets) {
    const subnet = info.subnets.get(prefix);
    const vrf = options.vrf ? (subnet?.vrf ?? "") : "";
    const name = options.names ? (subnet?.name ?? "") : "";
    items.push(`${vrf ? `${vrf}: ` : ""}${prefix}${name ? ` ${name}` : ""}`);
  }
  return packLines(items);
}

function packLines(items: readonly string[]): string[] {
  const lines: string[] = [];
  let used = 0;
  for (const item of items) {
    const last = lines.length - 1;
    const current = lines[last];
    if (current != null && current.length + 3 + item.length <= IP_LABEL_LINE) {
      lines[last] = `${current} · ${item}`;
    } else {
      if (lines.length === IP_LABEL_LINES) break;
      lines.push(item);
    }
    used += 1;
  }
  const hidden = items.length - used;
  if (hidden > 0 && lines.length > 0) lines[lines.length - 1] = `${lines[lines.length - 1]} +${hidden} more`;
  return lines;
}

/**
 * Every link in diagram order, numbered per directed pair the same way link
 * tags are. A link drawn by a statement that joins nodes with `&` has no
 * arrow to label, because one label there would land on every link it draws.
 */
function linkSites(statements: ReturnType<typeof flowchartStatements>): LinkSite[] {
  const sites: LinkSite[] = [];
  const seen = new Map<string, number>();
  for (const statement of statements ?? []) {
    for (let index = 0; index < statement.groups.length - 1; index += 1) {
      const left = statement.groups[index] ?? [];
      const right = statement.groups[index + 1] ?? [];
      const arrow = statement.arrows[index] ?? null;
      const single = left.length === 1 && right.length === 1;
      for (const from of left) {
        for (const to of right) {
          const pair = `${from.id}>${to.id}`;
          const n = seen.get(pair) ?? 0;
          seen.set(pair, n + 1);
          sites.push({ ref: `${pair}#${n}`, from: from.id, to: to.id, arrow: single ? arrow : null });
        }
      }
    }
  }
  return sites;
}

/** Add lines under a node's own label text, keeping its shape. */
function nodeLabelEdit(source: string, node: FlowNode, lines: readonly string[]): LintEdit | null {
  const shape = node.shape;
  if (!shape || shape.labelFrom == null || shape.labelTo == null) return null;
  const added = lines.map(escapeLabel).join("<br/>");
  if (shape.meta) return { from: shape.labelTo, to: shape.labelTo, insert: `<br/>${added}` };
  const raw = source.slice(shape.labelFrom, shape.labelTo);
  const text = raw.trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    const inner = text.slice(1, -1);
    const close = shape.labelFrom + raw.lastIndexOf('"');
    if (inner.startsWith("`") && inner.endsWith("`") && inner.length >= 2) {
      return { from: close - 1, to: close - 1, insert: `\n${lines.join("\n")}` };
    }
    return { from: close, to: close, insert: `<br/>${added}` };
  }
  const own = text ? `${text.replace(/"/g, "#quot;")}<br/>` : "";
  return { from: shape.labelFrom, to: shape.labelTo, insert: `"${own}${added}"` };
}

/** Put lines on a link, after any text the link already has. */
function arrowLabelEdit(arrow: FlowArrow, lines: readonly string[]): LintEdit | null {
  const added = lines.map(escapeLabel).join("<br/>");
  const text = arrow.text;
  let base = text;
  let existing = "";
  const piped = /^([^|]+)\|([\s\S]*)\|$/.exec(text);
  const inline = /^--\s+([\s\S]*?)\s+(-->|---)$/.exec(text);
  if (piped) {
    base = piped[1] ?? text;
    existing = (piped[2] ?? "").trim();
  } else if (inline) {
    base = inline[2] ?? "-->";
    existing = (inline[1] ?? "").trim();
  }
  if (base.trim() === "~~~" || !/^[<ox]?[-=.~]+[>ox]?$/.test(base.trim())) return null;
  let merged: string;
  if (existing.length >= 2 && existing.startsWith('"') && existing.endsWith('"')) {
    const inner = existing.slice(1, -1);
    merged = inner.startsWith("`") && inner.endsWith("`") && inner.length >= 2 ? `${inner.slice(0, -1)}\n${lines.join("\n")}\`` : `${inner}<br/>${added}`;
  } else {
    merged = existing ? `${existing.replace(/"/g, "#quot;")}<br/>${added}` : added;
  }
  return { from: arrow.from, to: arrow.to, insert: `${base.trim()}|"${merged}"|` };
}

/** Plan names are free text. Keep quotes, angle brackets, and pipes from ending the label. */
function escapeLabel(text: string): string {
  return text.replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;").replace(/\|/g, "#124;");
}
