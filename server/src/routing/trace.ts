/**
 * Path tracing over a parsed routing table, or over the links drawn in a diagram.
 * No network calls. The routing walk does not fall back to links.
 */

import type { RouteTableDevice, RouteTableHost, RouteTableUnknown, RouteTables } from "./ipRoute.js";
import type { LinkStateGraph, LinkStatePrefix } from "./linkState.js";

export const TRACE_HOP_LIMIT = 16;

export type TraceHop = {
  nodeId: string;
  label: string;
  prefix?: string;
  protocol?: string;
  nextHop?: string;
  port?: string;
  vlan?: string;
  /** OSPF or BGP-LS cost of the link used to reach this hop. */
  cost?: number;
  note?: string;
};

export type TraceStatus = "delivered" | "no-route" | "loop" | "hop-limit" | "unknown-next-hop";

export type RouteTrace = {
  mode: "route";
  status: TraceStatus;
  address: string;
  /** The path shown in the list. A tie keeps the first delivered path here. */
  hops: TraceHop[];
  /** Every branch followed, including a tie on the longest prefix. */
  paths: { status: TraceStatus; hops: TraceHop[] }[];
  message: string;
};

export type LinkTrace = {
  mode: "link";
  status: "delivered" | "none";
  hops: TraceHop[];
  edges: { from: string; to: string; n: number }[];
  message: string;
};

export type SpfStatus = "delivered" | "no-route" | "partial";

export type SpfTrace = {
  mode: "spf";
  status: SpfStatus;
  hops: TraceHop[];
  paths: { status: SpfStatus; hops: TraceHop[]; cost: number }[];
  cost: number;
  message: string;
};

const SPF_POLICY = "Link-state SPF from costs. This reflects routing data only, not ACLs, PBR, NAT, or other policy.";

type Located =
  | { kind: "device"; device: RouteTableDevice }
  | { kind: "host"; host: RouteTableHost }
  | { kind: "unknown"; unknown: RouteTableUnknown };

/** Routing trace when both nodes are in the tables. Null when either is not. */
export function traceRoute(
  tables: RouteTables,
  fromId: string,
  toId: string,
  hopLimit = TRACE_HOP_LIMIT,
): RouteTrace | null {
  const from = locate(tables, fromId);
  const to = locate(tables, toId);
  if (!from || !to) return null;
  const start = startDevice(tables, from);
  const addresses = destinationAddresses(to);
  if (!start || addresses.length === 0) {
    return {
      mode: "route",
      status: "no-route",
      address: addresses[0] ?? "",
      hops: [{ nodeId: nodeIdOf(from), label: labelOf(from) }],
      paths: [{ status: "no-route", hops: [{ nodeId: nodeIdOf(from), label: labelOf(from) }] }],
      message: `No route to ${addresses[0] ?? "that address"} from ${labelOf(from)}.`,
    };
  }
  let fallback: RouteTrace | null = null;
  for (const address of addresses) {
    const traced = walkAddress(tables, start, address, labelOf(to), hopLimit);
    if (traced.status === "delivered") return traced;
    // An unknown next hop is not delivery. A later local address may still be.
    if (!fallback) fallback = traced;
  }
  return fallback;
}

/**
 * Shortest path by link count. Every link is two-way. Equal lengths keep the
 * path whose first difference is the earlier edge in source order.
 * `shown` limits the walk to those `from>to#n` keys. Null uses every link.
 */
