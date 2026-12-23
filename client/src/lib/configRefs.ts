/**
 * Policy reference graph for the Config explorer.
 * Names and relationships only. Config text, including secrets, is not copied in.
 */

import { expandVlanIds, parseVlanList } from "../../../server/src/configText.ts";
import { finishWork, WORK_STEP, type Work } from "./longWork";
import type { ConfigFormat, ConfigNode } from "./configTree";

export type RefKind =
  | "site"
  | "acl"
  | "route-map"
  | "prefix-list"
  | "community-list"
  | "as-path"
  | "policy-map"
  | "class-map"
  | "peer-group"
  | "crypto-map"
  | "nat-pool"
  | "policy-statement"
  | "firewall-filter"
  | "route-target"
  | "vrf"
  | "vlan"
  | "extcommunity-list";

export type RefDirection = "uses" | "usedBy";

export type RefObject = {
  key: string;
  kind: RefKind;
  name: string;
  defined: boolean;
  builtin: boolean;
  uses: string[];
};

export type RefReport = {
  objects: RefObject[];
  sites: RefObject[];
  missing: RefObject[];
  orphans: RefObject[];
};

const KIND_LABEL: Record<Exclude<RefKind, "site">, string> = {
  acl: "ACL",
  "route-map": "route-map",
  "prefix-list": "prefix-list",
  "community-list": "community-list",
  "as-path": "as-path",
  "policy-map": "policy-map",
  "class-map": "class-map",
  "peer-group": "peer-group",
  "crypto-map": "crypto map",
  "nat-pool": "NAT pool",
  "policy-statement": "policy-statement",
  "firewall-filter": "firewall filter",
  "route-target": "route-target",
  vrf: "VRF",
  vlan: "VLAN",
  "extcommunity-list": "extcommunity-list",
};

export function buildConfigRefs(text: string, format: ConfigFormat): RefReport {
  return finishWork(buildConfigRefsWork(text, format));
}

/** `buildConfigRefs` in parts, for a large file. */
export function* buildConfigRefsWork(text: string, format: ConfigFormat): Work<RefReport> {
  const graph = new Graph();
  if (format === "junos") yield* walkJunosBraces(text, graph);
  else if (format === "junos-set") yield* walkJunosSet(text, graph);
  else yield* walkCisco(text, graph);
  yield* graph.finish();
  const incoming = incomingCounts(graph);
  const objects = [...graph.objects.values()];
  const missing = objects.filter((obj) => !obj.defined && !obj.builtin);
  const orphans = objects.filter((obj) => obj.defined && !obj.builtin && (incoming.get(obj.key) ?? 0) === 0);
  return { objects, sites: graph.sites.filter((site) => site.uses.length > 0), missing, orphans };
}

export function refsToTree(report: RefReport, direction: RefDirection): ConfigNode {
  return finishWork(refsToTreeWork(report, direction));
}

/** `refsToTree` in parts, for a large file. */
export function* refsToTreeWork(report: RefReport, direction: RefDirection): Work<ConfigNode> {
  const all = new Map<string, RefObject>();
  for (const obj of report.objects) all.set(obj.key, obj);
  for (const site of report.sites) all.set(site.key, site);
  const reverse = new Map<string, string[]>();
  for (const obj of all.values()) {
    for (const use of obj.uses) {
      const list = reverse.get(use) ?? [];
      if (list[list.length - 1] !== obj.key) list.push(obj.key);
      reverse.set(use, list);
    }
  }
  const incoming = new Map<string, number>();
  for (const [key, list] of reverse) incoming.set(key, list.length);

  const walk = (obj: RefObject, seen: Set<string>): ConfigNode => {
    const node = refNode(displayName(obj, incoming.get(obj.key) ?? 0));
    const next = direction === "uses" ? obj.uses : (reverse.get(obj.key) ?? []);
    for (const key of next) {
      if (seen.has(key)) continue;
      const child = all.get(key);
      if (!child) continue;
      node.children.push(walk(child, new Set([...seen, obj.key])));
    }
    fillLines(node);
    return node;
  };

  const root = refNode(direction === "uses" ? "Uses" : "Used by");
  if (direction === "uses") {
    const nested = new Set<string>();
    for (const site of report.sites) {
      for (const use of site.uses) if (use.startsWith("site:")) nested.add(use);
    }
    for (const [index, site] of report.sites.entries()) {
      yield index / report.sites.length;
      if (nested.has(site.key)) continue;
      root.children.push(walk(site, new Set([site.key])));
    }
    if (report.orphans.length > 0) {
      const group = refNode("Orphaned");
      for (const obj of report.orphans) group.children.push(refNode(`${displayName(obj, 0)}`));
      fillLines(group);
      root.children.push(group);
    }
  } else {
    const roots = report.objects.filter((obj) => !obj.builtin || (incoming.get(obj.key) ?? 0) > 0);
    for (const [index, obj] of roots.entries()) {
      yield index / roots.length;
      root.children.push(walk(obj, new Set([obj.key])));
    }
  }
  fillLines(root);
  return root;
}

