/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { renderMermaid } from "../src/lib/mermaidRender";
import { markLayerPreview } from "../src/lib/layerPreview";
import { previewNode } from "../src/lib/previewMarks";
import type { AstFacts } from "../../server/src/diagramLint.ts";

const source = `flowchart LR
  sw[Switch]
  sw-1[Switch one]
  far[Far]
  sw -->|one| sw-1
  sw -->|two| sw-1
  sw -->|three| sw-1
  sw -->|out| far
`;

function installTextBox(): void {
  const box = function (this: Element) {
    const text = this.textContent ?? "";
    return new DOMRect(0, 0, Math.max(24, text.trim().length * 8), text.trim() ? 20 : 8);
  };
  for (const ctor of [globalThis.SVGElement, globalThis.SVGGraphicsElement, globalThis.Element]) {
    Object.defineProperty(ctor.prototype, "getBBox", { configurable: true, value: box });
    Object.defineProperty(ctor.prototype, "getBoundingClientRect", { configurable: true, value: box });
  }
}

describe("layer marks on a Mermaid SVG", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("dims only the hidden edge path and its label, and does not confuse sw with sw-1", async () => {
    installTextBox();
    const drawn = await renderMermaid(source);
    const host = document.createElement("div");
    const parsed = new DOMParser().parseFromString(drawn.svg, "image/svg+xml");
    host.appendChild(document.importNode(parsed.documentElement, true));
    document.body.appendChild(host);

    const sw = previewNode(host, "sw");
    const sw1 = previewNode(host, "sw-1");
    expect(sw?.id).toMatch(/flowchart-sw-\d+$/);
    expect(sw1?.id).toMatch(/flowchart-sw-1-\d+$/);
    expect(sw).not.toBe(sw1);

    const group = host.querySelector("g.edgePaths");
    expect(group?.querySelectorAll("path").length).toBe(4);
    const facts: AstFacts = {
      kind: "flowchart",
      nodes: [
        { id: "sw", label: "Switch" },
        { id: "sw-1", label: "Switch one" },
        { id: "far", label: "Far" },
      ],
      edges: [
        { from: "sw", to: "sw-1" },
        { from: "sw", to: "sw-1" },
        { from: "sw", to: "sw-1" },
        { from: "sw", to: "far" },
      ],
    };
    markLayerPreview(host, facts, {
      nodes: ["sw", "sw-1"],
      edges: [{ from: "sw", to: "sw-1", n: 1 }],
    });

    const path = (suffix: string) => [...host.querySelectorAll("path")].find((element) => element.id.endsWith(suffix));
    const label = (id: string) => host.querySelector(`g.edgeLabel [data-id="${id}"]`)?.closest("g.edgeLabel");
    expect(path("-L_sw_sw-1_2")?.classList.contains("is-dimmed")).toBe(false);
    expect(path("-L_sw_sw-1_0")?.classList.contains("is-dimmed")).toBe(true);
    expect(path("-L_sw_sw-1_3")?.classList.contains("is-dimmed")).toBe(true);
    expect(path("-L_sw_far_0")?.classList.contains("is-dimmed")).toBe(true);
    expect(group?.classList.contains("is-dimmed")).toBe(false);
    expect(label("L_sw_sw-1_2")?.classList.contains("is-dimmed")).toBe(false);
    expect(label("L_sw_sw-1_0")?.classList.contains("is-dimmed")).toBe(true);
    expect(label("L_sw_sw-1_3")?.classList.contains("is-dimmed")).toBe(true);
    expect(sw?.classList.contains("is-dimmed")).toBe(false);
    expect(sw1?.classList.contains("is-dimmed")).toBe(false);
    expect(previewNode(host, "far")?.classList.contains("is-dimmed")).toBe(true);
  }, 30_000);
});
