import type { Browser, Page } from "puppeteer";
import puppeteer from "puppeteer";
import { repairSvgMarkup, svgXmlError } from "./edgeLabelPadding.js";
import { DIM_OPACITY, dimDrawnSvg, type LensDim } from "./diagramLens.js";
import { mermaidMarkup } from "./mermaidMarkup.js";
import { diagramInitConfig, withNodeLabelRoom } from "./frontMatter.js";
import { relayoutHubSvg } from "./hubLayout.js";
import { nodeMermaid } from "./mermaidNode.js";
import { isMermaidSyntaxError, locateParseError } from "./parseError.js";
import { sharePageBackground } from "./shareHtml.js";
import { httpFail } from "./storage.js";
import { sanitizeThumbnailSvg } from "./thumbnails.js";

/**
 * Server-side Mermaid rendering.
 *
 * Mermaid 13 draws an SVG in Node with no DOM, using the same font tables
 * the editor uses, so the SVG matches the preview. Puppeteer's
 * chrome-headless-shell is started only to make a PNG and to dim a lens,
 * which needs a DOM. The shell is smaller than full Chrome; the amd64 image still
 * grows by that browser plus the libraries it links. Chrome for Testing does
 * not publish a linux-arm64 shell, so the arm64 image sets
 * `PUPPETEER_EXECUTABLE_PATH` to Debian's chromium and this launcher uses that
 * path. See docs/api.md.
 *
 * `securityLevel` is forced to `strict` and the SVG is passed through the
 * same sanitizer as cached thumbnails. A diagram directive cannot turn that off.
 */

export const MAX_RENDER_SOURCE_CHARS = 512 * 1024;
export const MAX_RENDER_SVG_CHARS = 8_000_000;

export type RenderFormat = "svg" | "png";

export type RenderInput = {
  source: string;
  format: RenderFormat;
  /**
   * PNG page color, a CSS hex color. Anything else is rejected. Omitted, the
   * theme's own page color is used, the same as an editor export.
   */
  background?: string;
  /**
   * Draw one lens or view: dim the nodes and links outside it and put the
   * caption in the SVG `<desc>`. From `planLensRender`.
   */
  lens?: { dim: LensDim; caption: string };
};

export type RenderOutput = {
  format: RenderFormat;
  contentType: string;
  body: Buffer;
};

let browserPromise: Promise<Browser> | null = null;
let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function wantsNoSandbox(): boolean {
  return process.env.NERDGRAM_INSTALL === "docker" || process.env.NERDGRAM_CHROME_NO_SANDBOX === "1";
}

function boundedInt(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name]);
  if (Number.isInteger(value) && value >= 1000 && value <= max) return value;
  return fallback;
}

/** Full Chromium when the image (or the operator) names one. Otherwise the shell. */
function configuredExecutable(): string | undefined {
  const value = process.env.PUPPETEER_EXECUTABLE_PATH?.trim();
  return value || undefined;
}

/** Extra flags, such as the qemu-only `--no-zygote --single-process` the CI smoke sets. */
function extraChromeArgs(): string[] {
  const raw = process.env.NERDGRAM_CHROME_ARGS?.trim();
  if (!raw) return [];
  return raw.split(/\s+/).filter(Boolean);
}

function logRendererLaunchFailure(err: unknown): void {
  const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
  console.error(`Diagram renderer failed to start: ${detail}`);
}

async function launchBrowser(): Promise<Browser> {
  const args = ["--disable-dev-shm-usage", "--no-first-run", "--disable-gpu", ...extraChromeArgs()];
  if (wantsNoSandbox()) args.push("--no-sandbox", "--disable-setuid-sandbox");
  const executablePath = configuredExecutable();
  // `headless: "shell"` selects chrome-headless-shell and passes `--headless`.
  // Debian chromium is the full browser, so it gets `--headless=new`.
  const base = {
    headless: executablePath ? (true as const) : ("shell" as const),
    args,
    timeout: boundedInt("NERDGRAM_RENDER_LAUNCH_TIMEOUT_MS", 30_000, 600_000),
    dumpio: process.env.NERDGRAM_CHROME_DUMPIO === "1",
    ...(executablePath ? { executablePath } : {}),
  };
  try {
    return await puppeteer.launch(base);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (wantsNoSandbox() || !/sandbox|namespace|zygote/i.test(message)) {
      logRendererLaunchFailure(err);
      throw httpFail(503, "The diagram renderer could not start.", "renderer");
    }
    try {
      return await puppeteer.launch({
        ...base,
        args: [...args, "--no-sandbox", "--disable-setuid-sandbox"],
      });
    } catch (retryErr) {
      logRendererLaunchFailure(retryErr);
      throw httpFail(503, "The diagram renderer could not start.", "renderer");
    }
  }
}

