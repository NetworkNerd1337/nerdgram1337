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
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>
    <div class="modal-backdrop">
      <form class="modal bookmarks-dialog" role="dialog">
        <h3>Bookmarks</h3>
        <div class="modal-scroll">
          <section class="sidebar-block bookmark-dialog">
            <div class="sidebar-block-body">
              <button type="button" class="btn btn-ghost bookmark-command" id="new-folder">New folder</button>
            </div>
          </section>
        </div>
        <div class="modal-actions"><button type="submit">Close</button></div>
      </form>
    </div>
    <div class="sidebar-menu-panel bookmark-actions-menu is-above-modal" id="menu" style="top: 140px; left: 48px">
      <button type="button" class="bookmark-menu-item" id="up">Up</button>
      <button type="button" class="bookmark-menu-item">Down</button>
      <button type="button" class="bookmark-menu-item">New subfolder</button>
    </div>
  </body></html>`;
}

describe("bookmark dialog menu stack", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("puts the Actions menu above the dialog and keeps New folder content-sized", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.setContent(pageHtml(theme), { waitUntil: "domcontentloaded" });
      for (const [width, height] of [[1024, 700], [800, 600]] as const) {
        await page.setViewport({ width, height, deviceScaleFactor: 1 });
        const layout = await page.evaluate(() => {
          const menu = document.querySelector<HTMLElement>("#menu");
          const up = document.querySelector<HTMLElement>("#up");
          const button = document.querySelector<HTMLElement>("#new-folder");
          const body = document.querySelector<HTMLElement>(".sidebar-block-body");
          const backdrop = document.querySelector(".modal-backdrop");
          if (!menu || !up || !button || !body || !backdrop) throw new Error("markup missing");
          const menuBox = menu.getBoundingClientRect();
          const buttonBox = button.getBoundingClientRect();
          const bodyBox = body.getBoundingClientRect();
          const hit = document.elementFromPoint(menuBox.left + 12, menuBox.top + 12);
          return {
            menuZ: Number(getComputedStyle(menu).zIndex),
            modalZ: Number(getComputedStyle(backdrop).zIndex),
            hitMenu: menu.contains(hit),
            buttonWidth: buttonBox.width,
            bodyWidth: bodyBox.width,
            menuTop: menuBox.top,
            menuLeft: menuBox.left,
            menuRight: menuBox.right,
            menuBottom: menuBox.bottom,
            buttonBg: getComputedStyle(button).backgroundColor,
            menuBg: getComputedStyle(menu).backgroundColor,
          };
        });
        const where = `${theme} ${width}x${height}`;
        expect(layout.menuZ, where).toBeGreaterThan(layout.modalZ);
        expect(layout.hitMenu, where).toBe(true);
        expect(layout.buttonWidth, where).toBeGreaterThan(40);
        expect(layout.buttonWidth, where).toBeLessThan(layout.bodyWidth - 40);
        expect(layout.menuTop, where).toBeGreaterThanOrEqual(0);
        expect(layout.menuLeft, where).toBeGreaterThanOrEqual(0);
        expect(layout.menuRight, where).toBeLessThanOrEqual(width);
        expect(layout.menuBottom, where).toBeLessThanOrEqual(height);
        expect(layout.menuBg, theme).toBe(theme === "dark" ? "rgb(21, 27, 35)" : "rgb(255, 255, 255)");
        expect(layout.buttonBg, theme).toBe("rgba(0, 0, 0, 0)");
      }
    }
  });
});
