/**
 * Where a rack elevation's devices are used, and a rename of a device in the
 * documents that use it.
 *
 * A device is known by its name. Diagram elements carry `device:<name>` tags,
 * plan hosts and circuits name a device, a cable end names a patch panel, and
 * a runbook step can target one. Names match with case ignored. Notes, node
 * labels, hostnames, and other free text are not read or changed. These
 * functions touch no disk.
 */
import { closureMatchesEnd } from "./cableMap/fiber.js";
import type { CableEnd, CableMapDocument, CableRun, FiberTrunk } from "./cableMap/model.js";
import type { Circuit } from "./circuits/model.js";
import { deviceTag, deviceTagId, mapLayerTags, tagTokenSpans } from "./diagramLayers.js";
import { linkedDocuments } from "./linkedDocuments.js";
import { normalizeRackPath } from "./ipplans/model.js";
import { sameName } from "./racks/layout.js";
import { followDevicePorts } from "./racks/ports.js";
import type { RackDevice, RackElevationDocument } from "./racks/model.js";
import { stepLabel, stepNumbers } from "./runbooks/model.js";
import { FIND_KINDS, type FindKind, type FindSource, type FindTarget } from "./valueFind.js";

/** Most uses listed for one device in one document. `count` holds the full number. */
export const MAX_DEVICE_USES = 20;

/** One place that names a device. */
export type DeviceUse = {
  /** The row or part of the document, such as `Cable C-12` or `Line 14`. */
  where: string;
  /** The field, such as `A device`. */
  field: string;
  target?: FindTarget;
};

export type DeviceDocumentUse = {
  kind: FindKind;
  path: string;
  name: string;
  count: number;
  /** The first 20 places. */
  uses: DeviceUse[];
  /** Whether a rename that names no `paths` changes this document. False when the name could mean another device, or the record is finished. */
  suggested: boolean;
};

export type DeviceUsageRow = {
  deviceId: string;
  name: string;
  rack: string;
  /** Another rack in this elevation holds a device with the same name. */
  shared: boolean;
  documents: DeviceDocumentUse[];
};

export type DeviceUsage = { path: string; devices: DeviceUsageRow[] };

/** One device rename. `rack` picks one of several devices with the name. `paths` limits the documents. */
export type DeviceRename = { from: string; to: string; rack?: string; paths?: string[] };

export type DeviceRenameResult = {
  updated: string[];
  /** Someone is editing it. */
  skippedLocked: string[];
  /** It changed, moved, or was locked while this ran. */
  skippedChanged: string[];
  /** It does not save as it stands, such as a plan with an overlap that has no approval. */
  skippedInvalid: string[];
};

/** The device a name stands for, with what tells it apart from others of the same name. */
export type DeviceScope = { name: string; rack: string; shared: boolean };

export type RefEnd = Pick<CableEnd, "rack" | "building" | "floor" | "room">;
type DeviceRef = DeviceUse & { value: string; end?: RefEnd; onPort?: PortRef };

/** The port a cable end or circuit end names, and what is at the other end. */
type PortRef = {
  port: string;
  /** `front` or `rear` when a cable end says which. */
  side: string;
  far: string;
  /** The fiber cable a run is a strand of. Blank for a run of its own. */
  trunkId: string;
  /** An abandoned run or a disconnected circuit. */
  retired: boolean;
  target?: FindTarget;
};

const PLACE_FIELDS = ["building", "floor", "room"] as const;
const BLANK_END: RefEnd = { rack: "", building: "", floor: "", room: "" };

/** The rack elevations a document links. Null for a kind that cannot link one. */
function rackLinks(source: FindSource): readonly string[] | null {
  if (source.kind === "diagram") return linkedDocuments(source.source, "rackElevations");
  if (source.kind === "cablemap") return source.document.rackElevations ?? [];
  if (source.kind === "ipplan") return source.document.rackElevations;
  return null;
}

/** `linked`: it links this elevation. `named`: it links none, so a name is all there is. Null: it links only others. */
function linkState(source: FindSource, elevationPath: string): "linked" | "named" | null {
  const links = rackLinks(source);
  if (!links || links.length === 0) return "named";
  const wanted = normalizeRackPath(elevationPath).toLowerCase();
  return links.some((link) => normalizeRackPath(link).toLowerCase() === wanted) ? "linked" : null;
}

function joinWords(...parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(" ");
}

