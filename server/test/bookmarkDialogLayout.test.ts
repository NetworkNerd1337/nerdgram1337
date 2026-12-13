import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

function rows(count: number): string {
  return Array.from({ length: count }, (_, index) => `
    <div class="sidebar-row">
      <span class="sidebar-row-label">Diagram ${index}</span>
      <button type="button" class="btn btn-ghost bookmark-command actions">Actions</button>
    </div>`).join("");
}

function pageHtml(theme: "light" | "dark", count: number): string {
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>
    <form class="modal wide bookmarks-dialog" role="dialog">
      <h3>Bookmarks</h3>
      <div class="modal-scroll">
        <section class="sidebar-block bookmark-dialog">
          <div class="bookmark-dialog-toolbar">
            <button type="button" class="btn btn-ghost bookmark-command" id="manage">Manage</button>
          </div>
          <div class="sidebar-block-body" id="list">
            ${count === 0 ? `<div class="empty-state dialog-empty-state">No bookmarks yet. Bookmark a diagram or cable map to see it here.</div>` : rows(count)}
            <button type="button" class="btn btn-ghost bookmark-command" id="new-folder">New folder</button>
          </div>
        </section>
      </div>
      <div class="modal-actions">
        <button type="submit" class="btn btn-primary" id="close">Close</button>
      </div>
    </form>
  </body></html>`;
}

function overlaps(a: { top: number; left: number; right: number; bottom: number }, b: { top: number; left: number; right: number; bottom: number }): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

describe("bookmarks dialog layout", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("keeps Manage, Actions, Close, and New folder from overlapping", async () => {
    for (const theme of ["light", "dark"] as const) {
      for (const count of [0, 1, 12]) {
        await page.setContent(pageHtml(theme, count), { waitUntil: "domcontentloaded" });
        for (const [width, height] of [[1440, 900], [800, 600]] as const) {
          await page.setViewport({ width, height, deviceScaleFactor: 1 });
          const layout = await page.evaluate(() => {
            const box = (selector: string) => {
              const node = document.querySelector(selector);
              if (!(node instanceof HTMLElement)) return null;
              const rect = node.getBoundingClientRect();
              return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
            };
            const actions = [...document.querySelectorAll(".actions")].map((node) => {
              const rect = node.getBoundingClientRect();
              return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
            });
            const list = document.querySelector("#list");
            const scrollNode = document.querySelector(".modal-scroll");
            const scroll = scrollNode instanceof HTMLElement ? scrollNode.getBoundingClientRect() : null;
            return {
              manage: box("#manage"),
              close: box("#close"),
              folder: box("#new-folder"),
              scroll: scroll ? { top: scroll.top, left: scroll.left, right: scroll.right, bottom: scroll.bottom } : null,
              listWidth: list instanceof HTMLElement ? list.getBoundingClientRect().width : 0,
              actions,
              collapse: document.querySelector(".bookmark-dialog .tree-chevron") != null,
            };
          });
          const where = `${theme} ${count} items ${width}x${height}`;
          expect(layout.collapse, where).toBe(false);
          expect(layout.manage, where).toBeTruthy();
          expect(layout.close, where).toBeTruthy();
          expect(layout.folder, where).toBeTruthy();
          const manage = layout.manage!;
          const close = layout.close!;
          const folder = layout.folder!;
          expect(overlaps(manage, close), where).toBe(false);
          if (folder.bottom <= layout.scroll!.bottom + 1) expect(overlaps(folder, close), where).toBe(false);
          if (folder.top >= layout.scroll!.top - 1) expect(overlaps(manage, folder), where).toBe(false);
          expect(layout.scroll, where).toBeTruthy();
          expect(layout.scroll!.bottom, where).toBeLessThanOrEqual(close.top + 1);
          expect(close.top - manage.bottom, where).toBeGreaterThanOrEqual(8);
          for (const action of layout.actions) {
            const visible = action.bottom <= layout.scroll!.bottom + 1 && action.top >= layout.scroll!.top - 1;
            if (!visible) continue;
            expect(overlaps(action, close), where).toBe(false);
            expect(overlaps(action, manage), where).toBe(false);
          }
          expect(folder.width, where).toBeGreaterThan(40);
          expect(folder.width, where).toBeLessThan(layout.listWidth - 40);
        }
      }
    }
  });

  it("uses the shared empty box at 390px in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      await page.setContent(pageHtml(theme, 0), { waitUntil: "domcontentloaded" });
      await page.setViewport({ width: 390, height: 700, deviceScaleFactor: 1 });
      const box = await page.evaluate(() => {
        const node = document.querySelector(".empty-state");
        const style = node instanceof HTMLElement ? getComputedStyle(node) : null;
        const dialog = document.querySelector(".modal");
        const close = document.querySelector("#close");
        const root = getComputedStyle(document.documentElement);
        const probe = document.createElement("span");
        probe.style.color = "var(--ink-soft)";
        document.body.appendChild(probe);
        const ink = getComputedStyle(probe).color;
        probe.remove();
        return {
          text: node?.textContent ?? "",
          hint: document.querySelector(".sidebar-hint") != null,
          marginBottom: style?.marginBottom ?? "",
          gap: root.getPropertyValue("--dialog-gap").trim(),
          borderTopStyle: style?.borderTopStyle ?? "",
          color: style?.color ?? "",
          ink,
          width: node instanceof HTMLElement ? node.getBoundingClientRect().width : 0,
          dialogWidth: dialog instanceof HTMLElement ? dialog.getBoundingClientRect().width : 0,
          bottom: node instanceof HTMLElement ? node.getBoundingClientRect().bottom : 0,
          closeTop: close instanceof HTMLElement ? close.getBoundingClientRect().top : 0,
        };
      });
      expect(box.hint, theme).toBe(false);
      expect(box.text, theme).toContain("No bookmarks yet");
      expect(box.marginBottom, theme).toBe(box.gap === "0.75rem" ? "12px" : box.gap);
      expect(box.borderTopStyle, theme).toBe("dashed");
      expect(box.color, theme).toBe(box.ink);
      expect(box.width, theme).toBeGreaterThan(0);
      expect(box.width, theme).toBeLessThanOrEqual(box.dialogWidth);
      expect(box.closeTop, theme).toBeGreaterThan(box.bottom);
    }
  });
});
