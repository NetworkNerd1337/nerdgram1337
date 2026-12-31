import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { backgroundFromSvg, drawingInk, previewCanvasSurface, previewGridInk, themeBackground } from "../src/lib/svgBackground";

describe("presentation background", () => {
  it("reads a real diagram background and ignores a transparent SVG", () => {
    const svg = `<svg style="background-color: transparent;"><style>#id { background-color: #cde498; }</style></svg>`;
    expect(backgroundFromSvg(svg)).toBe("#cde498");
    expect(backgroundFromSvg(`<svg style="background-color: transparent;"></svg>`)).toBeNull();
    expect(backgroundFromSvg(`<svg style="background-color: rgb(51, 51, 51);"></svg>`)).toBe(
      "rgb(51, 51, 51)",
    );
    expect(backgroundFromSvg("<svg></svg>")).toBeNull();
  });

  it("falls back to the file theme, then a theme variable", () => {
    expect(themeBackground("forest")).toBe("#ffffff");
    expect(themeBackground("classic-dark")).toBe("#333333");
    expect(themeBackground("classic")).toBe("#f4f4f4");
    expect(themeBackground("dark")).toBe("#13141f");
    expect(themeBackground("default")).toBe("#ffffff");
    expect(themeBackground("auto")).toBe("#ffffff");
    expect(themeBackground("forest", { background: "#ddeedd" })).toBe("#ddeedd");
    expect(themeBackground(null)).toBeNull();
    expect(themeBackground("neo-dark")).toBe("#333333");
  });

  it("paints the preview from the theme page color, not the SVG stylesheet", () => {
    expect(previewCanvasSurface("classic-dark")).toBe("#333333");
    expect(previewCanvasSurface("classic")).toBe("#f4f4f4");
    expect(previewCanvasSurface("dark")).toBe("#13141f");
    expect(previewCanvasSurface("default")).toBe("#ffffff");
    expect(previewCanvasSurface("forest")).toBe("#ffffff");
    expect(previewCanvasSurface("neutral")).toBe("#ffffff");
    expect(previewCanvasSurface("base")).toBe("#ffffff");
    expect(previewCanvasSurface("neo")).toBe("#ffffff");
    expect(previewCanvasSurface("redux")).toBe("#ffffff");
    expect(previewCanvasSurface("redux-color")).toBe("#ffffff");
    expect(previewCanvasSurface("redux-dark")).toBe("#333333");
    expect(previewCanvasSurface("redux-dark-color")).toBe("#333333");
    expect(previewCanvasSurface("neo-dark")).toBe("#333333");
    expect(previewCanvasSurface(null)).toBe("#333333");
    expect(previewCanvasSurface("dark", { background: "#112233" })).toBe("#112233");
    expect(previewCanvasSurface("forest", { background: "  #aabbcc  " })).toBe("#aabbcc");
    expect(previewCanvasSurface("classic-dark", { background: "transparent" })).toBe("#333333");
    expect(previewCanvasSurface("pack", { primaryTextColor: "#eeeeee", lineColor: "#cccccc" })).toBe("#333333");
    expect(previewCanvasSurface("pack", { lineColor: "#222222" })).toBe("#f4f4f4");
    expect(previewGridInk("#333333")).toBe("#ffffff");
    expect(previewGridInk("#f4f4f4")).toBe("#000000");
    const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    expect(css).toMatch(/\.preview-stage \{[^}]*--preview-surface/);
    expect(css).toMatch(/\.preview-panel \{[^}]*background:\s*var\(--bg\)/);
    expect(css).not.toMatch(/\.preview-panel \{[^}]*linear-gradient/);
  });

  it("tells light drawings from dark ones, for the page behind a card's picture", () => {
    expect(drawingInk("<svg><style>#a{fill:#ccc;}</style></svg>")).toBe("light");
    expect(drawingInk("<svg><style>#a{font-size:16px;fill:#333333;}</style></svg>")).toBe("dark");
    expect(drawingInk('<svg><path stroke="var(--mermaid-lineColor, #F8B229)"/></svg>')).not.toBeNull();
    expect(drawingInk("<svg><rect/></svg>")).toBeNull();
    const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    expect(css).toMatch(/\.card-thumb img\[data-ink/);
  });
});