/** The shared headless browser, started on first use. */
export async function browser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launchBrowser().catch((err) => {
      browserPromise = null;
      throw err;
    });
  }
  const current = await browserPromise;
  if (!current.connected) {
    browserPromise = null;
    return browser();
  }
  return current;
}

export async function closeRenderer(): Promise<void> {
  const pending = browserPromise;
  browserPromise = null;
  if (!pending) return;
  try {
    const current = await pending;
    await current.close();
  } catch {
    // The process is already gone.
  }
}

function assertSource(source: string): string {
  if (typeof source !== "string") throw httpFail(400, "source must be a string", "invalid");
  if (source.includes("\0")) throw httpFail(400, "source is not valid text", "invalid");
  if (!source.trim()) throw httpFail(400, "source is empty", "invalid");
  if (source.length > MAX_RENDER_SOURCE_CHARS) {
    throw httpFail(400, "source is too large", "invalid");
  }
  return source;
}

function assertBackground(value: string | undefined, init: Record<string, unknown>): string {
  if (value == null || value === "") {
    const variables = init.themeVariables;
    return sharePageBackground(
      typeof init.theme === "string" ? init.theme : null,
      variables && typeof variables === "object" && !Array.isArray(variables) ? (variables as Record<string, unknown>) : null,
    );
  }
  if (typeof value !== "string" || !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value)) {
    throw httpFail(400, "background must be a hex color", "invalid");
  }
  return value;
}

function plainError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/\s+/g, " ").trim().slice(0, 400) || "Mermaid could not render that diagram.";
}

/** Per-render config: written-out colors, so a PNG, a PDF, or a drawing program shows them. */
const STATIC_COLOR_OUTPUT = { output: { cssVariables: false } };

/**
 * Draw the SVG in this process. Mermaid 13 needs no DOM, and with
 * `deterministic` on it lays text out with its font tables, as the editor does.
 */
async function draw(source: string): Promise<string> {
  const init = withNodeLabelRoom(diagramInitConfig(source));
  init.securityLevel = "strict";
  const mermaid = await nodeMermaid();
  mermaid.initialize(init as Parameters<typeof mermaid.initialize>[0]);
  try {
    const rendered = await mermaid.render("nerdgram-render", source, { config: STATIC_COLOR_OUTPUT });
    return repairSvgMarkup(rendered.svg);
  } catch (err) {
    if (isMermaidSyntaxError(err)) throw httpFail(400, locateParseError(err, source).message, "invalid");
    throw httpFail(400, plainError(err), "invalid");
  }
}

/** Dim a lens's hidden elements in the drawn SVG, in the page, where a DOM parser is. */
async function dimOnPage(page: Page, svg: string, lens: { dim: LensDim; caption: string }): Promise<string> {
  return page.evaluate(
    (markup: string, dim: LensDim, opacity: string, caption: string, dimSource: string) => {
      const apply = new Function(
        "doc",
        "dim",
        "opacity",
        "caption",
        `var __name = function (target) { return target; };\n${dimSource}\nreturn dimDrawnSvg(doc, dim, opacity, caption, mermaidMarkup());`,
      ) as (doc: Document, dim: LensDim, opacity: string, caption: string) => void;
      const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
      apply(doc, dim, opacity, caption);
      return new XMLSerializer().serializeToString(doc);
    },
    svg,
    lens.dim,
    DIM_OPACITY,
    lens.caption,
    `${mermaidMarkup.toString()}\n${dimDrawnSvg.toString()}`,
  );
}

async function rasterize(page: Page, svg: string, background: string): Promise<Buffer> {
  await page.setViewport({ width: 1600, height: 1200, deviceScaleFactor: 2 });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:${background}"><div id="frame" style="display:inline-block;background:${background};padding:16px"></div></body></html>`,
    { waitUntil: "domcontentloaded" },
  );
  await page.evaluate((markup: string, fill: string) => {
    const frame = document.getElementById("frame");
    if (!frame) throw new Error("Missing frame");
    frame.innerHTML = markup;
    frame.style.background = fill;
    const svgEl = frame.querySelector("svg");
    if (!svgEl) return;
    const viewBox = svgEl.viewBox?.baseVal;
    if (viewBox && viewBox.width > 0 && viewBox.height > 0) {
      svgEl.setAttribute("width", String(viewBox.width));
      svgEl.setAttribute("height", String(viewBox.height));
    }
  }, svg, background);
  const frame = await page.$("#frame");
  if (!frame) throw httpFail(500, "The diagram renderer did not produce a PNG.", "renderer");
  const png = await frame.screenshot({ type: "png", omitBackground: false });
  return Buffer.from(png);
}

