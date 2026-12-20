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

import mermaid from "mermaid";
import { exportDiagram } from "../src/lib/exportDiagram";
import { buildShareHtml } from "../../server/src/shareHtml.ts";
import { sharePageBackground } from "../../server/src/shareHtml.ts";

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

  it("uses the dark theme page for a real Mermaid drawing, not an edge-label background", async () => {
    mermaid.initialize({ startOnLoad: false, theme: "classic-dark", securityLevel: "loose" });
    const rendered = await mermaid.render("share-dark-real", "flowchart LR\n  A[Core] -->|Gi0/1| B[Edge]");
    expect(rendered.svg).toContain('class="edgeLabel"');
    const page = sharePageBackground("classic-dark");
    const html = buildShareHtml({ title: "Share", svg: rendered.svg, background: page, foreground: "#f4f6f8" });
    expect(page).toBe("#333333");
    const pageStyle = html.slice(html.indexOf("<style>"), html.indexOf("</style>"));
    expect(pageStyle).toContain("background: #333333");
    expect(pageStyle).toContain("color: #f4f6f8");
    expect(pageStyle).not.toMatch(/background:\s*(?:hsl|rgba|#f4f6f8)/i);
    const host = document.createElement("div");
    host.innerHTML = rendered.svg;
    const svg = host.querySelector("svg");
    if (!(svg instanceof SVGSVGElement)) throw new Error("mermaid did not return an svg");
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        saved.push(blob);
        return "blob:test";
      },
      revokeObjectURL: () => undefined,
    }));
    await exportDiagram(svg, "Share", "html", { theme: "classic-dark" });
    const exported = await saved[0]!.text();
    const exportedStyle = exported.slice(exported.indexOf("<style>"), exported.indexOf("</style>"));
    expect(exportedStyle).toContain("background: #333333");
    expect(exportedStyle).not.toMatch(/background:\s*(?:hsl|rgba|#f4f6f8)/i);
    document.getElementById("dshare-dark-real")?.remove();
    document.getElementById("share-dark-real")?.remove();
  });

  it("passes the theme background the svg export paints, not the edge-label chip", async () => {
    const dark = await capture("classic-dark");
    expect(dark.svg).toContain("#333333");
    expect(dark.html).toContain("background: #333333");
    expect(dark.html).toContain("color: #f4f6f8");
    const light = await capture("forest");
    expect(light.svg).toContain("#ffffff");
    expect(light.html).toContain("background: #ffffff");
    expect(light.html).toContain("color: #1b1e27");
    const navy = await capture("dark");
    expect(navy.html).toContain("background: #13141f");
  });
});
