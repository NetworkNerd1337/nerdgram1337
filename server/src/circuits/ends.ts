/**
 * A circuit's A and Z ends checked against the library: the devices and ports
 * in its rack elevations, and the cabling in its cable maps that carries the
 * circuit. A name that could mean more than one device is left alone. These
 * functions touch no disk.
 */
import type { CableEnd, CableMapDocument } from "../cableMap/model.js";
import { normalizeRackPath } from "../ipplans/model.js";
import { sameName } from "../racks/layout.js";
import type { RackElevationDocument } from "../racks/model.js";
import { portKey } from "../racks/portLinks.js";
import { portDeviceKey } from "../racks/ports.js";
import { circuitKey, runCircuit } from "../strandCircuits.js";
import type { FindTarget } from "../valueFind.js";
import { rowName } from "./grid.js";
import type { Circuit, CircuitInventoryDocument, CircuitWarning } from "./model.js";

/** A named device in a rack elevation. */
export type EndDevice = {
  name: string;
  rack: string;
  /** The rack elevation, as a library path, and its name. */
  path: string;
  elevation: string;
  deviceId: string;
  /** What the rack elevation calls its place: its site, building, and own name. */
  sites: string[];
  /** Port names recorded on the device. */
  ports: string[];
};

/** One end of a cable run or fiber cable that carries a circuit, on a device that is known. */
export type CablingEnd = {
  path: string;
  /** The cable, such as `Cable C-12`. */
  where: string;
  target?: FindTarget;
  /** The device's place in `devices`. */
  device: number;
  port: string;
};

export type CircuitEnds = {
  devices: EndDevice[];
  /** Cabling ends by `circuitKey`. */
  cabling: Record<string, CablingEnd[]>;
};

/** A circuit warning with the document that explains it. */
export type CircuitEndWarning = CircuitWarning & { link?: { label: string; path: string; target?: FindTarget } };

export const NO_CIRCUIT_ENDS: CircuitEnds = { devices: [], cabling: {} };

type Loaded<T> = { path: string; name: string; document: T };
type NamedEnd = Pick<CableEnd, "panel" | "rack" | "port">;

function key(value: string): string {
  return value.trim().toLowerCase();
}

