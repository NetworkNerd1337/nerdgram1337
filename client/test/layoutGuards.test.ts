/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { clearNanTransforms, markmapHostIsReady } from "../src/lib/configMapTheme";

describe("narrow header and hierarchy layout", () => {
  it("lets the shared header wrap inside a 390px window", () => {
    const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    const narrow = css.slice(css.indexOf("@media (max-width: 720px)"));
    expect(narrow).toContain(".page-header");
    expect(narrow).toContain(".reference-top");
    expect(narrow).toContain(".header-actions");
    expect(narrow).toContain("flex-wrap: wrap");
    expect(narrow).toContain("max-width: 100%");
  });

  it("replaces a NaN markmap translation and waits until the picture has a size", () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.setAttribute("transform", "translate(NaN,NaN)");
    svg.appendChild(group);
    document.body.appendChild(svg);
    clearNanTransforms(svg);
    expect(group.getAttribute("transform")).toBe("translate(0,0)");
    expect(markmapHostIsReady(svg)).toBe(false);
  });
});