export function traceLinks(
  edges: readonly { from: string; to: string }[],
  from: string,
  to: string,
  shown: ReadonlySet<string> | null = null,
): LinkTrace {
  const numbered = numberEdges(edges).filter((edge) => shown == null || shown.has(edgeKey(edge.from, edge.to, edge.n)));
  if (from === to) {
    return {
      mode: "link",
      status: "delivered",
      hops: [{ nodeId: from, label: from }],
      edges: [],
      message: "Drawn from the links in this diagram, not from routing data.",
    };
  }
  const adjacent = new Map<string, { to: string; edge: { from: string; to: string; n: number }; order: number }[]>();
  numbered.forEach((edge, order) => {
    const forward = adjacent.get(edge.from) ?? [];
    forward.push({ to: edge.to, edge, order });
    adjacent.set(edge.from, forward);
    const back = adjacent.get(edge.to) ?? [];
    back.push({ to: edge.from, edge, order });
    adjacent.set(edge.to, back);
  });
  const queue: { node: string; hops: TraceHop[]; edges: { from: string; to: string; n: number }[] }[] = [
    { node: from, hops: [{ nodeId: from, label: from }], edges: [] },
  ];
  const seen = new Set<string>([from]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    const nexts = [...(adjacent.get(current.node) ?? [])].sort((a, b) => a.order - b.order);
    for (const hop of nexts) {
      if (seen.has(hop.to)) continue;
      seen.add(hop.to);
      const hops = [...current.hops, { nodeId: hop.to, label: hop.to }];
      const pathEdges = [...current.edges, hop.edge];
      if (hop.to === to) {
        return {
          mode: "link",
          status: "delivered",
          hops,
          edges: pathEdges,
          message: "Drawn from the links in this diagram, not from routing data.",
        };
      }
      queue.push({ node: hop.to, hops, edges: pathEdges });
    }
  }
  return {
    mode: "link",
    status: "none",
    hops: [],
    edges: [],
    message: "No path through the links in this diagram.",
  };
}

/**
 * Equal-cost paths over OSPF or BGP-LS link costs. A summary prefix stops at
 * the ABR when the other area was not pasted. An external prefix stops at the ASBR.
 */
export function traceLinkState(graph: LinkStateGraph, fromId: string, toId: string): SpfTrace {
  const from = resolveEnd(graph, fromId);
  const to = resolveEnd(graph, toId);
  const empty = (message: string): SpfTrace => ({
    mode: "spf",
    status: "no-route",
    hops: [],
    paths: [],
    cost: 0,
    message: `${SPF_POLICY} ${message}`,
  });
  if (!from || !to) return empty("The source or destination is not a router or prefix in this link-state paste.");
  const target = to.prefix
    ? destinationOf(graph, to.prefix)
    : { routerId: to.routerId, via: undefined as string | undefined, status: "delivered" as SpfStatus, note: "", extra: 0 };
  const start = from.routerId;
  const first = equalPaths(graph, start, target.via ?? target.routerId);
  if (first.length === 0) {
    return empty(`No link-state path from ${labelOfId(graph, start)} to ${labelOfId(graph, target.routerId)}.`);
  }
  if (!target.via) {
    return pack(
      graph,
      first.map((path) => ({ ...path, cost: path.cost + target.extra, note: target.note, status: target.status })),
    );
  }
  const second = equalPaths(graph, target.via, target.routerId);
  if (second.length === 0) {
    return pack(
      graph,
      first.map((path) => ({
        ...path,
        cost: path.cost + target.extra,
        note: "Stopped at the ABR. The destination area is not in this paste.",
        status: "partial" as SpfStatus,
      })),
    );
  }
  const joined: { ids: string[]; cost: number; note: string; status: SpfStatus }[] = [];
  for (const left of first) {
    for (const right of second) {
      if (joined.length >= 8) break;
      joined.push({ ids: [...left.ids, ...right.ids.slice(1)], cost: left.cost + right.cost, note: "", status: "delivered" });
    }
  }
  return pack(graph, joined);
}

function destinationOf(
  graph: LinkStateGraph,
  prefix: LinkStatePrefix,
): { routerId: string; via?: string; status: SpfStatus; note: string; extra: number } {
  if (prefix.kind === "stub") return { routerId: prefix.routerId, status: "delivered", note: "", extra: 0 };
  if (prefix.kind === "external") {
    return {
      routerId: prefix.routerId,
      status: "partial",
      note: "External prefix. Stopped at the ASBR. The path beyond this router is not in the link-state data.",
      extra: 0,
    };
  }
  const home = graph.prefixes.find((item) => item.prefix === prefix.prefix && item.kind === "stub" && item.routerId !== prefix.routerId);
  if (!home) {
    return {
      routerId: prefix.routerId,
      status: "partial",
      note: "Stopped at the ABR. The destination area is not in this paste.",
      extra: prefix.metric,
    };
  }
  return { routerId: home.routerId, via: prefix.routerId, status: "delivered", note: "", extra: 0 };
}

