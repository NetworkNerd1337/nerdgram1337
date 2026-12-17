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

describe("version history compare spacing", () => {
  it("spaces the view buttons apart and from the From and To selects", () => {
    expect(rule(".diff-views")).toMatch(/gap: 0\.5rem/);
    expect(rule(".diff-toolbar")).toMatch(/column-gap: var\(--dialog-gap\)/);
  });

  it("puts the export buttons, Back to history, and Close on one footer row with room above it", () => {
    const footer = rule(".diff-footer");
    expect(footer).toMatch(/display: flex/);
    expect(footer).toMatch(/flex-wrap: wrap/);
    expect(footer).toMatch(/justify-content: space-between/);
    expect(footer).toMatch(/gap: var\(--dialog-gap\)/);
    expect(footer).toMatch(/margin-top: var\(--dialog-gap\)/);
    expect(footer).toMatch(/padding-top: var\(--dialog-gap\)/);
    expect(footer).toMatch(/border-top: 1px solid var\(--line\)/);
    expect(rule(".diff-footer .diff-export")).toMatch(/margin: 0/);
    expect(rule(".diff-footer .modal-actions")).toMatch(/margin-left: auto/);
  });

  it("keeps the compare footer pinned while the diff scrolls", () => {
    expect(rule(".modal.diff-open > .modal-scroll")).toMatch(/flex-direction: column/);
    expect(rule(".modal.diff-open > .modal-scroll > .revision-diff")).toMatch(/min-height: 0/);
  });

  it("uses theme variables, not hard-coded colors, for the new spacing rules", () => {
    for (const selector of [".diff-views", ".diff-footer", ".diff-footer .diff-export", ".diff-footer .modal-actions"]) {
      expect(rule(selector)).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i);
    }
  });
});
