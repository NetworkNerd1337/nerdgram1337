import { afterAll, describe, expect, it } from "vitest";
import { applyDiagramPatch, parseDiagram } from "../src/frontMatter.js";
import { boundsAspect, placeHubSpokes, readHubLayout, relayoutHubSvg } from "../src/hubLayout.js";
import { closeRenderer, renderDiagram } from "../src/renderDiagram.js";

const BODY = "flowchart LR\n  A --> B\n";

function hubSource(mode: "compact" | "radial" | null, spokes = 36): string {
  const lines = ["flowchart LR", `  hub["Hub"]`];
  for (let index = 1; index <= spokes; index += 1) {
    lines.push(`  s${index}["Spoke ${index}"]`);
    lines.push(`  hub --> s${index}`);
  }
  const body = lines.join("\n");
  if (!mode) return body;
  return `---\nnerdgram:\n  hubLayout: ${mode}\n---\n${body}\n`;
}

function fakeSvg13(ids: string[]): string {
  const nodes = ids
    .map((id, index) => `<g class="node default" data-id="${id}" data-ast="n:${id}" transform="translate(${index * 400},40)"><rect/></g>`)
    .join("");
  const edges = ids
    .slice(1)
    .map((id) => `<g class="edge flowchart-link" data-id="L_hub_${id}_0"><path d="M0,0L1,1" fill="none"/><path class="marker" d="M1,1L2,2Z"/></g>`)
    .join("");
  const labels = ids
    .slice(1)
    .map((id) => `<g class="edgeLabel" data-id="L_hub_${id}_0"><rect x="90" y="30" width="20" height="20" rx="6"/><text>${id}</text></g>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9000 400" style="max-width:9000px"><g class="edgePaths">${edges}</g><g class="edgeLabels">${labels}</g><g class="nodes">${nodes}</g></svg>`;
}

function fakeSvg(ids: string[]): string {
  const nodes = ids
    .map((id, index) => `<g class="node default" id="diagram-flowchart-${id}-${index}" transform="translate(${index * 400}, 40)">`)
    .join("");
  const edges = ids.slice(1).map((id) => `<path d="M0,0 L1,1" data-id="L_hub_${id}_0" class="flowchart-link"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9000 400" style="max-width: 9000px;">${nodes}${edges}</svg>`;
}

describe("hub layout", () => {
  afterAll(async () => {
    await closeRenderer();
  });

  it("leaves an ordinary diagram unchanged unless the file opts in", () => {
    expect(readHubLayout(BODY)).toBeNull();
    const patched = applyDiagramPatch(BODY, { hubLayout: "compact" });
    expect(patched.ok).toBe(true);
    if (!patched.ok) return;
    expect(patched.source).toContain("hubLayout: compact");
    expect(patched.source.endsWith(BODY)).toBe(true);
    expect(parseDiagram(patched.source).hubLayout).toBe("compact");
    expect(readHubLayout(patched.source)).toBe("compact");
    const cleared = applyDiagramPatch(patched.source, { hubLayout: null });
    expect(cleared.ok).toBe(true);
    if (!cleared.ok) return;
    expect(cleared.source).not.toContain("hubLayout");
    expect(parseDiagram(cleared.source).body.trim()).toBe(BODY.trim());
  });

  it("packs 500 spokes into a roughly square grid or rings", () => {
    for (const mode of ["compact", "radial"] as const) {
      const placed = placeHubSpokes(500, mode);
      expect(placed.spokes).toHaveLength(500);
      const aspect = boundsAspect([placed.hub, ...placed.spokes]);
      expect(aspect).toBeLessThan(1.35);
    }
  });

  it("does not move a diagram that is not a hub, even when the setting is on", () => {
    const source = `---\nnerdgram:\n  hubLayout: radial\n---\nflowchart LR\n  A --> B\n  B --> C\n`;
    const svg = `<svg viewBox="0 0 10 10"><g class="node default" id="diagram-flowchart-A-0" transform="translate(1, 1)"></g></svg>`;
    expect(relayoutHubSvg(svg, source)).toBe(svg);
  });

  it("keeps the rank layout when a subgraph or another node would overlap the grid or rings", () => {
    const ids = ["hub", ...Array.from({ length: 8 }, (_, index) => `s${index + 1}`)];
    const svg = fakeSvg13(ids);
    // The hub or a leaf inside a subgraph box.
    for (const member of ["hub", "s3"]) {
      const source = `${hubSource("radial", 8)}  subgraph Site[Branch site]\n    ${member}\n  end\n`;
      expect(relayoutHubSvg(svg, source)).toBe(svg);
    }
    // A subgraph apart from the hub, an uplink chain, and a lone node.
    const others = [
      `${hubSource("radial", 8)}  subgraph Lab\n    other1 --> other2\n  end\n`,
      `${hubSource("compact", 8)}  wan --> edge --> hub\n`,
      `${hubSource("compact", 8)}  spare["Spare"]\n`,
    ];
    for (const source of others) expect(relayoutHubSvg(svg, source)).toBe(svg);
    // Only the hub and its leaves, with styling lines, still moves.
    const styled = `${hubSource("radial", 8)}  classDef core fill:#333\n  class hub core\n  style s1 stroke:#999\n`;
    expect(relayoutHubSvg(svg, styled)).not.toBe(svg);
  });

  it("moves spoke nodes and the picture bounds when the file asks for a compact hub", () => {
    const ids = ["hub", ...Array.from({ length: 8 }, (_, index) => `s${index + 1}`)];
    const source = hubSource("compact", 8);
    const svg = fakeSvg(ids);
    const next = relayoutHubSvg(svg, source);
    expect(next).not.toBe(svg);
    expect(next).not.toContain('id="diagram-flowchart-s1-1" transform="translate(400, 40)"');
    expect(next).toMatch(/viewBox="-?\d+ -?\d+ \d+ \d+"/);
    const box = next.match(/viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/);
    expect(box).not.toBeNull();
    const width = Number(box?.[3]);
    const height = Number(box?.[4]);
    expect(Math.max(width, height) / Math.min(width, height)).toBeLessThan(1.5);
  });

  it("moves Mermaid 13 nodes, links, and link labels, and drops the stale arrowheads", () => {
    const ids = ["hub", ...Array.from({ length: 8 }, (_, index) => `s${index + 1}`)];
    const svg = fakeSvg13(ids);
    const next = relayoutHubSvg(svg, hubSource("compact", 8));
    const placed = placeHubSpokes(8, "compact");
    const hub = placed.hub;
    const first = placed.spokes[0]!;
    expect(next).toContain(`data-id="hub" data-ast="n:hub" transform="translate(${Math.round(hub.x)}, ${Math.round(hub.y)})"`);
    expect(next).toContain(`data-id="s1" data-ast="n:s1" transform="translate(${Math.round(first.x)}, ${Math.round(first.y)})"`);
    expect(next).toContain(`<g class="edge flowchart-link" data-id="L_hub_s1_0"><path d="M${Math.round(hub.x)},${Math.round(hub.y)} L${Math.round(first.x)},${Math.round(first.y)}"`);
    expect(next).not.toContain('class="marker"');
    const middle = { x: (hub.x + first.x) / 2, y: (hub.y + first.y) / 2 };
    expect(next).toContain(
      `<g class="edgeLabel" data-id="L_hub_s1_0" transform="translate(${Math.round(middle.x - 100)}, ${Math.round(middle.y - 40)})">`,
    );
  });

  it("renders an opted-in hub as a roughly square picture", async () => {
    const rendered = await renderDiagram({ source: hubSource("radial", 24), format: "svg" });
    const svg = rendered.body.toString("utf8");
    const box = svg.match(/<svg\b[^>]*viewBox="(-?\d+) (-?\d+) (\d+) (\d+)"/);
    expect(box).not.toBeNull();
    const width = Number(box?.[3]);
    const height = Number(box?.[4]);
    expect(width).toBeGreaterThan(200);
    expect(Math.max(width, height) / Math.min(width, height)).toBeLessThan(1.6);
    const placed = placeHubSpokes(24, "radial");
    const hubAt = svg.match(/<g class="node[^"]*" data-id="hub"[^>]*transform="translate\(([-\d.]+), ([-\d.]+)\)"/);
    expect(hubAt?.slice(1).map(Number)).toEqual([Math.round(placed.hub.x), Math.round(placed.hub.y)]);
    expect(svg).not.toContain('class="marker"');
    const plain = await renderDiagram({ source: hubSource(null, 24), format: "svg" });
    const plainBox = plain.body.toString("utf8").match(/viewBox="(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
    const plainWidth = Number(plainBox?.[3]);
    const plainHeight = Number(plainBox?.[4]);
    expect(Math.max(plainWidth, plainHeight) / Math.min(plainWidth, plainHeight)).toBeGreaterThan(1.6);
  });
});