function resolveEnd(graph: LinkStateGraph, id: string): { routerId: string; prefix?: LinkStatePrefix } | null {
  const router = graph.routers.find((item) => item.id === id);
  if (router) return { routerId: router.id };
  const prefix = graph.prefixes.find((item) => item.nodeId === id);
  if (prefix) return { routerId: prefix.routerId, prefix };
  return null;
}

function equalPaths(graph: LinkStateGraph, from: string, to: string): { ids: string[]; cost: number }[] {
  if (from === to) return [{ ids: [from], cost: 0 }];
  const adjacent = new Map<string, { to: string; cost: number }[]>();
  for (const link of graph.links) {
    const list = adjacent.get(link.from) ?? [];
    const existing = list.find((item) => item.to === link.to);
    if (!existing) list.push({ to: link.to, cost: link.cost });
    else if (link.cost < existing.cost) existing.cost = link.cost;
    adjacent.set(link.from, list);
  }
  const dist = new Map<string, number>([[from, 0]]);
  const pred = new Map<string, { from: string; cost: number }[]>();
  const queue = new Set<string>([from, ...graph.routers.map((router) => router.id), ...graph.segments.map((segment) => segment.id)]);
  while (queue.size > 0) {
    let current = "";
    let best = Number.POSITIVE_INFINITY;
    for (const node of queue) {
      const cost = dist.get(node);
      if (cost != null && cost < best) {
        best = cost;
        current = node;
      }
    }
    if (!current) break;
    queue.delete(current);
    const base = dist.get(current) ?? 0;
    for (const hop of adjacent.get(current) ?? []) {
      const next = base + hop.cost;
      const known = dist.get(hop.to);
      if (known == null || next < known) {
        dist.set(hop.to, next);
        pred.set(hop.to, [{ from: current, cost: hop.cost }]);
        queue.add(hop.to);
      } else if (next === known) {
        const list = pred.get(hop.to) ?? [];
        if (!list.some((item) => item.from === current)) list.push({ from: current, cost: hop.cost });
        pred.set(hop.to, list);
      }
    }
  }
  if (dist.get(to) == null) return [];
  const paths: { ids: string[]; cost: number }[] = [];
  const walk = (node: string, ids: string[]) => {
    if (paths.length >= 8) return;
    if (node === from) {
      paths.push({ ids: [node, ...ids], cost: dist.get(to) ?? 0 });
      return;
    }
    for (const hop of pred.get(node) ?? []) {
      if (ids.includes(hop.from)) continue;
      walk(hop.from, [node, ...ids]);
    }
  };
  walk(to, []);
  return paths;
}

function pack(
  graph: LinkStateGraph,
  paths: { ids: string[]; cost: number; note?: string; status?: SpfStatus }[],
): SpfTrace {
  const rendered = paths.map((path) => ({
    status: path.status ?? "delivered",
    cost: path.cost,
    hops: hopsFor(graph, path.ids, path.note ?? ""),
  }));
  const chosen = rendered[0];
  const status = chosen?.status ?? "no-route";
  const costs = new Set(rendered.map((path) => path.cost));
  const equal = costs.size === 1 ? rendered.length : 1;
  const note = chosen?.hops.at(-1)?.note ?? "";
  const total = chosen?.cost ?? 0;
  const many = equal > 1 ? ` ${equal} equal-cost paths.` : "";
  return {
    mode: "spf",
    status,
    hops: chosen?.hops ?? [],
    paths: rendered,
    cost: total,
    message: `${SPF_POLICY} Total cost ${total}.${many}${note ? ` ${note}` : ""}`.trim(),
  };
}

function hopsFor(graph: LinkStateGraph, ids: string[], note: string): TraceHop[] {
  const hops: TraceHop[] = [];
  for (let index = 0; index < ids.length; index += 1) {
    const id = ids[index] ?? "";
    const previous = ids[index - 1];
    const link = previous ? graph.links.find((item) => item.from === previous && item.to === id) : undefined;
    hops.push({
      nodeId: id,
      label: labelOfId(graph, id),
      ...(link ? { cost: link.cost } : {}),
      ...(index === ids.length - 1 && note ? { note } : {}),
    });
  }
  return hops;
}

