/** Label cards sized to the measured text. Nothing is clipped from either end. */

export const LABEL_FONT = "600 22px sans-serif";
/** 2-D label size in the diagram's own units. Cards are measured against this size. */
export const FLAT_LABEL_FONT = 0.28;
/** Padding, in CSS pixels, that a 2-D card keeps on each side after the viewBox scale. */
export const FLAT_LABEL_SCREEN_PAD = 4;
export const SHORT_NAMES_KEY = "nerdgram.topologyShortNames";
/** With no saved choice, long lists use the first label so the cards can sit apart. */
export const SHORT_NAMES_AUTO_AT = 24;
const PAD_X = 16;
const CSS_HEIGHT = 40;

export function shortHostname(name: string): string {
  const trimmed = name.trim();
  const head = trimmed.split(".")[0] ?? "";
  return head || trimmed;
}

/** Full name, or the first label only. The full name stays available to the caller. */
export function labelText(name: string, short: boolean): string {
  return short ? shortHostname(name) : name;
}

export function measureLabel(text: string, measure?: (text: string, font: string) => number): number {
  if (measure) {
    const width = measure(text, LABEL_FONT);
    return Number.isFinite(width) && width > 0 ? width : text.length * 12;
  }
  if (typeof document === "undefined") return Math.max(text.length, 1) * 12;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context || typeof context.measureText !== "function") return Math.max(text.length, 1) * 12;
  context.font = LABEL_FONT;
  const width = context.measureText(text).width;
  return Number.isFinite(width) && width > 0 ? width : Math.max(text.length, 1) * 12;
}

export function labelPixelRatio(deviceRatio: number, labelCount: number): number {
  const ratio = Math.min(2, Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1);
  if (labelCount > 80) return 1;
  return Math.max(1, ratio);
}

export type LabelSize = {
  text: string;
  textWidth: number;
  cssWidth: number;
  cssHeight: number;
  width: number;
  height: number;
};

/** Canvas size includes padding and the pixel ratio, and is at least as wide as the measured text. */
export function labelSize(text: string, deviceRatio: number, labelCount: number, measure?: (text: string, font: string) => number): LabelSize {
  const textWidth = measureLabel(text, measure);
  const cssWidth = Math.max(24, Math.ceil(textWidth + PAD_X * 2));
  const cssHeight = CSS_HEIGHT;
  const ratio = labelPixelRatio(deviceRatio, labelCount);
  return {
    text,
    textWidth,
    cssWidth,
    cssHeight,
    width: Math.ceil(cssWidth * ratio),
    height: Math.ceil(cssHeight * ratio),
  };
}

/** Constant world height, so a long name gets a wider card instead of a smaller font. */
export function labelSpriteScale(size: LabelSize, worldHeight = 0.36): { x: number; y: number; z: number } {
  const aspect = size.cssWidth / Math.max(size.cssHeight, 1);
  return { x: worldHeight * aspect, y: worldHeight, z: 1 };
}

export type LabelAnchor = {
  id: string;
  x: number;
  z: number;
  halfWidth: number;
  halfHeight?: number;
  /** Higher stays on screen when cards cannot all fit. */
  priority?: number;
};

export type PlacedLabel = { x: number; z: number; y: number; visible: boolean; leader: boolean };

/** Chassis hit target. The card's near edge starts just outside this. */
export const NODE_MARK_RADIUS = 0.56;
/** Gap between the node and the near edge of a card that has not been moved. */
export const LABEL_ANCHOR_GAP = 0.08;
/** A nudge smaller than this is still "next to the node" and draws no leader. */
const LEADER_SLACK = 0.06;

function spokeUnit(x: number, z: number, center: { x: number; z: number }, middle = 1e-6): { ux: number; uz: number } {
  let dx = x - center.x;
  let dz = z - center.z;
  let len = Math.hypot(dx, dz);
  // A device in the middle has no spoke. Straight up keeps its card closest and off its neighbors.
  if (len < middle) {
    dx = 0;
    dz = -1;
    len = 1;
  }
  return { ux: dx / len, uz: dz / len };
}

/** How far an axis-aligned card extends from its center along a unit spoke. */
export function radialHalfExtent(halfWidth: number, halfHeight: number, ux: number, uz: number): number {
  return halfWidth * Math.abs(ux) + halfHeight * Math.abs(uz);
}

/**
 * Card center just outside the node, on the spoke from the hub through the device.
 * The near edge of the card, not its center, is what sits next to the node.
 */
export function anchorOnSpoke(
  node: { x: number; z: number },
  center: { x: number; z: number },
  halfWidth: number,
  halfHeight: number,
): { x: number; z: number } {
  const { ux, uz } = spokeUnit(node.x, node.z, center, NODE_MARK_RADIUS);
  const reach = NODE_MARK_RADIUS + LABEL_ANCHOR_GAP + radialHalfExtent(halfWidth, halfHeight, ux, uz);
  return { x: node.x + ux * reach, z: node.z + uz * reach };
}

