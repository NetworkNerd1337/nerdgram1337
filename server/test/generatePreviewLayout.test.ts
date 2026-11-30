import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

/** One unbroken class line, the shape a neighbor import builds from FQDN ids. */
const LONG_LINE = `class ${"core_sw1_example_net".repeat(14)} Router_Switch`;
const PREVIEW = `---\ntitle: Campus\n---\nflowchart LR\n  ${LONG_LINE}\n`;
const SHORT = "flowchart LR\n  A --> B\n";

const WIDTHS = [1440, 1280, 1024, 768, 390];

function pageHtml(body: string, theme: "light" | "dark"): string {
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>${body}</body></html>`;
}

// The header action row is omitted. Its overflow at 390px is a separate issue.
const generateBody = `
  <div class="paste-page">
    <div class="paste-shell generate-shell">
      <h1>Generate a diagram from data</h1>
      <div class="generate-panel">
        <div class="paste-fields">
          <div>
            <label for="generate-name">File name</label>
            <input id="generate-name" value="Campus">
          </div>
        </div>
        <label for="generate-preview">Mermaid preview</label>
        <pre id="generate-preview" tabindex="0"></pre>
      </div>
    </div>
  </div>`;

const newDiagramBody = `
  <div class="paste-page">
    <div class="paste-shell">
      <h1>What do you want to diagram?</h1>
      <div class="paste-box">
        <textarea aria-label="Mermaid source"></textarea>
      </div>
    </div>
  </div>`;

describe("generate preview column", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    expect(LONG_LINE.length).toBeGreaterThanOrEqual(250);
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("keeps a 250+ character preview line inside a centered shell", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.setContent(pageHtml(generateBody, theme), { waitUntil: "domcontentloaded" });
      for (const width of WIDTHS) {
        await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
        const short = await measure(page, SHORT);
        const long = await measure(page, PREVIEW);
        expect(long.whiteSpace, `${theme} ${width}`).toBe("pre");
        expect(long.previewScroll, `${theme} ${width}`).toBeGreaterThan(long.previewClient);
        expect(long.docScroll, `${theme} ${width}`).toBeLessThanOrEqual(width + 1);
        expect(long.shellLeft, `${theme} ${width}`).toBeGreaterThanOrEqual(-1);
        expect(long.shellRight, `${theme} ${width}`).toBeLessThanOrEqual(width + 1);
        expect(Math.abs(long.center - width / 2), `${theme} ${width}`).toBeLessThanOrEqual(1);
        expect(Math.abs(long.shellLeft - short.shellLeft), `${theme} ${width}`).toBeLessThanOrEqual(1);
        expect(long.docScroll, `${theme} ${width}`).toBeLessThanOrEqual(short.docScroll + 1);
        expect(long.previewBg, theme).toBe(theme === "dark" ? "rgb(21, 27, 35)" : "rgb(255, 255, 255)");
        expect(long.previewColor, theme).toBe(theme === "dark" ? "rgb(232, 238, 245)" : "rgb(28, 36, 32)");
      }
    }
  });

  it("leaves the New diagram shell's minimum width alone", async () => {
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.setContent(pageHtml(newDiagramBody, "light"), { waitUntil: "domcontentloaded" });
    await page.evaluate((line) => {
      const box = document.querySelector("textarea");
      if (box) box.value = line;
    }, LONG_LINE);
    const layout = await page.evaluate(() => {
      const shell = document.querySelector(".paste-shell");
      if (!shell) return null;
      const box = shell.getBoundingClientRect();
      const style = getComputedStyle(shell);
      return {
        minWidth: style.minWidth,
        width: box.width,
        docScroll: document.documentElement.scrollWidth,
      };
    });
    expect(layout?.minWidth).toBe("auto");
    expect(layout?.width ?? 0).toBeLessThanOrEqual(760);
    expect(layout?.docScroll ?? 0).toBeLessThanOrEqual(1440 + 1);
  });
});

async function measure(page: Page, text: string) {
  return page.evaluate((value) => {
    const node = document.querySelector<HTMLElement>("#generate-preview");
    const shell = document.querySelector(".generate-shell");
    if (!node || !shell) throw new Error("preview markup missing");
    node.textContent = value;
    const box = shell.getBoundingClientRect();
    const style = getComputedStyle(node);
    return {
      shellLeft: box.left,
      shellRight: box.right,
      center: (box.left + box.right) / 2,
      docScroll: document.documentElement.scrollWidth,
      previewClient: node.clientWidth,
      previewScroll: node.scrollWidth,
      whiteSpace: style.whiteSpace,
      previewBg: style.backgroundColor,
      previewColor: style.color,
    };
  }, text);
}
