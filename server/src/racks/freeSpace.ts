/**
 * Find somewhere to put a device in one rack elevation: units next to each
 * other that are free on every face it needs, with the power, weight, and
 * outlets the rack would have left. The editor, the automation API, the CLI,
 * and MCP share this search. It touches no disk.
 */
import {
  devicesInRack,
  deviceConnections,
  findRack,
  formatWatts,
  formatWeight,
  isRackMountedPdu,
  itemSpan,
  pdusInRack,
  placedItems,
  rackRows,
  rackTotals,
  rackUnits,
  readWhole,
  sameName,
  unitLabel,
  weightUnit,
  type PlacedItem,
  type RackTotals,
} from "./layout.js";
import type { Rack, RackElevationDocument } from "./model.js";

/** Most gaps one search lists. `total` counts them all. */
export const MAX_RACK_GAPS = 200;

export type RackSpaceQuery = {
  /** Height in rack units. */
  height: number;
  face?: "front" | "rear";
  /** Takes both faces. */
  fullDepth?: boolean;
  /** Watts the device is expected to draw. */
  power?: number;
  /** In the document's weight unit. */
  weight?: number;
  /** Power supplies. */
  psus?: number;
  row?: string;
  rack?: string;
};

/** What is left of one limit after the device is added. Null when the record cannot say. */
export type RackRoom = { left: number | null; over: boolean };

export type RackGap = {
  rackId: string;
  rack: string;
  row: string;
  /** Planned or Reserved. Blank for a rack in use. */
  mark: string;
  /** The rail labels of the gap, lowest first. */
  first: number;
  last: number;
  units: number;
  /** Where the device goes: the lowest free label, as Position (U) is written. */
  position: number;
  /** The gap's physical slots, counted from the bottom. */
  bottomSlot: number;
  topSlot: number;
  /** Against the rack's power budget. */
  power: RackRoom;
  /** On the PDU feeds, at 80% of their rating, with another feed lost. */
  feeds: RackRoom;
  weight: RackRoom;
  outlets: RackRoom;
  /** The limits the rack would go over, as a person reads them. */
  over: string[];
  /** Devices and PDUs in the rack with no readable position. One may be in this gap. */
  unplaced: string[];
};

export type RackSpace = {
  /** Best fit first. Racks that would go over a limit come last. At most MAX_RACK_GAPS. */
  gaps: RackGap[];
  total: number;
  /** Racks left out because they are Retired or Decommissioning. */
  leftOut: string[];
  /** The unit weights are in. */
  weightUnit: string;
};

const CLOSED = new Set(["retired", "decommissioning"]);
const MARKED = new Set(["planned", "reserved"]);

/** Free physical slots next to each other on every face in `faces`, lowest first. */
function runs(units: number, items: readonly PlacedItem[], faces: readonly ("front" | "rear")[]): { bottomSlot: number; topSlot: number }[] {
  const used = new Set<number>();
  for (const item of items) {
    if (!item.faces.some((face) => faces.includes(face))) continue;
    for (let slot = item.span.bottomSlot; slot <= item.span.topSlot; slot += 1) used.add(slot);
  }
  const out: { bottomSlot: number; topSlot: number }[] = [];
  let start = 0;
  for (let slot = 1; slot <= units + 1; slot += 1) {
    if (slot <= units && !used.has(slot)) {
      if (!start) start = slot;
    } else if (start) {
      out.push({ bottomSlot: start, topSlot: slot - 1 });
      start = 0;
    }
  }
  return out;
}

function unplacedIn(doc: RackElevationDocument, rack: Rack): string[] {
  const units = rackUnits(doc, rack);
  const placed = (position: string, height: string) => itemSpan(rack, units, position, height) !== null;
  return [
    ...devicesInRack(doc, rack).filter((device) => !placed(device.position, device.heightU)).map((device) => device.name.trim() || "Unnamed device"),
    ...pdusInRack(doc, rack).filter((pdu) => isRackMountedPdu(pdu) && !placed(pdu.position, pdu.heightU)).map((pdu) => pdu.name.trim() || "Unnamed PDU"),
  ];
}

function room(limit: number | null, used: number, asked: number): RackRoom {
  if (limit === null) return { left: null, over: false };
  const left = limit - used - asked;
  return { left, over: left < 0 };
}

/**
 * A device with two supplies needs room on two feeds, because each one carries
 * it alone when the other is lost. With one supply, the roomiest feed counts.
 */
function feedRoom(totals: RackTotals, asked: number, psus: number): RackRoom {
  if (totals.feeds.length === 0) return { left: null, over: false };
  const needed = Math.min(Math.max(1, psus), totals.feeds.length);
  const known = totals.feeds
    .filter((feed) => feed.usable !== null)
    .map((feed) => feed.usable! - feed.failover - asked)
    .sort((a, b) => b - a);
  const unrated = totals.feeds.length - known.length;
  const fit = known.filter((left) => left >= 0).length;
  if (fit >= needed || unrated === 0) return { left: known[needed - 1]!, over: known[needed - 1]! < 0 };
  // An unrated feed may have the room. It is not known, and never shown as enough.
  return { left: null, over: fit + unrated < needed };
}

