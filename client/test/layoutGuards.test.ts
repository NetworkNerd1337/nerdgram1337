/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fitMarkmapWhenReady, markmapHostIsReady } from "../src/lib/configMapTheme";

describe("narrow header and hierarchy layout", () => {
  const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
  const narrow = css.slice(css.indexOf("@media (max-width: 720px)"));

  it("lets a viewport under 320px shrink and keeps a long editor name inside the frame", () => {
    expect(css).not.toMatch(/body\s*\{[^}]*min-width:\s*320px/);
    expect(css).toContain(".editor-frame");
    expect(css).toContain("overflow-x: clip");
    const below = css.slice(css.indexOf("@media (max-width: 319px)"));
    expect(below).toContain(".narrow-app-bar .commands-button .kbd");
    expect(below).toContain("display: none");
  });

  it("keeps a 320px page from growing to the narrow bar's content width", () => {
    const narrowShell = css.slice(css.indexOf("@media (max-width: 960px)"));
    expect(narrowShell).toContain("grid-template-columns: minmax(0, 1fr)");
    expect(narrowShell).toContain(".narrow-app-bar");
    expect(narrowShell).toContain("min-width: 0");
    expect(narrowShell).toContain("max-width: 100%");
  });

  it("lets the shared header and the dashboard toolbar wrap inside a 390px window", () => {
    expect(narrow).toContain(".page-header");
    expect(narrow).toContain(".reference-top");
    expect(narrow).toContain(".header-actions");
    expect(narrow).toContain("flex-wrap: wrap");
    expect(narrow).toContain("max-width: 100%");
    expect(narrow).toContain(".toolbar-end");
    expect(narrow).toContain(".auto-refresh-options");
    expect(narrow).toContain(".reference-top-left");
    expect(narrow).toContain("flex-direction: column");
    expect(css).not.toContain(".cable-editor.is-presenting > .cable-stage");
  });

  it("does not fit a hierarchy picture that has no size", async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    document.body.appendChild(svg);
    let calls = 0;
    await fitMarkmapWhenReady({
      fit: () => {
        calls += 1;
        return Promise.resolve();
      },
    }, svg);
    expect(markmapHostIsReady(svg)).toBe(false);
    expect(calls).toBe(0);
    svg.remove();
  });
});
