/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// jsPDF and svg2pdf need a real canvas and font metrics. Record what the export
// hands them instead, so the test checks the drawing that would be written.
const pdfState = vi.hoisted(() => ({
  pages: [] as { options: Record<string, unknown>; images: unknown[][] }[],
  svg2pdfCalls: [] as { svg: string; options: Record<string, unknown> }[],
  svg2pdfFails: false,
}));

vi.mock("jspdf", () => ({
  jsPDF: class {
    images: unknown[][] = [];
    constructor(options: Record<string, unknown>) {
      pdfState.pages.push({ options, images: this.images });
    }
    addImage(...args: unknown[]) {
      this.images.push(args);
    }
    output() {
      return new Blob(["%PDF-1.3 test"], { type: "application/pdf" });
    }
  },
}));

vi.mock("svg2pdf.js", () => ({
  svg2pdf: vi.fn(async (svg: SVGSVGElement, _pdf: unknown, options: Record<string, unknown>) => {
    if (pdfState.svg2pdfFails) throw new Error("svg2pdf failed");
    pdfState.svg2pdfCalls.push({ svg: new XMLSerializer().serializeToString(svg), options });
  }),
}));

import { exportDiagram } from "../src/lib/exportDiagram";
import type { ExportFormat, ExportOptions } from "../src/lib/exportDiagram";
import { renderForExport, renderForShare, renderMermaid } from "../src/lib/mermaidRender";

type Download = { name: string; type: string; text: string };
type Canvas = { fills: string[]; drawn: number; mimes: string[]; images: string[] };

const downloads: Download[] = [];
let canvas: Canvas = { fills: [], drawn: 0, mimes: [], images: [] };
let pendingBlobs: Promise<void>[] = [];

const SOURCE = "flowchart LR\n  Core[Core switch] -->|Gi0/1| Dist[Distribution]\n  Dist --> Access\n";

function stubDownloads() {
  pendingBlobs = [];
  vi.stubGlobal("URL", Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      const entry: Download = { name: "", type: blob.type, text: "" };
      downloads.push(entry);
      pendingBlobs.push(blob.text().then((text) => { entry.text = text; }));
      return `blob:${downloads.length}`;
    },
    revokeObjectURL: () => undefined,
  }));
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click");
  click.mockImplementation(function (this: HTMLAnchorElement) {
    const entry = downloads[downloads.length - 1];
    if (entry) entry.name = this.download;
  });
}

/** happy-dom has no 2D canvas and does not decode images: record the calls instead. */
function stubCanvas() {
  canvas = { fills: [], drawn: 0, mimes: [], images: [] };
  const context = {
    scale: () => undefined,
    fillRect: () => undefined,
    drawImage: () => { canvas.drawn += 1; },
    set fillStyle(value: string) { canvas.fills.push(value); },
    get fillStyle() { return canvas.fills[canvas.fills.length - 1] ?? ""; },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (callback, mime) {
    canvas.mimes.push(mime ?? "image/png");
    callback(new Blob(["raster"], { type: mime ?? "image/png" }));
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => "data:image/png;base64,AAAA");
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(value: string) {
      canvas.images.push(decodeURIComponent(value.replace(/^data:image\/svg\+xml;charset=utf-8,/, "")));
      queueMicrotask(() => this.onload?.());
    }
  });
}

/** The preview drawing, as the editor shows it, with a linked-data badge that exports leave out. */
async function previewSvg(source = SOURCE, theme?: string): Promise<SVGSVGElement> {
  const { svg } = await renderMermaid(source, theme);
  const host = document.createElement("div");
  host.innerHTML = svg;
  const root = host.querySelector("svg");
  if (!(root instanceof SVGSVGElement)) throw new Error("Mermaid did not return an svg");
  const badge = document.createElementNS("http://www.w3.org/2000/svg", "g");
  badge.setAttribute("class", "nerdgram-link-badge");
  root.appendChild(badge);
  return root;
}

async function exportOnce(format: ExportFormat, options: ExportOptions = {}, baseName = "Core Site"): Promise<Download> {
  const before = downloads.length;
  await exportDiagram(await previewSvg(SOURCE, options.fallbackTheme), baseName, format, { source: SOURCE, ...options });
  await Promise.all(pendingBlobs);
  expect(downloads.length).toBe(before + 1);
  return downloads[downloads.length - 1]!;
}

function parseSvg(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  expect(doc.documentElement.nodeName.toLowerCase()).toBe("svg");
  return doc;
}

/** Marks shapes the way a lens dims them, so the test can see which drawing it reached. */
function dimAll(root: ParentNode) {
  root.querySelectorAll(".node").forEach((node) => node.setAttribute("data-test-dimmed", "1"));
}