function runPort(run: CableRun, near: CableEnd, far: CableEnd, target?: FindTarget): PortRef {
  const side = near.side.trim().toLowerCase();
  return {
    port: near.port.trim(),
    side: side === "front" || side === "rear" ? side : "",
    far: joinWords(far.panel || far.rack, far.port) || far.outlet.trim(),
    trunkId: run.trunkId.trim(),
    retired: run.status.trim().toLowerCase() === "abandoned",
    ...(target ? { target } : {}),
  };
}

function circuitPort(circuit: Circuit, end: "a" | "z"): PortRef {
  const far = end === "a" ? "z" : "a";
  return {
    port: circuit[`${end}Port`].trim(),
    side: "",
    far: joinWords(circuit[`${far}Device`], circuit[`${far}Port`]) || circuit[`${far}Site`].trim(),
    trunkId: "",
    retired: circuit.status.trim().toLowerCase() === "disconnected",
    target: { row: circuit.id, field: `${end}Port` },
  };
}

/** A fiber cable's panel end has no rack of its own. A run patched to it says which rack the panel is in. */
export function trunkEnd(doc: CableMapDocument, trunk: FiberTrunk, side: "source" | "destination"): RefEnd {
  const panel = side === "source" ? trunk.sourcePanel : trunk.destinationPanel;
  const run = doc.runs.find((item) => item.trunkId === trunk.id && item[side].rack.trim() && sameName(item[side].panel, panel));
  return run?.[side] ?? BLANK_END;
}

/**
 * Visit every field that names a device. `next` returns the new text, or null
 * to leave the field alone. Returns the document, the same object when
 * nothing changed.
 */
function mapDeviceRefs(source: FindSource, next: (ref: DeviceRef) => string | null): FindSource {
  let changed = false;
  const visit = (ref: DeviceRef): string => {
    const value = ref.value.trim() ? next(ref) : null;
    if (value == null || value === ref.value) return ref.value;
    changed = true;
    return value;
  };
  switch (source.kind) {
    case "diagram": {
      // Both walk the same tag lines in source order, so the nth token here is the nth tag there.
      const spans = tagTokenSpans(source.source);
      let index = 0;
      const result = mapLayerTags(source.source, (tag) => {
        const line = spans[index++]?.line;
        const name = deviceTagId(tag);
        if (name == null) return tag;
        const value = visit({ where: line ? `Line ${line}` : "Diagram", field: "Device tag", value: name, ...(line ? { target: { line } } : {}) });
        return value === name ? tag : deviceTag(value);
      });
      return changed ? { ...source, source: result.source } : source;
    }
    case "cablemap": {
      const doc = source.document;
      const runs = doc.runs.map((run) => {
        const at = { where: `Cable ${run.label.trim() || run.id}`, ...(run.label.trim() ? { target: { cable: run.label.trim() } } : {}) };
        const from = visit({ ...at, field: "A end panel", value: run.source.panel, end: run.source, onPort: runPort(run, run.source, run.destination, at.target) });
        const to = visit({ ...at, field: "Z end panel", value: run.destination.panel, end: run.destination, onPort: runPort(run, run.destination, run.source, at.target) });
        if (from === run.source.panel && to === run.destination.panel) return run;
        return { ...run, source: { ...run.source, panel: from }, destination: { ...run.destination, panel: to } };
      });
      const trunks = doc.trunks.map((trunk) => {
        const at = { where: `Fiber cable ${trunk.label.trim() || trunk.id}`, target: { fiberCable: trunk.id } };
        const end = (side: "source" | "destination", field: string) => {
          const value = side === "source" ? trunk.sourcePanel : trunk.destinationPanel;
          // An end that names a splice point is not a patch panel.
          if ((doc.closures ?? []).some((closure) => closureMatchesEnd(closure, value))) return value;
          return visit({ ...at, field, value, end: trunkEnd(doc, trunk, side) });
        };
        const from = end("source", "A end");
        const to = end("destination", "Z end");
        return from === trunk.sourcePanel && to === trunk.destinationPanel ? trunk : { ...trunk, sourcePanel: from, destinationPanel: to };
      });
      return changed ? { ...source, document: { ...doc, runs, trunks } } : source;
    }
    case "circuits": {
      const circuits = source.document.circuits.map((circuit) => {
        const where = `Circuit ${circuit.circuitId.trim() || circuit.id}`;
        const a = visit({ where, field: "A device", value: circuit.aDevice, target: { row: circuit.id, field: "aDevice" }, onPort: circuitPort(circuit, "a") });
        const z = visit({ where, field: "Z device", value: circuit.zDevice, target: { row: circuit.id, field: "zDevice" }, onPort: circuitPort(circuit, "z") });
        return a === circuit.aDevice && z === circuit.zDevice ? circuit : { ...circuit, aDevice: a, zDevice: z };
      });
      return changed ? { ...source, document: { ...source.document, circuits } } : source;
    }
    case "ipplan": {
      const hosts = (source.document.hosts ?? []).map((host) => {
        const where = `Host ${host.address.trim() || host.id}`;
        const device = visit({ where, field: "Device", value: host.device, target: { view: "hosts", row: host.id, field: "device" } });
        return device === host.device ? host : { ...host, device };
      });
      return changed ? { ...source, document: { ...source.document, hosts } } : source;
    }
    case "runbook": {
      const numbers = stepNumbers(source.document.steps);
      const steps = source.document.steps.map((step) => {
        const target = visit({
          where: stepLabel(step, numbers),
          field: "Target or CI",
          value: step.target,
          target: { view: "steps", row: step.id, field: "target" },
        });
        return target === step.target ? step : { ...step, target };
      });
      return changed ? { ...source, document: { ...source.document, steps } } : source;
    }
    case "racks": {
      const devices = source.document.devices.map((device) => {
        const where = device.rack.trim() ? `Rack ${device.rack.trim()}` : "Devices";
        const name = visit({ where, field: "Name", value: device.name, target: { view: "devices", row: device.id, field: "name" } });
        return name === device.name ? device : { ...device, name };
      });
      return changed ? { ...source, document: followDevicePorts(source.document, { ...source.document, devices }) } : source;
    }
    case "site":
      // A package links documents. It names no devices.
      return source;
  }
}

