import { parsePrefix } from "../../../server/src/ipplans/address.ts";

/**
 * Thumbnails for tool templates in the template gallery. Each kind gets a
 * small picture drawn from the template's own document: racks with their
 * devices, circuits from sites to carriers, cable runs between rooms, a change
 * runbook's phases and steps, and an IP plan's address blocks and VLANs.
 *
 * This module only lays out shapes. Each shape names a tone, and the component
 * maps tones to theme variables, so a thumbnail follows light, dark, and
 * Appearance switching. Documents from user templates arrive as unknown JSON,
 * so every field is read defensively.
 */

export type ThumbKind = "cable" | "circuit" | "runbook" | "racks" | "ipplan";

export const THUMB_TONES = [
  "ink",
  "soft",
  "line",
  "accent",
  "accentSoft",
  "elevated",
  "muted",
  "danger",
  "ok",
  "t0",
  "t1",
  "t2",
  "t3",
  "t4",
  "t5",
  "t6",
  "t7",
  "other",
] as const;

export type ThumbTone = (typeof THUMB_TONES)[number];

export type ThumbRect = {
  type: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  fill?: ThumbTone;
  stroke?: ThumbTone;
  opacity?: number;
};

export type ThumbPath = {
  type: "path";
  d: string;
  stroke: ThumbTone;
  width: number;
  dashed?: boolean;
  opacity?: number;
};

export type ThumbText = {
  type: "text";
  x: number;
  y: number;
  text: string;
  fill: ThumbTone;
  size: number;
  anchor?: "start" | "middle" | "end";
  mono?: boolean;
  bold?: boolean;
};

export type ThumbShape = ThumbRect | ThumbPath | ThumbText;

export type ThumbScene = { width: number; height: number; shapes: ThumbShape[] };

export type ThumbOptions = {
  /** The small List thumbnail: no text, bolder shapes. */
  compact?: boolean;
};

export const THUMB_WIDTH = 300;
export const THUMB_HEIGHT = 140;

type Row = Record<string, unknown>;

function rows(doc: unknown, key: string): Row[] {
  if (!doc || typeof doc !== "object") return [];
  const value = (doc as Row)[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Row => !!item && typeof item === "object" && !Array.isArray(item));
}

function str(row: Row | undefined, key: string): string {
  const value = row?.[key];
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function sub(row: Row, key: string): Row {
  const value = row[key];
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Row) : {};
}