type VlanCover = { site: RefObject; all: boolean; intervals: Array<[number, number]>; except: Set<string> };

class Graph {
  objects = new Map<string, RefObject>();
  sites: RefObject[] = [];
  vlanCovers: VlanCover[] = [];
  /** The same sites, covers, and links by key. A large file has too many to search a list for each line. */
  private siteByKey = new Map<string, RefObject>();
  private coverBySite = new Map<RefObject, VlanCover>();
  private links = new Map<RefObject, Set<string>>();

  ensure(kind: Exclude<RefKind, "site">, name: string, defined: boolean): RefObject {
    const key = `${kind}:${name}`;
    let obj = this.objects.get(key);
    if (!obj) {
      obj = { key, kind, name, defined, builtin: false, uses: [] };
      this.objects.set(key, obj);
    } else if (defined) obj.defined = true;
    return obj;
  }

  define(kind: Exclude<RefKind, "site">, name: string): RefObject {
    return this.ensure(kind, name, true);
  }

  use(kind: Exclude<RefKind, "site">, name: string): RefObject {
    if (kind === "class-map" && name.toLowerCase() === "class-default") return this.builtin("class-map", "class-default");
    return this.ensure(kind, name, false);
  }

  builtin(kind: Exclude<RefKind, "site">, name: string): RefObject {
    const obj = this.ensure(kind, name, true);
    obj.builtin = true;
    return obj;
  }

  site(id: string, name: string): RefObject {
    const key = `site:${id}`;
    let found = this.siteByKey.get(key);
    if (!found) {
      found = { key, kind: "site", name, defined: true, builtin: false, uses: [] };
      this.sites.push(found);
      this.siteByKey.set(key, found);
    }
    return found;
  }

  link(from: RefObject, to: RefObject) {
    if (from.key === to.key) return;
    let links = this.links.get(from);
    if (!links) this.links.set(from, (links = new Set(from.uses)));
    if (links.has(to.key)) return;
    links.add(to.key);
    from.uses.push(to.key);
  }

  *finish(): Work<void> {
    for (const site of [...this.sites]) {
      if (!site.key.startsWith("site:neighbor:")) continue;
      const name = site.key.slice("site:neighbor:".length);
      const group = this.objects.get(`peer-group:${name}`);
      if (!group?.defined) continue;
      for (const use of site.uses) {
        const target = this.objects.get(use) ?? this.siteByKey.get(use);
        if (target) this.link(group, target);
      }
      for (const owner of [...this.objects.values(), ...this.sites]) {
        if (owner === site || !owner.uses.includes(site.key)) continue;
        owner.uses = owner.uses.filter((key) => key !== site.key);
        this.links.delete(owner);
        this.link(owner, group);
      }
      this.sites = this.sites.filter((item) => item !== site);
      this.siteByKey.delete(site.key);
    }
    const vlans = [...this.objects.values()].filter((obj) => obj.kind === "vlan" && obj.defined);
    for (const [index, cover] of this.vlanCovers.entries()) {
      yield index / this.vlanCovers.length;
      for (const obj of vlans) {
        if (cover.except.has(obj.name)) continue;
        const id = Number(obj.name);
        if (!Number.isInteger(id)) continue;
        const hit = cover.all || cover.intervals.some(([start, end]) => id >= start && id <= end);
        if (hit) this.link(cover.site, obj);
      }
    }
  }

  coverVlans(site: RefObject): VlanCover {
    const found = this.coverBySite.get(site);
    if (found) return found;
    const cover: VlanCover = { site, all: false, intervals: [], except: new Set() };
    this.vlanCovers.push(cover);
    this.coverBySite.set(site, cover);
    return cover;
  }
}

type Frame = { indent: number; type: string; site: RefObject | null; object: RefObject | null };

function attachNeighbor(graph: Graph, parent: RefObject | null, name: string): RefObject {
  const neighbor = graph.site(`neighbor:${name}`, `neighbor ${name}`);
  if (parent && parent.key !== neighbor.key) graph.link(parent, neighbor);
  return neighbor;
}

