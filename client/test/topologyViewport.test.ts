import { describe, expect, it } from "vitest";
import {
  MAX_DRAWING_BUFFER,
  clampZoom,
  drawingBufferSize,
  drawingPixelRatio,
  wheelPan,
  wheelZooms,
} from "../src/topology/viewport";

describe("topology viewport", () => {
  it("never sizes a canvas to 0x0 or to a made-up buffer", () => {
    expect(drawingBufferSize(0, 0)).toBeNull();
    expect(drawingBufferSize(800, 0)).toBeNull();
    expect(drawingBufferSize(0, 600)).toBeNull();
    expect(drawingBufferSize(-10, 400)).toBeNull();
    expect(drawingBufferSize(Number.NaN, 400)).toBeNull();
    expect(drawingBufferSize(960, 540)).toEqual({ width: 960, height: 540 });
  });

  it("keeps a 1080p pane and an ultrawide pane inside the drawing-buffer cap", () => {
    expect(drawingBufferSize(1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(drawingBufferSize(3440, 1440)).toEqual({ width: 3440, height: 1440 });
    expect(drawingPixelRatio(1920, 1080, 2)).toBe(2);
    expect(drawingPixelRatio(3440, 1440, 2)).toBeCloseTo(MAX_DRAWING_BUFFER / 3440);
    expect(3440 * drawingPixelRatio(3440, 1440, 2)).toBeLessThanOrEqual(MAX_DRAWING_BUFFER);
    expect(drawingBufferSize(9000, 100)).toEqual({ width: MAX_DRAWING_BUFFER, height: 100 });
  });

  it("scrolls on a plain wheel and zooms on Ctrl, Cmd, or pinch", () => {
    expect(wheelZooms({ ctrlKey: false, metaKey: false })).toBe(false);
    expect(wheelZooms({ ctrlKey: true, metaKey: false })).toBe(true);
    expect(wheelZooms({ ctrlKey: false, metaKey: true })).toBe(true);
    expect(wheelPan(0, 40, false)).toEqual({ x: 0, y: 40 });
    expect(wheelPan(0, 40, true)).toEqual({ x: 40, y: 0 });
    expect(wheelPan(12, 40, true)).toEqual({ x: 12, y: 40 });
    expect(clampZoom(10)).toBe(4);
    expect(clampZoom(0)).toBe(0.4);
  });
});
