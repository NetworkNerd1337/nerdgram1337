/**
 * Device where used and rename, on disk. The usage scan reads the library and
 * changes nothing. A rename writes the rack elevation first, then each
 * document that uses the device, and skips any that someone is editing or
 * that changed while it ran. Every write keeps a revision.
 */
import { writeCableMap } from "./cableMap/store.js";
import { writeCircuitInventory } from "./circuits/store.js";
import {
  deviceUsage,
  nameIsShared,
  renameInDocument,
  renameInElevation,
  type DeviceRename,
  type DeviceRenameResult,
  type DeviceUsage,
  type ScopedRename,
} from "./deviceUsage.js";
import { writeFile } from "./fsStore.js";
import { writeIpPlan } from "./ipplans/store.js";
import { isPathLocked } from "./locks.js";
import { sameName } from "./racks/layout.js";
import type { RackElevationDocument } from "./racks/model.js";
import { portUsage, type PortUsage } from "./racks/portLinks.js";
import { readRackElevation, writeRackElevation } from "./racks/store.js";
import { writeRunbook } from "./runbooks/store.js";
import { httpFail } from "./storage.js";
import { FIND_KINDS, type FindSource } from "./valueFind.js";
import { readLibrarySources } from "./valueFindStore.js";

const MAX_CHANGES = 500;
const MAX_PATHS = 5000;
const MAX_NAME_LENGTH = 200;

/** The device name a request asks for, or blank for all. */
function knownDevice(elevation: { path: string; document: RackElevationDocument }, device: unknown): string {
  const only = typeof device === "string" ? device.trim() : "";
  if (only && !elevation.document.devices.some((item) => sameName(item.name, only))) {
    throw httpFail(404, `${elevation.path} has no device named ${only.slice(0, MAX_NAME_LENGTH)}.`, "not_found");
  }
  return only;
}

/** The elevation's devices with the documents that use each. `device` keeps one name. */
export async function readDeviceUsage(elevationPath: string, device: unknown = ""): Promise<DeviceUsage> {
  const elevation = await readRackElevation(elevationPath);
  const only = knownDevice(elevation, device);
  return deviceUsage(elevation.path, elevation.document, await readLibrarySources(FIND_KINDS), only);
}

/** The device ports in the elevation, with the cable runs and circuits on each. `device` keeps one name. */
export async function readPortUsage(elevationPath: string, device: unknown = ""): Promise<PortUsage> {
  const elevation = await readRackElevation(elevationPath);
  const only = knownDevice(elevation, device);
  return readPortLinks(elevation.path, elevation.document, only);
}

/** Port links for a document already in hand. An elevation with no ports reads nothing else. */
export async function readPortLinks(elevationPath: string, document: RackElevationDocument, only = ""): Promise<PortUsage> {
  const sources = document.ports.length > 0 ? await readLibrarySources(["cablemap", "circuits"]) : [];
  return portUsage(elevationPath, document, sources, only);
}

/** Validate renames from a request body. A change to the same text is dropped. */
export function parseDeviceRenames(value: unknown): DeviceRename[] {
  if (!Array.isArray(value) || value.length === 0) throw httpFail(400, "changes is required", "invalid");
  if (value.length > MAX_CHANGES) throw httpFail(400, `At most ${MAX_CHANGES} changes at a time.`, "invalid");
  const changes: DeviceRename[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    const record = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const from = typeof record.from === "string" ? record.from.trim() : "";
    const to = typeof record.to === "string" ? record.to.trim() : "";
    if (!from || !to) throw httpFail(400, "Each change needs the old and the new device name.", "invalid");
    if (from.length > MAX_NAME_LENGTH || to.length > MAX_NAME_LENGTH) {
      throw httpFail(400, `A device name is at most ${MAX_NAME_LENGTH} characters here.`, "invalid");
    }
    if (/[\r\n]/.test(to)) throw httpFail(400, "A device name is one line.", "invalid");
    if (record.rack != null && typeof record.rack !== "string") throw httpFail(400, "rack must be a rack name.", "invalid");
    const rack = typeof record.rack === "string" ? record.rack.trim() : undefined;
    let paths: string[] | undefined;
    if (record.paths != null) {
      if (!Array.isArray(record.paths) || record.paths.length > MAX_PATHS || record.paths.some((path) => typeof path !== "string")) {
        throw httpFail(400, "paths must be a list of library paths.", "invalid");
      }
      paths = record.paths as string[];
    }
    const id = `${from.toLowerCase()}\n${rack?.toLowerCase() ?? ""}`;
    if (seen.has(id)) throw httpFail(400, `${from} is changed more than once.`, "invalid");
    seen.add(id);
    if (from !== to) changes.push({ from, to, ...(rack !== undefined ? { rack } : {}), ...(paths ? { paths } : {}) });
  }
  return changes;
}

