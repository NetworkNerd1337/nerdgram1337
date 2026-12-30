/**
 * The rack elevation picture: racks drawn the way they look from the aisle.
 * Every rack unit is a slot on numbered rails, and every device sits on the
 * units it takes. The rack hardware has fixed colors on purpose, so it reads
 * as real equipment in any theme. Page text uses the colors the caller passes.
 */
import { escapeXml } from "../cableMap/svg.js";
import { portCounts, portDeviceKey } from "./ports.js";
import { DEFAULT_RACKS_NAME, sitePlace, type Rack, type RackDevice, type RackElevationDocument, type RackPdu } from "./model.js";
import {
  deviceFaces,
  devicesInRack,
  formatWatts,
  formatWeight,
  isRackMountedPdu,
  overlaps,
  pduFeed,
  pdusInRack,
  placedItems,
  rackRows,
  rackTotals,
  rackUnits,
  readWhole,
  spanLabel,
  unitLabel,
  weightUnit,
  type PlacedItem,
} from "./layout.js";

export type ElevationFace = "front" | "rear" | "both";

export const ELEVATION_FACE_CHOICES: { id: ElevationFace; label: string }[] = [
  { id: "front", label: "Front" },
  { id: "rear", label: "Rear" },
  { id: "both", label: "Front and rear" },
];

export type ElevationOptions = {
  face?: ElevationFace;
  /** Only this row, by name. Blank for every row. */
  row?: string;
  /** Only this rack, by id. Blank for every rack. */
  rackId?: string;
  /** The page fill. Null leaves the page transparent. */
  background?: string | null;
  /** Text outside the racks: titles, row names, and totals. */
  ink?: string;
  inkSoft?: string;
  /** Title block with the document name and the site. Default on. */
  title?: boolean;
  /** Units used, power, and weight under each rack. Default on. */
  totals?: boolean;
  /** Pixels per rack unit. */
  unitHeight?: number;
  /** Racks on one line before the row wraps. */
  perLine?: number;
  /** A free gap to point out in one rack, by physical slot from the bottom. */
  highlight?: { rackId: string; bottomSlot: number; topSlot: number };
  /** A small card picture: no text, no rails numbers. */
  compact?: boolean;
};

/** Fixed hardware colors. Labels on device faces are light, and every face is dark enough for 4.5:1. */
const HW = {
  frame: "#2b3036",
  frameEdge: "#191c20",
  cap: "#23272c",
  capText: "#f2f4f6",
  capSoft: "#b9c1ca",
  bay: "#0f1215",
  slotLine: "#1e2328",
  channel: "#171a1e",
  rail: "#3b424a",
  railHole: "#121417",
  railText: "#cfd6de",
  faceText: "#f5f7f9",
  faceSoft: "#d6dde4",
  floor: "#9aa3ab",
  floorSeam: "#848d96",
  overlap: "#ff5a52",
  gap: "#3ccf6e",
};

const ROLE_FACE: Record<string, string> = {
  router: "#2f5f8a",
  switch: "#2c6b5f",
  firewall: "#8a3b3b",
  "load balancer": "#64508a",
  server: "#4a5561",
  storage: "#755a2f",
  "patch panel": "#24282d",
  "cable manager": "#1d2125",
  ups: "#58602f",
  "kvm or console": "#3d4f6b",
  optical: "#2b6679",
  shelf: "#50575e",
  "blank panel": "#1b1e22",
  pdu: "#3a3f45",
  other: "#57606a",
};

const STATUS_LIGHT: Record<string, string> = {
  active: "#3ccf6e",
  planned: "#f2b233",
  staged: "#f2b233",
  failed: "#ff5a52",
  decommissioning: "#9aa3ad",
  offline: "#9aa3ad",
};

const PASSIVE = new Set(["patch panel", "cable manager", "blank panel", "shelf"]);

const FEED_COLOR: Record<string, string> = { A: "#b83430", B: "#2b5fae", Single: "#4b5560" };

