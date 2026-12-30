/**
 * Ports on the devices in a rack elevation. A port row names its device by
 * rack and name, the way a PDU names its rack. These functions touch no disk
 * and never contact a device: ports are typed, pasted, or imported.
 */
import { findRack, sameName } from "./layout.js";
import {
  RACK_TABLE_SPECS,
  blankRow,
  tableRowId,
  withRowField,
  type PortField,
  type RackDevice,
  type RackElevationDocument,
  type RackPort,
} from "./model.js";

/** Most ports one pattern can name. */
export const MAX_PORT_PATTERN = 1000;

/** Roles whose devices the Devices grid offers ports for before any are recorded. */
const PORT_ROLES = new Set(["router", "switch", "firewall", "load balancer", "server", "storage", "patch panel", "kvm or console", "optical"]);

export function roleHasPorts(role: string): boolean {
  return PORT_ROLES.has(role.trim().toLowerCase());
}

type DeviceRef = { rack: string; device: string };

/** The key a device's ports are found by: its rack and name, with case ignored. */
export function portDeviceKey(rack: string, device: string): string {
  return `${rack.trim().toLowerCase()}\n${device.trim().toLowerCase()}`;
}

export function portOnDevice(port: RackPort, device: Pick<RackDevice, "rack" | "name">): boolean {
  return device.name.trim() !== "" && portDeviceKey(port.rack, port.device) === portDeviceKey(device.rack, device.name);
}

