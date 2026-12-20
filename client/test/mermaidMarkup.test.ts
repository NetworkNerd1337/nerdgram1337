/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { mermaidMarkup } from "../../server/src/mermaidMarkup.ts";
import { dimDrawnSvg } from "../../server/src/diagramLens.ts";

const markup = mermaidMarkup();

/** Mermaid 12 shape: ids on elements, `data-id` on edge paths and inner label groups. */
const v12 = `<svg xmlns="http://www.w3.org/2000/svg" id="nerdgram-1">
  <g class="edgePaths">
    <path id="nerdgram-1-L_sw_sw-1_0" class="flowchart-link" data-id="L_sw_sw-1_0" d="M0,0"/>
    <path id="nerdgram-1-L_sw_sw-1_2" class="flowchart-link" data-id="L_sw_sw-1_2" d="M0,0"/>
  </g>
  <g class="edgeLabels">
    <g class="edgeLabel"><g class="label" data-id="L_sw_sw-1_0"><text>one</text></g></g>
    <g class="edgeLabel"><g class="label" data-id="L_sw_sw-1_2"><text>two</text></g></g>
  </g>
  <g class="nodes">
    <g class="node default" id="nerdgram-1-flowchart-sw-0" transform="translate(10, 20)"/>
    <g class="node default" id="nerdgram-1-flowchart-sw-1-1" transform="translate(30, 40)"/>
  </g>
</svg>`;

/** Mermaid 13 shape: `data-id` only, edges are groups that hold their path. */
const v13 = `<svg xmlns="http://www.w3.org/2000/svg" id="nerdgram-1">
  <g class="edgePaths">
    <g class="edge flowchart-link" data-id="L_sw_sw-1_0"><path d="M0,0"/><path class="marker" d="M0,0"/></g>
    <g class="edge flowchart-link" data-id="L_sw_sw-1_2"><path d="M0,0"/></g>
  </g>
  <g class="edgeLabels">
    <g class="edgeLabel" data-id="L_sw_sw-1_0"><rect/><text>one</text></g>
    <g class="edgeLabel" data-id="L_sw_sw-1_2"><rect/><text>two</text></g>
  </g>
  <g class="nodes">
    <g class="node" data-id="sw" data-ast="n:sw" transform="translate(10, 20)"/>
    <g class="node" data-id="sw-1" data-ast="n:sw-1" transform="translate(30, 40)"/>
  </g>
</svg>`;

function parse(svg: string): Document {
  return new DOMParser().parseFromString(svg, "image/svg+xml");
}

describe.each([
  ["Mermaid 12", v12],
  ["Mermaid 13", v13],
])("mermaidMarkup on %s markup", (_name, svg) => {
  it("finds a node without confusing sw with sw-1", () => {
    const doc = parse(svg);
    expect(markup.findNode(doc, "sw")?.getAttribute("transform")).toBe("translate(10, 20)");
    expect(markup.findNode(doc, "sw-1")?.getAttribute("transform")).toBe("translate(30, 40)");
    expect(markup.findNode(doc, "missing")).toBeNull();
  });

  it("reads the node id back, longest known id first", () => {
    const doc = parse(svg);
    const nodes = Array.from(doc.querySelectorAll("g.node"));
    expect(nodes.map((node) => markup.nodeIdOf(node, ["sw", "sw-1"]))).toEqual(["sw", "sw-1"]);
    expect(nodes.map((node) => markup.nodeIdOf(node, []))).toEqual(["sw", "sw-1"]);
  });

  it("finds each parallel link and its label by source order", () => {
    const doc = parse(svg);
    const first = markup.findEdge(doc, "sw", "sw-1", 0);
    const second = markup.findEdge(doc, "sw", "sw-1", 1);
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first).not.toBe(second);
    expect(markup.edgeIdOf(first as Element)).toBe("L_sw_sw-1_0");
    expect(markup.edgeIdOf(second as Element)).toBe("L_sw_sw-1_2");
    expect(markup.findEdgeLabel(doc, "sw", "sw-1", 0)?.textContent).toContain("one");
    expect(markup.findEdgeLabel(doc, "sw", "sw-1", 1)?.textContent).toContain("two");
    expect(markup.findEdge(doc, "sw", "sw-1", 2)).toBeNull();
  });

  it("lists each drawn link once", () => {
    expect(markup.edges(parse(svg)).map((element) => markup.edgeIdOf(element))).toEqual(["L_sw_sw-1_0", "L_sw_sw-1_2"]);
  });

  it("dims nodes, links, and labels for a lens", () => {
    const doc = parse(svg);
    dimDrawnSvg(doc, { nodes: ["sw-1"], edges: [{ from: "sw", to: "sw-1", n: 1 }] }, "0.2", "Core lens");
    expect(markup.findNode(doc, "sw-1")?.getAttribute("opacity")).toBe("0.2");
    expect(markup.findNode(doc, "sw")?.hasAttribute("opacity")).toBe(false);
    expect(markup.findEdge(doc, "sw", "sw-1", 1)?.getAttribute("opacity")).toBe("0.2");
    expect(markup.findEdge(doc, "sw", "sw-1", 0)?.hasAttribute("opacity")).toBe(false);
    expect(markup.findEdgeLabel(doc, "sw", "sw-1", 1)?.getAttribute("opacity")).toBe("0.2");
    expect(doc.querySelector("desc")?.textContent).toBe("Core lens");
  });

  it("runs from source text, as the headless renderer runs it", () => {
    const doc = parse(svg);
    const apply = new Function(
      "doc",
      `var __name = function (target) { return target; };\n${mermaidMarkup.toString()}\n${dimDrawnSvg.toString()}\nreturn dimDrawnSvg(doc, { nodes: ["sw"], edges: [] }, "0.3", "", mermaidMarkup());`,
    ) as (doc: Document) => void;
    apply(doc);
    expect(markup.findNode(doc, "sw")?.getAttribute("opacity")).toBe("0.3");
  });
});
