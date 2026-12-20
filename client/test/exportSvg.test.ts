/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { exportBackgroundColor, insertBackgroundRect, STATIC_COLOR_OUTPUT, svgHasForeignObject } from "../src/lib/exportSvg";
import { renderForExport } from "../src/lib/mermaidRender";

describe("export background and static svg output", () => {
  it("paints the theme background for jpg and png, and stays transparent only when asked", () => {
    expect(exportBackgroundColor({ fromTheme: "#141414" })).toBe("#141414");
    expect(exportBackgroundColor({ fromSvg: "#333333", fromTheme: "#141414" })).toBe("#333333");
    expect(exportBackgroundColor({ transparent: true, fromTheme: "#141414" })).toBeNull();
    expect(exportBackgroundColor({})).toBe("#ffffff");
  });

  it("writes exports with fixed colors and SVG text, so they look the same outside the app", async () => {
    expect(STATIC_COLOR_OUTPUT).toEqual({ output: { cssVariables: false } });
    const svg = await renderForExport("flowchart LR\n  Core -->|Gi0/1| Dist\n", "dark");
    expect(svg).not.toContain("var(--");
    expect(svgHasForeignObject(svg)).toBe(false);
    expect(svg).toContain(">Gi0/1</text>");
  }, 30_000);

  it("puts a background rect in the svg and notices foreignObject labels", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><foreignObject></foreignObject></svg>`;
    expect(svgHasForeignObject(svg)).toBe(true);
    const painted = insertBackgroundRect(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text>A</text></svg>`, "#141414");
    expect(painted.startsWith(`<svg`)).toBe(true);
    expect(painted).toContain(`fill="#141414"`);
    expect(painted).toContain("background-color:#141414");
    expect(painted.indexOf("nerdgram-export-background")).toBeLessThan(painted.indexOf("<text"));
  });
});