function takeNeighborStatement(graph: Graph, parent: RefObject, line: string): boolean {
  const originate = /^default-originate\s+route-map\s+(\S+)/i.exec(line);
  if (originate?.[1] && parent.key.startsWith("site:neighbor:")) {
    graph.link(parent, graph.use("route-map", originate[1]));
    return true;
  }
  const namedOriginate = /^neighbor\s+(\S+)\s+default-originate\s+route-map\s+(\S+)/i.exec(line);
  if (namedOriginate?.[1] && namedOriginate[2]) {
    graph.link(attachNeighbor(graph, parent, namedOriginate[1]), graph.use("route-map", namedOriginate[2]));
    return true;
  }
  const named = /^neighbor\s+(\S+)\s+(peer(?:-|\s+)group|route-map|prefix-list|filter-list)\s+(\S+)/i.exec(line);
  if (named?.[1] && named[2] && named[3]) {
    const neighbor = attachNeighbor(graph, parent, named[1]);
    const verb = named[2].toLowerCase().replace(/\s+/g, "-");
    if (verb === "peer-group") graph.link(neighbor, graph.use("peer-group", named[3]));
    else if (verb === "route-map") graph.link(neighbor, graph.use("route-map", named[3]));
    else if (verb === "prefix-list") graph.link(neighbor, graph.use("prefix-list", named[3]));
    else graph.link(neighbor, graph.use("as-path", named[3]));
    return true;
  }
  const direct = /^(route-map|prefix-list|filter-list)\s+(\S+)\s+(?:in|out)\b/i.exec(line);
  if (!direct?.[1] || !direct[2] || !parent.key.startsWith("site:neighbor:")) return false;
  const verb = direct[1].toLowerCase();
  if (verb === "route-map") graph.link(parent, graph.use("route-map", direct[2]));
  else if (verb === "prefix-list") graph.link(parent, graph.use("prefix-list", direct[2]));
  else graph.link(parent, graph.use("as-path", direct[2]));
  return true;
}

function takeNat(graph: Graph, line: string): boolean {
  const ios = /^ip nat (?:inside|outside) source (list|route-map)\s+(\S+)(?:\s+(pool|interface)\s+(\S+))?/i.exec(line);
  if (ios?.[1] && ios[2]) {
    const kind = ios[1].toLowerCase();
    const site = graph.site(`nat:${kind} ${ios[2]}`, `NAT ${kind} ${ios[2]}`);
    graph.link(site, kind === "list" ? graph.use("acl", ios[2]) : graph.use("route-map", ios[2]));
    if (ios[3]?.toLowerCase() === "pool" && ios[4]) graph.link(site, graph.use("nat-pool", ios[4]));
    return true;
  }
  const eos = /^ip nat (?:source|destination) dynamic access-list\s+(\S+)(?:\s+pool\s+(\S+))?/i.exec(line);
  if (!eos?.[1]) return false;
  const site = graph.site(`nat:access-list ${eos[1]}`, `NAT access-list ${eos[1]}`);
  graph.link(site, graph.use("acl", eos[1]));
  if (eos[2]) graph.link(site, graph.use("nat-pool", eos[2]));
  return true;
}

function linkAccessGroup(graph: Graph, site: RefObject, line: string): boolean {
  const filter = /^ipv6 traffic-filter\s+(\S+)\s+(?:in|out)\b/i.exec(line);
  if (filter?.[1]) {
    graph.link(site, graph.use("acl", filter[1]));
    return true;
  }
  const access = /^(?:ip access-group|ipv6 access-group|mac access-group)\s+(\S+)(?:\s+vrf\s+(\S+))?(?:\s+(?:in|out)\b)?/i.exec(line);
  if (!access?.[1]) return false;
  graph.link(site, graph.use("acl", access[1]));
  if (access[2]) graph.link(site, graph.use("vrf", access[2]));
  return true;
}

function takeSnmpAcl(graph: Graph, line: string): boolean {
  const ios = /^snmp-server\s+community\s+\S+\s+(?:RO|RW)\s+(\S+)/i.exec(line);
  if (ios?.[1] && !/^(?:view|access|ipv6)$/i.test(ios[1])) {
    graph.link(graph.site("snmp:community", "SNMP community"), graph.use("acl", ios[1]));
    return true;
  }
  const nx = /^snmp-server\s+community\s+\S+\s+use-(?:acl|ipv4acl|ipv6acl)\s+(\S+)/i.exec(line);
  if (nx?.[1]) {
    graph.link(graph.site("snmp:community", "SNMP community"), graph.use("acl", nx[1]));
    return true;
  }
  return false;
}

function linkPolicies(graph: Graph, site: RefObject | null, imported: string[], exported: string[]) {
  if (!site) return;
  for (const name of [...imported, ...exported]) graph.link(site, graph.use("policy-statement", name));
}

