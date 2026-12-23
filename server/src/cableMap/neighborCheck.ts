/**
 * A cable map compared with CDP or LLDP output that someone pasted or saved.
 *
 * Each neighbor is looked up by its port, the recorded cabling is followed
 * through patch panels, strands, and splices to the next device, and the two
 * ends are compared. Nothing connects to a device, and these functions touch
 * no disk and change nothing.
 */
import { Cabling, Devices, type RunEnd, type RunItem } from "../impact.js";
import { isMacAddress, normalizeInterface } from "../neighbors/normalize.js";
import type { NeighborKind, NormalizedNeighbor } from "../neighbors/types.js";
import { portKey } from "../racks/portLinks.js";
import type { FindSource } from "../valueFind.js";
import type { CableRun } from "./model.js";

/** In the order they are listed. The last two say what the output cannot, so they are not differences. */
export const NEIGHBOR_FINDING_KINDS = ["different", "port", "missing", "no-port", "incomplete", "unnamed", "unseen"] as const;
export type NeighborFindingKind = (typeof NEIGHBOR_FINDING_KINDS)[number];

/** Findings listed before the rest are counted. */
export const MAX_NEIGHBOR_FINDINGS = 500;

export type NeighborFinding = {
  kind: NeighborFindingKind;
  /** The line of the output the neighbor starts on. 0 for a cable the output does not show. */
  line: number;
  device: string;
  port: string;
  /** Blank when the port reports no neighbor. */
  neighbor: string;
  neighborPort: string;
  /** The cable the finding is about, and the map it is in. Blank when no cable is recorded. */
  cable: string;
  path: string;
  message: string;
};

export type NeighborComparison = {
  /** The devices whose output was read. */
  devices: string[];
  neighbors: number;
  matched: number;
  differences: number;
  /** Recorded cables whose port reports no neighbor. */
  unseen: number;
  findings: NeighborFinding[];
  /** Findings past the limit. */
  more: number;
  notes: string[];
};

/** What the browser, the API, and MCP return. */
export type NeighborCheckResult = { path: string; protocol: NeighborKind } & NeighborComparison & { summary: string };

type Verdict = { kind: "match" | Exclude<NeighborFindingKind, "missing" | "unseen">; item: RunItem; near: RunEnd; far: RunEnd | null };
type Candidate = { item: RunItem; end: RunEnd };
type Lookup = Map<string, Candidate[]>;

/** The closest reading of a port with more than one cable or far end wins. */
const VERDICT_ORDER: readonly Verdict["kind"][] = ["match", "no-port", "unnamed", "port", "different", "incomplete"];

export function isDifference(kind: NeighborFindingKind): boolean {
  return kind !== "unseen" && kind !== "unnamed";
}

function isAddress(name: string): boolean {
  return isMacAddress(name) || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(name.trim()) || /^[\da-f]*:[\da-f:.]*$/i.test(name.trim());
}

/** What two spellings of a host share: the part before the first dot. */
function hostKey(name: string): string {
  const lower = name.trim().toLowerCase();
  return isAddress(lower) ? lower : (lower.split(".")[0] ?? lower);
}

/** `core-sw1` is `core-sw1.example.com`. Two different full names are two devices. */
function sameHost(left: string, right: string): boolean {
  const a = left.trim().toLowerCase();
  const b = right.trim().toLowerCase();
  if (a === b) return a !== "";
  if (isAddress(a) || isAddress(b) || (a.includes(".") && b.includes("."))) return false;
  return hostKey(a) === hostKey(b);
}

/** A Junos port without its unit: LLDP reports either `ge-0/0/1` or `ge-0/0/1.0`. */
function linkPort(name: string): string {
  return portKey(name).replace(/^([a-z]{2,3}-\d+\/\d+\/\d+(?::\d+)?)\.\d+$/, "$1");
}

/**
 * Whether a neighbor's port is an interface name that can differ from the
 * recorded one. A host may give a MAC address, a description, or an index.
 */
