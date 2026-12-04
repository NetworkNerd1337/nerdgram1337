import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  contrastRatio,
  resolveThemeValue,
  ROLE_COLOR_VAR,
  ROLE_ORDER,
  TOPO_BUNDLE_VAR,
  TOPO_CARD_INK_VAR,
  TOPO_CARD_LINE_VAR,
  TOPO_CARD_VAR,
  TOPO_FLOOR_VAR,
  TOPO_LINK_VAR,
} from "../src/topology/look";

function themeBlock(css: string, header: string): Record<string, string> {
  const start = css.indexOf(header);
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === "{") depth += 1;
    else if (css[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        const body = css.slice(open + 1, index);
        const tokens: Record<string, string> = {};
        for (const match of body.matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) {
          tokens[`--${match[1]}`] = match[2]?.trim() ?? "";
        }
        return tokens;
      }
    }
  }
  return {};
}

function color(tokens: Record<string, string>, name: string): string {
  return resolveThemeValue(tokens[name] ?? name, tokens);
}

describe("topology theme contrast", () => {
  const css = readFileSync(path.resolve("src/index.css"), "utf8");
  const light = themeBlock(css, ":root");
  const dark = { ...light, ...themeBlock(css, 'html[data-theme="dark"]') };

  it("keeps links, roles, and card text readable in both themes", () => {
    for (const [name, tokens] of [["light", light], ["dark", dark]] as const) {
      const background = color(tokens, "--bg");
      const floor = color(tokens, TOPO_FLOOR_VAR);
      const link = color(tokens, TOPO_LINK_VAR);
      const bundle = color(tokens, TOPO_BUNDLE_VAR);
      const accent = color(tokens, "--accent");
      expect(contrastRatio(link, background), `${name} link on background`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(link, floor), `${name} link on floor`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(bundle, background), `${name} bundle on background`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(bundle, floor), `${name} bundle on floor`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(accent, background), `${name} accent on background`).toBeGreaterThanOrEqual(3);
      expect(link).not.toBe(bundle);
      expect(link).not.toBe(color(tokens, ROLE_COLOR_VAR.router));
      const roles = ROLE_ORDER.map((role) => color(tokens, ROLE_COLOR_VAR[role]));
      expect(new Set(roles).size, `${name} roles`).toBe(roles.length);
      for (const role of ROLE_ORDER) {
        const swatch = color(tokens, ROLE_COLOR_VAR[role]);
        expect(contrastRatio(swatch, background), `${name} ${role} on background`).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(swatch, floor), `${name} ${role} on floor`).toBeGreaterThanOrEqual(3);
      }
      const card = color(tokens, TOPO_CARD_VAR);
      const ink = color(tokens, TOPO_CARD_INK_VAR);
      const border = color(tokens, TOPO_CARD_LINE_VAR);
      expect(contrastRatio(ink, card), `${name} card text`).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(border, card), `${name} card border`).toBeGreaterThanOrEqual(3);
    }
  });

  it("reads link and card colours from theme tokens in both views", () => {
    const scene = readFileSync(path.resolve("src/topology/scene.ts"), "utf8");
    const page = readFileSync(path.resolve("src/index.css"), "utf8");
    expect(scene).toContain("TOPO_LINK_VAR");
    expect(scene).not.toContain('usedThemeColor("--line")');
    expect(scene).not.toContain("#888888");
    expect(page).toContain("stroke: var(--topo-link)");
    expect(page).toContain("stroke: var(--topo-bundle)");
    expect(page).toContain("fill: var(--topo-card-ink)");
    expect(page).toContain("stroke: var(--topo-card-line)");
  });
});
