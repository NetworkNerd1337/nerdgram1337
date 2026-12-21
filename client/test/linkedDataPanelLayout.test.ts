import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(css);
  expect(match, `missing CSS rule ${selector}`).toBeTruthy();
  return match?.[1] ?? "";
}

describe("Link data panel layout", () => {
  it("opens Link a document and Remove tags in place, on their own row, so the panel grows instead of clipping them", () => {
    const wraps = rule(".linked-data-panel .linked-panel-head > .linked-chip-wrap,\n.linked-data-panel .linked-maintenance > .linked-chip-wrap");
    expect(wraps).toMatch(/display: contents/);
    const menu = rule(".linked-data-panel .linked-panel.linked-menu");
    expect(menu).toMatch(/position: static/);
    expect(menu).toMatch(/order: 1/);
    expect(menu).toMatch(/flex: 1 0 100%/);
    expect(menu).toMatch(/background: transparent/);
    expect(rule(".linked-panel-head")).toMatch(/flex-wrap: wrap/);
    expect(rule(".linked-maintenance")).toMatch(/flex-wrap: wrap/);
  });

  it("keeps the panel inside the window and shades the edge that has more to scroll", () => {
    const panel = rule(".editor-more-menu.linked-panel.linked-data-panel");
    expect(panel).toMatch(/max-height: min\(70vh, 40rem, var\(--linked-panel-room, 70vh\)\)/);
    expect(panel).toMatch(/overflow-y: auto/);
    expect(panel).toMatch(/background-attachment: local, local, scroll, scroll/);
    // Theme colors only, so the shadow follows light, dark, and match system.
    expect(panel).toMatch(/var\(--bg-elevated\)/);
    expect(panel).toMatch(/color-mix\(in srgb, var\(--ink\) 22%, transparent\)/);
    expect(panel).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i);
  });
});