function comparablePort(reported: string, recorded: string): boolean {
  const name = normalizeInterface(reported);
  if (name.isMac || !/^[a-z-]*\d[\d/.:-]*$/.test(name.key)) return false;
  return !/^\d+$/.test(name.key) || /^\d+$/.test(portKey(recorded));
}

function place(name: string, port: string): string {
  return port.trim() ? `${name} ${port.trim()}` : name;
}

function cableName(item: RunItem): string {
  return item.run.label.trim() || item.run.id;
}

function count(total: number, one: string, many: string): string {
  return `${total} ${total === 1 ? one : many}`;
}

/**
 * Mark what two cables meet on as a patch panel when no rack elevation gives
 * its role. The side is often left blank in a schedule, and a device's port
 * takes one cable. A device in the output is never a panel.
 */
function markPanels(runs: readonly { run: CableRun; ends: RunEnd[] }[], isDevice: (name: string) => boolean): void {
  const cables = new Map<string, Set<string>>();
  const panels = new Set<string>();
  for (const { run, ends } of runs) {
    if (run.status.trim().toLowerCase() === "abandoned") continue;
    for (const { node, port } of ends) {
      if (node.panel || !portKey(port) || node.known?.device.role.trim() || isDevice(node.name)) continue;
      const id = `${node.id}\n${portKey(port)}`;
      const on = cables.get(id) ?? new Set<string>();
      // Strands of one fiber cable are one cable.
      on.add(run.trunkId ? `trunk ${run.trunkId}` : `run ${run.id}`);
      cables.set(id, on);
      if (on.size > 1) panels.add(node.id);
    }
  }
  for (const { ends } of runs) for (const { node } of ends) if (panels.has(node.id)) node.panel = true;
}

