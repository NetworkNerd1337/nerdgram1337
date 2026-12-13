import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("dashboard hover highlight", () => {
  const css = readFileSync(path.resolve("src/index.css"), "utf8");
  const rule = css.slice(css.indexOf("/* Inset ring so hover"), css.indexOf(".card-thumb-frame"));

  it("rings folder cards, cards, and list rows on hover and focus, using a theme token", () => {
    expect(rule).toContain(".folder-card:hover");
    expect(rule).toContain(".folder-card:focus-within");
    expect(rule).toContain(".card:hover");
    expect(rule).toContain(".card:not(.folder-card):focus-within");
    expect(rule).toContain(".list-row:hover");
    expect(rule).toContain(".list-row:focus-within");
    expect(rule).toContain("box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent) 72%, var(--ink))");
    expect(rule).toContain(".card:not(.folder-card)::after");
    expect(rule).toContain(".card:not(.folder-card):hover:not(.drop-valid):not(.drop-invalid)::after");
    expect(rule).toContain(".card:not(.folder-card):focus-within:not(.drop-valid):not(.drop-invalid)::after");
    expect(rule).toContain("pointer-events: none");
    expect(rule).toContain("z-index: 3");
    expect(rule).toContain("border-radius: inherit");
    const thumb = css.slice(css.indexOf(".card-thumb-open {"), css.indexOf(".card-thumb {"));
    expect(thumb).toContain("z-index: 1");
    const checkbox = css.slice(css.indexOf(".card-select {"), css.indexOf(".card-select input"));
    expect(checkbox).toContain("z-index: 2");
    expect(rule).toContain(":not(.drop-valid)");
    expect(rule).toContain(":not(.drop-invalid)");
    expect(rule).not.toMatch(/border(-color)?:\s*var\(--accent\)/);
    expect(rule).not.toMatch(/outline:\s*2px/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("keeps the selected outline and the warning border, and skips the lift when motion is reduced", () => {
    const selected = css.slice(css.indexOf(".card.is-selected,"), css.indexOf(".card-select {"));
    expect(selected).toContain("outline: 2px solid var(--accent)");
    const warning = css.slice(css.indexOf(".card.is-health-warning,"), css.indexOf("/* Inset ring so hover"));
    expect(warning).toContain("border: 2px solid var(--card-warn-bg)");
    const calm = rule.slice(rule.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(calm).toContain("transition: none");
    expect(calm).toContain("transform: none");
  });
});