function protocolLabel(name: string): string {
  if (name === "ospf") return "OSPF";
  if (name === "ospf3") return "OSPFv3";
  return "IS-IS";
}

function* walkCisco(text: string, graph: Graph): Work<void> {
  const stack: Frame[] = [];
  const source = withoutBanners(text);
  for (const [index, raw] of source.entries()) {
    if (index % WORK_STEP === 0) yield index / source.length;
    if (!raw.trim() || raw.trim() === "!" || raw.trim() === "end") continue;
    if (/^[0-9A-Fa-f]{32,}$/.test(raw.trim())) continue;
    const indent = raw.match(/^\s*/)?.[0].replace(/\t/g, "    ").length ?? 0;
    const line = raw.trim();
    while (stack.length > 0 && (stack[stack.length - 1]?.indent ?? 0) >= indent) stack.pop();
    const parent = stack[stack.length - 1] ?? null;
    if (parent && takeChild(graph, stack, parent, line, indent)) continue;
    takeStanza(graph, stack, line, indent);
  }
}

function linkInterfaceVlans(graph: Graph, site: RefObject, line: string): boolean {
  const access = /^switchport access vlan\s+(\d+)/i.exec(line);
  if (access?.[1]) {
    graph.link(site, graph.use("vlan", access[1]));
    return true;
  }
  const native = /^switchport trunk native vlan\s+(\d+)/i.exec(line);
  if (native?.[1]) {
    graph.link(site, graph.use("vlan", native[1]));
    return true;
  }
  const vxlan = /^vxlan vlan\s+(\d+)\b/i.exec(line);
  if (vxlan?.[1]) {
    graph.link(site, graph.use("vlan", vxlan[1]));
    return true;
  }
  const trunk = /^switchport trunk allowed vlan\s+(.+)/i.exec(line);
  if (!trunk?.[1]) return false;
  const spec = parseVlanList(trunk[1]);
  if (spec.mode === "none") return true;
  if (spec.mode === "remove") {
    const cover = graph.coverVlans(site);
    for (const id of expandVlanIds(spec.explicit, spec.intervals)) cover.except.add(id);
    return true;
  }
  if (spec.mode === "except") {
    const cover = graph.coverVlans(site);
    cover.all = true;
    for (const id of expandVlanIds(spec.explicit, spec.intervals)) cover.except.add(id);
    return true;
  }
  for (const id of spec.explicit) graph.link(site, graph.use("vlan", id));
  if (spec.mode === "all" || spec.intervals.length > 0) {
    const cover = graph.coverVlans(site);
    if (spec.mode === "all") cover.all = true;
    cover.intervals.push(...spec.intervals);
  }
  return true;
}

