/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { gridSvg, inlineExportColors, labelsAsSvgText, pdfColumnGroups, rackSvg } from "../src/cable/download";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import { connectionMermaid } from "../../server/src/cableMap/views.ts";
import { svgPages, svgRasterSize, svgWithPixelSize } from "../src/cable/svgSize";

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

  it("writes a grid table and inlines theme colours", () => {
    const doc = emptyCableMap("Grid");
    const svg = gridSvg(doc);
    expect(svg).toContain("<rect");
    expect(svg).toContain("Cable ID");
    expect(svg).not.toContain("var(--");
    const rack = rackSvg(doc, [{ room: "IDF1", rack: "R1", panel: "PP1", ports: [
      { port: "1", status: "installed", label: "C-1" },
      { port: "2", status: "open", label: "" },
    ] }]);
    expect(rack).not.toContain("var(--");
    expect(rack).toContain("#e8f4ec");
    expect(inlineExportColors(`<svg fill="var(--ink)"></svg>`)).not.toContain("var(--ink)");
  });

  it("keeps node labels as text and does not leave theme variables", () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg"><g class="node"><rect width="40" height="20"/><foreignObject x="8" y="4" width="40" height="20"><div xmlns="http://www.w3.org/1999/xhtml">PP1</div></foreignObject></g><circle fill="var(--markmap-circle-open-bg)" cx="12" cy="12" r="6"/></svg>`;
    const painted = inlineExportColors(labelsAsSvgText(source));
    expect(painted).toContain("PP1");
    expect(painted).not.toMatch(/foreignObject/i);
    expect(painted).not.toContain("var(--");
    expect(painted).toMatch(/viewBox=/);
    expect(connectionMermaid(emptyCableMap("Links"), "light")).toContain("htmlLabels: false");
    const wrapped = labelsAsSvgText(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40" width="200" height="40"><g><path class="markmap-link" d="M0 20 L40 20"/><g class="markmap-node" transform="translate(20,8)"><line x1="-1" x2="90"/><circle cx="88" cy="16" r="6"/><foreignObject x="8" y="0" width="80" height="20"><div>Building one long label that wraps past the row</div></foreignObject></g></g></svg>`,
      "dark",
    );
    expect(wrapped).toContain('fill="#0f141a"');
    const plateAt = wrapped.indexOf('data-cable-label="plate"');
    const circleAt = wrapped.indexOf("<circle");
    const pathAt = wrapped.indexOf("<path");
    const lineAt = wrapped.indexOf("<line");
    expect(plateAt).toBeGreaterThan(-1);
    expect(plateAt).toBeLessThan(circleAt);
    expect(plateAt).toBeLessThan(pathAt);
    expect(plateAt).toBeLessThan(lineAt);
    const lineEnd = Number(/<line[^>]*\bx2="([^"]+)"/.exec(wrapped)?.[1]);
    expect(lineEnd).toBeLessThanOrEqual(8);
    const height = Number(/viewBox="0 0 200 ([\d.]+)"/.exec(wrapped)?.[1]);
    expect(height).toBeGreaterThan(40);
  });

  it("splits a tall list so the PNG stays wide enough to read", () => {
    const tall = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 20000" width="960" height="20000"></svg>`;
    const pages = svgPages(tall);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      const size = svgRasterSize(page);
      expect(size.width).toBeGreaterThanOrEqual(720);
    }
  });

  it("includes filled schedule columns and leaves empty ones out", () => {
    const rows = [
      ["Cable ID", "Source building", "Source room", "Connector", "Jacket", "Notes"],
      ["C-1", "B1", "IDF1", "LC", "blue", ""],
    ];
    const groups = pdfColumnGroups(rows, 200);
    const indexes = groups.flat();
    expect(indexes.map((index) => rows[0]?.[index])).toEqual(["Cable ID", "Source building", "Source room", "Connector", "Cable ID", "Jacket"]);
    expect(groups.length).toBeGreaterThan(1);
    expect(groups[1]?.[0]).toBe(0);
  });
});
