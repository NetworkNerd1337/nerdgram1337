/**
 * A 2-D and 3-D view of a routing diagram that already exists.
 * It reads the stored paste. It does not change From data.
 */

import type { TopologyDevice, TopologyLink, TopologyModel } from "./topology.js";
import { parseRouteTables, type RouteTables } from "./routing/ipRoute.js";
import { looksLikeBgpLs, looksLikeOspfDatabase, readLinkState, type LinkStateGraph } from "./routing/linkState.js";

const UPSTREAM = "upstream";

export function modelFromRouting(text: string): { ok: true; model: TopologyModel } | { ok: false; error: string } {
  if (looksLikeBgpLs(text) || looksLikeOspfDatabase(text)) {
    const read = readLinkState(text);
    if (!read.ok) return read;
    const model = modelFromGraph(text, read.graph);
    if (model.devices.length === 0) return { ok: false, error: "The routing data has no routers to draw." };
    return { ok: true, model };
  }
  const parsed = parseRouteTables(text);
  if (!parsed.ok) return parsed;
  const model = modelFromTables(parsed.tables);
  if (model.devices.length === 0) return { ok: false, error: "The routing data has no routers to draw." };
  return { ok: true, model };
}

function modelFromTables(tables: RouteTables): TopologyModel {
  const devices: TopologyDevice[] = [];
  const byId = new Map<string, TopologyDevice>();
  const add = (device: TopologyDevice) => {
    devices.push(device);
    byId.set(device.id, device);
  };
  for (const device of tables.devices) {
    add({
      id: device.id,
      name: device.name,
      platform: "",
      capability: "Router",
      capabilityClass: "router",
      managementIp: device.locals[0]?.ip ?? "",
      software: `From ${device.name} routing table.`,
      source: true,
    });
  }
  const directed: { from: string; to: string; label: string }[] = [];
  const unknownInfo = new Map<string, { ip: string; learned: string[] }>();
  const externals = new Set<string>();
  for (const device of tables.devices) {
    for (const other of tables.devices) {
      if (other.id === device.id) continue;
      const shared = device.connected.find((net) => other.locals.some((local) => ipInCidr(local.ip, net.prefix)));
      if (shared) directed.push({ from: device.id, to: other.id, label: `${shared.prefix} ${shared.iface}`.trim() });
    }
    const extra: string[] = [];
    for (const route of device.routes) {
      const external = route.prefix === "0.0.0.0/0" || route.protocol === "BGP";
      if (external) externals.add(device.id);
      else extra.push(`${route.protocol} ${route.prefix}`);
      if (!route.nextHop) continue;
      const owner = tables.devices.find((other) => other.id !== device.id && other.locals.some((local) => local.ip === route.nextHop));
      if (owner) {
        const iface = ifaceFor(device, route.nextHop);
        directed.push({ from: device.id, to: owner.id, label: `${route.protocol} via ${route.nextHop}${iface ? ` ${iface}` : ""}` });
        continue;
      }
      const recorded = tables.unknown.find((item) => item.ip === route.nextHop);
      const id = recorded?.id ?? `unknown-${route.nextHop.replaceAll(".", "-")}`;
      const iface = ifaceFor(device, route.nextHop);
      const info = unknownInfo.get(id) ?? { ip: route.nextHop, learned: [] };
      info.learned.push(`${device.name}${iface ? ` ${iface}` : ""}`);
      unknownInfo.set(id, info);
      directed.push({ from: device.id, to: id, label: `${route.protocol} via ${route.nextHop}${iface ? ` ${iface}` : ""}` });
    }
    if (extra.length > 0) {
      const id = `${device.id}:prefixes`;
      add({
        id,
        name: prefixCount(extra.length),
        platform: "",
        capability: extra.join(", "),
        capabilityClass: "other",
        managementIp: "",
        software: `From ${device.name} routing table. Collapsed so the table does not flood the view.`,
        source: false,
      });
      directed.push({ from: device.id, to: id, label: "prefixes" });
    }
    for (const net of device.connected) {
      const shared = tables.devices.some((other) => other.id !== device.id && other.locals.some((local) => ipInCidr(local.ip, net.prefix)));
      if (shared) continue;
      const id = `net:${net.prefix}`;
      if (!byId.has(id)) {
        add({
          id,
          name: net.prefix,
          platform: "",
          capability: `Connected subnet on ${net.iface}`,
          capabilityClass: "other",
          managementIp: "",
          software: `From ${device.name} routing table.`,
          source: false,
        });
      }
      directed.push({ from: device.id, to: id, label: net.iface || net.prefix });
    }
  }
  for (const [id, info] of unknownInfo) {
    add({
      id,
      name: info.ip,
      platform: "Unknown neighbor",
      capability: `Unknown neighbor ${info.ip}. No routing table in this paste.`,
      capabilityClass: "other",
      managementIp: info.ip,
      software: `Learned on ${info.learned.join(", ")}.`,
      source: false,
      unknown: true,
    });
  }
  if (externals.size > 0) {
    add({
      id: UPSTREAM,
      name: "Upstream",
      platform: "",
      capability: "External and default routes",
      capabilityClass: "other",
      managementIp: "",
      software: "Default and BGP routes leave known data here.",
      source: false,
    });
    for (const id of externals) directed.push({ from: id, to: UPSTREAM, label: "external" });
  }
  const links = foldLinks(directed, byId);
  const seen = tables.devices.length;
  const total = seen + unknownInfo.size;
  return {
    devices,
    links,
    kind: "routing",
    summary: `Route tables for ${seen} of ${total} routers seen`,
  };
}

