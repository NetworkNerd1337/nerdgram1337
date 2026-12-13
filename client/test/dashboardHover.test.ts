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
    expect(rule).toContain(".card:focus-within");
    expect(rule).toContain(".list-row:hover");
    expect(rule).toContain(".list-row:focus-within");
    expect(rule).toContain("box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent) 72%, var(--ink))");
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
