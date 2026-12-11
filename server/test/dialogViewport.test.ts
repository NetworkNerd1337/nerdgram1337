import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

const rows = Array.from({ length: 16 }, (_, index) => `<li class="recent-row"><button type="button" class="recent-row-button"><div class="recent-thumb"></div><div class="recent-name">Diagram ${index}</div></button></li>`).join("");

function pageHtml(theme: "light" | "dark"): string {
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>
    <div id="root">
      <div class="app-shell">
        <aside class="sidebar"><p>Recent</p><p>Bookmarks</p></aside>
        <main class="main" style="min-height: 2400px"><h1>Dashboard</h1></main>
      </div>
    </div>
    <div class="modal-backdrop">
      <form class="modal recent-dialog" role="dialog" aria-modal="true">
        <h3>Recent</h3>
        <div class="modal-scroll"><ul class="recent-grid">${rows}</ul></div>
        <div class="modal-actions"><button type="button">Clear all</button><button type="submit">Close</button></div>
      </form>
    </div>
    <header class="reference-top">
      <div class="reference-top-left">
        <a href="/"><div class="brand"><div class="brand-text"><strong>NerdGram1337</strong><span>by NetworkNerd1337</span></div></div></a>
        <h1>Settings</h1>
      </div>
    </header>
    <p class="page-intro">Appearance, date and time format, style presets, and GitHub sync.</p>
  </body></html>`;
}

describe("dialogs stay in the window", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("keeps Recent inside 1024x700 and 800x600 in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.setContent(pageHtml(theme), { waitUntil: "domcontentloaded" });
      for (const [width, height] of [[1024, 700], [800, 600]] as const) {
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        await page.evaluate(() => window.scrollTo(0, 900));
        const box = await page.evaluate(() => {
          const dialog = document.querySelector(".modal");
          if (!(dialog instanceof HTMLElement)) throw new Error("dialog missing");
          const rect = dialog.getBoundingClientRect();
          const center = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          const style = getComputedStyle(dialog);
          return {
            top: rect.top,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            width: rect.width,
            height: rect.height,
            hit: dialog.contains(center),
            background: style.backgroundColor,
            scroll: dialog.querySelector(".modal-scroll") instanceof HTMLElement,
          };
        });
        const where = `${theme} ${width}x${height}`;
        expect(box.width, where).toBeGreaterThan(200);
        expect(box.height, where).toBeGreaterThan(80);
        expect(box.top, where).toBeGreaterThanOrEqual(-1);
        expect(box.left, where).toBeGreaterThanOrEqual(-1);
        expect(box.right, where).toBeLessThanOrEqual(width + 1);
        expect(box.bottom, where).toBeLessThanOrEqual(height + 1);
        expect(box.hit, where).toBe(true);
        expect(box.scroll, where).toBe(true);
        expect(box.background, theme).toBe(theme === "dark" ? "rgb(21, 27, 35)" : "rgb(255, 255, 255)");
      }
    }
  });

  it("keeps the Settings brand on one line at 700px", async () => {
    await page.setContent(pageHtml("light"), { waitUntil: "domcontentloaded" });
    await page.setViewport({ width: 700, height: 800, deviceScaleFactor: 1 });
    const layout = await page.evaluate(() => {
      const brand = document.querySelector(".reference-top-left .brand-text strong");
      const header = document.querySelector(".reference-top");
      const intro = document.querySelector(".page-intro");
      if (!(brand instanceof HTMLElement) || !(header instanceof HTMLElement) || !(intro instanceof HTMLElement)) {
        throw new Error("header missing");
      }
      const brandBox = brand.getBoundingClientRect();
      const headerBox = header.getBoundingClientRect();
      const introBox = intro.getBoundingClientRect();
      return {
        whiteSpace: getComputedStyle(brand).whiteSpace,
        width: brandBox.width,
        height: brandBox.height,
        introBelow: introBox.top >= headerBox.bottom - 1,
        text: brand.textContent,
      };
    });
    expect(layout.text).toBe("NerdGram1337");
    expect(layout.whiteSpace).toBe("nowrap");
    expect(layout.width).toBeGreaterThan(80);
    expect(layout.height).toBeLessThan(40);
    expect(layout.introBelow).toBe(true);
  });
});