/** Cuts text to roughly fit a width, in viewBox units, at a font size. */
export function fitText(text: string, width: number, size: number): string {
  const max = Math.max(1, Math.floor(width / (size * 0.56)));
  if (text.length <= max) return text;
  if (max <= 1) return "…";
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function scene(shapes: ThumbShape[]): ThumbScene {
  return { width: THUMB_WIDTH, height: THUMB_HEIGHT, shapes };
}

function curve(x1: number, y1: number, x2: number, y2: number, vertical: boolean): string {
  if (vertical) {
    const mid = (y1 + y2) / 2;
    return `M${round(x1)} ${round(y1)} C${round(x1)} ${round(mid)} ${round(x2)} ${round(mid)} ${round(x2)} ${round(y2)}`;
  }
  const mid = (x1 + x2) / 2;
  return `M${round(x1)} ${round(y1)} C${round(mid)} ${round(y1)} ${round(mid)} ${round(y2)} ${round(x2)} ${round(y2)}`;
}

/* ------------------------------------------------------------------ racks */

const ROLE_TONES: Record<string, ThumbTone> = {
  router: "t0",
  switch: "t1",
  firewall: "t4",
  server: "t7",
  storage: "t3",
  "load balancer": "t5",
  ups: "t6",
  "patch panel": "soft",
  "cable manager": "line",
  "blank panel": "elevated",
};

export function rackRoleTone(role: string): ThumbTone {
  return ROLE_TONES[role.trim().toLowerCase()] ?? "other";
}

const MAX_RACKS = 6;

function rackScene(doc: unknown, compact: boolean): ThumbScene | null {
  const racks = rows(doc, "racks").slice(0, MAX_RACKS);
  if (racks.length === 0) return null;
  const devices = rows(doc, "devices");
  const heights = racks.map((rack) => clamp(Math.round(Number(str(rack, "heightU")) || 42), 1, 60));
  const maxU = Math.max(...heights);
  const top = 8;
  const bottom = compact ? THUMB_HEIGHT - 6 : THUMB_HEIGHT - 18;
  const unit = (bottom - top) / maxU;
  const gap = racks.length > 4 ? 8 : 12;
  const width = Math.min(56, (THUMB_WIDTH - 20 - gap * (racks.length - 1)) / racks.length);
  const total = width * racks.length + gap * (racks.length - 1);
  let x = (THUMB_WIDTH - total) / 2;
  const shapes: ThumbShape[] = [];
  racks.forEach((rack, index) => {
    const height = heights[index]!;
    const rackTop = bottom - height * unit;
    const name = str(rack, "name");
    const topDown = /top/i.test(str(rack, "numbering").split(/\s+to\s+/i)[0] ?? "");
    shapes.push({ type: "rect", x: round(x - 2), y: round(rackTop - 3), w: round(width + 4), h: round(height * unit + 6), r: 2, fill: "muted", stroke: "soft" });
    shapes.push({ type: "rect", x: round(x), y: round(rackTop), w: 2.2, h: round(height * unit), fill: "soft", opacity: 0.7 });
    shapes.push({ type: "rect", x: round(x + width - 2.2), y: round(rackTop), w: 2.2, h: round(height * unit), fill: "soft", opacity: 0.7 });
    for (const device of devices) {
      if (str(device, "rack") !== name || !name) continue;
      if (/^rear$/i.test(str(device, "face"))) continue;
      const position = Math.round(Number(str(device, "position")));
      const size = clamp(Math.round(Number(str(device, "heightU")) || 1), 1, height);
      if (!Number.isFinite(position) || position < 1 || position > height) continue;
      const span = Math.min(size, height - position + 1);
      const y = topDown ? rackTop + (position - 1) * unit : bottom - (position + span - 1) * unit;
      const role = str(device, "role");
      const tone = rackRoleTone(role);
      shapes.push({
        type: "rect",
        x: round(x + 3.2),
        y: round(y + 0.35),
        w: round(width - 6.4),
        h: round(Math.max(0.8, span * unit - 0.7)),
        r: 0.8,
        fill: tone,
        stroke: tone === "elevated" ? "line" : undefined,
      });
    }
    if (!compact && name) {
      shapes.push({ type: "text", x: round(x + width / 2), y: THUMB_HEIGHT - 5, text: fitText(name, width + gap - 2, 9), fill: "soft", size: 9, anchor: "middle" });
    }
    x += width + gap;
  });
  return scene(shapes);
}

/* --------------------------------------------------------------- circuits */

/** Bandwidth in Mbps from text such as `10 Gbps` or `500/30 Mbps`, or null. */
export function bandwidthMbps(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?)?\s*([kmgt])?\s*b(?:it|ps|\/s)/i);
  if (!match) return null;
  const value = Number(match[1]);
  const unit = (match[2] ?? "m").toLowerCase();
  const factor = unit === "k" ? 0.001 : unit === "g" ? 1000 : unit === "t" ? 1_000_000 : 1;
  const mbps = value * factor;
  return mbps > 0 ? mbps : null;
}

function circuitWidth(bandwidth: string): number {
  const mbps = bandwidthMbps(bandwidth);
  if (mbps === null) return 1.4;
  return round(clamp(1 + Math.log10(mbps) * 0.85, 1, 5));
}

const WIRELESS = /\b(lte|[345]g|wireless|cellular|satellite|microwave)\b/i;
const LEAVING = /disconnect|decommission|cancel|retired/i;

type CircuitNode = { key: string; label: string; side: "a" | "z" };

const MAX_SIDE = 6;