const FONT = "IBM Plex Sans, Segoe UI, Helvetica Neue, Arial, sans-serif";

export function roleFace(role: string): string {
  return ROLE_FACE[role.trim().toLowerCase()] ?? ROLE_FACE.other!;
}

/** Roles for the legend: the ones the document uses, or only those on the given devices. */
export function rolesInUse(doc: RackElevationDocument, devices: RackDevice[] = doc.devices): string[] {
  const seen = new Map<string, string>();
  for (const device of devices) {
    const role = device.role.trim() || "Other";
    const key = role.toLowerCase();
    if (!seen.has(key)) seen.set(key, ROLE_FACE[key] ? role : "Other");
  }
  return [...new Set(seen.values())];
}

function fmt(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Text clipped to a width, by an average character width for the font size. */
function fit(text: string, width: number, size: number): string {
  const max = Math.max(0, Math.floor(width / (size * 0.56)));
  if (text.length <= max) return text;
  if (max <= 1) return "";
  return `${text.slice(0, max - 1)}…`;
}

type Geometry = {
  h: number;
  frame: number;
  channel: number;
  rail: number;
  cap: number;
  plinth: number;
  compact: boolean;
};

function geometry(options: ElevationOptions): Geometry {
  const compact = Boolean(options.compact);
  const h = options.unitHeight ?? (compact ? 3 : 20);
  return compact
    ? { h, frame: 2, channel: 2, rail: 3, cap: 4, plinth: 3, compact }
    : { h, frame: 10, channel: 16, rail: 26, cap: 36, plinth: 14, compact };
}

function bayWidth(geo: Geometry, rack: Rack): number {
  const wide = /23/.test(rack.width);
  return Math.round(geo.h * (wide ? 12.4 : 10));
}

function rackWidth(geo: Geometry, rack: Rack): number {
  return 2 * (geo.frame + geo.channel + geo.rail) + bayWidth(geo, rack);
}

function rackHeight(geo: Geometry, units: number): number {
  return geo.cap + units * geo.h + geo.plinth;
}

type Out = string[];

function rect(out: Out, x: number, y: number, w: number, h: number, fill: string, extra = ""): void {
  out.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(Math.max(0, w))}" height="${fmt(Math.max(0, h))}" fill="${fill}"${extra}/>`);
}

function text(out: Out, x: number, y: number, value: string, attrs: string): void {
  if (!value) return;
  out.push(`<text x="${fmt(x)}" y="${fmt(y)}" ${attrs}>${escapeXml(value)}</text>`);
}

/** Port blocks for a switch, router, or patch panel face. */
function ports(out: Out, x: number, y: number, width: number, height: number, count: number, color: string): void {
  const rows = height >= 16 ? 2 : 1;
  const perRow = Math.ceil(count / rows);
  const size = Math.max(2, Math.min(5, (height - 6) / rows - 1));
  const gap = Math.max(1, (width - perRow * size) / Math.max(1, perRow));
  if (gap < 0.8) return;
  for (let row = 0; row < rows; row += 1) {
    const top = y + (height - rows * (size + 2)) / 2 + row * (size + 2);
    for (let index = 0; index < perRow; index += 1) {
      rect(out, x + gap / 2 + index * (size + gap), top, size, size, color);
    }
  }
}

/** Drive bays or vents on the right part of a server or storage face. */
function bays(out: Out, x: number, y: number, width: number, height: number): void {
  const count = Math.max(2, Math.floor(width / 9));
  const slot = (width - 4) / count;
  for (let index = 0; index < count; index += 1) {
    rect(out, x + 2 + index * slot, y + 3, Math.max(1, slot - 2), Math.max(2, height - 6), "#000000", ` fill-opacity="0.28" rx="1"`);
  }
}

