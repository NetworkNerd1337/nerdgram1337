/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("jspdf", () => ({ jsPDF: class jsPDF {} }));
vi.mock("svg2pdf.js", () => ({ svg2pdf: vi.fn() }));
vi.mock("../src/lib/mermaidRender", () => ({
  renderForExport: vi.fn(),
  renderForShare: vi.fn(async (source: string) => source),
}));

import { exportDiagram } from "../src/lib/exportDiagram";

function diagram(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  svg.setAttribute("width", "100");
  svg.setAttribute("height", "40");
  return svg;
}

describe("html export background", () => {
  const saved: Blob[] = [];

  afterEach(() => {
    saved.length = 0;
    vi.unstubAllGlobals();
  });

  async function capture(theme: string): Promise<{ svg: string; html: string }> {
    saved.length = 0;
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        saved.push(blob);
        return "blob:test";
      },
      revokeObjectURL: () => undefined,
    }));
    const svg = diagram();
    await exportDiagram(svg, "Share", "svg", { theme });
    await exportDiagram(diagram(), "Share", "html", { theme });
    return { svg: await saved[0]!.text(), html: await saved[1]!.text() };
  }

  it("passes the same background the svg export uses", async () => {
    const dark = await capture("dark");
    expect(dark.svg).toContain("#333333");
    expect(dark.html).toContain("background: #333333");
    expect(dark.html).toContain("color: #f4f6f8");
    const light = await capture("forest");
    expect(light.svg).toContain("#ffffff");
    expect(light.html).toContain("background: #ffffff");
    expect(light.html).toContain("color: #1b1e27");
  });
});