function circuitScene(doc: unknown, compact: boolean): ThumbScene | null {
  const circuits = rows(doc, "circuits");
  const aNodes = new Map<string, CircuitNode>();
  const zNodes = new Map<string, CircuitNode>();
  const links: { a: string; z: string; width: number; dashed: boolean; tone: ThumbTone }[] = [];
  for (const circuit of circuits) {
    const a = str(circuit, "aSite") || str(circuit, "aDevice");
    const z = str(circuit, "zSite") || str(circuit, "carrier") || str(circuit, "serviceType") || "Carrier";
    if (!a) continue;
    if (!aNodes.has(a)) aNodes.set(a, { key: a, label: a, side: "a" });
    links.push({
      a,
      z,
      width: circuitWidth(str(circuit, "bandwidth")),
      dashed: WIRELESS.test(`${str(circuit, "serviceType")} ${str(circuit, "handoff")}`) || LEAVING.test(str(circuit, "status")),
      tone: LEAVING.test(str(circuit, "status")) ? "danger" : WIRELESS.test(`${str(circuit, "serviceType")} ${str(circuit, "handoff")}`) ? "t6" : "accent",
    });
  }
  for (const link of links) {
    if (aNodes.has(link.z)) continue;
    if (!zNodes.has(link.z)) zNodes.set(link.z, { key: link.z, label: link.z, side: "z" });
  }
  // A site that is also a far end (DC East to DC West, where DC West has its own circuits) stays on the left.
  const left = [...aNodes.values()].slice(0, MAX_SIDE);
  const right = [...zNodes.values()].slice(0, MAX_SIDE);
  if (left.length === 0) return null;
  const top = 10;
  const bottom = THUMB_HEIGHT - 10;
  const nodeW = 104;
  const leftX = 10;
  const rightX = THUMB_WIDTH - 10 - nodeW;
  const place = (nodes: CircuitNode[]) => {
    const slot = (bottom - top) / Math.max(nodes.length, 1);
    const height = clamp(slot - 6, 9, compact ? 30 : 26);
    return new Map(nodes.map((node, index) => [node.key, { y: top + slot * index + slot / 2, h: height }]));
  };
  const leftPlace = place(left);
  const rightPlace = place(right);
  const shapes: ThumbShape[] = [];
  const shown = links.filter((link) => leftPlace.has(link.a) && (rightPlace.has(link.z) || leftPlace.has(link.z)));
  const fanOut = new Map<string, number>();
  const fanIn = new Map<string, number>();
  const outTotal = new Map<string, number>();
  const inTotal = new Map<string, number>();
  for (const link of shown) {
    outTotal.set(link.a, (outTotal.get(link.a) ?? 0) + 1);
    inTotal.set(link.z, (inTotal.get(link.z) ?? 0) + 1);
  }
  const spread = (index: number, count: number, height: number) => (count <= 1 ? 0 : (index - (count - 1) / 2) * Math.min(5, (height - 4) / (count - 1)));
  for (const link of shown) {
    const from = leftPlace.get(link.a)!;
    const outIndex = fanOut.get(link.a) ?? 0;
    fanOut.set(link.a, outIndex + 1);
    const inIndex = fanIn.get(link.z) ?? 0;
    fanIn.set(link.z, inIndex + 1);
    const y1 = from.y + spread(outIndex, outTotal.get(link.a)!, from.h);
    const sameSide = leftPlace.get(link.z);
    if (sameSide) {
      // Site to site on the left, such as a wavelength between two data centers: a loop on the right.
      const y2 = sameSide.y + spread(inIndex, inTotal.get(link.z)!, sameSide.h);
      const x = leftX + nodeW;
      shapes.push({
        type: "path",
        d: `M${x} ${round(y1)} C${x + 40} ${round(y1)} ${x + 40} ${round(y2)} ${x} ${round(y2)}`,
        stroke: link.tone,
        width: link.width,
        dashed: link.dashed,
      });
      continue;
    }
    const to = rightPlace.get(link.z)!;
    const y2 = to.y + spread(inIndex, inTotal.get(link.z)!, to.h);
    shapes.push({ type: "path", d: curve(leftX + nodeW, y1, rightX, y2, false), stroke: link.tone, width: link.width, dashed: link.dashed });
  }
  const drawNode = (node: CircuitNode, x: number, at: { y: number; h: number }) => {
    const carrier = node.side === "z";
    shapes.push({
      type: "rect",
      x,
      y: round(at.y - at.h / 2),
      w: nodeW,
      h: round(at.h),
      r: carrier ? round(at.h / 2) : 3,
      fill: carrier ? "accentSoft" : "elevated",
      stroke: carrier ? "accent" : "soft",
    });
    if (!carrier) {
      // A small building mark on a site.
      const size = Math.min(at.h - 4, 10);
      shapes.push({ type: "rect", x: x + 4, y: round(at.y - size / 2), w: round(size * 0.8), h: round(size), r: 0.8, fill: "soft" });
    }
    if (!compact && at.h >= 10) {
      const inset = carrier ? 8 : 8 + Math.min(at.h - 4, 10);
      const size = at.h >= 14 ? 10 : 8.5;
      shapes.push({ type: "text", x: x + inset, y: round(at.y + size * 0.36), text: fitText(node.label, nodeW - inset - 5, size), fill: "ink", size });
    }
  };
  for (const node of left) drawNode(node, leftX, leftPlace.get(node.key)!);
  for (const node of right) drawNode(node, rightX, rightPlace.get(node.key)!);
  return scene(shapes);
}

