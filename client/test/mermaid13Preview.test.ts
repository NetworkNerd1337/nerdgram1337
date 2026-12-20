/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it } from "vitest";
import { renderMermaid } from "../src/lib/mermaidRender";
import { applyLinkBadges } from "../src/lib/linkBadge";
import { applySvgTitles, TITLE_MARK } from "../src/lib/svgTitles";
import { clickTargetOnElement } from "../src/lib/diagramClicks";
import type { DiagramTitles } from "../../server/src/diagramTitles.ts";

const source = `flowchart LR
  core[Core] -->|Gi0/1| edge[Edge]
  core --> wan[WAN]
  click edge "Sites/Edge.mmd"
`;

async function drawn(): Promise<SVGSVGElement> {
  const { svg } = await renderMermaid(source, "dark");
  const host = document.createElement("div");
  host.appendChild(document.importNode(new DOMParser().parseFromString(svg, "image/svg+xml").documentElement, true));
  document.body.appendChild(host);
  const root = host.querySelector("svg");
  if (!(root instanceof SVGSVGElement)) throw new Error("no svg");
  return root;
}

describe("Mermaid 13 preview helpers", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("puts the link mark and its hover text on the clicked node", async () => {
    const svg = await drawn();
    applyLinkBadges(svg, source, "Core.mmd", ["Core.mmd", "Sites/Edge.mmd"]);
    const node = svg.querySelector('g.node[data-id="edge"]');
    expect(node?.querySelector(".nerdgram-link-badge")).toBeTruthy();
    expect(node?.querySelector(".nerdgram-link-tip")?.textContent).toBeTruthy();
    expect(svg.querySelectorAll(".nerdgram-link-badge")).toHaveLength(1);
  }, 30_000);

  it("writes hover titles on a node, a link, and the link label", async () => {
    const svg = await drawn();
    const titles: DiagramTitles = {
      nodes: new Map([["core", ["VLAN 10"]]]),
      links: new Map([["core>edge#0", ["10.0.0.0/31"]]]),
    };
    applySvgTitles(svg, titles);
    expect(svg.querySelector(`g.node[data-id="core"] > title[${TITLE_MARK}]`)?.textContent).toBe("VLAN 10");
    expect(svg.querySelector(`g.edgePaths [data-id="L_core_edge_0"] > title[${TITLE_MARK}]`)?.textContent).toBe("10.0.0.0/31");
    expect(svg.querySelector(`g.edgeLabel[data-id="L_core_edge_0"] > title[${TITLE_MARK}]`)?.textContent).toBe("10.0.0.0/31");
    expect(svg.querySelector(`[data-id="L_core_wan_0"] > title[${TITLE_MARK}]`)).toBeNull();
  }, 30_000);

  it("follows a click on a node's text to the file it links", async () => {
    const svg = await drawn();
    expect(clickTargetOnElement(source, svg.querySelector('g.node[data-id="edge"] text'))).toBe("Sites/Edge.mmd");
    expect(clickTargetOnElement(source, svg.querySelector('g.node[data-id="wan"] text'))).toBeNull();
  }, 30_000);
});