/** Whether a field that holds the device's name means this device. */
function refersTo(ref: DeviceRef, scope: DeviceScope, linked: boolean, elevation: RackElevationDocument): boolean {
  const { end } = ref;
  if (!end) return true;
  const place = PLACE_FIELDS.every((field) => {
    const mine = end[field].trim();
    const theirs = elevation.fields[field]?.trim() ?? "";
    return !mine || !theirs || sameName(mine, theirs);
  });
  if (!place) return false;
  if (end.rack.trim() && scope.rack.trim()) return sameName(end.rack, scope.rack);
  // One side names no rack. Patch panel names repeat, so take the name alone only in a map that links this elevation.
  return linked && !scope.shared;
}

/** Whether a rename changes this document unless told otherwise. */
function suggestedFor(source: FindSource, shared: boolean): boolean {
  if (source.kind === "racks") return false;
  // A cable end was matched by its rack, so a shared name is not a doubt there.
  if (source.kind === "cablemap") return true;
  if (source.kind === "runbook" && source.document.fields.outcome.trim()) return false;
  return !shared;
}

function key(name: string): string {
  return name.trim().toLowerCase();
}

/** Whether a rack other than `rack` holds a device with this name. */
export function nameIsShared(elevation: RackElevationDocument, name: string, rack: string): boolean {
  return elevation.devices.some((device) => sameName(device.name, name) && !sameName(device.rack, rack));
}

/** Whether a name in a document means one device. `end` is the cable end that gives it. */
export type DeviceMatcher = (source: FindSource, name: string, end?: RefEnd) => boolean;

export function deviceMatcher(elevationPath: string, elevation: RackElevationDocument, device: RackDevice): DeviceMatcher {
  const scope: DeviceScope = { name: device.name, rack: device.rack, shared: nameIsShared(elevation, device.name, device.rack) };
  return (source, name, end) => {
    if (!sameName(name, device.name)) return false;
    const link = linkState(source, elevationPath);
    return link !== null && refersTo({ where: "", field: "", value: name, ...(end ? { end } : {}) }, scope, link === "linked", elevation);
  };
}

const KIND_ORDER = new Map<FindKind, number>(FIND_KINDS.map((kind, index) => [kind, index]));

