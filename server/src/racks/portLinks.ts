/**
 * What a rack elevation's device ports connect to: the cable runs and
 * circuits in the library that name a device and one of its ports. Nothing is
 * stored in the rack elevation, and these functions touch no disk.
 */
import { devicePortRefs, nameIsShared, type DevicePortRef } from "../deviceUsage.js";
import { normalizeInterface } from "../neighbors/normalize.js";
import type { FindSource, FindTarget } from "../valueFind.js";
import type { RackDevice, RackElevationDocument, RackPort } from "./model.js";
import { portDeviceKey } from "./ports.js";

/** One cable run or circuit on a port. */
export type PortLink = {
  kind: "cablemap" | "circuits";
  path: string;
  name: string;
  /** The row, such as `Cable C-12` or `Circuit EXA-100`. */
  where: string;
  /** The other end, such as `PP-01 3`. Blank when the row does not say. */
  far: string;
  target?: FindTarget;
  /** An abandoned run or a disconnected circuit. It does not use the port. */
  retired?: true;
};

export type PortUse = { portId: string; rack: string; device: string; name: string; links: PortLink[] };

export type PortLinkWarning = {
  rack: string;
  device: string;
  message: string;
  /** The document to open to fix it. */
  link: PortLink;
};

export type PortUsage = { path: string; ports: PortUse[]; warnings: PortLinkWarning[] };

/** Port names shown in one warning before the rest are counted. */
const SHOWN_NAMES = 5;

/** Ports match across common spellings: `Gi1/0/1` is `GigabitEthernet1/0/1`, and panel port `01` is `Port 1`. */
export function portKey(name: string): string {
  const key = normalizeInterface(name).key.replace(/^port(?=\d)/, "");
  return /^\d+$/.test(key) ? key.replace(/^0+(?=\d)/, "") : key;
}

function linkOf(source: FindSource, ref: DevicePortRef): PortLink {
  return {
    kind: source.kind === "circuits" ? "circuits" : "cablemap",
    path: source.path,
    name: source.name.trim() || source.path,
    where: ref.where,
    far: ref.far,
    ...(ref.target ? { target: ref.target } : {}),
    ...(ref.retired ? { retired: true as const } : {}),
  };
}

function listNames(names: readonly string[]): string {
  const more = names.length - SHOWN_NAMES;
  return names.slice(0, SHOWN_NAMES).join(", ") + (more > 0 ? `, and ${more} more` : "");
}

type OnPort = { ref: DevicePortRef; link: PortLink; cable: string };

/** Whether these cables are too many for the port. A patch panel port takes one on the front and one on the rear. */
function overfull(cables: readonly OnPort[], panel: boolean): boolean {
  if (!panel) return cables.length > 1;
  const sides = cables.map((item) => item.ref.side).filter(Boolean);
  return cables.length > 2 || new Set(sides).size < sides.length;
}

/**
 * Every recorded port with the cable runs and circuits on it. Warnings cover
 * only devices with ports recorded: a run or circuit on a port the device does
 * not list, more than one cable on one port, and a port marked Free that is in use. An abandoned run or a
 * disconnected circuit is listed and never warned about. `only` keeps one
 * device name.
 */
export function portUsage(path: string, doc: RackElevationDocument, sources: Iterable<FindSource>, only = ""): PortUsage {
  const wanted = only.trim().toLowerCase();
  const devices = new Map<string, { device: RackDevice; ports: Map<string, PortUse> }>();
  for (const device of doc.devices) {
    const name = device.name.trim();
    const key = portDeviceKey(device.rack, name);
    if (name && (!wanted || name.toLowerCase() === wanted) && !devices.has(key)) devices.set(key, { device, ports: new Map() });
  }
  const ports: PortUse[] = [];
  const addPort = (port: RackPort) => {
    const home = devices.get(portDeviceKey(port.rack, port.device));
    const key = portKey(port.name);
    if (!home || !key || home.ports.has(key)) return;
    const use: PortUse = { portId: port.id, rack: port.rack.trim(), device: port.device.trim(), name: port.name.trim(), links: [] };
    home.ports.set(key, use);
    ports.push(use);
  };
  doc.ports.forEach(addPort);
  if (ports.length === 0) return { path, ports, warnings: [] };

  const warnings: PortLinkWarning[] = [];
  const markedFree = new Set(doc.ports.filter((port) => port.status.trim().toLowerCase() === "free").map((port) => port.id));
  const inUse = new Map<PortUse, PortLink>();
  const cables = new Map<PortUse, Map<string, OnPort>>();
  for (const source of sources) {
    if (source.kind !== "cablemap" && source.kind !== "circuits") continue;
    const unknown = new Map<string, { device: RackDevice; names: Map<string, string>; link: PortLink }>();
    for (const { device, ref } of devicePortRefs(path, doc, source)) {
      const home = devices.get(portDeviceKey(device.rack, device.name));
      if (!home || home.ports.size === 0) continue;
      const link = linkOf(source, ref);
      const key = portKey(ref.port);
      const use = home.ports.get(key);
      if (!use) {
        // A circuit names no rack, so with a shared name the port may be on the other device.
        if (ref.retired || (source.kind === "circuits" && nameIsShared(doc, device.name, device.rack))) continue;
        const id = portDeviceKey(device.rack, device.name);
        const found = unknown.get(id) ?? { device, names: new Map<string, string>(), link };
        if (!found.names.has(key)) found.names.set(key, ref.port);
        unknown.set(id, found);
        continue;
      }
      if (!use.links.some((item) => item.path === link.path && item.where === link.where && item.far === link.far && item.retired === link.retired)) use.links.push(link);
      const unsure = source.kind === "circuits" && nameIsShared(doc, device.name, device.rack);
      if (!ref.retired && !unsure && !inUse.has(use)) inUse.set(use, link);
      if (source.kind !== "cablemap" || ref.retired) continue;
      const on = cables.get(use) ?? new Map<string, OnPort>();
      // Strands of one fiber cable are one cable, and so is one Cable ID drawn in two maps.
      const cable = ref.trunkId ? `${source.path}\n${ref.trunkId}` : ref.where.toLowerCase();
      if (!on.has(cable)) on.set(cable, { ref, link, cable });
      cables.set(use, on);
    }
    for (const { device, names, link } of unknown.values()) {
      const list = [...names.values()];
      const name = device.name.trim();
      warnings.push({
        rack: device.rack.trim(),
        device: name,
        message: `${link.name} uses ${list.length === 1 ? "a port" : `${list.length} ports`} that ${name} does not list: ${listNames(list)}.`,
        link,
      });
    }
  }
  for (const [use, link] of inUse) {
    if (markedFree.has(use.portId)) warnings.push({ rack: use.rack, device: use.device, message: `${use.device} ${use.name} is marked Free, but ${link.where} in ${link.name} is on it.`, link });
  }
  for (const use of ports) {
    const on = [...(cables.get(use)?.values() ?? [])];
    const role = devices.get(portDeviceKey(use.rack, use.device))?.device.role ?? "";
    if (!overfull(on, role.trim().toLowerCase() === "patch panel")) continue;
    warnings.push({
      rack: use.rack,
      device: use.device,
      message: `${use.device} ${use.name} has ${on.length} cables: ${listNames(on.map((item) => item.ref.where.replace(/^Cable /, "")))}.`,
      link: on.at(-1)!.link,
    });
  }
  return { path, ports, warnings };
}
