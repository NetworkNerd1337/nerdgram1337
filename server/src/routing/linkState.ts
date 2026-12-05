/**
 * OSPF link-state database and BGP-LS readers.
 * They produce the same diagram shape as a routing table, plus a graph
 * Trace path can run SPF on. `show ip route` stays in ipRoute.ts.
 */

import type { RouteDiagram, RouteEdge, RouteIssue, RouteNode } from "./ipRoute.js";

export type RouteReader = "ip-route" | "ospf" | "bgp-ls";

const MAX_NODES = 2_000;
const MAX_EDGES = 5_000;

export type LinkKind = "p2p" | "transit";
export type PrefixKind = "stub" | "summary" | "external";

export type LinkStateRouter = {
  /** Mermaid node id. */
  id: string;
  routerId: string;
  label: string;
  areas: string[];
};

export type LinkStateLink = {
  from: string;
  to: string;
  cost: number;
  area: string;
};

export type LinkStatePrefix = {
  prefix: string;
  routerId: string;
  /** Mermaid id when this prefix is drawn as its own node. */
  nodeId?: string;
  kind: PrefixKind;
  area: string;
  metric: number;
};

export type LinkStateGraph = {
  reader: "ospf" | "bgp-ls";
  routers: LinkStateRouter[];
  /** Broadcast segments. SPF crosses them at the attached router costs. */
  segments: { id: string; label: string }[];
  links: LinkStateLink[];
  prefixes: LinkStatePrefix[];
  warnings: RouteIssue[];
};

export type LinkStateRead =
  | { ok: true; graph: LinkStateGraph; diagram: RouteDiagram }
  | { ok: false; error: string };