/* ------------------------------------------------------------------ cable */

const FIBER = /\b(om\d|os\d|smf|mmf|fiber|fibre|single-?mode|multi-?mode)\b/i;

type CableNode = { key: string; building: string; floor: string; label: string };

function floorRank(floor: string): number {
  const match = floor.match(/-?\d+(?:\.\d+)?/);
  if (match) return Number(match[0]);
  if (/^(g|ground|lobby)$/i.test(floor)) return 0;
  if (/^(b|basement)/i.test(floor)) return -1;
  return Number.NaN;
}

type CableLevel = "room" | "rack" | "panel";

function cableNodeFor(end: Row, level: CableLevel): CableNode | null {
  const building = str(end, "building");
  const floor = str(end, "floor");
  const room = str(end, "room");
  const rack = str(end, "rack");
  const panel = str(end, "panel");
  const place = [building, floor, room];
  let label = room || floor || building;
  if (level === "rack" && rack) {
    place.push(rack);
    label = rack;
  }
  if (level === "panel" && (panel || rack)) {
    place.push(rack, panel);
    label = panel || rack;
  }
  if (!label) return null;
  return { key: place.join("\u0000"), building, floor, label };
}

const MAX_BUILDINGS = 4;
const MAX_FLOORS = 4;
const MAX_ROW_NODES = 3;

