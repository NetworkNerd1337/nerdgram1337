import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(path.resolve("src/index.css"), "utf8");

/** The body of the first rule whose selector list ends with `selector {`. */
function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("}", start) + 1);
}

/** A token's value inside one theme block. */
function token(block: string, name: string): string {
  const match = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  expect(match, name).toBeTruthy();
  return match![1];
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const lightBlock = css.slice(css.indexOf(":root {"), css.indexOf("html[data-theme=\"dark\"]"));
const darkBlock = css.slice(css.indexOf("html[data-theme=\"dark\"] {"), css.indexOf("}", css.indexOf("html[data-theme=\"dark\"] {")));

describe("form field theming", () => {
  it("gives field borders at least 3:1 against the field fill and the page in both themes", () => {
    for (const block of [lightBlock, darkBlock]) {
      const line = token(block, "--field-line");
      expect(contrast(line, token(block, "--bg-elevated"))).toBeGreaterThanOrEqual(3);
      expect(contrast(line, token(block, "--bg"))).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps diagram Present on the light field border, and tool Present on the app's", () => {
    const presentation = rule(".presentation:not(.cable-present):not(.config-present)");
    expect(presentation).toContain(`--field-line: ${token(lightBlock, "--field-line")}`);
    // Tool Present follows Appearance, so the shared layout rule sets no field border of its own.
    expect(rule(".presentation")).not.toContain("--field-line");
  });

  it("draws text fields, selects, and text areas with the field border token", () => {
    for (const selector of [
      ".modal input",
      ".preview-toolbar select",
      ".tag-combobox-input",
      ".config-paste",
      ".health-filters select,\n.health-search input",
      ".style-preset-choice select",
    ]) {
      const body = rule(selector);
      expect(body, selector).toContain("border: 1px solid var(--field-line)");
      expect(body, selector).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    }
  });

  it("uses the readable soft ink for placeholders in every theme", () => {
    const body = rule("input::placeholder,\ntextarea::placeholder");
    expect(body).toContain("color: var(--ink-soft)");
    expect(body).toContain("opacity: 1");
    for (const block of [lightBlock, darkBlock]) {
      expect(contrast(token(block, "--ink-soft"), token(block, "--bg-elevated"))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("styles the file picker button as an app button", () => {
    const body = rule("input[type=\"file\"]::file-selector-button");
    expect(body).toContain("background: var(--bg-elevated)");
    expect(body).toContain("color: var(--ink)");
    expect(body).toContain("border: 1px solid var(--line)");
    expect(body).toContain("margin-right: 0.6rem");
  });

  it("lets the preview toolbar labels shrink so Theme stays inside the pane", () => {
    const body = rule(".preview-toolbar.is-single-row label");
    expect(body).toContain("flex: 0 1 auto");
    expect(body).toContain("min-width: 0");
  });

  it("sets the settings card summary in the body font", () => {
    expect(rule(".settings-card-summary")).toContain("font-family: var(--font-sans)");
  });

  it("wraps the Generate header so the title is never cut", () => {
    expect(rule(".generate-shell .page-header")).toContain("flex-wrap: wrap");
    expect(rule(".generate-shell .page-header h1")).toContain("max-width: 100%");
  });

  it("spaces the Config explorer Platform label from its select", () => {
    const start = css.indexOf(".config-load-actions label,");
    const body = css.slice(start, css.indexOf("}", start));
    expect(body).toContain(".config-toolbar label");
    expect(body).toContain("gap: 0.35rem");
  });
});
