/** Largest drawing-buffer side. Ultrawide panes stay under this after the pixel ratio is reduced. */
export const MAX_DRAWING_BUFFER = 4096;

export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 4;

/**
 * CSS pixel size for the topology canvas.
 * A missing or empty pane returns null so the renderer is never sized to 0×0
 * and never invents an 800×600 buffer for a pane that has not been laid out.
 */
export function drawingBufferSize(width: number, height: number): { width: number; height: number } | null {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
  const nextWidth = Math.floor(width);
  const nextHeight = Math.floor(height);
  if (nextWidth < 1 || nextHeight < 1) return null;
  return {
    width: Math.min(nextWidth, MAX_DRAWING_BUFFER),
    height: Math.min(nextHeight, MAX_DRAWING_BUFFER),
  };
}

/** Pixel ratio that keeps the drawing buffer inside {@link MAX_DRAWING_BUFFER} on both sides. */
export function drawingPixelRatio(cssWidth: number, cssHeight: number, deviceRatio: number): number {
  const ratio = Math.min(2, Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1);
  const longest = Math.max(cssWidth, cssHeight, 1);
  return Math.max(1, Math.min(ratio, MAX_DRAWING_BUFFER / longest));
}

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

/** Ctrl or Cmd plus the wheel, which is also how browsers report a trackpad pinch. */
export function wheelZooms(event: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return event.ctrlKey || event.metaKey;
}

/**
 * Plain wheel pans vertically. Shift and the wheel pans horizontally when the
 * device did not already supply a horizontal delta.
 */
export function wheelPan(deltaX: number, deltaY: number, shiftKey: boolean): { x: number; y: number } {
  const x = Number.isFinite(deltaX) ? deltaX : 0;
  const y = Number.isFinite(deltaY) ? deltaY : 0;
  if (shiftKey && x === 0) return { x: y, y: 0 };
  return { x, y };
}