function cableScene(doc: unknown, compact: boolean): ThumbScene | null {
  const runs = rows(doc, "runs");
  if (runs.length === 0) return null;
  let level: CableLevel = "room";
  const distinct = (choice: CableLevel) => {
    const keys = new Set<string>();
    for (const run of runs) {
      for (const end of [sub(run, "source"), sub(run, "destination")]) {
        const node = cableNodeFor(end, choice);
        if (node) keys.add(node.key);
      }
    }
    return keys.size;
  };
  if (distinct("room") < 2) level = distinct("rack") >= 2 ? "rack" : "panel";
  const nodes = new Map<string, CableNode>();
  const edges = new Map<string, { a: string; b: string; fiber: boolean; count: number }>();
  for (const run of runs) {
    const a = cableNodeFor(sub(run, "source"), level);
    const b = cableNodeFor(sub(run, "destination"), level);
    if (!a || !b || a.key === b.key) continue;
    if (!nodes.has(a.key)) nodes.set(a.key, a);
    if (!nodes.has(b.key)) nodes.set(b.key, b);
    const fiber = FIBER.test(str(run, "media"));
    const [first, second] = a.key < b.key ? [a.key, b.key] : [b.key, a.key];
    const key = `${first}\u0001${second}\u0001${fiber ? "f" : "c"}`;
    const edge = edges.get(key) ?? { a: a.key, b: b.key, fiber, count: 0 };
    edge.count += 1;
    edges.set(key, edge);
  }
  if (nodes.size === 0) return null;

  // Buildings are columns, floors stack with the highest on top, rooms sit side by side.
  const buildings: { name: string; floors: { name: string; nodes: CableNode[] }[] }[] = [];
  for (const node of nodes.values()) {
    let building = buildings.find((item) => item.name === node.building);
    if (!building) {
      if (buildings.length >= MAX_BUILDINGS) continue;
      building = { name: node.building, floors: [] };
      buildings.push(building);
    }
    let floor = building.floors.find((item) => item.name === node.floor);
    if (!floor) {
      floor = { name: node.floor, nodes: [] };
      building.floors.push(floor);
    }
    if (floor.nodes.length < MAX_ROW_NODES) floor.nodes.push(node);
  }
  // A room with runs to a building on its right sits on the right of its floor, so a trunk does not cross its neighbors.
  const columnOf = new Map<string, number>();
  buildings.forEach((building, column) => {
    for (const floor of building.floors) for (const node of floor.nodes) columnOf.set(node.key, column);
  });
  const pull = new Map<string, number>();
  for (const edge of edges.values()) {
    const a = columnOf.get(edge.a);
    const b = columnOf.get(edge.b);
    if (a === undefined || b === undefined || a === b) continue;
    pull.set(edge.a, (pull.get(edge.a) ?? 0) + Math.sign(b - a));
    pull.set(edge.b, (pull.get(edge.b) ?? 0) + Math.sign(a - b));
  }
  for (const building of buildings) {
    for (const floor of building.floors) floor.nodes.sort((x, y) => (pull.get(x.key) ?? 0) - (pull.get(y.key) ?? 0));
  }
  for (const building of buildings) {
    building.floors.sort((x, y) => {
      const a = floorRank(x.name);
      const b = floorRank(y.name);
      if (Number.isNaN(a) || Number.isNaN(b)) return 0;
      return b - a;
    });
    building.floors = building.floors.slice(0, MAX_FLOORS);
  }

  const shapes: ThumbShape[] = [];
  const top = 8;
  const bottom = compact ? THUMB_HEIGHT - 8 : THUMB_HEIGHT - 18;
  const gap = 10;
  // A building with more rooms side by side gets a wider column.
  const weights = buildings.map((building) => Math.max(1, ...building.floors.map((floor) => floor.nodes.length)));
  const weightTotal = weights.reduce((sum, value) => sum + value, 0);
  const usable = THUMB_WIDTH - 16 - gap * (buildings.length - 1);
  const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
  let columnX = 8;
  buildings.forEach((building, column) => {
    const columnW = (usable * weights[column]!) / weightTotal;
    const x = columnX;
    columnX += columnW + gap;
    shapes.push({ type: "rect", x: round(x), y: top, w: round(columnW), h: bottom - top, r: 6, fill: "muted", stroke: "line" });
    if (!compact && building.name) {
      shapes.push({ type: "text", x: round(x + columnW / 2), y: THUMB_HEIGHT - 5, text: fitText(building.name, columnW, 9), fill: "soft", size: 9, anchor: "middle", bold: true });
    }
    const rowH = (bottom - top) / building.floors.length;
    building.floors.forEach((floor, row) => {
      const y = top + rowH * row;
      if (row > 0) {
        shapes.push({ type: "path", d: `M${round(x + 4)} ${round(y)} H${round(x + columnW - 4)}`, stroke: "line", width: 1, dashed: true });
      }
      const cellW = (columnW - 8) / floor.nodes.length;
      const boxH = clamp(rowH - 12, 8, compact ? 34 : 26);
      floor.nodes.forEach((node, index) => {
        const boxW = Math.min(cellW - 8, 80);
        const cx = x + 4 + cellW * index + cellW / 2;
        boxes.set(node.key, { x: cx - boxW / 2, y: y + rowH / 2 - boxH / 2, w: boxW, h: boxH });
      });
    });
  });

  const drawn = [...edges.values()].filter((edge) => boxes.has(edge.a) && boxes.has(edge.b));
  const pairCount = new Map<string, number>();
  const pairIndex = new Map<string, number>();
  const pairOf = (edge: { a: string; b: string }) => (edge.a < edge.b ? `${edge.a}\u0001${edge.b}` : `${edge.b}\u0001${edge.a}`);
  for (const edge of drawn) pairCount.set(pairOf(edge), (pairCount.get(pairOf(edge)) ?? 0) + 1);
  const badges: ThumbShape[] = [];
  for (const edge of drawn) {
    const pair = pairOf(edge);
    const index = pairIndex.get(pair) ?? 0;
    pairIndex.set(pair, index + 1);
    const offset = (index - ((pairCount.get(pair) ?? 1) - 1) / 2) * 6;
    const a = boxes.get(edge.a)!;
    const b = boxes.get(edge.b)!;
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const vertical = Math.abs(by - ay) > Math.abs(bx - ax) * 0.6;
    const skips = Math.abs((columnOf.get(edge.a) ?? 0) - (columnOf.get(edge.b) ?? 0)) > 1;
    const spreadBadge = (index - ((pairCount.get(pair) ?? 1) - 1) / 2) * 18;
    let d: string;
    let mx: number;
    let my: number;
    if (skips && !vertical) {
      // A run past a building in between arcs over it instead of through its rooms.
      const lift = Math.min(34, Math.min(a.y, b.y) - top + 6) + Math.abs(offset);
      const y1 = a.y;
      const y2 = b.y;
      d = `M${round(ax + offset)} ${round(y1)} C${round(ax + offset)} ${round(y1 - lift)} ${round(bx + offset)} ${round(y2 - lift)} ${round(bx + offset)} ${round(y2)}`;
      mx = (ax + bx) / 2 + offset + spreadBadge;
      my = (y1 + y2) / 2 - lift * 0.75;
    } else if (vertical) {
      const down = by > ay;
      const y1 = down ? a.y + a.h : a.y;
      const y2 = down ? b.y : b.y + b.h;
      d = curve(ax + offset, y1, bx + offset, y2, true);
      mx = (ax + bx) / 2 + offset;
      my = (y1 + y2) / 2 + spreadBadge;
    } else {
      const right = bx > ax;
      const x1 = right ? a.x + a.w : a.x;
      const x2 = right ? b.x : b.x + b.w;
      d = curve(x1, ay + offset, x2, by + offset, false);
      mx = (x1 + x2) / 2 + spreadBadge;
      my = (ay + by) / 2 + offset;
    }
    const width = round(clamp(1.2 + Math.log2(edge.count) * 1.1, 1.2, 5));
    shapes.push({ type: "path", d, stroke: edge.fiber ? "accent" : "t6", width: compact ? width + 0.6 : width });
    if (!compact && edge.count > 1) {
      const text = `×${edge.count}`;
      const w = text.length * 5.6 + 7;
      badges.push({ type: "rect", x: round(mx - w / 2), y: round(my - 6.5), w: round(w), h: 13, r: 6.5, fill: "elevated", stroke: edge.fiber ? "accent" : "t6" });
      badges.push({ type: "text", x: round(mx), y: round(my + 3.2), text, fill: "ink", size: 9, anchor: "middle" });
    }
  }
  for (const node of nodes.values()) {
    const box = boxes.get(node.key);
    if (!box) continue;
    shapes.push({ type: "rect", x: round(box.x), y: round(box.y), w: round(box.w), h: round(box.h), r: 3, fill: "elevated", stroke: "soft" });
    if (!compact && box.h >= 10) {
      const size = box.h >= 16 ? 10 : 8.5;
      shapes.push({ type: "text", x: round(box.x + box.w / 2), y: round(box.y + box.h / 2 + size * 0.36), text: fitText(node.label, box.w - 5, size), fill: "ink", size, anchor: "middle" });
    }
  }
  shapes.push(...badges);
  return scene(shapes);
}