/** Every power supply connected to a PDU takes an outlet, whether or not the outlet is named. */
function outletRoom(doc: RackElevationDocument, rack: Rack, psus: number): RackRoom {
  const pdus = pdusInRack(doc, rack);
  if (pdus.length === 0) return { left: null, over: false };
  const used = new Map<string, number>();
  for (const device of devicesInRack(doc, rack)) {
    for (const item of deviceConnections(doc, rack, device)) if (item.pdu) used.set(item.pdu.id, (used.get(item.pdu.id) ?? 0) + 1);
  }
  let free = 0;
  let unknown = false;
  for (const pdu of pdus) {
    const outlets = readWhole(pdu.outlets);
    if (outlets === null) unknown = true;
    else free += Math.max(0, outlets - (used.get(pdu.id) ?? 0));
  }
  const left = free - psus;
  return unknown && left < 0 ? { left: null, over: false } : { left, over: left < 0 };
}

/** Gaps that hold the device, best fit first. */
export function findRackSpace(doc: RackElevationDocument, query: RackSpaceQuery): RackSpace {
  const faces: ("front" | "rear")[] = query.fullDepth ? ["front", "rear"] : [query.face ?? "front"];
  const unit = weightUnit(doc);
  const [power, weight, psus] = [query.power ?? 0, query.weight ?? 0, query.psus ?? 0];
  const gaps: RackGap[] = [];
  const leftOut: string[] = [];
  for (const row of rackRows(doc)) {
    if (query.row?.trim() && !sameName(row.name, query.row)) continue;
    for (const rack of row.racks) {
      const name = rack.name.trim();
      // Devices name their rack, so a rack with no name, or the second of a shared name, holds nothing that can be read.
      if (!name || findRack(doc, name)?.id !== rack.id) continue;
      if (query.rack?.trim() && !sameName(name, query.rack)) continue;
      const status = rack.status.trim();
      if (CLOSED.has(status.toLowerCase())) {
        leftOut.push(name);
        continue;
      }
      const units = rackUnits(doc, rack);
      const totals = rackTotals(doc, rack);
      const rooms = {
        power: room(totals.budget, totals.power, power),
        feeds: feedRoom(totals, power, psus),
        weight: room(totals.maxWeight, totals.weight, weight),
        outlets: outletRoom(doc, rack, psus),
      };
      const over = [
        rooms.power.over && `${formatWatts(-rooms.power.left!)} over its power budget`,
        rooms.feeds.over && (rooms.feeds.left === null ? "not enough PDU feeds with room for the load" : `${formatWatts(-rooms.feeds.left)} over 80% of a PDU feed's rating when another feed is lost`),
        rooms.weight.over && `${formatWeight(-rooms.weight.left!, unit)} over its max weight`,
        rooms.outlets.over && `${-rooms.outlets.left!} too few free outlets`,
      ].filter((text) => text !== false);
      const unplaced = unplacedIn(doc, rack);
      for (const run of runs(units, placedItems(doc, rack), faces)) {
        const size = run.topSlot - run.bottomSlot + 1;
        if (size < query.height) continue;
        const labels = [unitLabel(rack, units, run.bottomSlot), unitLabel(rack, units, run.topSlot)];
        const first = Math.min(...labels);
        gaps.push({
          rackId: rack.id,
          rack: name,
          row: rack.row.trim(),
          mark: MARKED.has(status.toLowerCase()) ? status : "",
          first,
          last: Math.max(...labels),
          units: size,
          position: first,
          ...run,
          ...rooms,
          over,
          unplaced,
        });
      }
    }
  }
  // The sort keeps rack order between gaps of one size.
  gaps.sort((a, b) => Number(a.over.length > 0) - Number(b.over.length > 0) || a.units - b.units);
  return { gaps: gaps.slice(0, MAX_RACK_GAPS), total: gaps.length, leftOut, weightUnit: unit };
}

/** `U20 to U25`, or `U20` for one unit. */
export function gapLabel(gap: Pick<RackGap, "first" | "last">): string {
  return gap.first === gap.last ? `U${gap.first}` : `U${gap.first} to U${gap.last}`;
}

/** What the rack would have left, such as `Power: 1.2 kW left`. A limit nobody recorded says so. */
export function gapRoomText(gap: RackGap, unit: string): string[] {
  const text = (name: string, item: RackRoom, format: (value: number) => string) =>
    `${name}: ${item.left === null ? "Not recorded" : item.over ? `${format(-item.left)} over` : `${format(item.left)} left`}`;
  return [
    text("Power budget", gap.power, formatWatts),
    text("PDU feeds", gap.feeds, formatWatts),
    text("Weight", gap.weight, (value) => formatWeight(value, unit)),
    text("Outlets", gap.outlets, String),
  ];
}