async function xmlErrorOnPage(page: Page, svg: string): Promise<string | null> {
  const message = await page.evaluate((markup: string) => {
    const g = globalThis as unknown as {
      DOMParser: new () => {
        parseFromString(xml: string, type: string): {
          querySelector(selector: string): { textContent: string | null } | null;
          documentElement: { localName?: string } | null;
        };
      };
    };
    const doc = new g.DOMParser().parseFromString(markup, "image/svg+xml");
    const err = doc.querySelector("parsererror");
    if (err || doc.documentElement?.localName !== "svg") {
      return (err?.textContent || "Rendered SVG is not well-formed XML.").replace(/\s+/g, " ").trim().slice(0, 300);
    }
    return "";
  }, svg);
  return message || null;
}

async function renderOnce(input: RenderInput): Promise<RenderOutput> {
  const source = assertSource(input.source);
  if (input.format !== "svg" && input.format !== "png") {
    throw httpFail(400, "format must be svg or png", "invalid");
  }
  const background = assertBackground(input.background, diagramInitConfig(source));
  let svg: string;
  try {
    svg = relayoutHubSvg(await draw(source), source);
  } catch (err) {
    if (err && typeof err === "object" && "status" in err) throw err;
    throw httpFail(400, plainError(err), "invalid");
  }
  const cleaned = sanitizeThumbnailSvg(svg).trim();
  if (!cleaned.includes("<svg") || cleaned.length > MAX_RENDER_SVG_CHARS) {
    throw httpFail(400, "Mermaid could not render that diagram.", "invalid");
  }
  if (/<script[\s>/]/i.test(cleaned)) {
    throw httpFail(400, "Rendered SVG was rejected.", "invalid");
  }
  const quickError = svgXmlError(cleaned);
  if (quickError) throw httpFail(500, quickError, "invalid");
  // Chrome is needed only to dim a lens or to make a PNG.
  if (input.format === "svg" && !input.lens) {
    return { format: "svg", contentType: "image/svg+xml; charset=utf-8", body: Buffer.from(cleaned, "utf8") };
  }
  const current = await browser();
  const page = await current.newPage();
  page.setDefaultTimeout(boundedInt("NERDGRAM_RENDER_TIMEOUT_MS", 20_000, 600_000));
  try {
    const markupError = await xmlErrorOnPage(page, cleaned);
    if (markupError) throw httpFail(500, markupError, "invalid");
    const drawn = input.lens ? await dimOnPage(page, cleaned, input.lens) : cleaned;
    if (drawn.length > MAX_RENDER_SVG_CHARS) throw httpFail(400, "Mermaid could not render that diagram.", "invalid");
    if (input.format === "svg") {
      return { format: "svg", contentType: "image/svg+xml; charset=utf-8", body: Buffer.from(drawn, "utf8") };
    }
    const png = await rasterize(page, drawn, background);
    if (png.length < 32 || png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
      throw httpFail(500, "The diagram renderer did not produce a PNG.", "renderer");
    }
    return { format: "png", contentType: "image/png", body: png };
  } finally {
    await page.close().catch(() => undefined);
  }
}

export function renderDiagram(input: RenderInput): Promise<RenderOutput> {
  return enqueue(() => renderOnce(input));
}

export type RateLimit = { limit: number; windowMs: number };

export function createRateLimiter(options: RateLimit): {
  take: (id: string) => { ok: true } | { ok: false; retryAfterSec: number };
} {
  const buckets = new Map<string, number[]>();
  return {
    take(id: string) {
      const now = Date.now();
      const recent = (buckets.get(id) ?? []).filter((stamp) => now - stamp < options.windowMs);
      if (recent.length >= options.limit) {
        const retryAfterSec = Math.max(1, Math.ceil((recent[0]! + options.windowMs - now) / 1000));
        buckets.set(id, recent);
        return { ok: false, retryAfterSec };
      }
      recent.push(now);
      buckets.set(id, recent);
      return { ok: true };
    },
  };
}

export function defaultRenderRate(): RateLimit {
  const limit = Number(process.env.NERDGRAM_RENDER_LIMIT ?? 30);
  const windowMs = Number(process.env.NERDGRAM_RENDER_WINDOW_MS ?? 60_000);
  return {
    limit: Number.isInteger(limit) && limit > 0 ? limit : 30,
    windowMs: Number.isInteger(windowMs) && windowMs >= 1000 ? windowMs : 60_000,
  };
}
