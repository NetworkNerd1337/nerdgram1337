/**
 * A cable map's schedule checked against the rack elevations it links, and a
 * rack elevation's patch panels counted against the cable maps that link it.
 * Matching is by rack name and RU. Building, floor, and room narrow it when
 * both the cable end and the rack elevation fill them in. Nothing is changed.
 */
import { devicesInRack, findRack, itemSpan, rackUnits, readWhole, sameName, spanLabel } from "../racks/layout.js";
import type { Rack, RackDevice, RackElevationDocument } from "../racks/model.js";
import type { CableEnd, CableMapDocument, CableRun } from "./model.js";
import type { RunbookTargetUse } from "../runbooks/targets.js";

/** A rack elevation a cable map links, read from the library. */
export type LinkedElevation = { path: string; document: RackElevationDocument };

export type CableRackWarning = { runId: string; message: string };

const END_NAME = { source: "A end", destination: "Z end" } as const;

/** The site fields an end and a rack elevation both carry. */
const PLACE_FIELDS = ["building", "floor", "room"] as const;

/** A rack in a linked elevation that a cable end can name. */
type RackHome = { elevation: RackElevationDocument; rack: Rack };

function runName(run: CableRun): string {
  return run.label.trim() || run.id;
}

/** False when the end and the elevation both name a building, floor, or room, and they differ. */
function samePlace(end: CableEnd, elevation: RackElevationDocument): boolean {
  return PLACE_FIELDS.every((field) => {
    const mine = end[field].trim();
    const theirs = elevation.fields[field]?.trim() ?? "";
    return !mine || !theirs || sameName(mine, theirs);
  });
}

/** Every linked rack the end names, narrowed by building, floor, and room. */
function rackHomes(end: CableEnd, elevations: readonly LinkedElevation[]): RackHome[] {
  const homes: RackHome[] = [];
  for (const { document } of elevations) {
    if (!samePlace(end, document)) continue;
    const rack = findRack(document, end.rack);
    if (rack) homes.push({ elevation: document, rack });
  }
  return homes;
}

/** An RU as people write it: `12`, `U12`, or `RU12`. Null when it is not a whole unit. */
export function readRu(value: string): number | null {
  return readWhole(value.trim().replace(/^r?u\s*/i, ""));
}

/** Whether a device covers the rail label `unit`. */
function covers(home: RackHome, device: RackDevice, unit: number): boolean {
  const span = itemSpan(home.rack, rackUnits(home.elevation, home.rack), device.position, device.heightU || "1");
  return span != null && unit >= span.firstLabel && unit <= span.lastLabel;
}

/**
 * Schedule warnings against the linked rack elevations: a rack none of them
 * lists, and an RU where the rack has no device or patch panel. A blank rack
 * or an RU that is not a whole unit is not checked. No links, no warnings.
 */
export function cableRackWarnings(doc: CableMapDocument, elevations: readonly LinkedElevation[]): CableRackWarning[] {
  if (elevations.length === 0) return [];
  const warnings: CableRackWarning[] = [];
  for (const run of doc.runs) {
    for (const side of ["source", "destination"] as const) {
      const end = run[side];
      const rack = end.rack.trim();
      if (!rack) continue;
      const homes = rackHomes(end, elevations);
      if (homes.length === 0) {
        warnings.push({ runId: run.id, message: `${runName(run)}: rack ${rack} at the ${END_NAME[side]} is not in the linked rack elevations.` });
        continue;
      }
      const unit = readRu(end.ru);
      if (unit == null) continue;
      const used = homes.some((home) => devicesInRack(home.elevation, home.rack).some((device) => covers(home, device, unit)));
      if (!used) {
        warnings.push({
          runId: run.id,
          message: `${runName(run)}: ${rack} U${unit} at the ${END_NAME[side]} has no device or patch panel in the linked rack elevations.`,
        });
      }
    }
  }
  return warnings;
}

/** One cable map's use of a patch panel. */
export type PanelMapUse = { path: string; name: string; ports: number };

/** A patch panel in a rack elevation and the ports the linked cable maps land on it. */
export type PanelPortUse = {
  deviceId: string;
  name: string;
  rack: string;
  /** Rail labels, such as `U40` or `U40–U41`. Blank when the panel has no place. */
  units: string;
  /** Distinct ports in use across the cable maps, sorted. */
  ports: string[];
  maps: PanelMapUse[];
};

/** The cable maps that link a rack elevation, and each patch panel's ports they use. */
export type RackCableUse = {
  path: string;
  maps: { path: string; name: string }[];
  panels: PanelPortUse[];
  /** Change runbooks with a step that targets this rack elevation. */
  runbooks?: RunbookTargetUse[];
};

function isPatchPanel(device: RackDevice): boolean {
  return sameName(device.role, "Patch panel");
}

/** Whether a cable end lands on this panel: same rack, and the panel name or an RU inside it. */
function landsOn(end: CableEnd, elevation: RackElevationDocument, device: RackDevice, rack: Rack | undefined): boolean {
  if (!end.rack.trim() || !sameName(end.rack, device.rack) || !samePlace(end, elevation)) return false;
  if (end.panel.trim() && device.name.trim() && sameName(end.panel, device.name)) return true;
  const unit = readRu(end.ru);
  return unit != null && rack != null && covers({ elevation, rack }, device, unit);
}

/**
 * Patch panels in the rack elevation, each with the distinct ports the cable
 * maps use on it. A run that names no port counts toward no port. Ports
 * compare with case ignored. Panels are in device order.
 */
export function patchPanelPortUse(elevation: RackElevationDocument, maps: readonly { path: string; document: CableMapDocument }[]): PanelPortUse[] {
  const out: PanelPortUse[] = [];
  for (const device of elevation.devices.filter(isPatchPanel)) {
    const rack = findRack(elevation, device.rack);
    const span = rack ? itemSpan(rack, rackUnits(elevation, rack), device.position, device.heightU || "1") : null;
    const all = new Map<string, string>();
    const uses: PanelMapUse[] = [];
    for (const map of maps) {
      const ports = new Set<string>();
      for (const run of map.document.runs) {
        for (const end of [run.source, run.destination]) {
          const port = end.port.trim();
          if (!port || !landsOn(end, elevation, device, rack)) continue;
          ports.add(port.toLowerCase());
          if (!all.has(port.toLowerCase())) all.set(port.toLowerCase(), port);
        }
      }
      if (ports.size > 0) uses.push({ path: map.path, name: map.document.name, ports: ports.size });
    }
    out.push({
      deviceId: device.id,
      name: device.name.trim() || device.id,
      rack: device.rack.trim(),
      units: span ? spanLabel(span) : "",
      ports: [...all.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      maps: uses,
    });
  }
  return out;
}
