import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

function pager(nav: boolean): string {
  const buttons = nav
    ? `<div class="history-page-nav"><button type="button" class="btn btn-ghost">First</button><button type="button" class="btn btn-ghost">Next</button></div>`
    : "";
  return `<div class="modal-footer"><nav class="history-pager" aria-label="Pages"><label><span class="history-pager-caption">Per page</span><select><option>5</option></select></label><p class="history-page-status">Showing 1–5 of 12</p>${buttons}</nav></div>`;
}

function pageHtml(theme: "light" | "dark", nav: boolean): string {
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>
    <form class="modal recent-dialog" id="recent">
      <h3>Recent</h3>
      <div class="modal-scroll"><p>Recent items</p></div>
      ${pager(nav)}
      <div class="modal-actions"><button type="button" class="btn btn-ghost">Clear all</button><button type="submit" class="btn btn-primary">Close</button></div>
    </form>
    <div class="modal wide" id="history">
      <h3>Version history</h3>
      <div class="modal-scroll"><p>Revisions</p></div>
      ${pager(nav)}
      <div class="modal-actions"><button type="button" class="btn btn-ghost">Close</button></div>
    </div>
    <div class="trash-screen" id="trash"><nav class="history-pager"><p class="history-page-status">Showing 1–5 of 12</p></nav></div>
    <section class="dashboard-section" id="dash"><nav class="history-pager dashboard-pager"><p class="history-page-status">Showing 1–20 of 40</p></nav></section>
  </body></html>`;
}

describe("history footer gap", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("matches Recent above Close in both themes, with and without page buttons, including at 390px", async () => {
    for (const theme of ["light", "dark"] as const) {
      for (const nav of [true, false]) {
        for (const width of [1100, 390]) {
          await page.setViewport({ width, height: 800, deviceScaleFactor: 1 });
          await page.setContent(pageHtml(theme, nav), { waitUntil: "domcontentloaded" });
          const gap = await page.evaluate(() => {
            const measure = (id: string) => {
              const root = document.getElementById(id);
              const pager = root?.querySelector(".history-pager");
              const actions = root?.querySelector(".modal-actions");
              if (!(pager instanceof HTMLElement) || !(actions instanceof HTMLElement)) return null;
              const space = actions.getBoundingClientRect().top - pager.getBoundingClientRect().bottom;
              const margin = parseFloat(getComputedStyle(pager).marginBottom);
              const token = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dialog-gap")) || 0;
              const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
              return { space, margin, token: token * rootPx };
            };
            const trash = document.querySelector("#trash .history-pager");
            const dash = document.querySelector("#dash .history-pager");
            return {
              recent: measure("recent"),
              history: measure("history"),
              trashMargin: trash instanceof HTMLElement ? getComputedStyle(trash).marginBottom : "",
              dashMargin: dash instanceof HTMLElement ? getComputedStyle(dash).marginTop : "",
              historySticky: getComputedStyle(document.querySelector("#history .modal-actions") as HTMLElement).position,
            };
          });
          expect(gap.recent?.space, `${theme} nav=${nav} ${width}`).toBeGreaterThan(0);
          expect(gap.recent?.space, `${theme} nav=${nav} ${width}`).toBeCloseTo(gap.recent?.token ?? -1, 0);
          expect(gap.history?.space, `${theme} nav=${nav} ${width}`).toBeCloseTo(gap.recent?.space ?? -1, 0);
          expect(gap.history?.margin, `${theme} nav=${nav} ${width}`).toBeCloseTo(gap.recent?.margin ?? -1, 0);
          expect(gap.trashMargin, theme).toBe("0px");
          expect(gap.dashMargin, theme).toBe("16px");
          expect(gap.historySticky, `${theme} ${width}`).toBe("static");
        }
      }
    }
  });
});
