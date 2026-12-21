/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");

beforeAll(() => {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
});

afterEach(() => {
  document.body.innerHTML = "";
  delete document.documentElement.dataset.theme;
});

function mount() {
  document.body.innerHTML = `
    <div id="tool" class="cable-present presentation"><div class="presentation-bar is-visible"><button class="btn">Exit</button></div></div>
    <div id="diagram" class="presentation"><div class="presentation-bar is-visible"><button class="btn">Exit</button></div></div>
  `;
  const tool = document.getElementById("tool") as HTMLElement;
  const diagram = document.getElementById("diagram") as HTMLElement;
  return { tool, diagram };
}

/** The painted background: tool Present paints var(--bg), so this is the theme it sees. */
const bg = (el: Element) => getComputedStyle(el).backgroundColor.trim();
const ownVar = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();

describe("Present follows Appearance", () => {
  it("keeps tool Present on the dark theme in dark mode, and diagram Present light", () => {
    document.documentElement.dataset.theme = "dark";
    const { tool, diagram } = mount();
    expect(bg(tool)).toBe("#0f141a");
    // Tool Present sets no theme variables of its own, so it inherits the page's.
    expect(ownVar(tool, "--bg")).toBe("");
    expect(ownVar(tool, "--ink")).toBe("");
    // Diagram Present keeps its light control bar variables and dark backdrop.
    expect(ownVar(diagram, "--bg")).toBe("#f3f6f4");
    expect(ownVar(diagram, "--ink")).toBe("#1c2420");
    expect(bg(diagram)).toBe("#333");
    expect(getComputedStyle(diagram).colorScheme).toBe("light");
    expect(getComputedStyle(tool).colorScheme).not.toBe("light");
  });

  it("uses the soft light palette in light mode", () => {
    document.documentElement.dataset.theme = "light";
    const { tool } = mount();
    expect(bg(tool)).toBe("#e9ede9");
  });

  it("follows a theme change while Present is open", () => {
    document.documentElement.dataset.theme = "light";
    const { tool } = mount();
    expect(bg(tool)).toBe("#e9ede9");
    document.documentElement.dataset.theme = "dark";
    // happy-dom keeps a descendant rule matched after the html attribute changes, so read a
    // fresh view. Chromium switches the open view; see the PR for that check.
    expect(bg(mount().tool)).toBe("#0f141a");
  });

  it("does not paint the tool Present control bar white", () => {
    const toolBar = /\.cable-present \.presentation-bar,[\s\S]*?\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(toolBar).toContain("var(--bg-elevated)");
    const toolButton = /\.cable-present \.presentation-bar \.btn,[\s\S]*?\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(toolButton).toContain("var(--bg-elevated)");
  });
});

/** WCAG relative luminance contrast between two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("soft light palette for tool Present and Config explorer Present", () => {
  const block = /@media screen \{\s*html\[data-theme="light"\] \.tool-present-host,\s*html\[data-theme="light"\] \.cable-present,\s*html\[data-theme="light"\] \.config-present \{([^}]*)\}/.exec(css)?.[1] ?? "";
  const value = (name: string) => new RegExp(`${name}:\\s*(#[0-9a-f]{6});`).exec(block)?.[1] ?? "";

  it("is scoped to tool Present in light mode, on screen only", () => {
    expect(block).not.toBe("");
    expect(value("--bg-elevated")).not.toBe("#ffffff");
  });

  it("keeps ink at 7:1 and secondary text at 4.5:1 on every surface", () => {
    const surfaces = ["--bg", "--bg-elevated", "--bg-muted", "--bg-sidebar"].map(value);
    for (const surface of surfaces) {
      expect(surface).toMatch(/^#[0-9a-f]{6}$/);
      expect(contrast(value("--ink"), surface)).toBeGreaterThanOrEqual(7);
      expect(contrast(value("--ink-soft"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(value("--accent"), surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(value("--field-line"), surface)).toBeGreaterThanOrEqual(3);
    }
  });

  it("covers the /present host and leaves the editor, diagram Present, and dark mode alone", () => {
    document.documentElement.dataset.theme = "light";
    document.body.innerHTML = `<div id="host" class="tool-present-host"></div><div id="editor" style="background: var(--bg-elevated)"></div>`;
    const host = document.getElementById("host") as HTMLElement;
    const editor = document.getElementById("editor") as HTMLElement;
    expect(bg(host)).toBe("#e9ede9");
    expect(bg(editor)).toBe("#ffffff");
    const { diagram } = mount();
    expect(ownVar(diagram, "--bg")).toBe("#f3f6f4");
    document.documentElement.dataset.theme = "dark";
    document.body.innerHTML = `<div id="host" class="tool-present-host"></div>`;
    expect(bg(document.getElementById("host") as HTMLElement)).toBe("#0f141a");
  });
});
