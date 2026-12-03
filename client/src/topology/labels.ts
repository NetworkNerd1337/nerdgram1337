/** Label cards sized to the measured text. Nothing is clipped from either end. */

export const LABEL_FONT = "600 22px sans-serif";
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

export type LabelAnchor = { id: string; x: number; z: number; halfWidth: number };

/** Step a card up and aside so it does not sit on a neighbor, including in projection. */
export function labelLift(anchors: readonly LabelAnchor[], gap = 0.06): Map<string, { x: number; y: number }> {
  const lifts = new Map<string, { x: number; y: number }>();
  const placed: { x: number; z: number; half: number; y: number }[] = [];
  const ordered = [...anchors].sort((a, b) => a.x - b.x || a.z - b.z || (a.id < b.id ? -1 : 1));
  for (const anchor of ordered) {
    let y = 0;
    let guard = 0;
    for (; guard < 6; guard += 1) {
      const hit = placed.some((other) => {
        const dx = Math.abs(anchor.x + guard * 0.35 - other.x);
        const dz = Math.abs(anchor.z - other.z);
        return dx < anchor.halfWidth + other.half + gap && dz < 0.5 && Math.abs(y - other.y) < 0.42;
      });
      if (!hit) break;
      y += 0.5;
    }
    lifts.set(anchor.id, { x: guard * 0.35, y });
    placed.push({ x: anchor.x + guard * 0.35, z: anchor.z, half: anchor.halfWidth, y });
  }
  return lifts;
}