function takeChild(graph: Graph, stack: Frame[], parent: Frame, line: string, indent: number): boolean {
  if (parent.type === "interface" && parent.site) {
    if (linkAccessGroup(graph, parent.site, line)) return true;
    const policy = /^service-policy(?:\s+type\s+(?:qos|queuing|network-qos|pbr))?\s+(?:input|output)\s+(\S+)/i.exec(line);
    if (policy?.[1]) {
      graph.link(parent.site, graph.use("policy-map", policy[1]));
      return true;
    }
    const pbr = /^ip policy route-map\s+(\S+)/i.exec(line);
    if (pbr?.[1]) {
      graph.link(parent.site, graph.use("route-map", pbr[1]));
      return true;
    }
    const crypto = /^crypto map\s+(\S+)\s*$/i.exec(line);
    if (crypto?.[1]) {
      graph.link(parent.site, graph.use("crypto-map", crypto[1]));
      return true;
    }
    const vrf = /^(?:ip\s+)?vrf(?:\s+(?:member|forwarding))?\s+(\S+)/i.exec(line);
    if (vrf?.[1] && !/^(?:instance|definition|context|member|forwarding)$/i.test(vrf[1])) {
      graph.link(parent.site, graph.use("vrf", vrf[1]));
      return true;
    }
    if (linkInterfaceVlans(graph, parent.site, line)) return true;
    return false;
  }
  if ((parent.type === "control-plane" || parent.type === "management") && parent.site) {
    if (linkAccessGroup(graph, parent.site, line)) return true;
    return false;
  }
  if (parent.type === "line" && parent.site) {
    const access = /^access-class\s+(\S+)\s+(?:in|out)\b/i.exec(line);
    if (access?.[1]) {
      graph.link(parent.site, graph.use("acl", access[1]));
      return true;
    }
    return false;
  }
  if ((parent.type === "router" || parent.type === "af" || parent.type === "vrf") && parent.site) {
    if (/^address-family\s+\S/i.test(line)) {
      stack.push({ indent, type: "af", site: parent.site, object: null });
      return true;
    }
    const vrfBlock = /^vrf\s+(\S+)/i.exec(line);
    if (parent.type === "router" && vrfBlock?.[1]) {
      graph.link(parent.site, graph.define("vrf", vrfBlock[1]));
      stack.push({ indent, type: "vrf", site: parent.site, object: null });
      return true;
    }
    const definedGroup = /^neighbor\s+(\S+)\s+peer(?:-|\s+)group\s*$/i.exec(line);
    if (definedGroup?.[1]) {
      graph.define("peer-group", definedGroup[1]);
      return true;
    }
    const bareNeighbor = /^neighbor\s+(\S+)\s*$/i.exec(line);
    if (bareNeighbor?.[1]) {
      stack.push({ indent, type: "neighbor", site: attachNeighbor(graph, parent.site, bareNeighbor[1]), object: null });
      return true;
    }
    if (takeNeighborStatement(graph, parent.site, line)) return true;
    const network = /^network\s+\S+\s+route-map\s+(\S+)/i.exec(line);
    if (network?.[1]) {
      graph.link(parent.site, graph.use("route-map", network[1]));
      return true;
    }
    const aggregate = [...line.matchAll(/\b(?:attribute-map|advertise-map|suppress-map)\s+(\S+)/gi)];
    if (/^aggregate-address\b/i.test(line) && aggregate.length > 0) {
      for (const item of aggregate) {
        if (item[1]) graph.link(parent.site, graph.use("route-map", item[1]));
      }
      return true;
    }
    const redist = /^redistribute\s+.+\broute-map\s+(\S+)/i.exec(line);
    if (redist?.[1]) {
      graph.link(parent.site, graph.use("route-map", redist[1]));
      return true;
    }
    const dist = /^distribute-list\s+(?:prefix(?:-list)?\s+)?(\S+)\s+(?:in|out)\b/i.exec(line);
    if (dist?.[1]) {
      const kind = /prefix/i.test(line) ? "prefix-list" : "acl";
      graph.link(parent.site, graph.use(kind, dist[1]));
      return true;
    }
    const target = /^route-target\s+(?:import|export|both)\s+(\S+)/i.exec(line);
    if (parent.type === "vrf" && target?.[1]) {
      graph.link(parent.site, graph.builtin("route-target", target[1]));
      return true;
    }
    return false;
  }
  if (parent.type === "neighbor" && parent.site) {
    if (/^address-family\s+\S/i.test(line)) {
      stack.push({ indent, type: "af", site: parent.site, object: null });
      return true;
    }
    return takeNeighborStatement(graph, parent.site, line);
  }
  if (parent.type === "route-map" && parent.object) {
    const otherPrefix = /^match ip(?:v6)? (?:next-hop|route-source) prefix-list\s+(.+)/i.exec(line);
    if (otherPrefix?.[1]) {
      for (const name of otherPrefix[1].split(/\s+/)) {
        if (name) graph.link(parent.object, graph.use("prefix-list", name));
      }
      return true;
    }
    const prefixes = /^match ip(?:v6)? address prefix-list\s+(.+)/i.exec(line);
    if (prefixes?.[1]) {
      for (const name of prefixes[1].split(/\s+/)) {
        if (name) graph.link(parent.object, graph.use("prefix-list", name));
      }
      return true;
    }
    const acls = /^match ip(?:v6)? address\s+(.+)/i.exec(line);
    if (acls?.[1]) {
      for (const name of acls[1].split(/\s+/)) {
        if (name) graph.link(parent.object, graph.use("acl", name));
      }
      return true;
    }
    const community = /^match community\s+(\S+)/i.exec(line);
    if (community?.[1]) {
      graph.link(parent.object, graph.use("community-list", community[1]));
      return true;
    }
    const asPath = /^match as-path\s+(\S+)/i.exec(line);
    if (asPath?.[1]) {
      graph.link(parent.object, graph.use("as-path", asPath[1]));
      return true;
    }
    const extcommunity = /^match extcommunity\s+(\S+)/i.exec(line);
    if (extcommunity?.[1]) {
      graph.link(parent.object, graph.use("extcommunity-list", extcommunity[1]));
      return true;
    }
    return false;
  }
  if (parent.type === "policy-map" && parent.object) {
    const klass = /^class(?!-map)(?:\s+type\s+\S+)?\s+(\S+)/i.exec(line);
    if (klass?.[1]) {
      const target = graph.use("class-map", klass[1]);
      graph.link(parent.object, target);
      stack.push({ indent, type: "class", site: null, object: target });
      return true;
    }
    return false;
  }
  if ((parent.type === "class-map" || parent.type === "class") && parent.object) {
    const ipGroup = /^match ip access-group\s+(\S+)/i.exec(line);
    if (ipGroup?.[1]) {
      graph.link(parent.object, graph.use("acl", ipGroup[1]));
      return true;
    }
    const named = /^match access-group name\s+(\S+)/i.exec(line);
    if (named?.[1]) {
      graph.link(parent.object, graph.use("acl", named[1]));
      return true;
    }
    const numbered = /^match access-group\s+(\d+)/i.exec(line);
    if (numbered?.[1]) {
      graph.link(parent.object, graph.use("acl", numbered[1]));
      return true;
    }
    return false;
  }
  if (parent.type === "crypto-map" && parent.object) {
    const match = /^match address\s+(\S+)/i.exec(line);
    if (match?.[1]) {
      graph.link(parent.object, graph.use("acl", match[1]));
      return true;
    }
    return false;
  }
  return false;
}