/* ---------------------------------------------------------------- runbook */

const PHASE_TONES: Record<string, ThumbTone> = {
  "pre-check": "t0",
  precheck: "t0",
  communication: "t6",
  implementation: "t1",
  validation: "t5",
  rollback: "danger",
  "post-implementation": "t7",
};

export function phaseTone(phase: string): ThumbTone {
  return PHASE_TONES[phase.trim().toLowerCase()] ?? "t3";
}

/** Minutes from text such as `15`, `15 min`, `1 h`, or `1h 30m`. Zero when it has no number. */
export function durationMinutes(text: string): number {
  let total = 0;
  let found = false;
  for (const match of text.matchAll(/(\d+(?:\.\d+)?)\s*(h(?:ours?|rs?)?|m(?:in(?:utes?|s)?)?)?/gi)) {
    found = true;
    const value = Number(match[1]);
    total += /^h/i.test(match[2] ?? "") ? value * 60 : value;
  }
  return found ? total : 0;
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const DONE = /^(done|complete|completed|success|successful|passed)$/i;

function runbookScene(doc: unknown, compact: boolean): ThumbScene | null {
  const steps = rows(doc, "steps");
  if (steps.length === 0) return null;
  const minutes = steps.map((step) => durationMinutes(str(step, "duration")));
  const timed = minutes.some((value) => value > 0);
  const weights = minutes.map((value) => (timed ? Math.max(value, 1) : 1));
  const segments: { phase: string; weight: number }[] = [];
  steps.forEach((step, index) => {
    const phase = str(step, "phase");
    const last = segments[segments.length - 1];
    if (last && last.phase === phase) last.weight += weights[index]!;
    else segments.push({ phase, weight: weights[index]! });
  });
  const shapes: ThumbShape[] = [];
  const left = 10;
  const right = THUMB_WIDTH - 10;
  const barY = 10;
  const barH = compact ? 16 : 10;
  const totalWeight = segments.reduce((sum, item) => sum + item.weight, 0);
  const gaps = 1.5 * (segments.length - 1);
  let x = left;
  for (const segment of segments) {
    const w = Math.max(2, ((right - left - gaps) * segment.weight) / totalWeight);
    shapes.push({ type: "rect", x: round(x), y: barY, w: round(w), h: barH, r: 2, fill: phaseTone(segment.phase) });
    x += w + 1.5;
  }
  let y = barY + barH + 8;
  if (!compact) {
    const total = minutes.reduce((sum, value) => sum + value, 0);
    const parts = [`${steps.length} ${steps.length === 1 ? "step" : "steps"}`];
    if (total > 0) parts.push(formatMinutes(total));
    const phases = new Set(steps.map((step) => str(step, "phase")).filter(Boolean)).size;
    if (phases > 0) parts.push(`${phases} ${phases === 1 ? "phase" : "phases"}`);
    shapes.push({ type: "text", x: left, y: y + 5, text: parts.join(" · "), fill: "soft", size: 9 });
    y += 14;
  }
  const rowH = compact ? 17 : 16;
  const room = Math.floor((THUMB_HEIGHT - 2 - y) / rowH);
  const fits = steps.length <= room ? steps.length : Math.max(1, room - 1);
  steps.slice(0, fits).forEach((step, index) => {
    const rowY = y + index * rowH;
    const done = DONE.test(str(step, "status"));
    const box = compact ? 10 : 10;
    shapes.push({ type: "rect", x: left, y: rowY, w: box, h: box, r: 1.5, fill: done ? "ok" : "elevated", stroke: done ? "ok" : "soft" });
    if (done) {
      shapes.push({ type: "path", d: `M${left + box * 0.22} ${round(rowY + box * 0.52)} L${round(left + box * 0.42)} ${round(rowY + box * 0.74)} L${round(left + box * 0.8)} ${round(rowY + box * 0.28)}`, stroke: "elevated", width: 1.4 });
    }
    shapes.push({ type: "rect", x: left + box + 4, y: rowY, w: 3, h: box, r: 1, fill: phaseTone(str(step, "phase")) });
    const task = str(step, "task") || "Step";
    const textX = left + box + 11;
    if (compact) {
      const w = clamp(task.length * 4, 40, right - textX - 10);
      shapes.push({ type: "rect", x: textX, y: rowY + 3, w: round(w), h: 4, r: 2, fill: "soft", opacity: 0.55 });
      return;
    }
    const duration = minutes[index]! > 0 ? formatMinutes(minutes[index]!) : "";
    const durationW = duration ? duration.length * 5 + 8 : 0;
    shapes.push({ type: "text", x: textX, y: rowY + 8.6, text: fitText(task, right - textX - durationW, 10), fill: "ink", size: 10 });
    if (duration) shapes.push({ type: "text", x: right, y: rowY + 8.6, text: duration, fill: "soft", size: 9, anchor: "end" });
  });
  if (fits < steps.length && !compact) {
    const more = steps.length - fits;
    shapes.push({ type: "text", x: left + 21, y: y + fits * rowH + 8.6, text: `+ ${more} more ${more === 1 ? "step" : "steps"}`, fill: "soft", size: 9 });
  }
  return scene(shapes);
}

/* ----------------------------------------------------------------- IP plan */

const PURPOSE_TONES: readonly ThumbTone[] = ["t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7"];

function ipPlanScene(doc: unknown, compact: boolean): ThumbScene | null {
  const subnets = rows(doc, "subnets")
    .map((row) => ({ row, prefix: parsePrefix(str(row, "prefix")) }))
    .filter((item): item is { row: Row; prefix: NonNullable<ReturnType<typeof parsePrefix>> } => item.prefix !== null);
  if (subnets.length === 0) return null;
  const purposes: string[] = [];
  const toneOf = (row: Row): ThumbTone => {
    const purpose = str(row, "purpose").toLowerCase();
    if (!purpose) return "soft";
    let index = purposes.indexOf(purpose);
    if (index < 0) {
      purposes.push(purpose);
      index = purposes.length - 1;
    }
    return PURPOSE_TONES[index % PURPOSE_TONES.length]!;
  };
  for (const item of subnets) toneOf(item.row);
  const shapes: ThumbShape[] = [];
  const left = 10;
  const right = THUMB_WIDTH - 10;
  const labelW = compact ? 0 : 32;
  let y = 10;
  const barH = compact ? 18 : 12;
  for (const family of [4, 6] as const) {
    const items = subnets
      .filter((item) => item.prefix.family === family)
      .sort((a, b) => (a.prefix.network < b.prefix.network ? -1 : a.prefix.network > b.prefix.network ? 1 : a.prefix.length - b.prefix.length));
    if (items.length === 0) continue;
    const bits = family === 4 ? 32 : 128;
    const weights = items.map((item) => Math.max(1, Math.min(bits - item.prefix.length, family === 4 ? 16 : 64)));
    const total = weights.reduce((sum, value) => sum + value, 0);
    const start = left + labelW;
    const span = right - start - 1.2 * (items.length - 1);
    if (!compact) shapes.push({ type: "text", x: left, y: y + barH - 2.5, text: `IPv${family}`, fill: "soft", size: 9, bold: true });
    shapes.push({ type: "rect", x: start - 1.5, y: y - 1.5, w: right - start + 3, h: barH + 3, r: 3, fill: "muted", stroke: "line" });
    let x = start;
    items.forEach((item, index) => {
      const w = Math.max(1, (span * weights[index]!) / total);
      shapes.push({ type: "rect", x: round(x), y, w: round(w), h: barH, r: 1.2, fill: toneOf(item.row) });
      x += w + 1.2;
    });
    y += barH + 7;
  }
  y += compact ? 2 : 3;
  const rowH = compact ? 15 : 16;
  const room = Math.floor((THUMB_HEIGHT - 2 - y) / rowH);
  const fits = subnets.length <= room ? subnets.length : Math.max(1, room - 1);
  const chipW = compact ? 18 : 38;
  const chipH = compact ? 9 : 12;
  subnets.slice(0, fits).forEach((item, index) => {
    const rowY = y + index * rowH;
    const tone = toneOf(item.row);
    const vlan = str(item.row, "vlan");
    shapes.push({ type: "rect", x: left, y: rowY, w: chipW, h: chipH, r: chipH / 2, fill: tone });
    if (compact) {
      shapes.push({ type: "rect", x: left + chipW + 6, y: rowY + 2.5, w: round(clamp(item.prefix.text.length * 4.5, 30, 110)), h: 4, r: 2, fill: "soft", opacity: 0.55 });
      return;
    }
    shapes.push({ type: "text", x: left + chipW / 2, y: rowY + 8.8, text: vlan ? fitText(`V${vlan}`, chipW - 3, 8) : "—", fill: "elevated", size: 8, anchor: "middle", bold: true });
    const prefixX = left + chipW + 7;
    const prefixW = 128;
    shapes.push({ type: "text", x: prefixX, y: rowY + 9.6, text: fitText(item.prefix.text, prefixW, 10), fill: "ink", size: 10, mono: true });
    const name = str(item.row, "name") || str(item.row, "purpose");
    const nameX = prefixX + prefixW + 6;
    if (name) shapes.push({ type: "text", x: nameX, y: rowY + 9.6, text: fitText(name, right - nameX, 9.5), fill: "soft", size: 9.5 });
  });
  if (fits < subnets.length && !compact) {
    const more = subnets.length - fits;
    shapes.push({ type: "text", x: left + chipW + 7, y: y + fits * rowH + 9.6, text: `+ ${more} more ${more === 1 ? "subnet" : "subnets"}`, fill: "soft", size: 9 });
  }
  return scene(shapes);
}

/**
 * The picture for a tool template, or null when its document has nothing to
 * draw. Then the card keeps its plain label.
 */
export function toolThumbnail(kind: ThumbKind, doc: unknown, options: ThumbOptions = {}): ThumbScene | null {
  const compact = options.compact === true;
  if (kind === "racks") return rackScene(doc, compact);
  if (kind === "circuit") return circuitScene(doc, compact);
  if (kind === "cable") return cableScene(doc, compact);
  if (kind === "runbook") return runbookScene(doc, compact);
  return ipPlanScene(doc, compact);
}