/** Line from the node rim to the near edge of the card. Both ends are in diagram units. */
export function leaderSegment(
  node: { x: number; z: number },
  card: { x: number; z: number },
  halfWidth: number,
  halfHeight: number,
): { x1: number; z1: number; x2: number; z2: number } {
  const { ux, uz } = spokeUnit(card.x, card.z, node);
  const inset = radialHalfExtent(halfWidth, halfHeight, ux, uz);
  return {
    x1: node.x + ux * NODE_MARK_RADIUS,
    z1: node.z + uz * NODE_MARK_RADIUS,
    x2: card.x - ux * inset,
    z2: card.z - uz * inset,
  };
}

/**
 * Seat each card next to its node along the spoke. Nudge outward when cards meet.
 * A card that had to move sets `leader` so the view can draw a line back.
 * A card that still collides is hidden. Selection and the hub pass a higher priority.
 */
export function placeLabels(
  anchors: readonly LabelAnchor[],
  center: { x: number; z: number },
  gap = 0.04,
): Map<string, PlacedLabel> {
  const ordered = anchors
    .map((anchor) => ({
      ...anchor,
      halfHeight: anchor.halfHeight ?? 0.2,
      priority: anchor.priority ?? 0,
    }))
    .sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  const visible: { x: number; z: number; half: number; halfH: number }[] = [];
  const result = new Map<string, PlacedLabel>();
  for (const anchor of ordered) {
    const rest = anchorOnSpoke(anchor, center, anchor.halfWidth, anchor.halfHeight);
    let x = rest.x;
    let z = rest.z;
    let shown = false;
    for (let step = 0; step < 3; step += 1) {
      const hit = visible.some((other) => boxesOverlap(x, z, anchor.halfWidth, anchor.halfHeight, other, gap));
      if (!hit) {
        shown = true;
        break;
      }
      const { ux, uz } = spokeUnit(anchor.x, anchor.z, center, NODE_MARK_RADIUS);
      const stepOut = Math.min(anchor.halfWidth * 0.22 + 0.08, 0.55);
      x += ux * stepOut;
      z += uz * stepOut;
    }
    if (shown) visible.push({ x, z, half: anchor.halfWidth, halfH: anchor.halfHeight });
    const leader = Math.hypot(x - rest.x, z - rest.z) > LEADER_SLACK;
    result.set(anchor.id, { x, z, y: 0, visible: shown, leader });
  }
  return result;
}

/** Overlap in the diagram plane. A vertical nudge does not count as separation. */
function boxesOverlap(
  x: number,
  z: number,
  half: number,
  halfH: number,
  other: { x: number; z: number; half: number; halfH: number },
  gap: number,
): boolean {
  return Math.abs(x - other.x) < half + other.half + gap && Math.abs(z - other.z) < halfH + other.halfH + gap;
}

/** Pairs of visible cards whose boxes still meet. */
export function countLabelOverlaps(
  placed: ReadonlyMap<string, PlacedLabel>,
  sizeOf: (id: string) => { halfWidth: number; halfHeight: number },
  gap = 0,
): number {
  const shown = [...placed.entries()].filter(([, spot]) => spot.visible);
  let count = 0;
  for (let i = 0; i < shown.length; i += 1) {
    for (let j = i + 1; j < shown.length; j += 1) {
      const [idA, a] = shown[i]!;
      const [idB, b] = shown[j]!;
      const sizeA = sizeOf(idA);
      const sizeB = sizeOf(idB);
      if (boxesOverlap(a.x, a.z, sizeA.halfWidth, sizeA.halfHeight, { x: b.x, z: b.z, half: sizeB.halfWidth, halfH: sizeB.halfHeight }, gap)) {
        count += 1;
      }
    }
  }
  return count;
}

/**
 * 2-D card from a measured text width. `measure` is the width of `text` in the
 * reference font (100px). The card is that width, scaled into diagram units, plus padding.
 */
export function flatLabelCard(
  text: string,
  measure: (text: string, font: string) => number,
  svgFontSize = FLAT_LABEL_FONT,
): { textWidth: number; width: number; height: number } {
  const reference = 100;
  const font = `600 ${reference}px sans-serif`;
  const px = measure(text, font);
  const measured = Math.max(0, Number.isFinite(px) ? px : text.length * 56);
  const textWidth = (measured / reference) * svgFontSize;
  // Extra width covers font scaling once the SVG is fitted to the pane (about 1–3 CSS px).
  const padX = svgFontSize * 0.85;
  const padY = svgFontSize * 0.45;
  return {
    textWidth,
    width: textWidth * 1.12 + padX * 2,
    height: svgFontSize * 1.12 + padY * 2,
  };
}

