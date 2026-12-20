import { describe, expect, it } from "vitest";
import { nodeMermaid } from "../src/mermaidNode.js";

type Rendered = { svg: string; warnings?: { code?: string }[] };

async function draw(id: string, source: string): Promise<Rendered> {
  const mermaid = await nodeMermaid();
  mermaid.initialize({ startOnLoad: false });
  return (await mermaid.render(id, source)) as Rendered;
}

const codes = (result: Rendered) => (result.warnings ?? []).map((warning) => warning.code);

describe("Mermaid plugins in the Node renderer", () => {
  it("typesets $$…$$ math, as Mermaid 12 did", async () => {
    const result = await draw("math", 'flowchart LR\n  a["$$x^2 + y^2 = z^2$$"] --> b["$$\\\\frac{1}{2}$$"]\n');
    expect(codes(result)).not.toContain("MATH_NOT_RENDERED");
    expect(result.svg).not.toContain("$$");
  }, 60_000);

  it("lays out layout: grid with the grid plugin", async () => {
    const result = await draw("grid", "---\nconfig:\n  layout: grid\n---\nflowchart LR\n  a --> b\n  b --> c\n  c --> d\n");
    expect(codes(result)).not.toContain("GRID_NOT_INSTALLED");
    expect(result.svg).toContain("<svg");
  }, 60_000);

  it("lays out layout: tidy-tree with the tidy-tree plugin", async () => {
    const result = await draw("tidy", "---\nconfig:\n  layout: tidy-tree\n---\nmindmap\n  root((Core))\n    Edge\n      ISP A\n    Access\n");
    expect(codes(result)).not.toContain("TIDY_TREE_NOT_INSTALLED");
    expect(result.svg).toContain("ISP A");
  }, 60_000);
});
