import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import { cablePreviewSvg } from "../../server/src/cableMap/views.ts";
import { sharePageBackground } from "../../server/src/shareHtml.ts";

function block(css: string, selector: string): string {
  const start = css.indexOf(selector);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("cable map preview theme", () => {
  it("uses theme variables on the card, Recent, and bookmark icon, and keeps print and HTML export paper-white", () => {
    const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
    const preview = block(css, ".card-thumb.cable-card-preview {");
    expect(preview).toContain("background: var(--bg-elevated)");
    expect(preview).toContain("color: var(--ink)");
    expect(preview).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(block(css, ".recent-thumb {")).toContain("background: var(--bg-muted)");
    expect(block(css, ".bookmark-dialog .bookmark-kind {")).toContain("color: var(--accent)");
    expect(block(css, ".bookmark-dialog .bookmark-kind.is-item {")).toContain("color: var(--ink-soft)");

    const recent = readFileSync(new URL("../src/components/RecentDialog.tsx", import.meta.url), "utf8");
    const bookmarks = readFileSync(new URL("../src/components/BookmarksSection.tsx", import.meta.url), "utf8");
    expect(recent).toContain("cable-card-preview");
    expect(bookmarks).not.toContain("cable-card-preview");
    expect(bookmarks).toContain("bookmark-kind");

    const printed = css.slice(css.lastIndexOf("@media print"));
    expect(printed).toContain("background: white");
    expect(printed).toContain("color: black");
    expect(sharePageBackground(null)).toBe("#ffffff");
    expect(sharePageBackground("base")).toBe("#ffffff");

    const svg = cablePreviewSvg(emptyCableMap("Lab"));
    expect(svg).toContain('fill="currentColor"');
    expect(svg).toContain('fill="transparent"');
    expect(svg).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