function labelOfId(graph: LinkStateGraph, id: string): string {
  return graph.routers.find((router) => router.id === id)?.label ?? graph.segments.find((segment) => segment.id === id)?.label ?? id;
}

export function edgeKey(from: string, to: string, n: number): string {
  return `${from}>${to}#${n}`;
}

function locate(tables: RouteTables, id: string): Located | null {
  const device = tables.devices.find((item) => item.id === id);
  if (device) return { kind: "device", device };
  const host = tables.hosts.find((item) => item.id === id);
  if (host) return { kind: "host", host };
  const unknown = tables.unknown.find((item) => item.id === id);
  if (unknown) return { kind: "unknown", unknown };
  return null;
}

function startDevice(tables: RouteTables, located: Located): RouteTableDevice | null {
  if (located.kind === "device") return located.device;
  if (located.kind === "host") return tables.devices.find((device) => device.id === located.host.deviceId) ?? null;
  return null;
}

function destinationAddresses(located: Located): string[] {
  if (located.kind === "host") return [located.host.ip];
  if (located.kind === "device") return located.device.locals.map((entry) => entry.ip);
  return [located.unknown.ip];
}

function nodeIdOf(located: Located): string {
  if (located.kind === "device") return located.device.id;
  if (located.kind === "host") return located.host.id;
  return located.unknown.id;
}

function labelOf(located: Located): string {
  if (located.kind === "device") return located.device.name;
  if (located.kind === "host") return located.host.ip;
  return located.unknown.label;
}

type Candidate = {
  length: number;
  kind: "connected" | "route";
  prefix: string;
  protocol: string;
  nextHop: string;
};

function walkAddress(
  tables: RouteTables,
  start: RouteTableDevice,
  address: string,
  destLabel: string,
  hopLimit: number,
): RouteTrace {
  type Branch = { device: RouteTableDevice | null; hops: TraceHop[]; seen: string[]; status: TraceStatus | "open" };
  const open: Branch[] = [
    { device: start, hops: [{ nodeId: start.id, label: start.name }], seen: [start.name], status: "open" },
  ];
  const done: Branch[] = [];
  let guard = 0;
  while (open.length > 0 && guard < 64) {
    guard += 1;
    const branch = open.shift();
    if (!branch) break;
    if (branch.status !== "open" || !branch.device) {
      done.push(branch);
      continue;
    }
    if (branch.seen.length > hopLimit) {
      done.push({ ...branch, status: "hop-limit" });
      continue;
    }
    if (branch.device.locals.some((entry) => entry.ip === address)) {
      done.push({ ...branch, status: "delivered" });
      continue;
    }
    const options = candidates(branch.device, address);
    if (options.length === 0) {
      done.push({ ...branch, status: "no-route" });
      continue;
    }
    const best = Math.max(...options.map((option) => option.length));
    for (const option of options.filter((item) => item.length === best)) {
      const next = step(tables, branch, option, address);
      if (next.status === "open" && next.device) open.push(next);
      else done.push(next);
    }
  }
  const finished = (done.length > 0 ? done : open).map((path) => ({
    status: (path.status === "open" ? "hop-limit" : path.status) as TraceStatus,
    hops: path.hops,
  }));
  const delivered = finished.find((path) => path.status === "delivered");
  const chosen = delivered ?? finished[0];
  const status: TraceStatus = chosen?.status ?? "hop-limit";
  return {
    mode: "route",
    status,
    address,
    hops: chosen?.hops ?? [],
    paths: finished,
    message: routeMessage(status, address, destLabel, chosen?.hops ?? [], hopLimit),
  };
}

function candidates(device: RouteTableDevice, address: string): Candidate[] {
  const found: Candidate[] = [];
  for (const subnet of device.connected) {
    const length = prefixLength(subnet.prefix);
    if (length != null && prefixContains(subnet.prefix, address)) {
      found.push({ length, kind: "connected", prefix: subnet.prefix, protocol: "connected", nextHop: address });
    }
  }
  for (const route of device.routes) {
    const length = prefixLength(route.prefix);
    if (length != null && prefixContains(route.prefix, address)) {
      found.push({
        length,
        kind: "route",
        prefix: route.prefix,
        protocol: route.protocol,
        nextHop: route.nextHop,
      });
    }
  }
  return found;
}

