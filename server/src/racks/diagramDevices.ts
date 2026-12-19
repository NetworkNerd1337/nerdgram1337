/**
 * Rack elevation devices as a linked diagram sees them. A node tagged
 * `device:<name>` names a device row by its Name, with case ignored. These
 * helpers build the lookup and the detail lines the inspector and the hover
 * text show. They make no requests and touch no disk.
 */
import type { RackDevice, RackElevationDocument, RackPdu } from "./model.js";

/** One device and the PDUs of the elevation it came from, for its PSU feeds. */
export type DeviceInfo = { device: RackDevice; pdus: readonly RackPdu[] };

/** Lower-case device names, each with its row. The first elevation that lists a name wins. */
export function deviceIndex(docs: readonly RackElevationDocument[]): Map<string, DeviceInfo> {
  const index = new Map<string, DeviceInfo>();
  for (const doc of docs) {
    for (const device of doc.devices) {
      const key = device.name.trim().toLowerCase();
      if (key && !index.has(key)) index.set(key, { device, pdus: doc.pdus });
    }
  }
  return index;
}

export const TITLE_NOT_IN_RACKS = "not in a linked rack elevation";

/** `U12`, or `U12–U13` for a device taller than one unit. Empty when the position is not a number. */
export function deviceUnits(device: Pick<RackDevice, "position" | "heightU">): string {
  const start = Number.parseInt(device.position.trim(), 10);
  if (!Number.isFinite(start) || start <= 0) return "";
  const height = Number.parseInt(device.heightU.trim(), 10);
  const end = Number.isFinite(height) && height > 1 ? start + height - 1 : start;
  return end === start ? `U${start}` : `U${start}–U${end}`;
}

/** `PSU 1: PDU-A1 (feed A), outlet 5`. Empty when the PSU names no PDU. */
function psuLine(index: number, pduName: string, outlet: string, rack: string, pdus: readonly RackPdu[]): string {
  const name = pduName.trim();
  if (!name) return "";
  const key = name.toLowerCase();
  const pdu =
    pdus.find((item) => item.name.trim().toLowerCase() === key && item.rack.trim().toLowerCase() === rack.trim().toLowerCase()) ??
    pdus.find((item) => item.name.trim().toLowerCase() === key);
  const feed = pdu?.feed.trim();
  const where = [feed && feed !== "Single" ? `${name} (feed ${feed})` : name, outlet.trim() ? `outlet ${outlet.trim()}` : ""].filter(Boolean).join(", ");
  return `PSU ${index}: ${where}`;
}

/** The lines for one device: heading, rack and units, face, status, model, and PSU feeds. */
export function deviceBlock(name: string, devices: ReadonlyMap<string, DeviceInfo>): string[] {
  const info = devices.get(name.trim().toLowerCase());
  if (!info) return [`Device ${name} · ${TITLE_NOT_IN_RACKS}`];
  const { device, pdus } = info;
  const join = (...parts: string[]) => parts.map((part) => part.trim()).filter(Boolean).join(" · ");
  const lines = [
    `Device ${device.name.trim()}`,
    join(device.rack ? `Rack ${device.rack.trim()}` : "", deviceUnits(device), device.face ? `${device.face.trim()} face` : ""),
    join(device.status ? `Status: ${device.status.trim()}` : "", device.role),
    join([device.manufacturer.trim(), device.model.trim()].filter(Boolean).join(" ")),
    psuLine(1, device.psu1Pdu, device.psu1Outlet, device.rack, pdus),
    psuLine(2, device.psu2Pdu, device.psu2Outlet, device.rack, pdus),
  ];
  return lines.filter((line) => line.trim());
}