function takeStanza(graph: Graph, stack: Frame[], line: string, indent: number) {
  const iface = /^interface\s+(\S+)/i.exec(line);
  if (iface?.[1]) {
    const site = graph.site(`interface:${iface[1]}`, `interface ${iface[1]}`);
    const svi = /^vlan(\d+)$/i.exec(iface[1]);
    if (svi?.[1]) graph.link(site, graph.use("vlan", svi[1]));
    stack.push({ indent, type: "interface", site, object: null });
    return;
  }
  if (/^control-plane\b/i.test(line)) {
    stack.push({ indent, type: "control-plane", site: graph.site("control-plane", "control-plane"), object: null });
    return;
  }
  if (/^management ssh\b/i.test(line)) {
    stack.push({ indent, type: "management", site: graph.site("management:ssh", "management ssh"), object: null });
    return;
  }
  if (/^management api http-commands\b/i.test(line)) {
    stack.push({ indent, type: "management", site: graph.site("management:api", "management api http-commands"), object: null });
    return;
  }
  const vrfInstance = /^vrf instance\s+(\S+)/i.exec(line);
  if (vrfInstance?.[1]) {
    graph.define("vrf", vrfInstance[1]);
    return;
  }
  const vlan = /^vlan\s+(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)\s*$/i.exec(line);
  if (vlan?.[1]) {
    const spec = parseVlanList(vlan[1]);
    for (const id of expandVlanIds(spec.explicit, spec.intervals)) graph.define("vlan", id);
    return;
  }
  const macAcl = /^mac access-list\s+(\S+)/i.exec(line);
  if (macAcl?.[1]) {
    stack.push({ indent, type: "acl", site: null, object: graph.define("acl", macAcl[1]) });
    return;
  }
  const vty = /^line\s+(.+)/i.exec(line);
  if (vty?.[1]) {
    stack.push({ indent, type: "line", site: graph.site(`line:${vty[1]}`, `line ${vty[1]}`), object: null });
    return;
  }
  const router = /^router\s+(bgp|ospf|eigrp|isis)\s+(\S+)/i.exec(line);
  if (router?.[1] && router[2]) {
    const protocol = router[1].toLowerCase();
    stack.push({
      indent,
      type: "router",
      site: graph.site(`router:${protocol} ${router[2]}`, `router ${protocol} ${router[2]}`),
      object: null,
    });
    return;
  }
  const acl = /^(?:ipv6\s+access-list|ip\s+access-list(?:\s+(?:standard|extended))?)\s+(\S+)/i.exec(line);
  if (acl?.[1]) {
    stack.push({ indent, type: "acl", site: null, object: graph.define("acl", acl[1]) });
    return;
  }
  const numbered = /^access-list\s+(\d+)\b/i.exec(line);
  if (numbered?.[1]) {
    graph.define("acl", numbered[1]);
    return;
  }
  const routeMap = /^route-map\s+(\S+)/i.exec(line);
  if (routeMap?.[1]) {
    stack.push({ indent, type: "route-map", site: null, object: graph.define("route-map", routeMap[1]) });
    return;
  }
  const prefix = /^(?:ip|ipv6)\s+prefix-list\s+(\S+)/i.exec(line);
  if (prefix?.[1]) {
    graph.define("prefix-list", prefix[1]);
    return;
  }
  const extcommunity = /^ip\s+extcommunity-list(?:\s+(?:standard|expanded))?\s+(\S+)/i.exec(line);
  if (extcommunity?.[1]) {
    graph.define("extcommunity-list", extcommunity[1]);
    return;
  }
  const community = /^ip\s+community-list(?:\s+(?:standard|expanded))?\s+(\S+)/i.exec(line);
  if (community?.[1]) {
    graph.define("community-list", community[1]);
    return;
  }
  const asPath = /^ip\s+as-path\s+access-list\s+(\S+)/i.exec(line);
  if (asPath?.[1]) {
    graph.define("as-path", asPath[1]);
    return;
  }
  const policy = /^policy-map(?:\s+type\s+\S+)?\s+(\S+)/i.exec(line);
  if (policy?.[1]) {
    stack.push({ indent, type: "policy-map", site: null, object: graph.define("policy-map", policy[1]) });
    return;
  }
  const classMap = /^class-map(?:\s+type\s+\S+)?(?:\s+match-\S+)?\s+(\S+)/i.exec(line);
  if (classMap?.[1]) {
    stack.push({ indent, type: "class-map", site: null, object: graph.define("class-map", classMap[1]) });
    return;
  }
  const crypto = /^crypto map\s+(\S+)\s+\d+/i.exec(line);
  if (crypto?.[1]) {
    stack.push({ indent, type: "crypto-map", site: null, object: graph.define("crypto-map", crypto[1]) });
    return;
  }
  const pool = /^ip nat pool\s+(\S+)/i.exec(line);
  if (pool?.[1]) {
    graph.define("nat-pool", pool[1]);
    return;
  }
  if (takeNat(graph, line) || takeSnmpAcl(graph, line)) return;
  const routingVrf = /^ip routing vrf\s+(\S+)/i.exec(line);
  if (routingVrf?.[1]) {
    graph.link(graph.site(`routing-vrf:${routingVrf[1]}`, `ip routing vrf ${routingVrf[1]}`), graph.use("vrf", routingVrf[1]));
    return;
  }
  const routeVrf = /^ip route vrf\s+(\S+)/i.exec(line);
  if (routeVrf?.[1]) {
    graph.link(graph.site(`route-vrf:${routeVrf[1]}`, `ip route vrf ${routeVrf[1]}`), graph.use("vrf", routeVrf[1]));
    return;
  }
  const vrf = /^(?:vrf definition|vrf context|ip vrf)\s+(\S+)/i.exec(line);
  if (vrf?.[1]) {
    const site = graph.site(`vrf:${vrf[1]}`, `vrf ${vrf[1]}`);
    graph.link(site, graph.define("vrf", vrf[1]));
    stack.push({ indent, type: "vrf", site, object: null });
  }
}