const IPV4 = /^(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

export function looksLikeOspfDatabase(text: string): boolean {
  return (
    /show\s+ip\s+ospf\s+database\b/i.test(text) ||
    /Router Link States \(Area/i.test(text) ||
    /LS Type:\s*Router Links/i.test(text) ||
    /OSPF Router with ID\s*\(/i.test(text)
  );
}

/** A Node, Link, or Prefix line from IOS-XR, with or without the show command. */
export function looksLikeXrLinkState(text: string): boolean {
  return (
    /(?:^|\n)\s*Node:\s*\d{1,3}(?:\.\d{1,3}){3}\b/i.test(text) ||
    /(?:^|\n)\s*Link:\s*\d{1,3}(?:\.\d{1,3}){3}\s*(?:->|to)\s*\d{1,3}(?:\.\d{1,3}){3}\s+metric\s+\d+/i.test(text) ||
    /(?:^|\n)\s*Prefix:\s*\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2}\s+node\s+\d{1,3}(?:\.\d{1,3}){3}\b/i.test(text)
  );
}

export function looksLikeBgpLs(text: string): boolean {
  if (/show\s+bgp\s+link-state\s+link-state\b/i.test(text) || looksLikeXrLinkState(text)) return true;
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
  return /"format"\s*:\s*"bgp-ls"/i.test(trimmed) || /igp-router-id/i.test(trimmed) || /"nlri"\s*:/i.test(trimmed);
}

export function detectRouteReader(text: string): RouteReader | null {
  if (looksLikeBgpLs(text)) return "bgp-ls";
  if (looksLikeOspfDatabase(text)) return "ospf";
  return null;
}

export function readLinkState(text: string): LinkStateRead {
  if (looksLikeBgpLs(text)) return readBgpLs(text);
  if (looksLikeOspfDatabase(text)) return readOspf(text);
  return { ok: false, error: "This paste is not an OSPF link-state database or BGP-LS input." };
}

type OspfLsa = {
  area: string;
  type: "router" | "network" | "summary" | "external";
  lsid: string;
  adv: string;
  seq: number;
  line: number;
  mask: string;
  metric: number;
  links: { kind: "p2p" | "transit" | "stub"; id: string; data: string; cost: number }[];
  attached: string[];
};

function readOspf(text: string): LinkStateRead {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (isSummaryOnly(lines)) {
    return {
      ok: false,
      error:
        "This is a show ip ospf database summary. Paste the detail output (show ip ospf database router, network, summary, and external) so links and costs can be read.",
    };
  }
  const names = new Map<string, string>();
  let host = "";
  let area = "0";
  let section: OspfLsa["type"] | "" = "";
  let current: OspfLsa | null = null;
  let link: OspfLsa["links"][number] | null = null;
  const lsas: OspfLsa[] = [];
  const warnings: RouteIssue[] = [];

  const finish = () => {
    if (!current) return;
    if (link) current.links.push(link);
    link = null;
    if (!current.lsid || !current.adv) {
      warnings.push({ message: `Line ${current.line}: an OSPF LSA is missing its link state ID or advertising router.` });
      current = null;
      return;
    }
    lsas.push(current);
    current = null;
  };

  for (let index = 0; index < lines.length; index += 1) {
    const lineNo = index + 1;
    const line = lines[index]?.trim() ?? "";
    if (!line) continue;
    const mapped = line.match(/^!\s*nerdgram:hostname\s+(\d{1,3}(?:\.\d{1,3}){3})\s+(\S+)/i);
    if (mapped?.[1] && mapped[2]) {
      names.set(mapped[1], mapped[2]);
      continue;
    }
    const prompt = line.match(/^([A-Za-z0-9][A-Za-z0-9._-]{0,63})[>#]/);
    if (prompt?.[1] && /show\b/i.test(line)) {
      finish();
      host = prompt[1];
      continue;
    }
    const rid = line.match(/OSPF Router with ID \((\d{1,3}(?:\.\d{1,3}){3})\)/i);
    if (rid?.[1] && host) names.set(rid[1], host);
    const areaHeader = line.match(/^(Router|Net|Summary Net|Type-5 AS External|Type-7 AS External|NSSA).*\(Area\s+([^)]+)\)/i);
    const externalHeader = /Type-5 AS External Link States/i.test(line);
    if (areaHeader?.[2]) {
      finish();
      area = areaHeader[2].trim();
      section = sectionKind(areaHeader[1] ?? "");
      continue;
    }
    if (externalHeader) {
      finish();
      area = "";
      section = "external";
      continue;
    }
    if (/^LS age:/i.test(line)) {
      finish();
      current = { area, type: section || "router", lsid: "", adv: "", seq: 0, line: lineNo, mask: "", metric: 0, links: [], attached: [] };
      continue;
    }
    if (!current) continue;
    const lsType = line.match(/^LS Type:\s*(.+)$/i);
    if (lsType?.[1]) current.type = lsaType(lsType[1]);
    const lsid = line.match(/^Link State ID:\s*(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (lsid?.[1]) current.lsid = lsid[1];
    const adv = line.match(/^Advertising Router:\s*(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (adv?.[1]) current.adv = adv[1];
    const seq = line.match(/^LS Seq Number:\s*(0x[0-9a-f]+|\d+)/i);
    if (seq?.[1]) current.seq = seq[1].toLowerCase().startsWith("0x") ? Number.parseInt(seq[1], 16) : Number(seq[1]);
    const mask = line.match(/^(?:Network Mask|^\(Link Data\) Network Mask):\s*(\S+)/i) ?? line.match(/Network Mask:\s*(\S+)/i);
    if (mask?.[1]) current.mask = mask[1];
    const metric = line.match(/TOS 0 Metrics:\s*(\d+)/i) ?? line.match(/Metric:\s*(\d+)/i);
    if (metric?.[1]) {
      const value = Number(metric[1]);
      if (link) link.cost = value;
      else current.metric = value;
    }
    const connected = line.match(/^Link connected to:\s*(.+)$/i);
    if (connected?.[1]) {
      if (link) current.links.push(link);
      link = { kind: linkKind(connected[1]), id: "", data: "", cost: 0 };
      continue;
    }
    const linkId = line.match(/\(Link ID\)[^:]*:\s*(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (linkId?.[1] && link) link.id = linkId[1];
    const linkData = line.match(/\(Link Data\)[^:]*:\s*(\S+)/i);
    if (linkData?.[1] && link && !/Network Mask/i.test(line)) link.data = linkData[1];
    const attached = line.match(/^Attached Router:\s*(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (attached?.[1]) current.attached.push(attached[1]);
  }
  finish();

  if (lsas.length === 0) {
    const broken = warnings[0]?.message;
    return {
      ok: false,
      error: broken ?? "No OSPF link-state advertisements were found in that show ip ospf database paste.",
    };
  }

  const kept = new Map<string, OspfLsa>();
  for (const lsa of lsas) {
    const key = `${lsa.area}|${lsa.type}|${lsa.lsid}|${lsa.adv}`;
    const previous = kept.get(key);
    if (!previous) {
      kept.set(key, lsa);
      continue;
    }
    if (previous.seq !== lsa.seq) {
      warnings.push({
        message: `OSPF LSA ${lsa.lsid} from ${lsa.adv}${lsa.area ? ` in area ${lsa.area}` : ""} was pasted with different sequence numbers. The newer sequence was kept.`,
      });
    }
    if (lsa.seq >= previous.seq) kept.set(key, lsa);
  }

  return finishGraph(graphFromOspf([...kept.values()], names, warnings));
}

function isSummaryOnly(lines: string[]): boolean {
  const joined = lines.join("\n");
  if (/LS Type:/i.test(joined) || /Link connected to:/i.test(joined) || /Attached Router:/i.test(joined)) return false;
  return /Link ID\s+ADV Router/i.test(joined) && /show\s+ip\s+ospf\s+database\b/i.test(joined);
}

function sectionKind(label: string): OspfLsa["type"] {
  if (/net/i.test(label) && !/summary/i.test(label)) return "network";
  if (/summary/i.test(label)) return "summary";
  if (/external|nssa/i.test(label)) return "external";
  return "router";
}

function lsaType(label: string): OspfLsa["type"] {
  if (/summary/i.test(label)) return "summary";
  if (/external|nssa/i.test(label)) return "external";
  if (/network/i.test(label)) return "network";
  return "router";
}

function linkKind(label: string): "p2p" | "transit" | "stub" {
  if (/point-to-point/i.test(label)) return "p2p";
  if (/transit/i.test(label)) return "transit";
  return "stub";
}

function graphFromOspf(lsas: OspfLsa[], names: Map<string, string>, warnings: RouteIssue[]): LinkStateGraph {
  const areasOf = new Map<string, Set<string>>();
  const remember = (id: string, area: string) => {
    if (!IPV4.test(id)) return;
    const set = areasOf.get(id) ?? new Set<string>();
    if (area) set.add(area);
    areasOf.set(id, set);
  };
  const links: LinkStateLink[] = [];
  const prefixes: LinkStatePrefix[] = [];
  const transitPrefixes = new Set<string>();
  for (const lsa of lsas) {
    if (lsa.type !== "network") continue;
    const prefix = applyMask(lsa.lsid, lsa.mask || "/32");
    if (prefix) transitPrefixes.add(prefix);
  }
  for (const lsa of lsas) {
    remember(lsa.adv, lsa.area);
    if (lsa.type === "router") remember(lsa.lsid, lsa.area);
    if (lsa.type === "router") {
      for (const item of lsa.links) {
        if (item.kind === "p2p" && item.id) {
          remember(item.id, lsa.area);
          links.push({ from: lsa.adv, to: item.id, cost: item.cost, area: lsa.area });
        } else if (item.kind === "transit" && item.id) {
          links.push({ from: lsa.adv, to: `transit:${item.id}`, cost: item.cost, area: lsa.area });
        } else if (item.kind === "stub" && item.id) {
          const prefix = applyMask(item.id, item.data || lsa.mask || "/32");
          if (prefix && !transitPrefixes.has(prefix)) prefixes.push({ prefix, routerId: lsa.adv, kind: "stub", area: lsa.area, metric: item.cost });
        }
      }
    } else if (lsa.type === "network") {
      for (const router of lsa.attached) {
        remember(router, lsa.area);
        const key = `transit:${lsa.lsid}`;
        if (!links.some((link) => link.from === router && link.to === key && link.area === lsa.area)) {
          links.push({ from: router, to: key, cost: 0, area: lsa.area });
        }
      }
    } else if (lsa.type === "summary") {
      const prefix = applyMask(lsa.lsid, lsa.mask);
      if (prefix) prefixes.push({ prefix, routerId: lsa.adv, kind: "summary", area: lsa.area, metric: lsa.metric });
    } else if (lsa.type === "external") {
      const prefix = applyMask(lsa.lsid, lsa.mask);
      if (prefix) prefixes.push({ prefix, routerId: lsa.adv, kind: "external", area: lsa.area, metric: lsa.metric });
    }
  }
  const undirected: LinkStateLink[] = [];
  for (const link of links) {
    if (link.to.startsWith("transit:")) {
      if (!links.some((item) => item.from === link.to && item.to === link.from && item.area === link.area)) {
        undirected.push({ from: link.to, to: link.from, cost: 0, area: link.area });
      }
      continue;
    }
    if (!links.some((item) => item.from === link.to && item.to === link.from && item.area === link.area)) {
      undirected.push({ from: link.to, to: link.from, cost: link.cost, area: link.area });
    }
  }
  const seenPrefix = new Set<string>();
  const uniquePrefixes = prefixes.filter((prefix) => {
    const key = `${prefix.routerId}|${prefix.kind}|${prefix.prefix}`;
    if (seenPrefix.has(key)) return false;
    seenPrefix.add(key);
    return true;
  });
  return labelGraph("ospf", areasOf, [...links, ...undirected], uniquePrefixes, names, warnings);
}

function readBgpLs(text: string): LinkStateRead {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return readXrLinkState(trimmed);
  }
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "invalid JSON";
    return { ok: false, error: `BGP-LS JSON could not be parsed (${detail}).` };
  }
  if (isNerdgramBgpLs(value)) return finishGraph(graphFromNerdgram(value));
  const gobgp = graphFromGoBgp(value);
  if (gobgp) return finishGraph(gobgp);
  return {
    ok: false,
    error:
      'BGP-LS input was recognized, but it is missing nodes and links. Use the NerdGram shape {"format":"bgp-ls","nodes":[],"links":[],"prefixes":[]} or GoBGP "gobgp global rib -a ls -j" JSON.',
  };
}

function readXrLinkState(text: string): LinkStateRead {
  const names = new Map<string, string>();
  const areasOf = new Map<string, Set<string>>();
  const links: LinkStateLink[] = [];
  const prefixes: LinkStatePrefix[] = [];
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    const node = line.match(/^Node:\s*(\d{1,3}(?:\.\d{1,3}){3})(?:\s+name\s+(\S+))?/i);
    if (node?.[1]) {
      areasOf.set(node[1], new Set());
      if (node[2]) names.set(node[1], node[2]);
      continue;
    }
    const link = line.match(/^Link:\s*(\d{1,3}(?:\.\d{1,3}){3})\s*(?:->|to)\s*(\d{1,3}(?:\.\d{1,3}){3})\s+metric\s+(\d+)/i);
    if (link?.[1] && link[2]) {
      links.push({ from: link[1], to: link[2], cost: Number(link[3] ?? 0), area: "" });
      continue;
    }
    const prefix = line.match(/^Prefix:\s*(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})\s+node\s+(\d{1,3}(?:\.\d{1,3}){3})/i);
    if (prefix?.[1] && prefix[2]) prefixes.push({ prefix: prefix[1], routerId: prefix[2], kind: "stub", area: "", metric: 0 });
  }
  if (areasOf.size === 0 && links.length === 0 && prefixes.length === 0) {
    return {
      ok: false,
      error:
        "Cisco IOS-XR show bgp link-state link-state was recognized, but no Node, Link, or Prefix lines were found. Use NerdGram BGP-LS JSON or GoBGP JSON, or lines such as 'Node: 10.0.0.1 name core-rtr'.",
    };
  }
  return finishGraph(labelGraph("bgp-ls", areasOf, links, prefixes, names, []));
}

type NerdgramBgpLs = {
  format: "bgp-ls";
  nodes?: { id?: string; name?: string; asn?: number }[];
  links?: { from?: string; to?: string; igpMetric?: number; teMetric?: number }[];
  prefixes?: { prefix?: string; node?: string }[];
};

function isNerdgramBgpLs(value: unknown): value is NerdgramBgpLs {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && (value as { format?: string }).format === "bgp-ls";
}

function graphFromNerdgram(value: NerdgramBgpLs): LinkStateGraph | { error: string } {
  const nodes = value.nodes ?? [];
  const rawLinks = value.links ?? [];
  if (nodes.length === 0 && rawLinks.length === 0) {
    return { error: "BGP-LS JSON is missing nodes and links." };
  }
  const names = new Map<string, string>();
  const areasOf = new Map<string, Set<string>>();
  for (const node of nodes) {
    if (!node.id || !IPV4.test(node.id)) return { error: "BGP-LS JSON has a node without an IPv4 id." };
    areasOf.set(node.id, new Set(node.asn != null ? [String(node.asn)] : []));
    if (node.name) names.set(node.id, node.name);
  }
  const links: LinkStateLink[] = [];
  for (const link of rawLinks) {
    if (!link.from || !link.to || !IPV4.test(link.from) || !IPV4.test(link.to)) {
      return { error: "BGP-LS JSON has a link without IPv4 from and to router ids." };
    }
    if (link.igpMetric == null && link.teMetric == null) return { error: `BGP-LS link ${link.from} to ${link.to} is missing igpMetric.` };
    links.push({ from: link.from, to: link.to, cost: link.igpMetric ?? link.teMetric ?? 0, area: "" });
    if (!areasOf.has(link.from)) areasOf.set(link.from, new Set());
    if (!areasOf.has(link.to)) areasOf.set(link.to, new Set());
  }
  const prefixes: LinkStatePrefix[] = [];
  for (const prefix of value.prefixes ?? []) {
    if (!prefix.prefix || !prefix.node) return { error: "BGP-LS JSON has a prefix without prefix and node." };
    prefixes.push({ prefix: prefix.prefix, routerId: prefix.node, kind: "stub", area: "", metric: 0 });
  }
  return labelGraph("bgp-ls", areasOf, links, prefixes, names, []);
}

function graphFromGoBgp(value: unknown): LinkStateGraph | { error: string } | null {
  const records = gobgpRecords(value);
  if (!records) return null;
  const names = new Map<string, string>();
  const areasOf = new Map<string, Set<string>>();
  const links: LinkStateLink[] = [];
  const prefixes: LinkStatePrefix[] = [];
  let recognized = false;
  for (const record of records) {
    const nlri = isRecord(record.nlri) ? record.nlri : record;
    if (!isRecord(nlri)) continue;
    const type = String(nlri.type ?? nlri["nlri-type"] ?? "").toLowerCase();
    const local = routerIdOf(nlri["local-node-descriptors"] ?? nlri.localNode);
    const remote = routerIdOf(nlri["remote-node-descriptors"] ?? nlri.remoteNode);
    const attrs = record.attrs ?? record.attributes;
    if (type === "node" || type === "1") {
      recognized = true;
      if (!local) return { error: "A GoBGP BGP-LS node NLRI is missing igp-router-id." };
      areasOf.set(local, new Set());
      const name = attrName(attrs);
      if (name) names.set(local, name);
    } else if (type === "link" || type === "2") {
      recognized = true;
      if (!local || !remote) return { error: "A GoBGP BGP-LS link NLRI is missing a local or remote igp-router-id." };
      const metric = attrMetric(attrs);
      if (metric == null) return { error: `GoBGP BGP-LS link ${local} to ${remote} is missing igp-metric.` };
      links.push({ from: local, to: remote, cost: metric, area: "" });
      if (!areasOf.has(local)) areasOf.set(local, new Set());
      if (!areasOf.has(remote)) areasOf.set(remote, new Set());
    } else if (type === "prefix" || type === "3" || type === "prefix-v4") {
      recognized = true;
      const prefix = typeof nlri.prefix === "string" ? nlri.prefix : "";
      if (!local || !prefix) return { error: "A GoBGP BGP-LS prefix NLRI is missing igp-router-id or prefix." };
      prefixes.push({ prefix, routerId: local, kind: "stub", area: "", metric: 0 });
    }
  }
  if (!recognized) return null;
  if (areasOf.size === 0 && links.length === 0) return { error: "GoBGP BGP-LS JSON did not include any node or link NLRI." };
  return labelGraph("bgp-ls", areasOf, links, prefixes, names, []);
}

function gobgpRecords(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value)) return value.filter(isRecord);
  if (!isRecord(value)) return null;
  if (Array.isArray(value.nlris)) return value.nlris.filter(isRecord);
  if (Array.isArray(value.destinations)) return value.destinations.filter(isRecord);
  return null;
}

function routerIdOf(value: unknown): string {
  if (!isRecord(value)) return "";
  const id = value["igp-router-id"] ?? value.igpRouterId ?? value.routerId;
  return typeof id === "string" && IPV4.test(id) ? id : "";
}

function attrName(attrs: unknown): string {
  if (!Array.isArray(attrs)) return "";
  for (const attr of attrs) {
    if (!isRecord(attr)) continue;
    const name = attr["node-name"] ?? attr.nodeName ?? attr.name;
    if (typeof name === "string" && name.trim()) return name.trim();
  }
  return "";
}

function attrMetric(attrs: unknown): number | null {
  if (!Array.isArray(attrs)) return null;
  for (const attr of attrs) {
    if (!isRecord(attr)) continue;
    const metric = attr["igp-metric"] ?? attr.igpMetric ?? attr.metric;
    if (typeof metric === "number" && Number.isFinite(metric)) return metric;
    if (typeof metric === "string" && /^\d+$/.test(metric)) return Number(metric);
  }
  return null;
}

function labelGraph(
  reader: "ospf" | "bgp-ls",
  areasOf: Map<string, Set<string>>,
  links: LinkStateLink[],
  prefixes: LinkStatePrefix[],
  names: Map<string, string>,
  warnings: RouteIssue[],
): LinkStateGraph {
  const used = new Set<string>();
  const idOf = new Map<string, string>();
  const routers: LinkStateRouter[] = [];
  const segments: { id: string; label: string }[] = [];
  const ensure = (routerId: string): string => {
    const existing = idOf.get(routerId);
    if (existing) return existing;
    const label = names.get(routerId) || routerId;
    const id = fresh(label, used);
    idOf.set(routerId, id);
    routers.push({ id, routerId, label, areas: [...(areasOf.get(routerId) ?? [])] });
    return id;
  };
  const ensureTransit = (key: string): string => {
    const existing = idOf.get(key);
    if (existing) return existing;
    const label = key.slice("transit:".length);
    const id = fresh(label, used);
    idOf.set(key, id);
    segments.push({ id, label });
    return id;
  };
  for (const routerId of areasOf.keys()) ensure(routerId);
  const drawnLinks: LinkStateLink[] = links.map((link) => ({
    ...link,
    from: link.from.startsWith("transit:") ? ensureTransit(link.from) : ensure(link.from),
    to: link.to.startsWith("transit:") ? ensureTransit(link.to) : ensure(link.to),
  }));
  for (const prefix of prefixes) {
    prefix.routerId = ensure(prefix.routerId);
  }
  return { reader, routers, segments, links: drawnLinks, prefixes, warnings };
}

function finishGraph(graph: LinkStateGraph | { error: string }): LinkStateRead {
  if ("error" in graph) return { ok: false, error: graph.error };
  const diagram = diagramFromGraph(graph);
  if (diagram.errors.length > 0) return { ok: false, error: diagram.errors[0]?.message ?? "The link-state diagram is too large." };
  return { ok: true, graph, diagram };
}

function diagramFromGraph(graph: LinkStateGraph): RouteDiagram {
  const nodes: RouteNode[] = [
    ...graph.routers.map((router) => ({ id: router.id, label: router.label, className: "" })),
    ...graph.segments.map((segment) => ({ id: segment.id, label: segment.label, className: "segment" })),
  ];
  const edges: RouteEdge[] = [];
  const seen = new Set<string>();
  for (const link of graph.links) {
    const pair = [link.from, link.to].sort().join("|");
    const back = graph.links.find((item) => item.from === link.to && item.to === link.from && item.area === link.area);
    const key = `${pair}|${link.area}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const other = back && back.cost > 0 && link.cost > 0 && back.cost !== link.cost ? `${link.cost}/${back.cost}` : String(link.cost || back?.cost || 0);
    const cost = other;
    const area = link.area ? ` area ${link.area}` : "";
    edges.push({ source: link.from, target: link.to, label: `cost ${cost}${area}`.trim() });
  }
  const copies = new Map<string, number>();
  for (const prefix of graph.prefixes) copies.set(prefix.prefix, (copies.get(prefix.prefix) ?? 0) + 1);
  const shared = new Map<string, LinkStatePrefix[]>();
  const grouped = new Map<string, LinkStatePrefix[]>();
  for (const prefix of graph.prefixes) {
    if ((copies.get(prefix.prefix) ?? 0) > 1) {
      const list = shared.get(prefix.prefix) ?? [];
      list.push(prefix);
      shared.set(prefix.prefix, list);
      continue;
    }
    const key = `${prefix.routerId}|${prefix.kind}|${prefix.area}`;
    const list = grouped.get(key) ?? [];
    list.push(prefix);
    grouped.set(key, list);
  }
  for (const [cidr, list] of shared) {
    const id = fresh(cidr, new Set(nodes.map((node) => node.id.toLowerCase())));
    nodes.push({ id, label: cidr, className: "stub" });
    const byRouter = new Map<string, LinkStatePrefix>();
    for (const prefix of list) {
      prefix.nodeId = id;
      const previous = byRouter.get(prefix.routerId);
      if (!previous || previous.kind === "stub") byRouter.set(prefix.routerId, prefix);
    }
    for (const prefix of byRouter.values()) {
      edges.push({ source: prefix.routerId, target: id, label: prefixLabel(prefix, 1) });
    }
  }
  for (const list of grouped.values()) {
    const first = list[0];
    if (!first) continue;
    if (list.length > 3) {
      const id = fresh(`${first.kind}-${list.length}`, new Set(nodes.map((node) => node.id.toLowerCase())));
      nodes.push({ id, label: `${list.length} ${prefixNoun(first.kind)}`, className: "stub" });
      edges.push({ source: first.routerId, target: id, label: prefixLabel(first, list.length) });
      continue;
    }
    for (const prefix of list) {
      const id = fresh(prefix.prefix, new Set(nodes.map((node) => node.id.toLowerCase())));
      prefix.nodeId = id;
      nodes.push({ id, label: prefix.prefix, className: "stub" });
      edges.push({ source: prefix.routerId, target: id, label: prefixLabel(prefix, 1) });
    }
  }
  if (nodes.length > MAX_NODES || edges.length > MAX_EDGES) {
    return {
      errors: [{ message: `A diagram can have at most ${MAX_NODES} nodes and ${MAX_EDGES} edges.` }],
      warnings: [],
      nodes: [],
      edges: [],
      unknownNextHops: 0,
    };
  }
  return { errors: [], warnings: graph.warnings, nodes, edges, unknownNextHops: 0 };
}

function prefixNoun(kind: PrefixKind): string {
  if (kind === "summary") return "inter-area prefixes";
  if (kind === "external") return "external prefixes";
  return "stub networks";
}

function prefixLabel(prefix: LinkStatePrefix, count: number): string {
  if (count > 3) return prefixNoun(prefix.kind);
  if (prefix.kind === "summary") return `inter-area cost ${prefix.metric}${prefix.area ? ` area ${prefix.area}` : ""}`;
  if (prefix.kind === "external") return `external cost ${prefix.metric}`;
  return prefix.area ? `area ${prefix.area}` : "stub";
}

function applyMask(address: string, mask: string): string | null {
  const ip = ipToInt(address);
  if (ip == null) return null;
  let length: number | null = null;
  if (mask.startsWith("/")) length = Number(mask.slice(1));
  else if (/^\d{1,2}$/.test(mask)) length = Number(mask);
  else length = maskLength(mask);
  if (length == null || length < 0 || length > 32) return null;
  const bits = length === 0 ? 0 : (0xffffffff << (32 - length)) >>> 0;
  return `${intToIp((ip & bits) >>> 0)}/${length}`;
}

function maskLength(mask: string): number | null {
  const value = ipToInt(mask);
  if (value == null) return null;
  let length = 0;
  let bits = value;
  while (bits & 0x80000000) {
    length += 1;
    bits = (bits << 1) >>> 0;
  }
  return length;
}

function fresh(label: string, used: Set<string>): string {
  let id = label
    .normalize("NFKC")
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  if (!id || !/^[A-Za-z_]/.test(id)) id = `n_${id || "node"}`.slice(0, 64);
  let next = id;
  let n = 2;
  while (used.has(next.toLowerCase())) {
    next = `${id.slice(0, 56)}_${n}`;
    n += 1;
  }
  used.add(next.toLowerCase());
  return next;
}

function ipToInt(ip: string): number | null {
  if (!IPV4.test(ip)) return null;
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => part > 255)) return null;
  return (((parts[0] ?? 0) * 256 + (parts[1] ?? 0)) * 256 + (parts[2] ?? 0)) * 256 + (parts[3] ?? 0);
}

function intToIp(value: number): string {
  return `${(value >>> 24) & 255}.${(value >>> 16) & 255}.${(value >>> 8) & 255}.${value & 255}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
