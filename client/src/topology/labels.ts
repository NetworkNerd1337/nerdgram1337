/** Label cards sized to the measured text. Nothing is clipped from either end. */

export const LABEL_FONT = "600 22px sans-serif";
/** 2-D label size in the diagram's own units. Cards are measured against this size. */
export const FLAT_LABEL_FONT = 0.28;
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

export type PlacedLabel = { x: number; z: number; y: number; visible: boolean };

/**
 * Push each card out along its spoke, then keep nudging. A card that still
 * collides is hidden. Selection and the hub pass a higher priority so they stay.
 */
export function placeLabels(
  anchors: readonly LabelAnchor[],
  center: { x: number; z: number },
  gap = 0.04,
): Map<string, PlacedLabel> {
  const shifted = anchors.map((anchor) => {
    const dx = anchor.x - center.x;
    const dz = anchor.z - center.z;
    const len = Math.hypot(dx, dz) || 1;
    const out = Math.min(anchor.halfWidth * 0.35 + 0.12, 1.1);
    return {
      ...anchor,
      x: anchor.x + (dx / len) * out,
      z: anchor.z + (dz / len) * out,
      halfHeight: anchor.halfHeight ?? 0.2,
      priority: anchor.priority ?? 0,
    };
  });
  const ordered = [...shifted].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || (a.id < b.id ? -1 : 1));
  const visible: { x: number; z: number; half: number; halfH: number }[] = [];
  const result = new Map<string, PlacedLabel>();
  for (const anchor of ordered) {
    let x = anchor.x;
    let z = anchor.z;
    let shown = false;
    for (let step = 0; step < 3; step += 1) {
      const hit = visible.some((other) => boxesOverlap(x, z, anchor.halfWidth, anchor.halfHeight, other, gap));
      if (!hit) {
        shown = true;
        break;
      }
      const dx = x - center.x;
      const dz = z - center.z;
      const len = Math.hypot(dx, dz) || 1;
      const stepOut = Math.min(anchor.halfWidth * 0.22 + 0.08, 0.55);
      x += (dx / len) * stepOut;
      z += (dz / len) * stepOut;
    }
    if (shown) visible.push({ x, z, half: anchor.halfWidth, halfH: anchor.halfHeight });
    result.set(anchor.id, { x, z, y: 0, visible: shown });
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