function* walkJunosSet(text: string, graph: Graph): Work<void> {
  const source = text.split(/\r?\n/);
  for (const [index, raw] of source.entries()) {
    if (index % WORK_STEP === 0) yield index / source.length;
    const line = raw.trim();
    if (!/^set\s+/i.test(line)) continue;
    const parts = line.replace(/^set\s+/i, "").split(/\s+/).filter(Boolean);
    if (parts[0] === "policy-options" && parts[1] === "policy-statement" && parts[2]) {
      const policy = graph.define("policy-statement", parts[2]);
      const at = parts.indexOf("prefix-list");
      const name = at >= 0 ? parts[at + 1] : "";
      if (name) graph.link(policy, graph.use("prefix-list", name));
    }
    if (parts[0] === "policy-options" && parts[1] === "prefix-list" && parts[2]) graph.define("prefix-list", parts[2]);
    if (parts[0] === "firewall") {
      const at = parts.indexOf("filter");
      const name = at >= 0 ? parts[at + 1] : "";
      if (name) graph.define("firewall-filter", name);
    }
    if (parts[0] === "interfaces" && parts[1]) {
      const at = parts.indexOf("filter");
      const direction = at >= 0 ? parts[at + 1] : "";
      const name = at >= 0 ? parts[at + 2] : "";
      if ((direction === "input" || direction === "output") && name) {
        graph.link(graph.site(`interface:${parts[1]}`, `interface ${parts[1]}`), graph.use("firewall-filter", name));
      }
    }
    if (parts[0] === "protocols" && parts[1] === "bgp") {
      const groupAt = parts.indexOf("group");
      const group = groupAt >= 0 ? parts[groupAt + 1] : "";
      linkPolicies(graph, group ? graph.site(`bgp:${group}`, `BGP group ${group}`) : null, readList(parts, "import"), readList(parts, "export"));
    }
    if (parts[0] === "protocols" && (parts[1] === "ospf" || parts[1] === "ospf3" || parts[1] === "isis")) {
      linkPolicies(graph, graph.site(`protocol:${parts[1]}`, protocolLabel(parts[1])), readList(parts, "import"), readList(parts, "export"));
    }
  }
}