function deviceTitle(item: PlacedItem, rearView: boolean, portCount: number): string {
  const device = item.device;
  const parts = [item.name.trim() || (item.kind === "pdu" ? "PDU" : "Device")];
  if (device) {
    const model = [device.manufacturer.trim(), device.model.trim()].filter(Boolean).join(" ");
    if (model) parts.push(model);
    if (device.role.trim()) parts.push(device.role.trim());
    if (device.status.trim()) parts.push(device.status.trim());
    if (device.powerTypical.trim()) parts.push(`${device.powerTypical.trim()} W`);
  }
  if (portCount > 0) parts.push(`${portCount} ${portCount === 1 ? "port" : "ports"}`);
  parts.push(spanLabel(item.span));
  if (rearView && item.device && item.faces.length > 1) parts.push("full depth");
  return parts.join(", ");
}

/** One device or rack-mounted PDU on the face being drawn. */
function drawItem(
  out: Out,
  geo: Geometry,
  item: PlacedItem,
  bayX: number,
  bayW: number,
  bayTop: number,
  units: number,
  face: "front" | "rear",
  clash: boolean,
  portCount: number,
): void {
  const { h } = geo;
  const y = bayTop + (units - item.span.topSlot) * h + 0.5;
  const height = item.span.height * h - 1;
  const device = item.device;
  const role = item.kind === "pdu" ? "pdu" : (device?.role ?? "");
  const key = role.trim().toLowerCase();
  const fill = roleFace(role);
  const status = (device?.status ?? "").trim().toLowerCase();
  const planned = status === "planned" || status === "staged";
  // The back of a front-mounted full-depth device, seen from the rear.
  const backOfDevice = Boolean(device) && face === "rear" && item.faces.length > 1 && !/^r/i.test(device!.face.trim());
  const earW = geo.compact ? 0 : 8;
  const groupAttrs = [
    item.kind === "device" ? `data-device-id="${escapeXml(item.id)}"` : `data-pdu-id="${escapeXml(item.id)}"`,
    planned ? `opacity="0.72"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  out.push(`<g ${groupAttrs}>`);
  if (!geo.compact) out.push(`<title>${escapeXml(deviceTitle(item, face === "rear", portCount))}</title>`);
  // Ears on the rails.
  if (earW > 0) {
    rect(out, bayX - earW, y, earW, height, fill, ` stroke="${HW.frameEdge}" stroke-width="0.6"`);
    rect(out, bayX + bayW, y, earW, height, fill, ` stroke="${HW.frameEdge}" stroke-width="0.6"`);
  }
  rect(
    out,
    bayX,
    y,
    bayW,
    height,
    fill,
    planned && !geo.compact ? ` stroke="#f2b233" stroke-width="1" stroke-dasharray="4 3"` : ` stroke="${HW.frameEdge}" stroke-width="0.6"`,
  );
  if (backOfDevice) {
    rect(out, bayX, y, bayW, height, "#000000", ` fill-opacity="0.35"`);
  }
  if (!geo.compact) {
    // Bezel light and shadow.
    rect(out, bayX, y, bayW, 1, "#ffffff", ` fill-opacity="0.16"`);
    rect(out, bayX, y + height - 1, bayW, 1, "#000000", ` fill-opacity="0.35"`);
  }
  if (clash) {
    rect(out, bayX + 1, y + 1, bayW - 2, height - 2, "none", ` stroke="${HW.overlap}" stroke-width="2" stroke-dasharray="5 3"`);
  }
  if (geo.compact) {
    out.push("</g>");
    return;
  }
  const pad = 6;
  // Passive gear has no status light.
  const light = PASSIVE.has(key) ? undefined : STATUS_LIGHT[status];
  let labelX = bayX + pad;
  if (light && !backOfDevice) {
    out.push(`<circle cx="${fmt(bayX + pad + 2.5)}" cy="${fmt(y + Math.min(height / 2, 9))}" r="2.5" fill="${light}"/>`);
    labelX += 9;
  }
  const unitText = spanLabel(item.span);
  const unitW = unitText.length * 9 * 0.56 + 4;
  // Hardware detail on the right of the face, leaving the left for the label.
  const detailX = bayX + bayW * 0.55;
  const detailW = bayW * 0.45 - unitW - pad;
  if (!backOfDevice && detailW > 20) {
    if (key === "switch" || key === "router" || key === "optical" || key === "kvm or console") {
      ports(out, detailX, y, detailW, Math.min(height, 2 * h - 1), key === "switch" ? 24 : 8, "#0b0d10");
    } else if ((key === "server" || key === "storage") && item.span.height >= 1) {
      bays(out, detailX, y, detailW, height);
    }
  }
  if (key === "patch panel" && !backOfDevice) {
    ports(out, bayX + bayW * 0.38, y, bayW * 0.62 - unitW - pad, height, 24, "#0a0c0e");
  } else if (key === "cable manager" && !backOfDevice) {
    const fingers = Math.floor(bayW / 10);
    for (let index = 1; index < fingers; index += 1) {
      rect(out, bayX + index * (bayW / fingers), y + 2, 2, height - 4, "#3a4047");
    }
  } else if (key === "blank panel") {
    for (let rib = y + 4; rib < y + height - 2; rib += 4) rect(out, bayX + 4, rib, bayW - 8, 0.8, "#2a2f35");
  } else if (backOfDevice) {
    // Power supplies at the rear right.
    const psuW = Math.min(26, bayW * 0.14);
    for (let index = 0; index < 2; index += 1) {
      rect(out, bayX + bayW - pad - unitW - (index + 1) * (psuW + 3), y + 2, psuW, Math.max(4, height - 4), "#2a2f35", ` stroke="#0b0d10" stroke-width="0.6"`);
    }
  }
  const showLabel = key !== "blank panel" && key !== "cable manager";
  const labelZone = (key === "patch panel" ? bayW * 0.38 : detailW > 20 && !backOfDevice ? bayW * 0.55 : bayW - unitW) - (labelX - bayX) - 4;
  if (showLabel) {
    const name = item.name.trim() || (item.kind === "pdu" ? "PDU" : "Unnamed device");
    const model = device ? [device.manufacturer.trim(), device.model.trim()].filter(Boolean).join(" ") : "";
    const mainSize = Math.min(11, h * 0.55);
    const twoLines = height >= 2 * h - 2 && model;
    const top = twoLines ? y + mainSize + 3 : y + height / 2 + mainSize * 0.36;
    const combined = backOfDevice ? `${name} (rear)` : twoLines || !model ? name : `${name} · ${model}`;
    // When the name and model do not both fit on one line, the name alone is clearer than a cut model.
    const mainText = fit(combined, labelZone, mainSize) === combined ? combined : backOfDevice ? `${name} (rear)` : name;
    text(out, labelX, top, fit(mainText, labelZone, mainSize), `fill="${HW.faceText}" font-family="${FONT}" font-size="${fmt(mainSize)}" font-weight="600"`);
    if (twoLines) {
      text(out, labelX, top + mainSize + 2, fit(model, labelZone, mainSize - 1.5), `fill="${HW.faceSoft}" font-family="${FONT}" font-size="${fmt(mainSize - 1.5)}"`);
    }
  }
  if (bayW > 120) {
    text(
      out,
      bayX + bayW - pad,
      y + height / 2 + 3,
      unitText,
      `fill="${HW.faceSoft}" font-family="${FONT}" font-size="9" text-anchor="end"`,
    );
  }
  out.push("</g>");
}

/** A 0U PDU as a vertical strip in a side channel, with outlets and its feed. */
function drawZeroUPdu(out: Out, geo: Geometry, pdu: RackPdu, x: number, y: number, width: number, height: number): void {
  const feed = pduFeed(pdu);
  const color = FEED_COLOR[feed]!;
  out.push(`<g data-pdu-id="${escapeXml(pdu.id)}">`);
  if (!geo.compact) out.push(`<title>${escapeXml(`${pdu.name.trim() || "PDU"}, feed ${feed}${pdu.amps.trim() ? `, ${pdu.amps.trim()} A` : ""}`)}</title>`);
  rect(out, x, y, width, height, color, ` rx="2" stroke="${HW.frameEdge}" stroke-width="0.6"`);
  if (!geo.compact) {
    const outlets = Math.min(readWhole(pdu.outlets) ?? 12, 48);
    const top = y + 22;
    const step = (height - 30) / Math.max(1, outlets);
    if (step >= 4) {
      for (let index = 0; index < outlets; index += 1) rect(out, x + width / 2 - 3, top + index * step + (step - 4) / 2, 6, 4, "#0b0d10", ` rx="1"`);
    }
    text(out, x + width / 2, y + 14, feed === "Single" ? "•" : feed, `fill="#ffffff" font-family="${FONT}" font-size="10" font-weight="700" text-anchor="middle"`);
  }
  out.push("</g>");
}

/** One rack, standing on the floor at `floorY`, seen from one face. Returns its width. */
function drawRack(
  out: Out,
  doc: RackElevationDocument,
  geo: Geometry,
  rack: Rack,
  x: number,
  floorY: number,
  face: "front" | "rear",
  options: ElevationOptions,
): number {
  const units = rackUnits(doc, rack);
  const width = rackWidth(geo, rack);
  const height = rackHeight(geo, units);
  const top = floorY - height;
  const bayW = bayWidth(geo, rack);
  const channelX = x + geo.frame;
  const railX = channelX + geo.channel;
  const bayX = railX + geo.rail;
  const bayTop = top + geo.cap;
  out.push(`<g data-rack-id="${escapeXml(rack.id)}">`);
  // Frame, cap, and plinth.
  rect(out, x, top, width, height, HW.frame, ` rx="${geo.compact ? 1 : 4}" stroke="${HW.frameEdge}" stroke-width="1"`);
  rect(out, x + 1, top + 1, width - 2, geo.cap - 1, HW.cap, geo.compact ? "" : ` rx="3"`);
  if (!geo.compact) {
    text(out, x + width / 2, top + 16, fit(rack.name.trim() || "Unnamed rack", width - 20, 13), `fill="${HW.capText}" font-family="${FONT}" font-size="13" font-weight="700" text-anchor="middle"`);
    const sub = [face === "front" ? "Front" : "Rear", `${units}U`, rack.role.trim()].filter(Boolean).join(" · ");
    text(out, x + width / 2, top + 29, fit(sub, width - 20, 9.5), `fill="${HW.capSoft}" font-family="${FONT}" font-size="9.5" text-anchor="middle"`);
  }
  // Side channels, rails, and the open bay.
  rect(out, channelX, bayTop, geo.channel, units * geo.h, HW.channel);
  rect(out, x + width - geo.frame - geo.channel, bayTop, geo.channel, units * geo.h, HW.channel);
  rect(out, railX, bayTop, geo.rail, units * geo.h, HW.rail);
  rect(out, bayX + bayW, bayTop, geo.rail, units * geo.h, HW.rail);
  rect(out, bayX, bayTop, bayW, units * geo.h, HW.bay);
  for (let slot = 1; slot <= units; slot += 1) {
    const y = bayTop + (units - slot) * geo.h;
    if (slot < units) rect(out, bayX, y, bayW, 0.6, HW.slotLine);
    if (geo.compact) continue;
    const label = String(unitLabel(rack, units, slot));
    const mid = y + geo.h / 2;
    // Holes on the inner edge of each rail, numbers on the outer edge.
    rect(out, railX + geo.rail - 6, mid - 2, 4, 4, HW.railHole);
    rect(out, bayX + bayW + 2, mid - 2, 4, 4, HW.railHole);
    const size = Math.min(9, geo.h * 0.48);
    text(out, railX + 9, mid + size * 0.35, label, `fill="${HW.railText}" font-family="${FONT}" font-size="${fmt(size)}" text-anchor="middle"`);
    text(out, bayX + bayW + geo.rail - 9, mid + size * 0.35, label, `fill="${HW.railText}" font-family="${FONT}" font-size="${fmt(size)}" text-anchor="middle"`);
  }
  // Devices on this face. Items that share a unit are drawn and outlined.
  const items = placedItems(doc, rack).filter((item) => item.faces.includes(face));
  const counts = geo.compact || doc.ports.length === 0 ? new Map<string, number>() : portCounts(doc);
  const clashing = new Set(overlaps(items).filter((overlap) => overlap.face === face).flatMap((overlap) => overlap.ids));
  for (const item of items) drawItem(out, geo, item, bayX, bayW, bayTop, units, face, clashing.has(item.id), item.device ? (counts.get(portDeviceKey(rack.name, item.device.name)) ?? 0) : 0);
  const gap = options.highlight;
  if (gap && gap.rackId === rack.id && gap.topSlot <= units) {
    const gapTop = bayTop + (units - gap.topSlot) * geo.h;
    const gapHeight = (gap.topSlot - gap.bottomSlot + 1) * geo.h;
    out.push(`<g data-gap="${gap.bottomSlot}-${gap.topSlot}">`);
    rect(out, bayX + 1.5, gapTop + 1.5, bayW - 3, gapHeight - 3, HW.gap, ` fill-opacity="0.18" stroke="${HW.gap}" stroke-width="2" rx="2"`);
    if (!geo.compact) {
      text(out, bayX + bayW / 2, gapTop + gapHeight / 2 + 4, `${gap.topSlot - gap.bottomSlot + 1}U free`, `fill="${HW.faceText}" font-family="${FONT}" font-size="11" font-weight="600" text-anchor="middle"`);
    }
    out.push("</g>");
  }
  // 0U PDUs in the side channels, seen from the rear. Viewed from the rear, left and right swap.
  if (face === "rear") {
    const strips = pdusInRack(doc, rack).filter((pdu) => !isRackMountedPdu(pdu));
    const sides: Record<"left" | "right", RackPdu[]> = { left: [], right: [] };
    for (const pdu of strips) {
      const mountedRight = /right/i.test(pdu.mounting);
      // Seen from the rear, a PDU on the right (from the front) is on the viewer's left.
      sides[mountedRight ? "left" : "right"].push(pdu);
    }
    for (const side of ["left", "right"] as const) {
      const list = sides[side];
      if (list.length === 0) continue;
      const stripX = side === "left" ? channelX + 2 : x + width - geo.frame - geo.channel + 2;
      const span = (units * geo.h - 4) / list.length;
      list.forEach((pdu, index) => drawZeroUPdu(out, geo, pdu, stripX, bayTop + 2 + index * span, geo.channel - 4, span - 3));
    }
  }
  // Plinth and feet.
  rect(out, x + 1, floorY - geo.plinth, width - 2, geo.plinth - 2, HW.cap);
  if (!geo.compact) {
    rect(out, x + 8, floorY - 4, 18, 4, HW.frameEdge, ` rx="1"`);
    rect(out, x + width - 26, floorY - 4, 18, 4, HW.frameEdge, ` rx="1"`);
  }
  out.push("</g>");
  if (options.totals !== false && !geo.compact) drawTotals(out, doc, rack, x, floorY, width, options);
  return width;
}

const TOTALS_HEIGHT = 56;

function drawTotals(out: Out, doc: RackElevationDocument, rack: Rack, x: number, floorY: number, width: number, options: ElevationOptions): void {
  const totals = rackTotals(doc, rack);
  const unit = weightUnit(doc);
  const ink = options.ink ?? "#1c2420";
  const soft = options.inkSoft ?? "#5c6b63";
  const lines: [string, string][] = [];
  lines.push([`${totals.usedUnits} of ${totals.units}U used · ${totals.freeUnits} free`, ink]);
  const power = totals.budget !== null ? `${formatWatts(totals.power)} of ${formatWatts(totals.budget)}` : formatWatts(totals.power);
  const feeds = totals.feeds
    .filter((feed) => feed.feed !== "Single")
    .map((feed) => `${feed.feed} ${formatWatts(feed.normal)}`)
    .join(" · ");
  lines.push([`Power ${power}${feeds ? ` · ${feeds}` : ""}`, soft]);
  const weight = totals.maxWeight !== null ? `${formatWeight(totals.weight, unit)} of ${formatWeight(totals.maxWeight, unit)}` : formatWeight(totals.weight, unit);
  lines.push([`Weight ${weight}`, soft]);
  const over = (totals.budget !== null && totals.power > totals.budget) || (totals.maxWeight !== null && totals.weight > totals.maxWeight);
  lines.forEach(([line, color], index) => {
    text(out, x + width / 2, floorY + 18 + index * 15, fit(line, width + 8, 11), `fill="${color}" font-family="${FONT}" font-size="11" text-anchor="middle"${index === 0 ? ` font-weight="600"` : ""}`);
  });
  if (over) {
    text(out, x + width / 2, floorY + 18 + lines.length * 15, "Over its limit", `fill="${HW.overlap}" font-family="${FONT}" font-size="11" font-weight="700" text-anchor="middle"`);
  }
}

type Section = { row: string; face: "front" | "rear"; racks: Rack[] };

function sections(doc: RackElevationDocument, options: ElevationOptions): Section[] {
  const face = options.face ?? "front";
  const faces: ("front" | "rear")[] = face === "both" ? ["front", "rear"] : [face];
  const wanted = options.row?.trim().toLowerCase() ?? "";
  const out: Section[] = [];
  for (const row of rackRows(doc)) {
    if (wanted && row.name.toLowerCase() !== wanted) continue;
    const racks = options.rackId ? row.racks.filter((rack) => rack.id === options.rackId) : row.racks;
    if (racks.length === 0) continue;
    // Seen from the rear, the row runs the other way.
    for (const side of faces) out.push({ row: row.name, face: side, racks: side === "rear" ? [...racks].reverse() : racks });
  }
  return out;
}

/** The racks a picture with these options shows. */
export function elevationRackCount(doc: RackElevationDocument, options: ElevationOptions = {}): number {
  return sections({ ...doc }, { ...options, face: "front" }).reduce((sum, section) => sum + section.racks.length, 0);
}

/**
 * The elevation as one SVG document: a title block, then each row of racks
 * standing side by side on the floor, front and or rear, with each rack's
 * totals under it.
 */
export function rackElevationSvg(doc: RackElevationDocument, options: ElevationOptions = {}): string {
  const geo = geometry(options);
  const ink = options.ink ?? "#1c2420";
  const soft = options.inkSoft ?? "#5c6b63";
  const perLine = Math.max(1, options.perLine ?? (geo.compact ? 6 : 8));
  const gap = geo.compact ? 2 : 6;
  const margin = geo.compact ? 4 : 28;
  const showTitle = options.title !== false && !geo.compact;
  const totalsHeight = options.totals !== false && !geo.compact ? TOTALS_HEIGHT : 0;
  const body: Out = [];
  let y = margin;
  let width = 0;
  if (showTitle) {
    const title = doc.name.trim() || DEFAULT_RACKS_NAME;
    text(body, margin, y + 20, title, `fill="${ink}" font-family="${FONT}" font-size="22" font-weight="700"`);
    y += 30;
    const place = sitePlace(doc);
    const faceLabel = ELEVATION_FACE_CHOICES.find((choice) => choice.id === (options.face ?? "front"))?.label ?? "Front";
    const subtitle = [place, `${faceLabel} elevation`].filter(Boolean).join(" · ");
    text(body, margin, y + 14, subtitle, `fill="${soft}" font-family="${FONT}" font-size="13"`);
    y += 24;
    // Only the roles this picture draws: a front-only switch is not in a rear view.
    const drawn = sections(doc, options).flatMap((section) =>
      section.racks.flatMap((rack) => devicesInRack(doc, rack).filter((device) => deviceFaces(device).includes(section.face))),
    );
    const roles = rolesInUse(doc, drawn);
    let legendX = margin;
    for (const role of roles) {
      const label = role;
      const itemW = 18 + label.length * 6.6 + 14;
      rect(body, legendX, y + 2, 12, 12, roleFace(role), ` rx="2" stroke="${soft}" stroke-width="0.8"`);
      text(body, legendX + 17, y + 12, label, `fill="${soft}" font-family="${FONT}" font-size="11"`);
      legendX += itemW;
    }
    width = Math.max(width, legendX + margin, margin * 2 + title.length * 12);
    if (roles.length > 0) y += 24;
    y += 6;
  }
  const list = sections(doc, options);
  if (list.length === 0) {
    if (!geo.compact) {
      text(body, margin, y + 20, "No racks yet. Add racks in the Racks tab.", `fill="${soft}" font-family="${FONT}" font-size="13"`);
      y += 40;
      width = Math.max(width, 420);
    }
  }
  for (const section of list) {
    if (!geo.compact) {
      const faceText = section.face === "front" ? "Front, from the cold aisle" : "Rear, from the hot aisle";
      text(body, margin, y + 16, `${section.row} · ${faceText}`, `fill="${ink}" font-family="${FONT}" font-size="15" font-weight="600"`);
      y += 28;
    }
    for (let start = 0; start < section.racks.length; start += perLine) {
      const line = section.racks.slice(start, start + perLine);
      const tallest = Math.max(...line.map((rack) => rackHeight(geo, rackUnits(doc, rack))));
      const floorY = y + tallest;
      let x = margin;
      for (const rack of line) {
        const drawn = drawRack(body, doc, geo, rack, x, floorY, section.face, options);
        x += drawn + gap;
      }
      const lineWidth = x - gap;
      // Floor tiles under the line of racks.
      const floor: Out = [];
      rect(floor, margin - (geo.compact ? 0 : 8), floorY, lineWidth - margin + (geo.compact ? 0 : 16), geo.compact ? 1 : 6, HW.floor);
      if (!geo.compact) {
        for (let seam = margin + 60; seam < lineWidth + 8; seam += 60) rect(floor, seam, floorY, 1, 6, HW.floorSeam);
      }
      body.push(...floor);
      width = Math.max(width, lineWidth + margin);
      y = floorY + (geo.compact ? 2 : 8) + totalsHeight + (geo.compact ? 2 : 18);
    }
  }
  const height = Math.max(geo.compact ? 20 : 120, Math.ceil(y + margin - (geo.compact ? 2 : 10)));
  width = Math.ceil(Math.max(width, geo.compact ? 40 : 360));
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(`${doc.name.trim() || DEFAULT_RACKS_NAME} rack elevation`)}">`,
  ];
  if (options.background) parts.push(`<rect width="100%" height="100%" fill="${options.background}"/>`);
  parts.push(...body, "</svg>");
  return parts.join("");
}

/** Row names in drawing order, for the row filter. */
export function elevationRows(doc: RackElevationDocument): string[] {
  return rackRows(doc).map((row) => row.name);
}

/** Devices drawn on a rack face, for tests and the present view: rail labels covered, by device id. */
export function deviceRailLabels(doc: RackElevationDocument, rack: Rack, device: RackDevice): number[] {
  const units = rackUnits(doc, rack);
  const item = placedItems(doc, rack).find((placed) => placed.id === device.id);
  if (!item) return [];
  const labels: number[] = [];
  for (let slot = item.span.bottomSlot; slot <= item.span.topSlot; slot += 1) labels.push(unitLabel(rack, units, slot));
  return labels.sort((a, b) => a - b);
}
