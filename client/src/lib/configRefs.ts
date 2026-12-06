/**
 * Policy reference graph for the Config explorer.
 * Names and relationships only. Config text, including secrets, is not copied in.
 */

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
  | "route-target";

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
};

export function buildConfigRefs(text: string, format: ConfigFormat): RefReport {
  const graph = new Graph();
  if (format === "junos") walkJunosBraces(text, graph);
  else if (format === "junos-set") walkJunosSet(text, graph);
  else walkCisco(text, graph);
  graph.finish();
  const incoming = incomingCounts(graph);
  const objects = [...graph.objects.values()];
  const missing = objects.filter((obj) => !obj.defined && !obj.builtin);
  const orphans = objects.filter((obj) => obj.defined && !obj.builtin && (incoming.get(obj.key) ?? 0) === 0);
  return { objects, sites: graph.sites.filter((site) => site.uses.length > 0), missing, orphans };
}

export function refsToTree(report: RefReport, direction: RefDirection): ConfigNode {
  const all = new Map<string, RefObject>();
  for (const obj of report.objects) all.set(obj.key, obj);
  for (const site of report.sites) all.set(site.key, site);
  const reverse = new Map<string, string[]>();
  for (const obj of all.values()) {
    for (const use of obj.uses) {
      const list = reverse.get(use) ?? [];
      if (!list.includes(obj.key)) list.push(obj.key);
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
    for (const site of report.sites) root.children.push(walk(site, new Set([site.key])));
    if (report.orphans.length > 0) {
      const group = refNode("Orphaned");
      for (const obj of report.orphans) group.children.push(refNode(`${displayName(obj, 0)}`));
      fillLines(group);
      root.children.push(group);
    }
  } else {
    const roots = report.objects.filter((obj) => !obj.builtin || (incoming.get(obj.key) ?? 0) > 0);
    for (const obj of roots) root.children.push(walk(obj, new Set([obj.key])));
  }
  fillLines(root);
  return root;
}

class Graph {
  objects = new Map<string, RefObject>();
  sites: RefObject[] = [];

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
    let found = this.sites.find((item) => item.key === key);
    if (!found) {
      found = { key, kind: "site", name, defined: true, builtin: false, uses: [] };
      this.sites.push(found);
    }
    return found;
  }

  link(from: RefObject, to: RefObject) {
    if (from.key === to.key || from.uses.includes(to.key)) return;
    from.uses.push(to.key);
  }

  finish() {
    for (const site of [...this.sites]) {
      if (!site.key.startsWith("site:neighbor:")) continue;
      const name = site.key.slice("site:neighbor:".length);
      const group = this.objects.get(`peer-group:${name}`);
      if (!group?.defined) continue;
      for (const use of site.uses) {
        const target = this.objects.get(use) ?? this.sites.find((item) => item.key === use);
        if (target) this.link(group, target);
      }
      this.sites = this.sites.filter((item) => item !== site);
    }
  }
}

type Frame = { indent: number; type: string; site: RefObject | null; object: RefObject | null };