/**
 * Diagram-unit width that still clears the text after the viewBox is fitted to the pane.
 * `textScreenPx` is the text's width in CSS pixels when it is already known (the real glyphs).
 * Otherwise the card's measured text is scaled the same way as the picture.
 */
export function flatLabelWidthAfterScale(
  card: { textWidth: number; width: number },
  viewBoxWidth: number,
  paneWidthPx: number,
  textScreenPx?: number,
  padPx = FLAT_LABEL_SCREEN_PAD,
): number {
  const base = Math.max(card.width, card.textWidth);
  if (!(viewBoxWidth > 0) || !(paneWidthPx > 0) || !(padPx >= 0)) return base;
  const scale = paneWidthPx / viewBoxWidth;
  if (!(scale > 0)) return base;
  const textPx = textScreenPx ?? card.textWidth * scale;
  const needed = (Math.max(0, textPx) + padPx * 2) / scale;
  return Math.max(base, needed);
}

/**
 * Widen placed cards until each one keeps `FLAT_LABEL_SCREEN_PAD` of screen padding
 * at the pane size. Hidden cards stay at their measured width. `overrunPx` is extra
 * CSS pixels the real glyphs used beyond the measured text.
 */
export function widenFlatLabels(
  cards: ReadonlyMap<string, { textWidth: number; width: number; height: number }>,
  placed: ReadonlyMap<string, { x: number; z: number; visible: boolean }>,
  viewRadius: number,
  paneWidthPx: number,
  overrunPx: ReadonlyMap<string, number> = new Map(),
  forceVisible: ReadonlySet<string> = new Set(),
): { half: number; widths: Map<string, number> } {
  const widths = new Map<string, number>();
  for (const [id, card] of cards) widths.set(id, card.width);
  const shown = (id: string, spot: { visible: boolean }) => spot.visible || forceVisible.has(id);
  const growHalf = () => {
    let next = Math.max(viewRadius * 1.2, 1);
    for (const [id, spot] of placed) {
      if (!shown(id, spot)) continue;
      const card = cards.get(id);
      const width = widths.get(id) ?? card?.width ?? 0;
      next = Math.max(next, Math.abs(spot.x) + width / 2, Math.abs(spot.z) + (card?.height ?? 0) / 2);
    }
    return next;
  };
  let half = growHalf();
  if (!(paneWidthPx > 0)) return { half, widths };
  for (let pass = 0; pass < 8; pass += 1) {
    const used = growHalf();
    half = used;
    let grew = false;
    const scale = paneWidthPx / (half * 2);
    for (const [id, card] of cards) {
      const spot = placed.get(id);
      if (!spot || !shown(id, spot)) continue;
      const textPx = card.textWidth * scale + Math.max(0, overrunPx.get(id) ?? 0);
      const next = flatLabelWidthAfterScale(card, half * 2, paneWidthPx, textPx);
      const prev = widths.get(id) ?? card.width;
      if (next > prev + 1e-4) {
        widths.set(id, next);
        grew = true;
      }
    }
    const settled = growHalf();
    if (!grew && Math.abs(settled - used) <= Math.max(used * 0.001, 1e-3)) {
      half = settled;
      break;
    }
    half = settled;
  }
  return { half, widths };
}

/**
 * Replace measured glyph overrun for the labels on screen. A short-name toggle
 * or a theme change must be able to raise or lower the previous value.
 * Returns null when nothing moved by more than `tolerance` CSS pixels.
 */
export function mergeGlyphOverrun(
  current: Readonly<Record<string, number>>,
  measured: Readonly<Record<string, number>>,
  tolerance = 0.4,
): Record<string, number> | null {
  let changed = false;
  const next: Record<string, number> = { ...current };
  for (const [key, raw] of Object.entries(measured)) {
    const overrun = Math.max(0, raw);
    const prev = current[key];
    if (prev === undefined || Math.abs(prev - overrun) > tolerance) {
      next[key] = overrun;
      changed = true;
    }
  }
  return changed ? next : null;
}

/** Saved "short" or "full" wins. With nothing saved, long lists use the short name. */
export function shortNamesFromStorage(raw: string | null, neighborCount: number): boolean {
  if (raw === "short") return true;
  if (raw === "full") return false;
  return neighborCount >= SHORT_NAMES_AUTO_AT;
}

export function writeShortNames(storage: { setItem(key: string, value: string): void } | null, short: boolean): void {
  try {
    storage?.setItem(SHORT_NAMES_KEY, short ? "short" : "full");
  } catch {
    // The choice still applies for this view when storage is blocked.
  }
}

export function readShortNamesRaw(storage: { getItem(key: string): string | null } | null): "short" | "full" | null {
  try {
    const raw = storage?.getItem(SHORT_NAMES_KEY);
    if (raw === "short" || raw === "full") return raw;
    return null;
  } catch {
    return null;
  }
}