function step(tables: RouteTables, branch: { device: RouteTableDevice | null; hops: TraceHop[]; seen: string[] }, option: Candidate, address: string): {
  device: RouteTableDevice | null;
  hops: TraceHop[];
  seen: string[];
  status: TraceStatus | "open";
} {
  const hops = branch.hops.map((hop, index) =>
    index === branch.hops.length - 1
      ? { ...hop, prefix: option.prefix, protocol: option.protocol, nextHop: option.nextHop }
      : hop,
  );
  if (option.kind === "connected") {
    const owner = tables.devices.find(
      (device) => device.name !== branch.device?.name && device.locals.some((entry) => entry.ip === address),
    );
    const host = tables.hosts.find((item) => item.ip === address);
    if (owner) return moveTo(branch.seen, hops, owner);
    if (host) {
      hops.push({ nodeId: host.id, label: host.ip, port: host.port, vlan: host.vlan });
      return { device: null, hops, seen: branch.seen, status: "delivered" };
    }
    return { device: null, hops, seen: branch.seen, status: "delivered" };
  }
  const owner = tables.devices.find(
    (device) => device.name !== branch.device?.name && device.locals.some((entry) => entry.ip === option.nextHop),
  );
  if (owner) return moveTo(branch.seen, hops, owner);
  const unknown = tables.unknown.find((item) => item.ip === option.nextHop);
  if (unknown) {
    hops.push({ nodeId: unknown.id, label: unknown.label });
    return { device: null, hops, seen: branch.seen, status: "unknown-next-hop" };
  }
  hops.push({ nodeId: "", label: option.nextHop, note: "No link is drawn for this hop." });
  return { device: null, hops, seen: branch.seen, status: "unknown-next-hop" };
}

function moveTo(
  seen: string[],
  hops: TraceHop[],
  device: RouteTableDevice,
): { device: RouteTableDevice | null; hops: TraceHop[]; seen: string[]; status: TraceStatus | "open" } {
  if (seen.includes(device.name)) {
    return { device: null, hops: [...hops, { nodeId: device.id, label: device.name }], seen, status: "loop" };
  }
  return {
    device,
    hops: [...hops, { nodeId: device.id, label: device.name }],
    seen: [...seen, device.name],
    status: "open",
  };
}

function routeMessage(status: TraceStatus, address: string, destLabel: string, hops: TraceHop[], hopLimit: number): string {
  if (status === "delivered") return `Delivered to ${destLabel} using ${address}.`;
  if (status === "unknown-next-hop") return `Stopped at ${hops.at(-1)?.label || optionLabel(hops) || address}.`;
  if (status === "loop") return `The route loops at ${hops.at(-1)?.label ?? destLabel}.`;
  if (status === "hop-limit") return `The route stopped after ${hopLimit} hops.`;
  return `No route to ${address} from ${hops[0]?.label ?? "the source"}.`;
}

function optionLabel(hops: TraceHop[]): string {
  return hops.at(-1)?.nextHop ?? "";
}

function prefixLength(prefix: string): number | null {
  const length = Number(prefix.split("/")[1]);
  if (!Number.isInteger(length) || length < 0 || length > 32) return null;
  return length;
}

function prefixContains(prefix: string, ip: string): boolean {
  const length = prefixLength(prefix);
  const network = ipToInt(prefix.split("/")[0] ?? "");
  const addr = ipToInt(ip);
  if (length == null || network == null || addr == null) return false;
  if (length === 0) return true;
  const mask = (0xffffffff << (32 - length)) >>> 0;
  return (network & mask) === (addr & mask);
}

function ipToInt(ip: string): number | null {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return (((parts[0] ?? 0) * 256 + (parts[1] ?? 0)) * 256 + (parts[2] ?? 0)) * 256 + (parts[3] ?? 0);
}

function numberEdges(edges: readonly { from: string; to: string }[]): { from: string; to: string; n: number }[] {
  const seen = new Map<string, number>();
  return edges.map((edge) => {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    return { from: edge.from, to: edge.to, n };
  });
}