describe("diagram exports on Mermaid 13", () => {
  beforeEach(() => {
    downloads.length = 0;
    pdfState.pages.length = 0;
    pdfState.svg2pdfCalls.length = 0;
    pdfState.svg2pdfFails = false;
    stubDownloads();
    stubCanvas();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads every format with a safe file name and the right file type", async () => {
    const expected: Record<ExportFormat, { name: string; type: string }> = {
      svg: { name: "Core Site.svg", type: "image/svg+xml;charset=utf-8" },
      png: { name: "Core Site.png", type: "image/png" },
      jpg: { name: "Core Site.jpg", type: "image/jpeg" },
      pdf: { name: "Core Site.pdf", type: "application/pdf" },
      html: { name: "Core Site.html", type: "text/html;charset=utf-8" },
    };
    for (const format of Object.keys(expected) as ExportFormat[]) {
      const file = await exportOnce(format);
      expect(file.name, format).toBe(expected[format].name);
      expect(file.type, format).toBe(expected[format].type);
    }
    expect(canvas.mimes).toEqual(["image/png", "image/jpeg"]);
  }, 60_000);

  it("writes an SVG with text labels, fixed colors, the theme page, and no link badge", async () => {
    const file = await exportOnce("svg");
    const doc = parseSvg(file.text);
    expect(doc.querySelector("foreignObject")).toBeNull();
    expect(doc.querySelector(".nerdgram-link-badge")).toBeNull();
    expect(file.text).not.toContain("var(--");
    expect(file.text).toContain(">Gi0/1</text>");
    expect(file.text).toContain("Core switch");
    const background = doc.documentElement.firstElementChild;
    expect(background?.getAttribute("class")).toBe("nerdgram-export-background");
    expect(background?.getAttribute("fill")).toBe("#333333");
  }, 30_000);

  it("paints the page of the theme the file or the app picks", async () => {
    const navy = await exportOnce("svg", { fallbackTheme: "dark", theme: "dark" });
    expect(parseSvg(navy.text).documentElement.firstElementChild?.getAttribute("fill")).toBe("#13141f");
    const light = await exportOnce("svg", { fallbackTheme: "default", theme: "default" });
    expect(parseSvg(light.text).documentElement.firstElementChild?.getAttribute("fill")).toBe("#ffffff");
  }, 30_000);

  it("paints the whole drawing area when Mermaid draws above or left of zero", async () => {
    const sources = [
      "---\ntitle: WAN\n---\nflowchart LR\n  Core --> Atlanta\n",
      "sequenceDiagram\n  R1->>R2: OPEN\n",
    ];
    let offsetSeen = false;
    for (const source of sources) {
      const svg = await previewSvg(source);
      await exportDiagram(svg, "Offset", "svg", { source });
      await exportDiagram(svg, "Offset", "pdf", { source });
      await Promise.all(pendingBlobs);
      const drawings = [downloads[downloads.length - 2]!.text, pdfState.svg2pdfCalls[pdfState.svg2pdfCalls.length - 1]!.svg];
      for (const text of drawings) {
        const root = parseSvg(text).documentElement;
        const [x, y, width, height] = root.getAttribute("viewBox")!.split(/[\s,]+/).map(Number) as [number, number, number, number];
        if (x < 0 || y < 0) offsetSeen = true;
        const rect = root.firstElementChild!;
        expect(rect.getAttribute("class")).toBe("nerdgram-export-background");
        expect(Number(rect.getAttribute("x"))).toBe(x);
        expect(Number(rect.getAttribute("y"))).toBe(y);
        expect(Number(rect.getAttribute("width"))).toBeGreaterThanOrEqual(width);
        expect(Number(rect.getAttribute("height"))).toBeGreaterThanOrEqual(height);
      }
    }
    // The case this guards: a title or a sequence diagram starts above or left of zero.
    expect(offsetSeen).toBe(true);
  }, 30_000);

  it("names the lens and dims the export drawing when Use current lens is on", async () => {
    const file = await exportOnce("svg", { dim: dimAll, caption: "Lens: Physical" });
    const doc = parseSvg(file.text);
    const desc = doc.documentElement.querySelector("desc[data-nerdgram-lens]");
    expect(desc?.textContent).toBe("Lens: Physical");
    const nodes = doc.querySelectorAll(".node");
    expect(nodes.length).toBeGreaterThan(0);
    nodes.forEach((node) => expect(node.getAttribute("data-test-dimmed")).toBe("1"));
  }, 30_000);

  it("fills PNG and JPG with the theme page, and leaves PNG clear only when asked", async () => {
    await exportOnce("png");
    expect(canvas.fills).toEqual(["#333333"]);
    canvas.fills.length = 0;
    expect((await exportOnce("png", { transparent: true })).name).toBe("Core Site-transparent.png");
    expect(canvas.fills).toEqual([]);
    await exportOnce("jpg", { transparent: true });
    expect(canvas.fills).toEqual(["#333333"]);
    expect(canvas.drawn).toBe(3);
  }, 60_000);

  it("rasterizes the preview drawing with its background and without the link badge", async () => {
    await exportOnce("png", { dim: dimAll });
    expect(canvas.images).toHaveLength(1);
    const doc = parseSvg(canvas.images[0]!);
    expect(doc.querySelector(".nerdgram-link-badge")).toBeNull();
    expect(doc.documentElement.firstElementChild?.getAttribute("fill")).toBe("#333333");
    expect(doc.querySelectorAll('[data-test-dimmed="1"]').length).toBeGreaterThan(0);
    expect(Number(doc.documentElement.getAttribute("width"))).toBeGreaterThan(0);
  }, 30_000);

  it("draws a vector PDF from the export render with text labels", async () => {
    const file = await exportOnce("pdf", { caption: "Lens: Logical" });
    expect(file.text.startsWith("%PDF")).toBe(true);
    expect(pdfState.svg2pdfCalls).toHaveLength(1);
    const drawn = pdfState.svg2pdfCalls[0]!;
    expect(drawn.svg).not.toContain("<foreignObject");
    expect(drawn.svg).toContain(">Gi0/1</text>");
    expect(drawn.svg).toContain("Lens: Logical");
    expect(drawn.svg).toContain('fill="#333333"');
    expect(drawn.options).toMatchObject({ x: 24, y: 24 });
    expect(pdfState.pages[0]!.images).toHaveLength(0);
  }, 30_000);

  it("falls back to a canvas PDF when the vector PDF cannot be built", async () => {
    pdfState.svg2pdfFails = true;
    const file = await exportOnce("pdf");
    expect(file.name).toBe("Core Site.pdf");
    expect(canvas.drawn).toBe(1);
    const page = pdfState.pages[pdfState.pages.length - 1]!;
    expect(page.images).toHaveLength(1);
    expect(page.images[0]![1]).toBe("PNG");
  }, 30_000);

  it("writes an HTML share file with the drawing, the theme page, and the lens caption", async () => {
    const file = await exportOnce("html", {
      theme: "dark",
      fallbackTheme: "dark",
      description: "Edge site",
      caption: "Lens: Physical",
      dim: dimAll,
    });
    expect(file.text).toMatch(/^<!doctype html>/i);
    const page = new DOMParser().parseFromString(file.text, "text/html");
    expect(page.querySelector("title")?.textContent).toBe("Core Site");
    expect(page.body.textContent).toContain("Edge site Lens: Physical");
    const style = page.querySelector("style")?.textContent ?? "";
    expect(style).toContain("background: #13141f");
    const svg = page.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.querySelector("foreignObject")).toBeNull();
    expect(svg!.querySelectorAll('[data-test-dimmed="1"]').length).toBeGreaterThan(0);
    // The page carries its own pan and zoom script. Nothing runnable comes from the drawing.
    expect(svg!.querySelector("script")).toBeNull();
    expect(page.querySelectorAll("script")).toHaveLength(1);
  }, 30_000);

  it("downloads nothing when the export is cancelled", async () => {
    for (const format of ["svg", "png", "jpg", "pdf", "html"] as ExportFormat[]) {
      await exportDiagram(await previewSvg(), "Core Site", format, { source: SOURCE, isCancelled: () => true });
    }
    expect(downloads).toHaveLength(0);
  }, 60_000);
});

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

describe("export render of every diagram kind", () => {
  for (const [kind, source] of Object.entries(KINDS)) {
    it(`draws ${kind} as well-formed SVG with fixed colors and no HTML labels`, async () => {
      const svg = await renderForExport(source);
      const doc = parseSvg(svg);
      expect(doc.querySelector("foreignObject"), kind).toBeNull();
      expect(svg, kind).not.toContain("var(--");
      expect(doc.querySelector("script"), kind).toBeNull();
      expect(doc.querySelectorAll("text, path, rect, circle, line, polygon").length, kind).toBeGreaterThan(1);
      const shared = parseSvg(await renderForShare(source));
      expect(shared.querySelector("foreignObject"), kind).toBeNull();
      expect(shared.documentElement.getAttribute("viewBox"), kind).toBe(doc.documentElement.getAttribute("viewBox"));
    }, 30_000);
  }
});
