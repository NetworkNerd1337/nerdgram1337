import { inflateSync } from "node:zlib";
import puppeteer from "puppeteer";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { svgXmlError } from "../src/edgeLabelPadding.js";
import { closeRenderer, renderDiagram } from "../src/renderDiagram.js";

/** One short synthetic diagram of each kind the editor offers. */
const KINDS: Record<string, string> = {
  flowchart: "flowchart TB\n  subgraph Site\n    Core --> Dist\n  end\n  Dist -->|uplink| WAN((WAN))\n",
  sequence: "sequenceDiagram\n  participant R1\n  participant R2\n  R1->>R2: OPEN\n  R2-->>R1: KEEPALIVE\n",
  class: "classDiagram\n  class Router {\n    +string hostname\n    +ping() bool\n  }\n  Device <|-- Router\n",
  state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Established: OPEN\n  state Established {\n    [*] --> Up\n  }\n",
  er: "erDiagram\n  SITE ||--o{ DEVICE : hosts\n  DEVICE {\n    string hostname\n  }\n",
  gantt: "gantt\n  dateFormat YYYY-MM-DD\n  section Cutover\n  Prep :a1, 2026-01-05, 3d\n  Swap :after a1, 1d\n",
  pie: "pie title Ports\n  \"Used\" : 40\n  \"Free\" : 8\n",
  mindmap: "mindmap\n  root((Refresh))\n    Core\n    Edge\n",
  timeline: "timeline\n  title Rollout\n  2026 : Pilot\n  2027 : All sites\n",
  gitGraph: "gitGraph\n  commit\n  branch change\n  commit\n  checkout main\n  merge change\n",
  journey: "journey\n  title Ticket\n  section Report\n    Open ticket: 3: User\n",
  quadrant: "quadrantChart\n  title Risk\n  x-axis Low --> High\n  y-axis Low --> High\n  Core: [0.8, 0.9]\n",
  xychart: "xychart-beta\n  x-axis [Mon, Tue]\n  bar [10, 20]\n",
  block: "block-beta\n  columns 2\n  Core Edge\n",
  kanban: "kanban\n  todo[To do]\n    t1[Patch switches]\n",
  architecture: "architecture-beta\n  group site(cloud)[Site]\n  service fw(server)[Firewall] in site\n  service sw(server)[Switch] in site\n  fw:R -- L:sw\n",
  packet: "packet-beta\n  0-15: \"Source port\"\n  16-31: \"Destination port\"\n",
  requirement: "requirementDiagram\n  requirement uptime {\n    id: 1\n    text: Five nines\n  }\n",
  sankey: "sankey-beta\n  WAN,Core,10\n  Core,Access,8\n",
};

/** Width, height, and the top-left pixel as #rrggbb. The first pixel never depends on a PNG filter. */
function pngCorner(png: Buffer): { width: number; height: number; corner: string } {
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  const data: Buffer[] = [];
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    const body = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      expect(body[8]).toBe(8);
      colorType = body[9]!;
    } else if (type === "IDAT") {
      data.push(body);
    }
    offset += length + 12;
  }
  expect([2, 6]).toContain(colorType);
  const pixels = inflateSync(Buffer.concat(data));
  const hex = [1, 2, 3].map((i) => pixels[i]!.toString(16).padStart(2, "0")).join("");
  return { width, height, corner: `#${hex}` };
}

describe("server render of every diagram kind", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await closeRenderer();
  });

  for (const [kind, source] of Object.entries(KINDS)) {
    it(`draws ${kind} as well-formed SVG text in Node, without starting Chrome`, async () => {
      const launch = vi.spyOn(puppeteer, "launch");
      const rendered = await renderDiagram({ source, format: "svg" });
      const svg = rendered.body.toString("utf8");
      expect(rendered.contentType).toBe("image/svg+xml; charset=utf-8");
      expect(svgXmlError(svg), kind).toBeNull();
      expect(svg, kind).toMatch(/^<svg\b/);
      expect(svg, kind).not.toContain("foreignObject");
      expect(svg, kind).not.toMatch(/<script[\s>/]/i);
      expect(svg, kind).toMatch(/<(?:text|path|rect|circle|line|polygon)\b/);
      expect(launch).not.toHaveBeenCalled();
    }, 30_000);
  }

  it("draws a PNG on the theme's own page color, as the editor export does, or the background asked for", async () => {
    // No theme in the file: the app default, classic dark.
    const plain = pngCorner((await renderDiagram({ source: KINDS.flowchart!, format: "png" })).body);
    expect(plain.width).toBeGreaterThan(50);
    expect(plain.height).toBeGreaterThan(50);
    expect(plain.corner).toBe("#333333");

    const pages: Array<[string, string]> = [
      ["forest", "#ffffff"],
      ["dark", "#13141f"],
      ["classic", "#f4f4f4"],
      ["neo-dark", "#333333"],
    ];
    for (const [theme, page] of pages) {
      const source = `---\nconfig:\n  theme: ${theme}\n---\n${KINDS.er}`;
      expect(pngCorner((await renderDiagram({ source, format: "png" })).body).corner, theme).toBe(page);
    }

    // A hex themeVariables.background wins over the theme's page color.
    const painted = `---\nconfig:\n  theme: base\n  themeVariables:\n    background: "#2a3b4c"\n---\n${KINDS.er}`;
    expect(pngCorner((await renderDiagram({ source: painted, format: "png" })).body).corner).toBe("#2a3b4c");

    // Anything else in themeVariables.background is not used as the page.
    const named = `---\nconfig:\n  theme: dark\n  themeVariables:\n    background: "red"\n---\n${KINDS.er}`;
    expect(pngCorner((await renderDiagram({ source: named, format: "png" })).body).corner).toBe("#13141f");

    const asked = pngCorner((await renderDiagram({ source: painted, format: "png", background: "#123456" })).body);
    expect(asked.corner).toBe("#123456");
    const old = pngCorner((await renderDiagram({ source: KINDS.sequence!, format: "png", background: "#1b1e27" })).body);
    expect(old.corner).toBe("#1b1e27");
  }, 180_000);
});
