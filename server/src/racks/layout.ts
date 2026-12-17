/**
 * Rack geometry and power. Every value in a document is text, so this reads
 * numbers leniently and leaves anything it cannot read for the warnings.
 */
import {
  DEFAULT_RACK_UNITS,
  MAX_RACK_UNITS,
  type Rack,
  type RackDevice,
  type RackElevationDocument,
  type RackPdu,
} from "./model.js";

/** A number from text such as `450`, `1,200`, `4.5 kW`, or `38 kg`. Null when there is none. */
export function readNumber(value: string): number | null {
  const match = value
    .trim()
    .replace(/,/g, "")
    .match(/^(-?\d+(?:\.\d+)?)\s*(k)?\s*(w|kw|kg|lb|lbs|a|v|u|mm|in)?$/i);
  if (!match) return null;
  const number = Number(match[1]);
  if (!Number.isFinite(number)) return null;
  const kilo = Boolean(match[2]) || match[3]?.toLowerCase() === "kw";
  return kilo ? number * 1000 : number;
}

/** A whole number of at least 1, or null. */
export function readWhole(value: string): number | null {
  const trimmed = value.trim().replace(/\s*u$/i, "");
  if (!/^\d+$/.test(trimmed)) return null;
  const number = Number(trimmed);
  return number >= 1 ? number : null;
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function isYes(value: string): boolean {
  return /^(y|yes|true|1|full)$/i.test(value.trim());
}

export function defaultRackUnits(doc: Pick<RackElevationDocument, "fields">): number {
  const units = readWhole(doc.fields.defaultRackHeight);
  return units && units <= MAX_RACK_UNITS ? units : DEFAULT_RACK_UNITS;
}

/** The units a rack has. A blank or unreadable height uses the document default. */
export function rackUnits(doc: Pick<RackElevationDocument, "fields">, rack: Rack): number {
  const units = readWhole(rack.heightU);
  if (units === null) return defaultRackUnits(doc);
  return Math.min(units, MAX_RACK_UNITS);
}

export function topDown(rack: Rack): boolean {
  return /^top/i.test(rack.numbering.trim());
}

/**
 * The label on the rail for a physical slot. Slot 1 is the bottom slot. A
 * top-to-bottom rack labels the top slot U1.
 */
export function unitLabel(rack: Rack, units: number, slot: number): number {
  return topDown(rack) ? units - slot + 1 : slot;
}

export type Span = {
  /** The lowest physical slot, counted from the bottom, 1-based. */
  bottomSlot: number;
  /** The highest physical slot. */
  topSlot: number;
  height: number;
  /** The rail labels the item covers, lowest first, as people write them: "U10–U11". */
  firstLabel: number;
  lastLabel: number;
};

/**
 * Where an item with a position and a height sits. The position is the unit
 * label the item starts at: the lowest label in a bottom-to-top rack, and the
 * top label in a top-to-bottom rack, so "U1, 2U" reads the same way people
 * mount it in either rack. Null when it does not fit or cannot be read.
 */
export function itemSpan(rack: Rack, units: number, position: string, height: string): Span | null {
  const start = readWhole(position);
  const size = readWhole(height || "1") ?? null;
  if (start === null || size === null) return null;
  const last = start + size - 1;
  if (start < 1 || last > units) return null;
  if (topDown(rack)) {
    const topSlot = units - start + 1;
    const bottomSlot = topSlot - size + 1;
    return { bottomSlot, topSlot, height: size, firstLabel: start, lastLabel: last };
  }
  return { bottomSlot: start, topSlot: last, height: size, firstLabel: start, lastLabel: last };
}

export function spanLabel(span: Pick<Span, "firstLabel" | "lastLabel">): string {
  return span.firstLabel === span.lastLabel ? `U${span.firstLabel}` : `U${span.firstLabel}–U${span.lastLabel}`;
}

export function findRack(doc: Pick<RackElevationDocument, "racks">, name: string): Rack | undefined {
  if (!name.trim()) return undefined;
  return doc.racks.find((rack) => sameName(rack.name, name));
}

export function devicesInRack(doc: Pick<RackElevationDocument, "devices">, rack: Rack): RackDevice[] {
  return doc.devices.filter((device) => sameName(device.rack, rack.name) && rack.name.trim() !== "");
}

export function pdusInRack(doc: Pick<RackElevationDocument, "pdus">, rack: Rack): RackPdu[] {
  return doc.pdus.filter((pdu) => sameName(pdu.rack, rack.name) && rack.name.trim() !== "");
}

export function isRackMountedPdu(pdu: RackPdu): boolean {
  return /^rack/i.test(pdu.mounting.trim());
}

export function deviceFace(device: RackDevice): "front" | "rear" {
  return /^r/i.test(device.face.trim()) ? "rear" : "front";
}

/** Which faces an item takes: a full-depth device takes both. A rack-mounted PDU sits on the rear. */
export function deviceFaces(device: RackDevice): ("front" | "rear")[] {
  if (isYes(device.fullDepth)) return ["front", "rear"];
  return [deviceFace(device)];
}

export type PlacedItem = {
  kind: "device" | "pdu";
  id: string;
  name: string;
  span: Span;
  faces: ("front" | "rear")[];
  device?: RackDevice;
  pdu?: RackPdu;
};

/** Every device and rack-mounted PDU in a rack that has a readable place in it. */
export function placedItems(doc: RackElevationDocument, rack: Rack): PlacedItem[] {
  const units = rackUnits(doc, rack);
  const items: PlacedItem[] = [];
  for (const device of devicesInRack(doc, rack)) {
    const span = itemSpan(rack, units, device.position, device.heightU);
    if (!span) continue;
    items.push({ kind: "device", id: device.id, name: device.name, span, faces: deviceFaces(device), device });
  }
  for (const pdu of pdusInRack(doc, rack)) {
    if (!isRackMountedPdu(pdu)) continue;
    const span = itemSpan(rack, units, pdu.position, pdu.heightU);
    if (!span) continue;
    items.push({ kind: "pdu", id: pdu.id, name: pdu.name, span, faces: ["rear"], pdu });
  }
  return items;
}

export type Overlap = { face: "front" | "rear"; slot: number; ids: string[] };

/** Slots where two items share a face. One entry per slot and face. */
export function overlaps(items: readonly PlacedItem[]): Overlap[] {
  const found: Overlap[] = [];
  for (const face of ["front", "rear"] as const) {
    const bySlot = new Map<number, string[]>();
    for (const item of items) {
      if (!item.faces.includes(face)) continue;
      for (let slot = item.span.bottomSlot; slot <= item.span.topSlot; slot += 1) {
        const list = bySlot.get(slot) ?? [];
        list.push(item.id);
        bySlot.set(slot, list);
      }
    }
    for (const [slot, ids] of [...bySlot.entries()].sort((a, b) => a[0] - b[0])) {
      if (ids.length > 1) found.push({ face, slot, ids });
    }
  }
  return found;
}

/** Slots that hold something on either face. */
export function usedSlots(items: readonly PlacedItem[]): Set<number> {
  const used = new Set<number>();
  for (const item of items) for (let slot = item.span.bottomSlot; slot <= item.span.topSlot; slot += 1) used.add(slot);
  return used;
}

/** The power a device draws in normal use: typical power, else max power, else 0. */
export function deviceDraw(device: RackDevice): number {
  const typical = readNumber(device.powerTypical);
  if (typical !== null && typical > 0) return typical;
  const max = readNumber(device.powerMax);
  return max !== null && max > 0 ? max : 0;
}

/** A PDU's rated power in watts: volts × amps, times √3 for three phase. Null when either is missing. */
export function pduRatedWatts(doc: Pick<RackElevationDocument, "fields">, pdu: RackPdu): number | null {
  const volts = readNumber(pdu.voltage) ?? readNumber(doc.fields.defaultVoltage);
  const amps = readNumber(pdu.amps);
  if (volts === null || amps === null || volts <= 0 || amps <= 0) return null;
  const phase = /^three|^3/i.test(pdu.phase.trim()) ? Math.sqrt(3) : 1;
  return volts * amps * phase;
}

/** The continuous load a PDU may carry: 80% of its rating. */
export const CONTINUOUS_LOAD = 0.8;

export function pduUsableWatts(doc: Pick<RackElevationDocument, "fields">, pdu: RackPdu): number | null {
  const rated = pduRatedWatts(doc, pdu);
  return rated === null ? null : rated * CONTINUOUS_LOAD;
}

export type PduFeed = "A" | "B" | "Single";

export function pduFeed(pdu: RackPdu): PduFeed {
  const value = pdu.feed.trim().toUpperCase();
  if (value === "A" || value.startsWith("A ") || value === "FEED A") return "A";
  if (value === "B" || value.startsWith("B ") || value === "FEED B") return "B";
  return "Single";
}

export type PsuConnection = { psu: 1 | 2; pduName: string; outlet: string; pdu: RackPdu | undefined };

export function deviceConnections(doc: RackElevationDocument, rack: Rack | undefined, device: RackDevice): PsuConnection[] {
  const pdus = rack ? pdusInRack(doc, rack) : [];
  const connections: PsuConnection[] = [];
  const pairs: [1 | 2, string, string][] = [
    [1, device.psu1Pdu, device.psu1Outlet],
    [2, device.psu2Pdu, device.psu2Outlet],
  ];
  for (const [psu, pduName, outlet] of pairs) {
    if (!pduName.trim()) continue;
    connections.push({ psu, pduName: pduName.trim(), outlet: outlet.trim(), pdu: pdus.find((pdu) => sameName(pdu.name, pduName)) });
  }
  return connections;
}

export type PduLoad = {
  pdu: RackPdu;
  feed: PduFeed;
  /** Watts in normal use, with the draw split across a device's connected PSUs. */
  normal: number;
  /** Watts when every other feed is lost and this feed carries its devices alone. */
  failover: number;
  rated: number | null;
  usable: number | null;
  outletsUsed: number;
};

export type FeedLoad = { feed: PduFeed; normal: number; failover: number; usable: number | null; pdus: number };

export type RackTotals = {
  rack: Rack;
  units: number;
  usedUnits: number;
  freeUnits: number;
  devices: number;
  power: number;
  budget: number | null;
  weight: number;
  maxWeight: number | null;
  pdus: PduLoad[];
  feeds: FeedLoad[];
  /** Watts drawn by devices with no PDU connection that resolves. */
  unconnected: number;
};

/** Units used, power, weight, and the load on each PDU and feed of one rack. */
export function rackTotals(doc: RackElevationDocument, rack: Rack): RackTotals {
  const units = rackUnits(doc, rack);
  const items = placedItems(doc, rack);
  const used = usedSlots(items).size;
  const devices = devicesInRack(doc, rack);
  const pdus = pdusInRack(doc, rack);
  const loads = new Map<string, PduLoad>(
    pdus.map((pdu) => [
      pdu.id,
      {
        pdu,
        feed: pduFeed(pdu),
        normal: 0,
        failover: 0,
        rated: pduRatedWatts(doc, pdu),
        usable: pduUsableWatts(doc, pdu),
        outletsUsed: 0,
      },
    ]),
  );
  let power = 0;
  let weight = 0;
  let unconnected = 0;
  for (const device of devices) {
    const draw = deviceDraw(device);
    power += draw;
    weight += Math.max(0, readNumber(device.weight) ?? 0);
    const connections = deviceConnections(doc, rack, device).filter((connection) => connection.pdu);
    if (connections.length === 0) {
      unconnected += draw;
      continue;
    }
    for (const connection of connections) {
      const load = loads.get(connection.pdu!.id)!;
      load.normal += draw / connections.length;
      if (connection.outlet) load.outletsUsed += 1;
    }
    // On failover each feed this device reaches carries all of its draw, split across that feed's connections.
    const byFeed = new Map<PduFeed, PsuConnection[]>();
    for (const connection of connections) {
      const feed = pduFeed(connection.pdu!);
      byFeed.set(feed, [...(byFeed.get(feed) ?? []), connection]);
    }
    for (const list of byFeed.values()) {
      for (const connection of list) loads.get(connection.pdu!.id)!.failover += draw / list.length;
    }
  }
  const pduLoads = [...loads.values()];
  const feeds: FeedLoad[] = [];
  for (const feed of ["A", "B", "Single"] as const) {
    const onFeed = pduLoads.filter((load) => load.feed === feed);
    if (onFeed.length === 0) continue;
    const usableKnown = onFeed.every((load) => load.usable !== null);
    feeds.push({
      feed,
      normal: onFeed.reduce((sum, load) => sum + load.normal, 0),
      failover: onFeed.reduce((sum, load) => sum + load.failover, 0),
      usable: usableKnown ? onFeed.reduce((sum, load) => sum + (load.usable ?? 0), 0) : null,
      pdus: onFeed.length,
    });
  }
  const budget = readNumber(rack.powerBudget);
  const maxWeight = readNumber(rack.maxWeight);
  return {
    rack,
    units,
    usedUnits: used,
    freeUnits: Math.max(0, units - used),
    devices: devices.length,
    power,
    budget: budget !== null && budget > 0 ? budget : null,
    weight,
    maxWeight: maxWeight !== null && maxWeight > 0 ? maxWeight : null,
    pdus: pduLoads,
    feeds,
    unconnected,
  };
}

/** Watts as people read them: "850 W" or "4.2 kW". */
export function formatWatts(watts: number): string {
  if (Math.abs(watts) >= 1000) return `${(watts / 1000).toFixed(watts % 1000 === 0 ? 0 : 1)} kW`;
  return `${Math.round(watts)} W`;
}

export function formatWeight(weight: number, unit: string): string {
  const rounded = Math.round(weight * 10) / 10;
  return `${rounded} ${unit.trim() || "kg"}`;
}

export function weightUnit(doc: Pick<RackElevationDocument, "fields">): string {
  return /^lb/i.test(doc.fields.weightUnit.trim()) ? "lb" : "kg";
}

export type RackRow = { name: string; racks: Rack[] };

function positionKey(rack: Rack): number {
  const number = readNumber(rack.rowPosition);
  return number === null ? Number.POSITIVE_INFINITY : number;
}

/**
 * Racks grouped by row, in first-seen row order, each row ordered by its
 * position, then by rack name. A rack with no row is in "No row".
 */
export function rackRows(doc: Pick<RackElevationDocument, "racks">): RackRow[] {
  const rows = new Map<string, { name: string; racks: Rack[] }>();
  for (const rack of doc.racks) {
    const name = rack.row.trim() || "No row";
    const key = name.toLowerCase();
    const row = rows.get(key) ?? { name, racks: [] };
    row.racks.push(rack);
    rows.set(key, row);
  }
  return [...rows.values()].map((row) => ({
    name: row.name,
    racks: [...row.racks].sort(
      (a, b) => positionKey(a) - positionKey(b) || a.name.localeCompare(b.name, undefined, { numeric: true }),
    ),
  }));
}
