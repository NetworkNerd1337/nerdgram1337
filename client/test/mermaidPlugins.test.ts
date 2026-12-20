/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { renderMermaid } from "../src/lib/mermaidRender";

describe("Mermaid plugins in the editor renderer", () => {
  it("typesets $$…$$ math instead of showing the raw TeX", async () => {
    const { svg } = await renderMermaid('flowchart LR\n  a["$$x^2 + y^2 = z^2$$"] --> b\n', "dark");
    expect(svg).not.toContain("$$");
    expect(svg).toContain("<path");
  }, 60_000);

  it("draws the grid and tidy-tree layouts", async () => {
    const grid = await renderMermaid("---\nconfig:\n  layout: grid\n---\nflowchart LR\n  a[Edge] --> b[Core]\n", "dark");
    expect(grid.svg).toContain("Core");
    const tidy = await renderMermaid("---\nconfig:\n  layout: tidy-tree\n---\nmindmap\n  root((Core))\n    Edge\n", "dark");
    expect(tidy.svg).toContain("Edge");
  }, 60_000);
});