/** Compare the neighbors with one cable map. `sources` holds the library's cable maps and rack elevations. */
export function compareNeighbors(mapPath: string, links: readonly NormalizedNeighbor[], reporters: readonly string[], sources: readonly FindSource[]): NeighborComparison {
  const named = new Map<string, string[]>();
  for (const name of [...reporters, ...links.flatMap((link) => [link.localDevice, link.remoteDevice])]) {
    const names = named.get(hostKey(name));
    if (!names) named.set(hostKey(name), [name]);
    else if (!names.includes(name)) names.push(name);
  }
  const inOutput = (name: string) => (named.get(hostKey(name)) ?? []).some((item) => sameHost(item, name));
  const devices = new Devices(sources.filter((source) => source.kind === "racks"));
  const cabling = new Cabling(sources.filter((source) => source.kind === "cablemap"), devices, (runs) => markPanels(runs, inOutput));

  const onHost: Lookup = new Map();
  /** By device and port. A cable with the port left blank is under a blank port. */
  const onPort: Lookup = new Map();
  const add = (map: Lookup, id: string, candidate: Candidate) => {
    const list = map.get(id);
    if (list) list.push(candidate);
    else map.set(id, [candidate]);
  };
  for (const item of cabling.runs.values()) {
    if (item.retired) continue;
    for (const end of item.ends) {
      if (end.node.panel) continue;
      add(onHost, hostKey(end.node.name), { item, end });
      add(onPort, `${hostKey(end.node.name)}\n${linkPort(end.port)}`, { item, end });
    }
  }
  const cablesOn = (device: string) => (onHost.get(hostKey(device)) ?? []).filter(({ end }) => sameHost(end.node.name, device));
  const atPort = (device: string, port: string) => (onPort.get(`${hostKey(device)}\n${linkPort(port)}`) ?? []).filter(({ end }) => sameHost(end.node.name, device));
  /** This map's cables, or another map's when this one has none there. */
  const own = (list: Candidate[]) => {
    const mine = list.filter(({ item }) => item.map.path === mapPath);
    return mine.length > 0 ? mine : list;
  };
  const at = (device: string, port: string) => (linkPort(port) ? own(atPort(device, port)) : []);

  /** Cables that a neighbor was already compared with. */
  const compared = new Set<string>();
  /** The devices a cable leads to, or the last panel when its path stops there. */
  const farEnds = ({ item, end }: Candidate): { ends: RunEnd[]; stops: RunEnd | null; path: Set<string> } => {
    const path = cabling.follow([item.id], []).runs;
    const all = [...path].flatMap((id) => cabling.runs.get(id)!.ends).filter((other) => other !== end);
    const panels = all.filter((other) => other.node.panel);
    const cablesThere = (other: RunEnd) => panels.filter((panel) => panel.node.id === other.node.id && portKey(panel.port) === portKey(other.port)).length;
    return { ends: all.filter((other) => !other.node.panel), stops: panels.filter((other) => !portKey(other.port) || cablesThere(other) === 1).at(-1) ?? panels.at(-1) ?? null, path };
  };
  const judge = (candidates: Candidate[], device: string, port: string): Verdict | null => {
    const verdicts = candidates.flatMap((candidate): Verdict[] => {
      const { ends, stops, path } = farEnds(candidate);
      for (const id of path) compared.add(id);
      const base = { item: candidate.item, near: candidate.end };
      if (ends.length === 0) return [{ ...base, kind: "incomplete", far: stops }];
      return ends.map((far): Verdict => {
        if (!sameHost(far.node.name, device)) return { ...base, kind: isAddress(device) ? "unnamed" : "different", far };
        if (!portKey(far.port)) return { ...base, kind: "no-port", far };
        const same = linkPort(far.port) === linkPort(port) || !comparablePort(port, far.port);
        return { ...base, kind: same ? "match" : "port", far };
      });
    });
    return verdicts.sort((a, b) => VERDICT_ORDER.indexOf(a.kind) - VERDICT_ORDER.indexOf(b.kind))[0] ?? null;
  };
  const compare = (link: NormalizedNeighbor): Verdict | null => {
    const local = judge(at(link.localDevice, link.localPort), link.remoteDevice, link.remotePort);
    if (local) return local;
    const remote = comparablePort(link.remotePort, link.remotePort) ? judge(at(link.remoteDevice, link.remotePort), link.localDevice, link.localPort) : null;
    if (remote) return remote;
    // A cable between the two that leaves the port out.
    for (const candidate of own(atPort(link.localDevice, ""))) {
      const far = farEnds(candidate).ends.find((end) => sameHost(end.node.name, link.remoteDevice));
      if (!far || (portKey(far.port) && comparablePort(link.remotePort, far.port) && linkPort(far.port) !== linkPort(link.remotePort))) continue;
      return { kind: "no-port", item: candidate.item, near: candidate.end, far };
    }
    return null;
  };

  const findings: NeighborFinding[] = [];
  const notes: string[] = [];
  let matched = 0;
  let elsewhere = 0;
  let shared = 0;
  const seen = new Set<string>();
  const ports = new Map<string, NormalizedNeighbor[]>();
  for (const link of links) {
    seen.add(`${hostKey(link.localDevice)}\n${linkPort(link.localPort)}`);
    seen.add(`${hostKey(link.remoteDevice)}\n${linkPort(link.remotePort)}`);
    const id = `${link.localDevice.toLowerCase()}\n${linkPort(link.localPort)}`;
    const list = ports.get(id);
    if (list) list.push(link);
    else ports.set(id, [link]);
  }
  for (const group of ports.values()) {
    const results = group.map((link) => ({ link, verdict: compare(link) }));
    // A phone or a hub puts several neighbors on one port. One that matches accounts for the cable.
    const match = results.find(({ verdict }) => verdict?.kind === "match") ?? results.find(({ verdict }) => verdict?.kind === "no-port");
    if (match) shared += results.length - 1;
    for (const { link, verdict } of match ? [match] : results) {
      if (verdict?.kind === "match") {
        matched += 1;
        if (verdict.item.map.path !== mapPath) elsewhere += 1;
        continue;
      }
      const sees = `${place(link.localDevice, link.localPort)} sees ${place(link.remoteDevice, link.remotePort)}.`;
      const base = { line: link.line, device: link.localDevice, port: link.localPort, neighbor: link.remoteDevice, neighborPort: link.remotePort };
      if (!verdict) {
        findings.push({ ...base, kind: "missing", cable: "", path: "", message: `${sees} No cable in use is recorded on either port.` });
        continue;
      }
      const cable = cableName(verdict.item);
      const records = `${cable} records ${recorded(verdict.near, verdict.far)}`;
      const says =
        verdict.kind === "incomplete"
          ? verdict.far
            ? `${cable} leads to ${place(verdict.far.node.name, verdict.far.port)}, and nothing is recorded past it.`
            : `${cable} has no device at the other end.`
          : verdict.kind === "unnamed"
            ? `${records}. The neighbor gives an address and no name, so the two cannot be compared.`
            : `${records}.`;
      findings.push({ ...base, kind: verdict.kind, cable, path: verdict.item.map.path, message: `${sees} ${says}` });
    }
  }

  const unseenPaths = new Set<string>();
  for (const device of reporters) {
    const cables = cablesOn(device);
    if (!cables.some(({ item }) => item.map.path === mapPath)) {
      notes.push(`This map has no cable in use on ${device}. Check that the name is spelled the same in the map.`);
    }
    for (const candidate of cables) {
      const { item, end } = candidate;
      if (item.map.path !== mapPath || compared.has(item.id) || !linkPort(end.port)) continue;
      if (item.run.status.trim().toLowerCase() === "planned" || seen.has(`${hostKey(device)}\n${linkPort(end.port)}`)) continue;
      const { ends, stops, path } = farEnds(candidate);
      const id = [...path].sort().join("\n\n");
      // One cable between two devices in the output is one finding.
      if (unseenPaths.has(id)) continue;
      unseenPaths.add(id);
      const cable = cableName(item);
      findings.push({
        kind: "unseen",
        line: 0,
        device,
        port: end.port,
        neighbor: "",
        neighborPort: "",
        cable,
        path: mapPath,
        message: `${cable} records ${recorded(end, ends[0] ?? stops)}. ${device} reports no neighbor on that port.`,
      });
    }
  }
  if (elsewhere > 0) notes.push(`${count(elsewhere, "matching link is", "matching links are")} recorded in another cable map.`);
  if (shared > 0) notes.push(`${count(shared, "neighbor shares", "neighbors share")} a port with one that is recorded, and ${shared === 1 ? "was" : "were"} not compared.`);

  findings.sort((a, b) => NEIGHBOR_FINDING_KINDS.indexOf(a.kind) - NEIGHBOR_FINDING_KINDS.indexOf(b.kind) || a.line - b.line);
  return {
    devices: [...reporters],
    neighbors: links.length,
    matched,
    differences: findings.filter((item) => isDifference(item.kind)).length,
    unseen: findings.filter((item) => item.kind === "unseen").length,
    findings: findings.slice(0, MAX_NEIGHBOR_FINDINGS),
    more: Math.max(0, findings.length - MAX_NEIGHBOR_FINDINGS),
    notes,
  };
}

/** `core-sw1 Gi1/0/2 to access-sw2, with no port` */
function recorded(near: RunEnd, far: RunEnd | null): string {
  const text = (end: RunEnd) => (end.port ? place(end.node.name, end.port) : `${end.node.name} with no port`);
  return far ? `${text(near)} to ${text(far)}` : text(near);
}

export function neighborSummary(result: Pick<NeighborComparison, "neighbors" | "matched" | "differences" | "unseen">): string {
  const parts = [`Read ${count(result.neighbors, "neighbor", "neighbors")}.`, `${result.matched} ${result.matched === 1 ? "matches" : "match"} the map.`];
  parts.push(result.differences === 0 ? "No differences." : `${count(result.differences, "difference", "differences")}.`);
  if (result.unseen > 0) parts.push(`${count(result.unseen, "recorded cable was", "recorded cables were")} not seen.`);
  return parts.join(" ");
}