/** Every named device in the elevation, in device order, with the documents that use it. `only` keeps one name. */
export function deviceUsage(
  elevationPath: string,
  elevation: RackElevationDocument,
  sources: Iterable<FindSource>,
  only = "",
): DeviceUsage {
  const rows: DeviceUsageRow[] = [];
  const byName = new Map<string, DeviceUsageRow[]>();
  for (const device of elevation.devices) {
    const name = device.name.trim();
    if (!name || (only && !sameName(name, only))) continue;
    const rack = device.rack.trim();
    const row = { deviceId: device.id, name, rack, shared: nameIsShared(elevation, name, rack), documents: [] };
    rows.push(row);
    byName.set(key(name), [...(byName.get(key(name)) ?? []), row]);
  }
  if (rows.length === 0) return { path: elevationPath, devices: rows };
  for (const source of sources) {
    if (source.path === elevationPath) continue;
    const link = linkState(source, elevationPath);
    if (!link) continue;
    const found = new Map<DeviceUsageRow, DeviceDocumentUse>();
    mapDeviceRefs(source, (ref) => {
      for (const row of byName.get(key(ref.value)) ?? []) {
        if (!refersTo(ref, row, link === "linked", elevation)) continue;
        let use = found.get(row);
        if (!use) {
          use = { kind: source.kind, path: source.path, name: source.name, count: 0, uses: [], suggested: suggestedFor(source, row.shared) };
          found.set(row, use);
        }
        use.count += 1;
        if (use.uses.length < MAX_DEVICE_USES) use.uses.push({ where: ref.where, field: ref.field, ...(ref.target ? { target: ref.target } : {}) });
      }
      return null;
    });
    for (const [row, use] of found) row.documents.push(use);
  }
  for (const row of rows) {
    row.documents.sort((a, b) => (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) || a.path.localeCompare(b.path));
  }
  return { path: elevationPath, devices: rows };
}

export type DevicePortRef = PortRef & { where: string };

/** Each cable end and circuit end in the document that names a device in this elevation and a port on it. */
export function devicePortRefs(
  elevationPath: string,
  elevation: RackElevationDocument,
  source: FindSource,
): { device: RackDevice; ref: DevicePortRef }[] {
  const link = linkState(source, elevationPath);
  if (!link) return [];
  const byName = new Map<string, { device: RackDevice; scope: DeviceScope }[]>();
  for (const device of elevation.devices) {
    if (!device.name.trim()) continue;
    const scope = { name: device.name, rack: device.rack, shared: nameIsShared(elevation, device.name, device.rack) };
    byName.set(key(device.name), [...(byName.get(key(device.name)) ?? []), { device, scope }]);
  }
  const out: { device: RackDevice; ref: DevicePortRef }[] = [];
  mapDeviceRefs(source, (ref) => {
    if (!ref.onPort?.port) return null;
    for (const { device, scope } of byName.get(key(ref.value)) ?? []) {
      if (refersTo(ref, scope, link === "linked", elevation)) out.push({ device, ref: { ...ref.onPort, where: ref.where } });
    }
    return null;
  });
  return out;
}

/** A rename with the device it is about worked out. */
export type ScopedRename = DeviceRename & { scope: DeviceScope };

function wants(change: ScopedRename, source: FindSource): boolean {
  return change.paths ? change.paths.includes(source.path) : suggestedFor(source, change.scope.shared);
}

/**
 * The document with every rename that applies to it, or null when none does.
 * All changes read the old names, so two devices can swap names.
 */
export function renameInDocument(
  elevationPath: string,
  elevation: RackElevationDocument,
  source: FindSource,
  changes: readonly ScopedRename[],
): FindSource | null {
  if (source.path === elevationPath) return null;
  const link = linkState(source, elevationPath);
  if (!link) return null;
  const active = changes.filter((change) => wants(change, source));
  if (active.length === 0) return null;
  const next = mapDeviceRefs(source, (ref) => {
    const change = active.find((item) => sameName(item.from, ref.value) && refersTo(ref, item.scope, link === "linked", elevation));
    return change ? change.to : null;
  });
  return next === source ? null : next;
}

/** The elevation with its own device rows renamed, or null when no row changes. A change whose `paths` leaves the elevation out skips it. */
export function renameInElevation(
  elevationPath: string,
  elevation: RackElevationDocument,
  changes: readonly ScopedRename[],
): RackElevationDocument | null {
  const active = changes.filter((change) => !change.paths || change.paths.includes(elevationPath));
  let changed = false;
  const devices = elevation.devices.map((device) => {
    const change = active.find((item) => sameName(item.from, device.name) && sameName(item.scope.rack, device.rack));
    if (!change || change.to === device.name) return device;
    changed = true;
    return { ...device, name: change.to };
  });
  return changed ? followDevicePorts(elevation, { ...elevation, devices }) : null;
}
