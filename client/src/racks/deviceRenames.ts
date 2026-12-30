import type { DeviceDocumentUse, DeviceRename, DeviceRenameResult, DeviceUsage } from "../../../server/src/deviceUsage.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";

/** One device that other documents use and that an edit renames. */
export type UsedDeviceRename = {
  deviceId: string;
  from: string;
  to: string;
  rack: string;
  /** Another rack holds a device with the old name. */
  shared: boolean;
  /** The rack of a device that already has the new name, or null. */
  taken: string | null;
  documents: DeviceDocumentUse[];
};

function same(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The first device this edit renames, used elsewhere or not, or blank. */
export function renamedDevice(before: RackElevationDocument, after: RackElevationDocument): string {
  if (before.devices === after.devices) return "";
  const next = new Map(after.devices.map((device) => [device.id, device.name.trim()]));
  return before.devices.find((device) => device.name.trim() && next.get(device.id) && !same(device.name.trim(), next.get(device.id)!))?.name.trim() ?? "";
}

/**
 * The devices this edit renames, matched by row, that a rename would change
 * elsewhere. A blank name is a removal and a change of case alone still
 * matches, so neither asks. A copy of a row that keeps the old name in the
 * same rack does not ask either: the first row still owns the name.
 */
export function usedDeviceRenames(
  before: RackElevationDocument,
  after: RackElevationDocument,
  usage: DeviceUsage | null,
): UsedDeviceRename[] {
  if (!usage || before.devices === after.devices) return [];
  const next = new Map(after.devices.map((device) => [device.id, device]));
  const out: UsedDeviceRename[] = [];
  for (const device of before.devices) {
    const from = device.name.trim();
    const to = next.get(device.id)?.name.trim() ?? "";
    if (!from || !to || same(from, to)) continue;
    if (after.devices.some((other) => same(other.name, from) && same(other.rack, device.rack))) continue;
    if (out.some((item) => same(item.from, from) && same(item.rack, device.rack))) continue;
    const row = usage.devices.find((item) => same(item.name, from) && same(item.rack, device.rack));
    if (!row?.documents.some((doc) => doc.suggested)) continue;
    const holder = after.devices.find((other) => other.id !== device.id && same(other.name, to));
    out.push({
      deviceId: device.id,
      from,
      to,
      rack: device.rack.trim(),
      shared: row.shared,
      taken: holder ? holder.rack.trim() : null,
      documents: row.documents,
    });
  }
  return out;
}

/** The request for the documents picked in the dialog. `picked` holds one set of paths for each rename. */
export function renameRequest(renames: readonly UsedDeviceRename[], picked: readonly ReadonlySet<string>[]): DeviceRename[] {
  return renames
    .map((item, index) => ({ from: item.from, to: item.to, rack: item.rack, paths: [...(picked[index] ?? [])] }))
    .filter((change) => change.paths.length > 0);
}

/** Names and racks only. Where used changes only when these do. */
/** Changes when a port's connections could: a port or device is added, renamed, or moved. */
export function devicePortsKey(doc: RackElevationDocument): string {
  if (doc.ports.length === 0) return "";
  return JSON.stringify([doc.devices.map((device) => [device.rack, device.name, device.role]), doc.ports.map((port) => [port.id, port.rack, port.device, port.name])]);
}

export function deviceNamesKey(doc: RackElevationDocument): string {
  return JSON.stringify(doc.devices.map((device) => [device.id, device.name, device.rack]));
}

/** The message after a rename: what changed and what was skipped. */
export function renameSummary(result: DeviceRenameResult): string {
  const count = result.updated.length;
  const parts = [count > 0 ? `Renamed in ${count === 1 ? "1 document" : `${count} documents`}: ${result.updated.join(", ")}.` : "No other document was changed."];
  if (result.skippedLocked.length > 0) parts.push(`Skipped because someone is editing: ${result.skippedLocked.join(", ")}.`);
  if (result.skippedChanged.length > 0) parts.push(`Skipped because they changed while this ran: ${result.skippedChanged.join(", ")}.`);
  if (result.skippedInvalid.length > 0) parts.push(`Skipped because they have a problem to fix first: ${result.skippedInvalid.join(", ")}.`);
  return parts.join(" ");
}
