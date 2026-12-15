import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("cable search field", () => {
  it("matches the tag filter height, radius, and focus ring", () => {
    const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
    const field = css.match(/\.cable-library-bar \.cable-field input \{[^}]+\}/)?.[0] ?? "";
    const tag = css.match(/\.tag-combobox-input,\s*\.diagram-info \.tag-combobox-input \{[^}]+\}/)?.[0] ?? "";
    expect(field).toContain("border-radius: 8px");
    expect(field).toContain("padding: 0.4rem 0.5rem");
    expect(tag).toContain("border-radius: 8px");
    expect(tag).toContain("padding: 0.4rem 0.5rem");
    expect(css).toContain(".tag-filter .tag-combobox-input:focus-visible,\n.cable-library-bar .cable-field input:focus-visible");
    expect(css).toContain("outline: 2px solid var(--accent)");
  });
});
