/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("jspdf", () => ({ jsPDF: class jsPDF {} }));
vi.mock("svg2pdf.js", () => ({ svg2pdf: vi.fn() }));
vi.mock("../src/lib/mermaidRender", () => ({
  renderForExport: vi.fn(async () => {
    throw new Error("not in this test");
  }),
  renderForShare: vi.fn(async (source: string) => source),
}));

import { exportDiagram } from "../src/lib/exportDiagram";
import { DIM_OPACITY } from "../src/lib/lensOutput";

const SVG_TEXT =
  '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><g class="node" id="flowchart-core-0"></g><g class="node" id="flowchart-br1-1"></g></svg>';

function diagram(): SVGSVGElement {
  return new DOMParser().parseFromString(SVG_TEXT, "image/svg+xml").documentElement as unknown as SVGSVGElement;
}

/** Stands in for a lens dimmer: dims the branch node the way dimForLens does. */
const dim = (svg: ParentNode) => svg.querySelector("#flowchart-br1-1")?.setAttribute("opacity", DIM_OPACITY);
const caption = "WAN lens. Parts outside it are dimmed.";

const saved: { blob: Blob; name: string }[] = [];

beforeEach(() => {
  saved.length = 0;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        saved.push({ blob, name: "" });
        return "blob:test";
      },
      revokeObjectURL: () => undefined,
    }),
  );
  const click = HTMLAnchorElement.prototype.click;
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    const last = saved.at(-1);
    if (last) last.name = this.download;
    return click.call(this);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("export with Use current lens", () => {
  it("leaves SVG as it is by default", async () => {
    await exportDiagram(diagram(), "Core", "svg");
    const text = await saved[0]!.blob.text();
    expect(saved[0]!.name).toBe("Core.svg");
    expect(text).not.toContain("opacity=");
    expect(text).not.toContain("<desc");
  });

  it("dims SVG, names the lens in its description, and in the file name the caller gives", async () => {
    await exportDiagram(diagram(), "Core (WAN lens)", "svg", { dim, caption });
    const text = await saved[0]!.blob.text();
    expect(saved[0]!.name).toBe("Core (WAN lens).svg");
    expect(text).toContain(`id="flowchart-br1-1" opacity="${DIM_OPACITY}"`);
    expect(text).not.toMatch(/id="flowchart-core-0"[^>]*opacity/);
    expect(text).toContain(`<desc data-nerdgram-lens="">${caption}</desc>`);
  });

  it("leaves HTML as it is by default", async () => {
    await exportDiagram(diagram(), "Core", "html", { source: SVG_TEXT, description: "Core network" });
    const html = await saved[0]!.blob.text();
    expect(html).toContain("<p>Core network</p>");
    expect(html).not.toContain("opacity=");
    expect(html).not.toContain("dimmed");
  });

  it("dims the shared picture and puts the caption under the title in HTML", async () => {
    await exportDiagram(diagram(), "Core (WAN lens)", "html", { source: SVG_TEXT, description: "Core network", dim, caption });
    const html = await saved[0]!.blob.text();
    expect(html).toContain("<h1>Core (WAN lens)</h1>");
    expect(html).toContain(`<p>Core network ${caption}</p>`);
    expect(html).toContain(`opacity="${DIM_OPACITY}"`);
  });
});
