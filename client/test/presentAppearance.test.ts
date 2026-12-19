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

  it("uses the light theme in light mode", () => {
    document.documentElement.dataset.theme = "light";
    const { tool } = mount();
    expect(bg(tool)).toBe("#f3f6f4");
  });

  it("follows a theme change while Present is open", () => {
    document.documentElement.dataset.theme = "light";
    const { tool } = mount();
    expect(bg(tool)).toBe("#f3f6f4");
    document.documentElement.dataset.theme = "dark";
    expect(bg(tool)).toBe("#0f141a");
  });

  it("does not paint the tool Present control bar white", () => {
    const toolBar = /\.cable-present \.presentation-bar,[\s\S]*?\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(toolBar).toContain("var(--bg-elevated)");
    const toolButton = /\.cable-present \.presentation-bar \.btn,[\s\S]*?\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(toolButton).toContain("var(--bg-elevated)");
  });
});
