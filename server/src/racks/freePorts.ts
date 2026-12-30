/**
 * Find a free port in one rack elevation. The editor, the automation API, the
 * CLI, and MCP share this search. It reads what is recorded, never a device,
 * and touches no disk.
 */
import type { RackElevationDocument, RackPort } from "./model.js";
import { portKey, type PortLink, type PortUsage } from "./portLinks.js";
import { portDeviceKey } from "./ports.js";
import { sameName } from "./layout.js";

/** Most ports one search lists. `total` counts them all. */
export const MAX_FREE_PORTS = 500;

export type FreePortQuery = {
  /** A device name. Blank is any device. */
  device?: string;
  rack?: string;
  type?: string;
  speed?: string;
  /** The PoE level the port needs, such as `PoE+`. A higher level matches too. */
  poe?: string;
};

export type FoundPort = { id: string; rack: string; device: string; name: string; type: string; speed: string; poe: string; vlan: string; description: string };

export type FreePorts = {
  /** Free ports by rack, device, and port name, at most MAX_FREE_PORTS. */
  ports: FoundPort[];
  total: number;
  /** Ports marked Free that a cable or an active circuit is on. */
  checks: (FoundPort & { link: PortLink })[];
  /** Matching ports with a cable or an active circuit, other than those in `checks`. */
  inUse: number;
  /** Matching ports with nothing on them that another status leaves out, such as Reserved, with a count. */
  leftOut: { status: string; count: number }[];
  /** Matching ports whose cables and circuits are not known, such as a name that is not saved yet. */
  unchecked: number;
};

const POE_LEVELS = ["off", "poe", "poe+", "poe++"];

function poeLevel(value: string): number {
  return POE_LEVELS.indexOf(value.trim().toLowerCase().replace(/\s+/g, ""));
}

/** `10G`, `10 G`, and `10Gbps` are one speed. */
function speedKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, "").replace(/(bit\/s|b\/s|bps|be|b)$/, "");
}

function matches(port: RackPort, query: FreePortQuery): boolean {
  if (query.device?.trim() && !sameName(port.device, query.device)) return false;
  if (query.rack?.trim() && !sameName(port.rack, query.rack)) return false;
  if (query.type?.trim() && !sameName(port.type, query.type)) return false;
  if (query.speed?.trim() && speedKey(port.speed) !== speedKey(query.speed)) return false;
  if (query.poe?.trim()) {
    const wanted = poeLevel(query.poe);
    if (wanted < 0 ? !sameName(port.poe, query.poe) : wanted === 0 ? poeLevel(port.poe) > 0 : poeLevel(port.poe) < wanted) return false;
  }
  return true;
}

function idOf(port: Pick<RackPort, "rack" | "device" | "name">): string {
  return `${portDeviceKey(port.rack, port.device)}\n${portKey(port.name)}`;
}

/**
 * Ports whose status is Free or blank, with no cable in use and no active
 * circuit on them. `usage` holds the cables and circuits, as last saved, so a
 * port it does not know is counted in `unchecked` and never offered.
 */
export function findFreePorts(doc: Pick<RackElevationDocument, "ports">, usage: PortUsage, query: FreePortQuery = {}): FreePorts {
  const uses = new Map(usage.ports.map((use) => [idOf(use), use.links]));
  // A port listed twice is one port. It is free only when every row says so.
  const statuses = new Map<string, string>();
  for (const port of doc.ports) {
    const status = port.status.trim();
    if (status && !sameName(status, "free")) statuses.set(idOf(port), status);
  }
  const seen = new Set<string>();
  const ports: FoundPort[] = [];
  const checks: FreePorts["checks"] = [];
  const leftOut = new Map<string, { status: string; count: number }>();
  let inUse = 0;
  let unchecked = 0;
  for (const port of doc.ports) {
    const id = idOf(port);
    if (!port.name.trim() || !matches(port, query) || seen.has(id)) continue;
    seen.add(id);
    const links = uses.get(id);
    if (!links) {
      unchecked += 1;
      continue;
    }
    const status = statuses.get(id) ?? "";
    const link = links.find((item) => !item.retired);
    const found: FoundPort = {
      id: port.id,
      rack: port.rack.trim(),
      device: port.device.trim(),
      name: port.name.trim(),
      type: port.type.trim(),
      speed: port.speed.trim(),
      poe: port.poe.trim(),
      vlan: port.vlan.trim(),
      description: port.description.trim(),
    };
    if (link) {
      if (!status && port.status.trim()) checks.push({ ...found, link });
      else inUse += 1;
    } else if (status) {
      const row = leftOut.get(status.toLowerCase()) ?? { status, count: 0 };
      row.count += 1;
      leftOut.set(status.toLowerCase(), row);
    } else ports.push(found);
  }
  const order = (a: FoundPort, b: FoundPort) =>
    a.rack.localeCompare(b.rack, undefined, { numeric: true }) || a.device.localeCompare(b.device, undefined, { numeric: true }) || a.name.localeCompare(b.name, undefined, { numeric: true });
  return { ports: ports.sort(order).slice(0, MAX_FREE_PORTS), total: ports.length, checks: checks.sort(order), inUse, leftOut: [...leftOut.values()].sort((a, b) => b.count - a.count), unchecked };
}

/** `12 Active, 4 Reserved` */
export function leftOutText(leftOut: FreePorts["leftOut"]): string {
  return leftOut.map((item) => `${item.count} ${item.status}`).join(", ");
}

/** What the search did not offer, one sentence each. */
export function freePortNotes(found: FreePorts): string[] {
  const notes: string[] = [];
  const count = (total: number) => `${total} ${total === 1 ? "port" : "ports"}`;
  if (found.leftOut.length > 0) notes.push(`Left out by status, with nothing recorded on them: ${leftOutText(found.leftOut)}.`);
  if (found.leftOut.some((item) => sameName(item.status, "active"))) notes.push("A new port starts as Active. Set its Status to Free, or clear it, when nothing uses it.");
  if (found.inUse > 0) notes.push(`${count(found.inUse)} ${found.inUse === 1 ? "has" : "have"} a cable or an active circuit.`);
  if (found.unchecked > 0) notes.push(`${count(found.unchecked)} could not be checked for cables, so ${found.unchecked === 1 ? "it is" : "they are"} not offered. A new or renamed port is checked once it is saved, and only when its device is in the Devices table.`);
  return notes;
}