/** Work out which device each change is about. The elevation may hold the old name, or the new one when an editor saved it first. */
function scopeRenames(elevationPath: string, elevation: RackElevationDocument, changes: readonly DeviceRename[]): ScopedRename[] {
  return changes.map((change) => {
    const inRack = (name: string) =>
      elevation.devices.filter((device) => sameName(device.name, name) && (change.rack === undefined || sameName(device.rack, change.rack)));
    const found = [inRack(change.from), inRack(change.to)].find((list) => list.length > 0);
    if (!found) {
      throw httpFail(404, `${elevationPath} has no device named ${change.from}${change.rack ? ` in rack ${change.rack}` : ""}.`, "not_found");
    }
    const rack = change.rack ?? found[0]!.rack.trim();
    if (change.rack === undefined && found.some((device) => !sameName(device.rack, rack))) {
      throw httpFail(400, `More than one rack holds a device named ${change.from}. Send its rack too.`, "ambiguous");
    }
    return { ...change, scope: { name: change.from, rack, shared: nameIsShared(elevation, change.from, rack) } };
  });
}

async function writeSource(source: FindSource, expectedHash: string): Promise<void> {
  const options = { expectedHash };
  switch (source.kind) {
    case "diagram":
      await writeFile(source.path, source.source, options);
      return;
    case "cablemap":
      await writeCableMap(source.path, source.document, options);
      return;
    case "circuits":
      await writeCircuitInventory(source.path, source.document, options);
      return;
    case "runbook":
      await writeRunbook(source.path, source.document, options);
      return;
    case "racks":
      await writeRackElevation(source.path, source.document, options);
      return;
    case "ipplan":
      await writeIpPlan(source.path, source.document, options);
  }
}

/**
 * Rename devices in the rack elevation and in the documents that use them.
 * When the elevation cannot be saved, nothing else is changed.
 */
export async function renameDevices(elevationPath: string, changes: readonly DeviceRename[]): Promise<DeviceRenameResult> {
  const elevation = await readRackElevation(elevationPath);
  const result: DeviceRenameResult = { updated: [], skippedLocked: [], skippedChanged: [], skippedInvalid: [] };
  if (changes.length === 0) return result;
  const scoped = scopeRenames(elevation.path, elevation.document, changes);
  const sources = await readLibrarySources(FIND_KINDS);
  const own = renameInElevation(elevation.path, elevation.document, scoped);
  if (own) {
    const written = await writeRackElevation(elevation.path, own, { expectedHash: elevation.hash });
    result.updated.push(written.path);
  }
  for (const source of sources) {
    const next = renameInDocument(elevation.path, elevation.document, source, scoped);
    if (!next) continue;
    if (await isPathLocked(source.path, false)) {
      result.skippedLocked.push(source.path);
      continue;
    }
    try {
      await writeSource(next, source.hash);
      result.updated.push(source.path);
    } catch (err) {
      const { code, status } = err as { code?: string; status?: number };
      if (code === "conflict" || code === "missing" || code === "locked" || code === "exists" || code === "not_found") {
        result.skippedChanged.push(source.path);
      } else if (status === 400 || status === 413) {
        result.skippedInvalid.push(source.path);
      } else throw err;
    }
  }
  return result;
}