function modelFromGraph(text: string, graph: LinkStateGraph): TopologyModel {
  const known = knownRouterIds(text, graph.reader);
  const treatAllKnown = known.size === 0;
  const abr = new Set(graph.prefixes.filter((prefix) => prefix.kind === "summary").map((prefix) => prefix.routerId));
  const asbr = new Set(graph.prefixes.filter((prefix) => prefix.kind === "external" || prefix.prefix === "0.0.0.0/0").map((prefix) => prefix.routerId));
  const devices: TopologyDevice[] = [];
  const byId = new Map<string, TopologyDevice>();
  const add = (device: TopologyDevice) => {
    devices.push(device);
    byId.set(device.id, device);
  };
  for (const router of graph.routers) {
    const unknown = !treatAllKnown && !known.has(router.routerId);
    const roles = ["Router"];
    if (abr.has(router.id)) roles.push("ABR");
    if (asbr.has(router.id)) roles.push("ASBR");
    if (/route-reflector|\brr\b/i.test(router.label)) roles.push("route reflector");
    const areaText = router.areas.length > 0 ? ` Areas ${router.areas.join(", ")}.` : "";
    add({
      id: router.id,
      name: router.label,
      platform: unknown ? "Unknown neighbor" : "",
      capability: `${roles.join(", ")}.${areaText}`,
      capabilityClass: "router",
      managementIp: router.routerId,
      software: unknown
        ? `Unknown neighbor ${router.routerId}. No LSA or node record in this paste.`
        : `From ${graph.reader === "ospf" ? "an OSPF LSA" : "BGP-LS"} for ${router.routerId}.`,
      source: !unknown,
      unknown,
    });
  }
  for (const segment of graph.segments) {
    add({
      id: segment.id,
      name: segment.label,
      platform: "",
      capability: "Transit network",
      capabilityClass: "other",
      managementIp: "",
      software: graph.reader === "ospf" ? "From an OSPF network LSA." : "From BGP-LS.",
      source: false,
    });
  }
  const directed = graph.links.map((link) => ({
    from: link.from,
    to: link.to,
    label: [link.area ? `area ${link.area}` : graph.reader === "bgp-ls" ? "BGP-LS" : "", link.cost ? `cost ${link.cost}` : ""].filter(Boolean).join(" "),
  }));
  const prefixesByRouter = new Map<string, string[]>();
  let external = false;
  for (const prefix of graph.prefixes) {
    if (prefix.kind === "external" || prefix.prefix === "0.0.0.0/0") {
      external = true;
      const owner = graph.routers.find((router) => router.id === prefix.routerId);
      if (owner) directed.push({ from: owner.id, to: UPSTREAM, label: prefix.prefix });
      continue;
    }
    const list = prefixesByRouter.get(prefix.routerId) ?? [];
    list.push(prefix.prefix);
    prefixesByRouter.set(prefix.routerId, list);
  }
  for (const [routerId, prefixes] of prefixesByRouter) {
    const owner = byId.get(routerId);
    if (!owner) continue;
    if (prefixes.length > 4) {
      const id = `${routerId}:prefixes`;
      add({
        id,
        name: prefixCount(prefixes.length),
        platform: "",
        capability: prefixes.slice(0, 8).join(", "),
        capabilityClass: "other",
        managementIp: "",
        software: `From ${owner.name}. Collapsed so the table does not flood the view.`,
        source: false,
      });
      directed.push({ from: routerId, to: id, label: "prefixes" });
      continue;
    }
    for (const prefix of prefixes) {
      const id = `net:${prefix}`;
      if (!byId.has(id)) {
        add({
          id,
          name: prefix,
          platform: "",
          capability: "Prefix",
          capabilityClass: "other",
          managementIp: "",
          software: `From ${owner.name}.`,
          source: false,
        });
      }
      directed.push({ from: routerId, to: id, label: prefix });
    }
  }
  if (external) {
    add({
      id: UPSTREAM,
      name: "Upstream",
      platform: "",
      capability: "External and default routes",
      capabilityClass: "other",
      managementIp: "",
      software: "External prefixes leave known data here.",
      source: false,
    });
  }
  const seen = devices.filter((device) => device.capabilityClass === "router" && !device.unknown).length;
  const routers = devices.filter((device) => device.capabilityClass === "router").length;
  const unknownIds = new Set(devices.filter((device) => device.unknown).map((device) => device.id));
  return {
    devices,
    links: foldLinks(directed, byId),
    kind: "routing",
    summary: coverage(graph, seen, routers, unknownIds),
  };
}