function walkCisco(text: string, graph: Graph) {
  const stack: Frame[] = [];
  for (const raw of withoutBanners(text)) {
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

function takeChild(graph: Graph, stack: Frame[], parent: Frame, line: string, indent: number): boolean {
  if (parent.type === "interface" && parent.site) {
    const access = /^(?:ip access-group|ipv6 traffic-filter)\s+(\S+)\s+(?:in|out)\b/i.exec(line);
    if (access?.[1]) {
      graph.link(parent.site, graph.use("acl", access[1]));
      return true;
    }
    const policy = /^service-policy\s+(?:input|output)\s+(\S+)/i.exec(line);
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
  if ((parent.type === "router" || parent.type === "af") && parent.site) {
    if (/^address-family\s+\S/i.test(line)) {
      stack.push({ indent, type: "af", site: parent.site, object: null });
      return true;
    }
    const definedGroup = /^neighbor\s+(\S+)\s+peer-group\s*$/i.exec(line);
    if (definedGroup?.[1]) {
      graph.define("peer-group", definedGroup[1]);
      return true;
    }
    const member = /^neighbor\s+(\S+)\s+peer-group\s+(\S+)/i.exec(line);
    if (member?.[1] && member[2]) {
      graph.link(graph.site(`neighbor:${member[1]}`, `neighbor ${member[1]}`), graph.use("peer-group", member[2]));
      return true;
    }
    const routeMap = /^neighbor\s+(\S+)\s+route-map\s+(\S+)\s+(?:in|out)\b/i.exec(line);
    if (routeMap?.[1] && routeMap[2]) {
      graph.link(graph.site(`neighbor:${routeMap[1]}`, `neighbor ${routeMap[1]}`), graph.use("route-map", routeMap[2]));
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
    return false;
  }
  if (parent.type === "route-map" && parent.object) {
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
  if (parent.type === "vrf" && parent.site) {
    const target = /^route-target\s+(?:import|export|both)\s+(\S+)/i.exec(line);
    if (target?.[1]) {
      graph.link(parent.site, graph.builtin("route-target", target[1]));
      return true;
    }
    return false;
  }
  return false;
}

function takeStanza(graph: Graph, stack: Frame[], line: string, indent: number) {
  const iface = /^interface\s+(\S+)/i.exec(line);
  if (iface?.[1]) {
    stack.push({ indent, type: "interface", site: graph.site(`interface:${iface[1]}`, `interface ${iface[1]}`), object: null });
    return;
  }
  const vty = /^line\s+(.+)/i.exec(line);
  if (vty?.[1]) {
    stack.push({ indent, type: "line", site: graph.site(`line:${vty[1]}`, `line ${vty[1]}`), object: null });
    return;
  }
  const router = /^router\s+(bgp|ospf|eigrp)\s+(\S+)/i.exec(line);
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
  const natList = /^ip nat inside source list\s+(\S+)\s+pool\s+(\S+)/i.exec(line);
  if (natList?.[1] && natList[2]) {
    const site = graph.site(`nat:list ${natList[1]}`, `NAT list ${natList[1]}`);
    graph.link(site, graph.use("acl", natList[1]));
    graph.link(site, graph.use("nat-pool", natList[2]));
    return;
  }
  const natMap = /^ip nat inside source route-map\s+(\S+)/i.exec(line);
  if (natMap?.[1]) {
    graph.link(graph.site(`nat:route-map ${natMap[1]}`, `NAT route-map ${natMap[1]}`), graph.use("route-map", natMap[1]));
    return;
  }
  const vrf = /^(?:vrf definition|vrf context|ip vrf)\s+(\S+)/i.exec(line);
  if (vrf?.[1]) {
    stack.push({ indent, type: "vrf", site: graph.site(`vrf:${vrf[1]}`, `vrf ${vrf[1]}`), object: null });
  }
}

function walkJunosSet(text: string, graph: Graph) {
  for (const raw of text.split(/\r?\n/)) {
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
      const imported = readList(parts, "import");
      const exported = readList(parts, "export");
      if (group && (imported.length > 0 || exported.length > 0)) {
        const site = graph.site(`bgp:${group}`, `BGP group ${group}`);
        for (const name of [...imported, ...exported]) graph.link(site, graph.use("policy-statement", name));
      }
    }
  }
}

function walkJunosBraces(text: string, graph: Graph) {
  const path: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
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
    if (path[0] === "protocols" && path[1] === "bgp" && /^(import|export)\b/i.test(body)) {
      const group = path.find((item) => item.startsWith("group "))?.split(/\s+/)[1] ?? "bgp";
      const names = body.replace(/^(import|export)\s+/i, "").replaceAll("[", " ").replaceAll("]", " ").split(/\s+/).filter(Boolean);
      const site = graph.site(`bgp:${group}`, `BGP group ${group}`);
      for (const name of names) graph.link(site, graph.use("policy-statement", name));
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