/** Ports recorded on each device, keyed by `portDeviceKey`. */
export function portCounts(doc: Pick<RackElevationDocument, "ports">): Map<string, number> {
  const counts = new Map<string, number>();
  for (const port of doc.ports) {
    const key = portDeviceKey(port.rack, port.device);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** The ports on each device in table order, keyed by `portDeviceKey`. */
export function portsByDevice(doc: Pick<RackElevationDocument, "ports">): Map<string, RackPort[]> {
  const found = new Map<string, RackPort[]>();
  for (const port of doc.ports) {
    const key = portDeviceKey(port.rack, port.device);
    const list = found.get(key);
    if (list) list.push(port);
    else found.set(key, [port]);
  }
  return found;
}

/** Split on commas, semicolons, and line breaks that are not inside brackets. */
function splitPattern(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of text) {
    if (char === "[") depth += 1;
    if (char === "]") depth = Math.max(0, depth - 1);
    if (char === "\n" || (depth === 0 && (char === "," || char === ";"))) {
      parts.push(current);
      current = "";
      depth = 0;
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** `1` to `48`, keeping a leading zero such as `01`. Null when the range runs backwards or is too long. */
function numberRange(from: string, to: string): string[] | null {
  const start = Number(from);
  const end = Number(to);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start || end - start >= MAX_PORT_PATTERN) return null;
  const width = from.length > 1 && from.startsWith("0") ? from.length : 0;
  return Array.from({ length: end - start + 1 }, (_, index) => String(start + index).padStart(width, "0"));
}

/** The choices in one bracket, such as `1-2` or `1,3,5-8`. */
function bracketChoices(inner: string): string[] | null {
  const out: string[] = [];
  for (const item of inner.split(",").map((part) => part.trim())) {
    if (!item) return null;
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(item);
    if (!range) {
      out.push(item);
      continue;
    }
    const numbers = numberRange(range[1]!, range[2]!);
    if (!numbers) return null;
    out.push(...numbers);
  }
  return out;
}

function expandPart(part: string): string[] | null {
  const open = part.indexOf("[");
  if (open >= 0) {
    const close = part.indexOf("]", open);
    if (close < 0) return null;
    const choices = bracketChoices(part.slice(open + 1, close));
    const rest = expandPart(part.slice(close + 1));
    if (!choices || !rest || choices.length * rest.length > MAX_PORT_PATTERN) return null;
    const head = part.slice(0, open);
    return choices.flatMap((choice) => rest.map((tail) => `${head}${choice}${tail}`));
  }
  if (part.includes("]")) return null;
  const range = /^(.*?)(\d+)\s*-\s*(\d+)$/s.exec(part);
  // `ge-0` on its own is a name, so a range needs a number on both sides of the last hyphen.
  if (!range) return [part];
  const numbers = numberRange(range[2]!, range[3]!);
  return numbers ? numbers.map((number) => `${range[1]}${number}`) : null;
}

export type PortPattern = { names: string[]; error: string };

/**
 * Port names from a pattern: names and ranges separated by commas, such as
 * `Gi1/0/1-48, Te1/1/1-4`. Brackets hold a range anywhere in a name, such as
 * `Gi[1-2]/0/[1-24]`. A name given twice is kept once.
 */
export function expandPortNames(pattern: string): PortPattern {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const part of splitPattern(pattern)) {
    const expanded = expandPart(part);
    if (!expanded) return { names: [], error: `"${part}" is not a port range. Use a range such as Gi1/0/1-48.` };
    for (const name of expanded) {
      const key = name.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      names.push(name.trim());
    }
    if (names.length > MAX_PORT_PATTERN) return { names: [], error: `Add up to ${MAX_PORT_PATTERN} ports at a time.` };
  }
  return { names, error: "" };
}

/** The name after this one: `Gi1/0/48` gives `Gi1/0/49`. Blank when the name does not end in a number. */
export function nextPortName(name: string, taken: (name: string) => boolean): string {
  const match = /^(.*?)(\d+)$/s.exec(name.trim());
  if (!match) return "";
  const width = match[2]!.startsWith("0") ? match[2]!.length : 0;
  let number = Number(match[2]);
  if (!Number.isSafeInteger(number + MAX_PORT_PATTERN)) return "";
  let next: string;
  do {
    number += 1;
    next = `${match[1]}${String(number).padStart(width, "0")}`;
  } while (taken(next));
  return next;
}

/** Whether the device already lists this port name. */
export function portNameTaken(doc: Pick<RackElevationDocument, "ports">, at: DeviceRef): (name: string) => boolean {
  const key = portDeviceKey(at.rack, at.device);
  const names = new Set(doc.ports.filter((port) => portDeviceKey(port.rack, port.device) === key).map((port) => port.name.trim().toLowerCase()));
  return (name) => names.has(name.trim().toLowerCase());
}

/**
 * Add one row for each name to a device, after the ports it has. A name the
 * device already lists is skipped. `values` fills the other columns.
 */
export function addDevicePorts(
  doc: RackElevationDocument,
  at: DeviceRef,
  names: readonly string[],
  values: Partial<Record<PortField, string>> = {},
): { document: RackElevationDocument; added: string[]; skipped: number } {
  const taken = portNameTaken(doc, at);
  const fresh = names.filter((name) => !taken(name));
  const room = Math.max(0, RACK_TABLE_SPECS.ports.max - doc.ports.length);
  const ids = new Set(doc.ports.map((port) => port.id));
  const added: RackPort[] = [];
  let index = doc.ports.length;
  for (const name of fresh.slice(0, room)) {
    while (ids.has(tableRowId("ports", index))) index += 1;
    const id = tableRowId("ports", index);
    ids.add(id);
    let row = blankRow("ports", id);
    for (const [column, value] of Object.entries({ ...values, rack: at.rack.trim(), device: at.device.trim(), name })) {
      row = withRowField("ports", row, column, value);
    }
    added.push(row as RackPort);
  }
  const key = portDeviceKey(at.rack, at.device);
  const last = doc.ports.map((port) => portDeviceKey(port.rack, port.device)).lastIndexOf(key);
  const ports = [...doc.ports];
  ports.splice(last < 0 ? ports.length : last + 1, 0, ...added);
  return { document: added.length > 0 ? { ...doc, ports } : doc, added: added.map((row) => row.id), skipped: names.length - fresh.length };
}

/** The rack to fill in for a device name: the device's own rack, when only one device has the name. */
export function rackOfDevice(doc: Pick<RackElevationDocument, "devices">, name: string): string {
  if (!name.trim()) return "";
  const found = doc.devices.filter((device) => sameName(device.name, name));
  return found.length === 1 ? found[0]!.rack.trim() : "";
}

/**
 * Keep ports with their device after an edit that renames a device or moves
 * it to another rack. Devices are matched by row. When another row still has
 * the old rack and name, the ports stay with that one.
 */
export function followDevicePorts(before: RackElevationDocument, after: RackElevationDocument): RackElevationDocument {
  if (after.ports.length === 0 || before.devices === after.devices) return after;
  const next = new Map(after.devices.map((device) => [device.id, device]));
  const moves = new Map<string, DeviceRef | null>();
  for (const device of before.devices) {
    if (!device.name.trim()) continue;
    const key = portDeviceKey(device.rack, device.name);
    const now = next.get(device.id);
    if (!now?.name.trim()) continue;
    if (portDeviceKey(now.rack, now.name) === key) moves.set(key, null);
    else if (!moves.has(key)) moves.set(key, { rack: now.rack.trim(), device: now.name.trim() });
  }
  if (![...moves.values()].some(Boolean)) return after;
  return {
    ...after,
    ports: after.ports.map((port) => {
      const move = moves.get(portDeviceKey(port.rack, port.device));
      return move ? { ...port, rack: move.rack, device: move.device } : port;
    }),
  };
}

/** A VLAN ID from 1 to 4094, or null. */
export function readVlan(value: string): number | null {
  const match = /^(?:vlan\s*)?(\d{1,4})$/i.exec(value.trim());
  const id = match ? Number(match[1]) : 0;
  return id >= 1 && id <= 4094 ? id : null;
}

export type VlanRange = { from: number; to: number };

/** VLANs from text such as `10,20-30`. `all` and `none` give no ranges. Null when a part is not a VLAN. */
export function readVlanList(value: string): VlanRange[] | null {
  const text = value.trim();
  if (!text || /^(all|none)$/i.test(text)) return [];
  const out: VlanRange[] = [];
  for (const part of text.replace(/\s*-\s*/g, "-").split(/[,;\s]+/).filter(Boolean)) {
    const [first = "", last = first, ...rest] = part.split("-");
    const from = readVlan(first);
    const to = readVlan(last);
    if (from === null || to === null || to < from || rest.length > 0) return null;
    out.push({ from, to });
  }
  return out;
}

export type PortProblem = { rowId: string; message: string };

/** How a port reads in a sentence: `core-sw1 Gi1/0/1`. */
export function portLabel(port: Pick<RackPort, "device" | "name">): string {
  return [port.device, port.name].map((part) => part.trim()).filter(Boolean).join(" ");
}

/** Warnings about the ports themselves. Ports of one unknown device share a warning. */
export function portProblems(doc: RackElevationDocument): PortProblem[] {
  const problems: PortProblem[] = [];
  const known = new Set(doc.devices.filter((device) => device.name.trim()).map((device) => portDeviceKey(device.rack, device.name)));
  const unknown = new Map<string, { port: RackPort; count: number }>();
  const seen = new Set<string>();
  doc.ports.forEach((port, index) => {
    const key = portDeviceKey(port.rack, port.device);
    const name = port.name.trim();
    const label = portLabel(port) || `Port row ${index + 1}`;
    if (!port.device.trim()) {
      problems.push({ rowId: port.id, message: name ? `Port ${name} on row ${index + 1} has no device.` : `Port row ${index + 1} has no device.` });
    } else if (!known.has(key)) {
      const entry = unknown.get(key);
      if (entry) entry.count += 1;
      else unknown.set(key, { port, count: 1 });
    }
    if (!name) {
      problems.push({ rowId: port.id, message: `Port row ${index + 1}${port.device.trim() ? ` on ${port.device.trim()}` : ""} has no port name.` });
    } else if (port.device.trim()) {
      const portKey = `${key}\n${name.toLowerCase()}`;
      if (seen.has(portKey)) problems.push({ rowId: port.id, message: `${label} is listed more than once.` });
      seen.add(portKey);
    }
    if (port.vlan.trim() && readVlan(port.vlan) === null) {
      problems.push({ rowId: port.id, message: `${label}: VLAN "${port.vlan.trim()}" is not a number from 1 to 4094.` });
    }
    if (readVlanList(port.taggedVlans) === null) {
      problems.push({ rowId: port.id, message: `${label}: tagged VLANs "${port.taggedVlans.trim()}" are not a list such as 10,20-30.` });
    }
  });
  for (const { port, count } of unknown.values()) {
    const rack = port.rack.trim();
    const where = rack ? (findRack(doc, rack) ? ` in ${rack}` : ` in ${rack}, which is not in the Racks grid`) : " with no rack";
    problems.push({
      rowId: port.id,
      message: `${count} ${count === 1 ? "port names" : "ports name"} ${port.device.trim()}${where}. No device in the Devices grid matches.`,
    });
  }
  return problems;
}