function* walkJunosBraces(text: string, graph: Graph): Work<void> {
  const path: string[] = [];
  const source = text.split(/\r?\n/);
  for (const [index, raw] of source.entries()) {
    if (index % WORK_STEP === 0) yield index / source.length;
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("/*")) continue;
    if (line === "}" || line === "};") {
      path.pop();
      continue;
    }
    const opens = line.includes("{");
    const body = line.replace(/\{[\s\S]*$/, "").replace(/;\s*$/, "").trim();
    if (!body) continue;
    if (opens) {
      const bits = body.split(/\s+/);
      if (bits[0] === "policy-statement" && bits[1]) graph.define("policy-statement", bits[1]);
      if (bits[0] === "prefix-list" && bits[1] && path.some((item) => item === "policy-options" || item.startsWith("policy-options"))) {
        graph.define("prefix-list", bits[1]);
      }
      if (bits[0] === "filter" && bits[1] && path[0] === "firewall") graph.define("firewall-filter", bits[1]);
      path.push(body);
      continue;
    }
    const policy = path.find((item) => item.startsWith("policy-statement "));
    if (policy && body.startsWith("prefix-list ")) {
      const name = body.split(/\s+/)[1];
      if (name) graph.link(graph.define("policy-statement", policy.split(/\s+/)[1] ?? policy), graph.use("prefix-list", name));
    }
    if (path[0] === "interfaces") {
      const iface = path[1]?.split(/\s+/)[0] ?? "";
      const direct = /^filter\s+(input|output)\s+(\S+)/i.exec(body);
      const nested = path.includes("filter") ? /^(input|output)\s+(\S+)/i.exec(body) : null;
      const name = direct?.[2] ?? nested?.[2];
      if (iface && name) graph.link(graph.site(`interface:${iface}`, `interface ${iface}`), graph.use("firewall-filter", name));
    }
    if (path[0] === "protocols" && /^(import|export)\b/i.test(body)) {
      const names = body.replace(/^(import|export)\s+/i, "").replaceAll("[", " ").replaceAll("]", " ").split(/\s+/).filter(Boolean);
      const proto = path[1] ?? "";
      if (proto === "bgp") {
        const group = path.find((item) => item.startsWith("group "))?.split(/\s+/)[1] ?? "bgp";
        linkPolicies(graph, graph.site(`bgp:${group}`, `BGP group ${group}`), /import/i.test(body) ? names : [], /export/i.test(body) ? names : []);
      } else if (proto === "ospf" || proto === "ospf3" || proto === "isis") {
        linkPolicies(graph, graph.site(`protocol:${proto}`, protocolLabel(proto)), /import/i.test(body) ? names : [], /export/i.test(body) ? names : []);
      }
    }
  }
}

function readList(parts: string[], verb: string): string[] {
  const at = parts.indexOf(verb);
  if (at < 0) return [];
  const names: string[] = [];
  for (const part of parts.slice(at + 1)) {
    const clean = part.replaceAll("[", "").replaceAll("]", "");
    if (!clean || clean === "then") break;
    if (["from", "term", "family", "group"].includes(clean)) break;
    names.push(clean);
  }
  return names;
}

function withoutBanners(text: string): string[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const out: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const banner = line.match(/^banner\s+\S+\s+(\S)/i);
    if (!banner?.[1]) {
      out.push(line);
      continue;
    }
    const delimiter = banner[1];
    for (index += 1; index < lines.length; index += 1) {
      if ((lines[index] ?? "").includes(delimiter)) break;
    }
  }
  return out;
}

function incomingCounts(graph: Graph): Map<string, number> {
  const counts = new Map<string, number>();
  const add = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
  for (const obj of graph.objects.values()) for (const use of obj.uses) add(use);
  for (const site of graph.sites) for (const use of site.uses) add(use);
  return counts;
}

function displayName(obj: RefObject, incoming: number): string {
  const base = obj.kind === "site" ? obj.name : `${KIND_LABEL[obj.kind]} ${obj.name}`;
  if (obj.builtin) return base;
  if (!obj.defined) return `${base} (missing)`;
  if (obj.kind !== "site" && incoming === 0) return `${base} (orphaned)`;
  return base;
}

let nextRefId = 0;

function refNode(label: string): ConfigNode {
  nextRefId += 1;
  return { id: `r${nextRefId}`, label, lines: [], masked: false, children: [] };
}

function fillLines(node: ConfigNode) {
  node.lines = [node.label, ...node.children.map((child) => child.label)];
  for (const child of node.children) fillLines(child);
}