function coverage(graph: LinkStateGraph, seen: number, routers: number, unknownIds: Set<string>): string {
  if (graph.reader === "bgp-ls") return `BGP-LS for ${seen} of ${routers} routers seen`;
  const areas = [...new Set(graph.routers.flatMap((router) => router.areas))].filter(Boolean);
  if (areas.length === 0) return `OSPF for ${seen} of ${routers} routers seen`;
  return areas
    .map((area, index) => {
      const members = graph.routers.filter((router) => router.areas.includes(area));
      const state = members.length > 0 && members.every((member) => !unknownIds.has(member.id)) ? "complete" : "partial";
      return `${index === 0 ? "OSPF area" : "area"} ${area} ${state}`;
    })
    .join(", ");
}

function prefixCount(count: number): string {
  return count === 1 ? "1 prefix" : `${count} prefixes`;
}

function foldLinks(directed: { from: string; to: string; label: string }[], byId: Map<string, TopologyDevice>): TopologyLink[] {
  const groups = new Map<string, { local: string; remote: string; labels: Set<string>; dirs: Set<string> }>();
  for (const edge of directed) {
    if (!edge.from || !edge.to || edge.from === edge.to) continue;
    const [local, remote] = [edge.from, edge.to].sort();
    const key = `${local}|${remote}`;
    const group = groups.get(key) ?? { local, remote, labels: new Set<string>(), dirs: new Set<string>() };
    if (edge.label) group.labels.add(edge.label);
    group.dirs.add(`${edge.from}>${edge.to}`);
    groups.set(key, group);
  }
  return [...groups.values()].map((group, index) => {
    const left = byId.get(group.local);
    const right = byId.get(group.remote);
    const unknown = Boolean(left?.unknown || right?.unknown);
    const bothRouters = left?.capabilityClass === "router" && right?.capabilityClass === "router";
    const oneSided = unknown || (bothRouters && group.dirs.size < 2);
    return {
      id: `l${index + 1}`,
      localDevice: group.local,
      localPort: [...group.labels].join(" · "),
      remoteDevice: group.remote,
      remotePort: "",
      mtu: "",
      note: oneSided ? "Seen from one side" : undefined,
    };
  });
}

function knownRouterIds(text: string, reader: "ospf" | "bgp-ls"): Set<string> {
  const known = new Set<string>();
  if (reader === "ospf") {
    for (const match of text.matchAll(/Advertising Router:\s*(\d{1,3}(?:\.\d{1,3}){3})/gi)) {
      if (match[1]) known.add(match[1]);
    }
    return known;
  }
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const value = JSON.parse(trimmed) as unknown;
      collectBgpNodes(value, known);
    } catch {
      // A JSON-looking paste that does not parse still falls through to Node: lines.
    }
  }
  if (known.size > 0) return known;
  for (const match of text.matchAll(/^Node:\s*(\d{1,3}(?:\.\d{1,3}){3})/gim)) {
    if (match[1]) known.add(match[1]);
  }
  return known;
}

function collectBgpNodes(value: unknown, known: Set<string>) {
  if (!value || typeof value !== "object") return;
  if (!Array.isArray(value) && (value as { format?: string }).format === "bgp-ls") {
    const nodes = (value as { nodes?: { id?: string }[] }).nodes ?? [];
    for (const node of nodes) if (node.id) known.add(node.id);
    return;
  }
  const records = Array.isArray(value)
    ? value
    : ((value as { nlris?: unknown[]; destinations?: unknown[] }).nlris ?? (value as { destinations?: unknown[] }).destinations ?? []);
  if (!Array.isArray(records)) return;
  for (const record of records) {
    if (!record || typeof record !== "object") continue;
    const nlri = (record as { nlri?: unknown }).nlri ?? record;
    if (!nlri || typeof nlri !== "object") continue;
    const type = String((nlri as { type?: unknown }).type ?? "").toLowerCase();
    if (type !== "node" && type !== "1") continue;
    const local = (nlri as { "local-node-descriptors"?: { "igp-router-id"?: string } })["local-node-descriptors"]?.["igp-router-id"];
    if (local) known.add(local);
  }
}

function ifaceFor(device: RouteTables["devices"][number], ip: string): string {
  return device.connected.find((net) => ipInCidr(ip, net.prefix))?.iface ?? "";
}

function ipInCidr(ip: string, cidr: string): boolean {
  const [base, bitsRaw] = cidr.split("/");
  const bits = Number(bitsRaw);
  if (!base || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const address = ipv4(ip);
  const network = ipv4(base);
  if (address == null || network == null) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
  return (address & mask) === (network & mask);
}

function ipv4(text: string): number | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = ((value << 8) + octet) >>> 0;
  }
  return value;
}
