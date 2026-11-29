import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

function hex(value: string): [number, number, number] {
  return [1, 3, 5].map((start) => Number.parseInt(value.slice(start, start + 2), 16)) as [number, number, number];
}

function contrast(foreground: string, background: string): number {
  const lum = (value: string) => {
    const channels = hex(value).map((channel) => {
      const scaled = channel / 255;
      return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  };
  const [hi, lo] = [lum(foreground), lum(background)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1], match[2]]),
  );
}

describe("link awareness theme", () => {
  const selectors = [
    ".info-links .link-row {",
    ".info-links button.link-row:hover {",
    ".info-links button.link-row:active {",
    ".info-links button.link-row:focus-visible {",
    ".info-links button.link-row:disabled,",
    ".links-panel .link-row-note {",
    ".affected-links-dialog .affected-links {",
    ".affected-links-dialog .btn-primary:hover:not(:disabled) {",
    ".affected-links-dialog .btn:disabled {",
    ".health-finding:hover {",
    ".health-finding:active {",
    ".health-finding:focus-visible,",
    ".diagram-checks-finding:active {",
  ];

  it("paints the links panel, health finding, and confirm dialog from theme variables", () => {
    for (const selector of selectors) {
      const start = css.indexOf(selector);
      expect(start, selector).toBeGreaterThan(-1);
      const block = css.slice(start, css.indexOf("}", start));
      expect(block, selector).toMatch(/var\(--/);
      expect(block, selector).not.toMatch(/#[0-9a-fA-F]{3,8}|rgba?\(|hsla?\(/);
    }
  });

  it("keeps those words at least 4.5:1 in light and dark", () => {
    for (const theme of [tokens(":root {"), tokens('html[data-theme="dark"]')]) {
      const pairs: Array<[string, string]> = [
        ["--ink", "--bg-sidebar"],
        ["--ink-soft", "--bg-sidebar"],
        ["--accent", "--accent-soft"],
        ["--ink", "--bg-muted"],
        ["--accent", "--bg-muted"],
        ["--accent", "--bg"],
        ["--checks-warn", "--bg"],
        ["--checks-warn", "--bg-elevated"],
        ["--checks-warn", "--bg-muted"],
        ["--checks-warn", "--accent-soft"],
        ["--checks-bad", "--bg"],
        ["--checks-bad", "--bg-elevated"],
        ["--checks-bad", "--accent-soft"],
        ["--ink-soft", "--bg-muted"],
        ["--bg", "--accent"],
        ["--bg", "--ink"],
        ["--ink", "--bg-elevated"],
      ];
      for (const [foreground, background] of pairs) {
        expect(contrast(theme[foreground], theme[background]), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
