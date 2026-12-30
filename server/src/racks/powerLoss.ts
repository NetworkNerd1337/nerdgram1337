/**
 * What losing one or more PDUs of a rack elevation does to the devices they
 * feed. Several are lost at the same time, so a server fed by two of them goes down. PSU columns are matched to
 * PDUs the way the rack elevation's own warnings and totals match them.
 */
import { deviceConnections, deviceDraw, devicesInRack, findRack, pduUsableWatts, pdusInRack, readWhole, sameName, type PsuConnection } from "./layout.js";
import type { RackDevice, RackElevationDocument, RackPdu } from "./model.js";

/** `down` loses every recorded feed, `stays` keeps another PDU, and `check` cannot be told from the record. */
export type PowerOutcome = "down" | "stays" | "check";

export type PowerLoss = {
  device: RackDevice;
  /** The power supplies that lose their feed. */
  supplies: { psu: number; outlet: string; pdu: string }[];
  /** The PDUs that still feed it. */
  keeps: string[];
  outcome: PowerOutcome;
  /** Why the outcome cannot be told. Blank unless it is `check`. */
  why: string;
};

/** True when the power supply is on one of the lost PDUs. */
function isLost(item: PsuConnection, pdus: readonly RackPdu[]): boolean {
  return pdus.some((pdu) => sameName(item.pduName, pdu.name) && item.pdu && sameName(item.pdu.rack, pdu.rack));
}

/** Every device with a power supply on one of the PDUs: those that go down first, then those to check. */
export function powerLoss(doc: RackElevationDocument, pdus: readonly RackPdu[]): PowerLoss[] {
  const out: PowerLoss[] = [];
  for (const device of doc.devices) {
    const connections = deviceConnections(doc, findRack(doc, device.rack), device);
    const named = connections.filter((item) => pdus.some((pdu) => sameName(item.pduName, pdu.name)));
    // Two PDUs of one name in a rack cannot be told apart, so either one counts.
    const hit = named.filter((item) => isLost(item, pdus));
    // A PDU named from outside its rack resolves to nothing, and may mean this one.
    const loose = named.filter((item) => !item.pdu);
    if (hit.length + loose.length === 0) continue;
    const keeps = [...new Set(connections.filter((item) => item.pdu && !hit.includes(item)).map((item) => item.pdu!.name.trim()))];
    const missing = connections.find((item) => !item.pdu);
    const supplies = readWhole(device.psuCount) ?? 0;
    const why =
      keeps.length > 0
        ? ""
        : missing
          ? `PSU ${missing.psu} names ${missing.pduName}, which is not a PDU in ${device.rack.trim() ? `rack ${device.rack.trim()}` : "its rack"}`
          : supplies > connections.length
            ? `${supplies} power supplies, but only ${connections.length} ${connections.length === 1 ? "names" : "name"} a PDU`
            : "";
    out.push({
      device,
      supplies: [...hit, ...loose].map((item) => ({ psu: item.psu, outlet: item.outlet, pdu: item.pduName })),
      keeps,
      outcome: keeps.length > 0 ? "stays" : why ? "check" : "down",
      why,
    });
  }
  const order: Record<PowerOutcome, number> = { down: 0, check: 1, stays: 2 };
  return out.sort((a, b) => order[a.outcome] - order[b.outcome] || a.device.name.localeCompare(b.device.name, undefined, { numeric: true }));
}

/** PDUs in the rack that would pass 80% of their rating once the load of the lost PDUs, all in that rack, moves to them. */
export function overloadedWithout(doc: RackElevationDocument, rackName: string, pdus: readonly RackPdu[]): { name: string; watts: number; usable: number }[] {
  const rack = findRack(doc, rackName);
  if (!rack) return [];
  const before = new Map<string, number>();
  const after = new Map<string, number>();
  const share = (loads: Map<string, number>, connections: PsuConnection[], draw: number) => {
    for (const item of connections) loads.set(item.pdu!.id, (loads.get(item.pdu!.id) ?? 0) + draw / connections.length);
  };
  for (const device of devicesInRack(doc, rack)) {
    const connections = deviceConnections(doc, rack, device).filter((item) => item.pdu);
    share(before, connections, deviceDraw(device));
    share(after, connections.filter((item) => !pdus.some((pdu) => sameName(item.pduName, pdu.name))), deviceDraw(device));
  }
  return pdusInRack(doc, rack).flatMap((item) => {
    const usable = pduUsableWatts(doc, item);
    const watts = after.get(item.id) ?? 0;
    return usable !== null && watts > usable && watts > (before.get(item.id) ?? 0) ? [{ name: item.name.trim(), watts: Math.round(watts), usable: Math.round(usable) }] : [];
  });
}