/** Index devices by name. */
function byName(devices: readonly EndDevice[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  devices.forEach((device, index) => out.set(key(device.name), [...(out.get(key(device.name)) ?? []), index]));
  return out;
}

/** The devices in these rack elevations, and the cabling in these cable maps that carries each circuit. */
export function circuitEnds(elevations: readonly Loaded<RackElevationDocument>[], maps: readonly Loaded<CableMapDocument>[]): CircuitEnds {
  const devices: EndDevice[] = [];
  for (const { path, name, document } of elevations) {
    const ports = new Map<string, string[]>();
    for (const port of document.ports) {
      if (!port.name.trim()) continue;
      const id = portDeviceKey(port.rack, port.device);
      const list = ports.get(id);
      if (list) list.push(port.name.trim());
      else ports.set(id, [port.name.trim()]);
    }
    const sites = [document.fields.site, document.fields.building, name].map((text) => (text ?? "").trim()).filter(Boolean);
    for (const device of document.devices) {
      if (!device.name.trim()) continue;
      devices.push({
        name: device.name.trim(),
        rack: device.rack.trim(),
        path,
        elevation: name.trim() || path,
        deviceId: device.id,
        sites,
        ports: ports.get(portDeviceKey(device.rack, device.name)) ?? [],
      });
    }
  }
  const names = byName(devices);
  const cabling = new Map<string, CablingEnd[]>();
  for (const { path, document } of maps) {
    const linked = new Set((document.rackElevations ?? []).map((link) => key(normalizeRackPath(link))));
    const add = (circuit: string, end: NamedEnd, where: string, target?: FindTarget) => {
      const found = (names.get(key(end.panel)) ?? []).filter((index) => {
        const device = devices[index]!;
        if (linked.size > 0 && !linked.has(key(device.path))) return false;
        return !end.rack.trim() || !device.rack || sameName(end.rack, device.rack);
      });
      if (found.length !== 1) return;
      const id = circuitKey(circuit);
      cabling.set(id, [...(cabling.get(id) ?? []), { path, where, ...(target ? { target } : {}), device: found[0]!, port: end.port.trim() }]);
    };
    for (const run of document.runs) {
      const { circuit } = runCircuit(document, run);
      if (!circuit || key(run.status) === "abandoned") continue;
      const label = run.label.trim();
      for (const end of [run.source, run.destination]) add(circuit, end, `Cable ${label || run.id}`, label ? { cable: label } : undefined);
    }
    for (const trunk of document.trunks) {
      const carried = new Set((document.strands ?? []).filter((item) => item.trunkId === trunk.id && item.circuit.trim()).map((item) => item.circuit.trim()));
      for (const circuit of carried) {
        for (const panel of [trunk.sourcePanel, trunk.destinationPanel]) {
          add(circuit, { panel, rack: "", port: "" }, `Fiber cable ${trunk.label.trim() || trunk.id}`, { fiberCable: trunk.id });
        }
      }
    }
  }
  return { devices, cabling: Object.fromEntries(cabling) };
}

const SIDES = ["a", "z"] as const;
type Side = (typeof SIDES)[number];

/** Whether a rack elevation covers the place an end names. A blank site could be any of them. */
function siteCovered(site: string, sites: ReadonlySet<string>): boolean {
  return !site.trim() || sites.has(key(site));
}

/** The one device a name means at a site, or -1 when it is none or several. */
function placeOf(ends: CircuitEnds, names: ReadonlyMap<string, number[]>, name: string, site: string): number {
  const all = names.get(key(name)) ?? [];
  const here = site.trim() ? all.filter((index) => ends.devices[index]!.sites.some((item) => sameName(item, site))) : [];
  const found = here.length > 0 ? here : all;
  return found.length === 1 ? found[0]! : -1;
}

/** Shortest device name looked for inside a demarc's text. */
const MIN_DEMARC_NAME = 3;

/** Names from the rack elevations that a demarc's text holds as whole words, longest first. */
function namesIn(text: string, names: readonly string[]): string[] {
  let rest = key(text);
  const out: string[] = [];
  for (const name of names) {
    const at = rest.indexOf(name);
    if (at < 0) continue;
    const word = /[\p{L}\p{N}_-]/u;
    if (word.test(rest[at - 1] ?? " ") || word.test(rest[at + name.length] ?? " ")) continue;
    out.push(name);
    // A longer name is not also counted as the shorter one inside it.
    rest = `${rest.slice(0, at)} ${rest.slice(at + name.length)}`;
  }
  return out;
}

function list(items: readonly string[]): string {
  const shown = [...new Set(items)];
  return shown.length > 3 ? `${shown.slice(0, 3).join(", ")}, and ${shown.length - 3} more` : shown.join(", ");
}

/**
 * Warnings for circuit ends that do not fit the library. A disconnected
 * circuit is not checked, and neither is an end at a site that no rack
 * elevation covers.
 */
export function circuitEndWarnings(doc: Pick<CircuitInventoryDocument, "circuits">, ends: CircuitEnds): CircuitEndWarning[] {
  if (ends.devices.length === 0) return [];
  const names = byName(ends.devices);
  const demarcNames = [...names.keys()].filter((name) => name.length >= MIN_DEMARC_NAME).sort((a, b) => b.length - a.length);
  const sites = new Set(ends.devices.flatMap((device) => device.sites.map(key)));
  const unknown = new Map<string, { name: string; first: string; circuits: Set<string> }>();
  const out: CircuitEndWarning[] = [];

  const checkEnd = (circuit: Circuit, label: string, side: Side) => {
    const name = circuit[`${side}Device`].trim();
    const site = circuit[`${side}Site`];
    const port = circuit[`${side}Port`].trim();
    const demarc = circuit[`${side}Demarc`];
    const letter = side.toUpperCase();
    const cabling = ends.cabling[circuitKey(circuit.circuitId)] ?? [];

    if (name && !names.has(key(name))) {
      if (siteCovered(site, sites)) {
        const found = unknown.get(key(name)) ?? { name, first: circuit.id, circuits: new Set<string>() };
        found.circuits.add(label);
        unknown.set(key(name), found);
      }
    } else if (name && port) {
      const index = placeOf(ends, names, name, site);
      const device = ends.devices[index];
      if (device) {
        if (device.ports.length > 0 && !device.ports.some((item) => portKey(item) === portKey(port))) {
          out.push({
            circuitId: circuit.id,
            message: `${letter} port ${port} for ${label} is not a port on ${device.name}.`,
            link: { label: "Open in rack elevation", path: device.path, target: { view: "devices", row: device.deviceId, field: "name" } },
          });
        }
        // Both ends can be on one device, so a landing on either port fits.
        const mine = SIDES.filter((item) => sameName(circuit[`${item}Device`], name)).map((item) => portKey(circuit[`${item}Port`]));
        const landings = cabling.filter((item) => item.device === index && item.port);
        const other = landings[0];
        if (other && !landings.some((item) => mine.includes(portKey(item.port)))) {
          out.push({
            circuitId: circuit.id,
            message: `${letter} port for ${label} is ${port}, but its cabling lands on ${device.name} ${list(landings.map((item) => item.port))}.`,
            link: { label: `Open ${other.where}`, path: other.path, ...(other.target ? { target: other.target } : {}) },
          });
        }
      }
    }

    if (cabling.length === 0 || !demarc.trim()) return;
    const named = namesIn(demarc, demarcNames).map((item) => placeOf(ends, names, item, site));
    if (named.length === 0 || named.includes(-1) || cabling.some((item) => named.includes(item.device))) return;
    // Cabling at this site shows the path is drawn here. With none, it may just not be drawn yet.
    const paths = new Set(named.map((index) => ends.devices[index]!.path));
    const here = cabling.filter((item) => paths.has(ends.devices[item.device]!.path));
    const first = here[0];
    if (!first) return;
    out.push({
      circuitId: circuit.id,
      message: `${letter} demarc for ${label} names ${list(named.map((index) => ends.devices[index]!.name))}, but its cabling only reaches ${list(here.map((item) => ends.devices[item.device]!.name))}.`,
      link: { label: `Open ${first.where}`, path: first.path, ...(first.target ? { target: first.target } : {}) },
    });
  };

  doc.circuits.forEach((circuit, index) => {
    if (key(circuit.status) === "disconnected") return;
    const label = rowName(circuit, index);
    for (const side of SIDES) checkEnd(circuit, label, side);
  });
  const missing = [...unknown.values()].map(({ name, first, circuits }) => ({
    circuitId: first,
    message: `${name} is in no rack elevation. Used by ${list([...circuits])}.`,
  }));
  return [...missing, ...out];
}

/** Device names to suggest for an end, sorted, each once. */
export function endDeviceNames(ends: CircuitEnds): string[] {
  const names = new Map<string, string>();
  for (const device of ends.devices) if (!names.has(key(device.name))) names.set(key(device.name), device.name);
  return [...names.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Ports recorded on the device an end names. Empty when the name is unknown or could be several devices. */
export function endDevicePorts(ends: CircuitEnds, circuit: Circuit, side: Side): string[] {
  const name = circuit[`${side}Device`];
  return name.trim() ? (ends.devices[placeOf(ends, byName(ends.devices), name, circuit[`${side}Site`])]?.ports ?? []) : [];
}
