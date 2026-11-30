import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import puppeteer, { type Browser, type Page } from "puppeteer";

const css = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../../client/src/index.css"),
  "utf8",
);

const LONG_LINE = `class ${"core_sw1_example_net".repeat(14)} Router_Switch`;
const PHONE = [320, 390];
const WIDE = [768, 1024, 1280, 1440];

const header = `
  <header class="paste-top">
    <a href="/">
      <div class="brand">
        <img alt="NetworkNerd1337" width="44" height="44">
        <div class="brand-text"><strong>NerdGram1337</strong><span>by NetworkNerd1337</span></div>
      </div>
    </a>
    <div class="paste-top-actions header-actions">
      <button type="button" class="about-link" data-action="about">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle></svg>
        <span class="about-link-label">About</span>
      </button>
      <a class="support-link" href="https://ko-fi.com/networknerd1337" data-action="support">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"></path></svg>
        <span class="support-link-label">Support</span>
      </a>
      <button type="button" class="btn btn-ghost commands-button" data-action="commands">
        Commands
        <span class="kbd">Ctrl+K</span>
      </button>
      <a class="btn btn-ghost" href="/" data-action="back">Back to dashboard</a>
    </div>
  </header>`;

function shell(extraClass: string, panel: string): string {
  return `<div class="paste-page"><div class="paste-shell ${extraClass}">${header}
    <h1>Generate a diagram from data</h1>
    <div class="generate-steps"><button type="button" class="generate-step">Data</button><button type="button" class="generate-step">Options</button><button type="button" class="generate-step">Preview</button></div>
    ${panel}
  </div></div>`;
}

const steps = {
  data: shell(
    "generate-shell",
    `<div class="generate-panel"><label for="generate-data">Source</label><textarea id="generate-data">Local Device,Local Port\nCore,Gi0/1</textarea></div>`,
  ),
  options: shell(
    "generate-shell",
    `<div class="generate-panel"><label for="generate-direction">Direction</label><select id="generate-direction"><option>Left to right</option></select></div>`,
  ),
  preview: shell(
    "generate-shell",
    `<div class="generate-panel"><label for="generate-preview">Mermaid preview</label><pre id="generate-preview">${LONG_LINE}</pre></div>`,
  ),
  newDiagram: `<div class="paste-page"><div class="paste-shell">${header}
    <h1>What do you want to diagram?</h1>
    <div class="paste-box"><textarea aria-label="Mermaid source">${"A".repeat(260)}</textarea></div>
  </div></div>`,
};

function pageHtml(body: string, theme: "light" | "dark"): string {
  return `<!doctype html><html data-theme="${theme}"><head><style>${css}</style></head><body>${body}</body></html>`;
}

describe("paste header at phone width", () => {
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: "shell", args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    page = await browser.newPage();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it("fits Data, Options, and Preview without horizontal scroll at 320 and 390", async () => {
    for (const theme of ["light", "dark"] as const) {
      for (const step of ["data", "options", "preview"] as const) {
        await page.setContent(pageHtml(steps[step], theme), { waitUntil: "domcontentloaded" });
        for (const width of [...PHONE, ...WIDE]) {
          await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
          const layout = await measure(page);
          const where = `${theme} ${step} ${width}`;
          expect(layout.docScroll, where).toBeLessThanOrEqual(layout.client + 1);
          expect(layout.actions, where).toHaveLength(4);
          for (const action of layout.actions) {
            expect(action.left, where).toBeGreaterThanOrEqual(-1);
            expect(action.right, where).toBeLessThanOrEqual(width + 1);
            expect(action.width, where).toBeGreaterThanOrEqual(24);
            expect(action.height, where).toBeGreaterThanOrEqual(24);
            expect(action.hit, where).toBe(true);
          }
          expect(overlaps(layout.actions), where).toBe(false);
          if (width >= 1024) {
            expect(layout.sameRowAsBrand, where).toBe(true);
            expect(layout.actionsOneRow, where).toBe(true);
            expect(layout.flexWrap, where).toBe("nowrap");
            expect(layout.flexBasis, where).toBe("auto");
          }
          if (width <= 390) {
            expect(layout.actionsBelowBrand, where).toBe(true);
          }
        }
      }
    }
  });

  it("uses the same phone header on New diagram", async () => {
    await page.setContent(pageHtml(steps.newDiagram, "light"), { waitUntil: "domcontentloaded" });
    for (const width of [320, 390, 1024]) {
      await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
      const layout = await measure(page);
      expect(layout.docScroll, String(width)).toBeLessThanOrEqual(layout.client + 1);
      expect(layout.actions, String(width)).toHaveLength(4);
      for (const action of layout.actions) {
        expect(action.right, String(width)).toBeLessThanOrEqual(width + 1);
        expect(action.hit, String(width)).toBe(true);
      }
      if (width >= 1024) {
        expect(layout.flexWrap).toBe("nowrap");
        expect(layout.flexBasis).toBe("auto");
        expect(layout.actionsOneRow).toBe(true);
      }
      if (width <= 390) expect(layout.actionsBelowBrand).toBe(true);
    }
  });
});

type ActionBox = { left: number; right: number; top: number; bottom: number; width: number; height: number; hit: boolean };

function overlaps(actions: ActionBox[]): boolean {
  for (let i = 0; i < actions.length; i += 1) {
    for (let j = i + 1; j < actions.length; j += 1) {
      const a = actions[i];
      const b = actions[j];
      if (!a || !b) continue;
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (x > 1 && y > 1) return true;
    }
  }
  return false;
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const actions = [...document.querySelectorAll<HTMLElement>("[data-action]")];
    const brand = document.querySelector(".brand");
    const row = document.querySelector(".paste-top-actions");
    if (!brand || !row) throw new Error("header markup missing");
    const brandBox = brand.getBoundingClientRect();
    const boxes = actions.map((node) => {
      const box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
        width: box.width,
        height: box.height,
        hit: hit === node || node.contains(hit),
      };
    });
    const tops = boxes.map((box) => box.top);
    return {
      docScroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
      flexWrap: getComputedStyle(row).flexWrap,
      flexBasis: getComputedStyle(row).flexBasis,
      sameRowAsBrand: Math.abs(row.getBoundingClientRect().top - brandBox.top) < 8,
      actionsBelowBrand: row.getBoundingClientRect().top >= brandBox.bottom - 2,
      actionsOneRow: Math.max(...tops) - Math.min(...tops) < 8,
      actions: boxes,
    };
  });
}
