import { describe, expect, it } from "vitest";
import { svgRasterSize, svgWithPixelSize } from "../src/cable/svgSize";

describe("cable map png size", () => {
  it("uses the viewBox instead of a percentage width", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 2400 900"><rect width="2400" height="900"/></svg>`;
    const size = svgRasterSize(svg);
    expect(size.width).toBeGreaterThan(1000);
    expect(size.height).toBeGreaterThan(300);
    expect(size.width / size.height).toBeCloseTo(2400 / 900, 1);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(4096);
    const sized = svgWithPixelSize(svg);
    expect(sized.svg).toContain(`width="${size.width}"`);
    expect(sized.svg).toContain(`height="${size.height}"`);
    expect(sized.svg).not.toContain('width="100%"');
  });

  it("scales a tiny viewBox up and caps a huge one", () => {
    const tiny = svgRasterSize(`<svg viewBox="0 0 20 10" width="100%"></svg>`);
    expect(tiny.width).toBeGreaterThanOrEqual(1400);
    expect(tiny.height).toBeGreaterThan(300);
    const huge = svgRasterSize(`<svg viewBox="0 0 20000 10000"></svg>`);
    expect(Math.max(huge.width, huge.height)).toBe(4096);
    expect(huge.width).toBeGreaterThan(huge.height);
  });
});
