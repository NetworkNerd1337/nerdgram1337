import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

function pageHtml(theme: "light" | "dark"): string {
  const rows = Array.from({ length: 800 }, (_, index) => `<div class="tree-row">Folder ${index}</div>`).join("");
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>
    <div class="app-shell">
      <div class="library-drawer" id="library-drawer">
        <aside class="sidebar">${rows}</aside>
      </div>
      <div class="app-split"></div>
      <main class="main">
        <h1 id="folder-heading">Lab</h1>
        <p class="section-title">Diagrams (130)</p>
      </main>
      <div class="narrow-app-bar">
        <button type="button" class="btn btn-ghost library-toggle">Library</button>
      </div>
    </div>
  </body></html>`;
}

describe("narrow library layout", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("shows the folder heading on the first screen at 390px while the tree is closed", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.setContent(pageHtml(theme), { waitUntil: "domcontentloaded" });
      await page.setViewport({ width: 390, height: 700, deviceScaleFactor: 1 });
      const layout = await page.evaluate(() => {
        const heading = document.querySelector("#folder-heading");
        const drawer = document.querySelector("#library-drawer");
        const bar = document.querySelector(".narrow-app-bar");
        const toggle = document.querySelector(".narrow-app-bar .library-toggle");
        const headingBox = heading instanceof HTMLElement ? heading.getBoundingClientRect() : null;
        const drawerBox = drawer instanceof HTMLElement ? drawer.getBoundingClientRect() : null;
        const barBox = bar instanceof HTMLElement ? bar.getBoundingClientRect() : null;
        const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
        const headingColor = heading instanceof HTMLElement ? getComputedStyle(heading).color : "";
        return {
          headingTop: headingBox?.top ?? 9999,
          headingColor,
          ink,
          drawerRight: drawerBox?.right ?? 9999,
          barHeight: barBox?.height ?? 0,
          toggleInBar: toggle instanceof HTMLElement,
          scrollHeight: document.documentElement.scrollHeight,
        };
      });
      expect(layout.headingTop, theme).toBeLessThan(700);
      expect(layout.headingTop, theme).toBeGreaterThanOrEqual(layout.barHeight);
      expect(layout.toggleInBar, theme).toBe(true);
      expect(layout.barHeight, theme).toBeGreaterThan(0);
      expect(layout.drawerRight, theme).toBeLessThanOrEqual(1);
      expect(layout.scrollHeight, theme).toBeLessThan(2000);
      expect(layout.ink.length, theme).toBeGreaterThan(0);
    }
  });
});
