/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { createMarkmap, liveMapSvg, nodeIdAt, type MapItem, type MapLook } from "../src/lib/markmapEngine";

const look: MapLook = {
  palette: ["#2f6f8f", "#1e5c86", "#2a6a4a", "#8a5a12", "#1c2420"],
  ink: "#1c2420",
  line: "#8aa090",
  bg: "#f3f6f4",
  toggleBg: "#ffffff",
  font: "system-ui, sans-serif",
};

const config: MapItem = {
  id: "root",
  label: "lab-core-01",
  children: [
    {
      id: "interfaces",
      label: "Interfaces",
      children: [{ id: "gi0", label: "interface GigabitEthernet0/0 <uplink> & more", strong: true, children: [] }],
    },
    { id: "routing", label: "Routing", children: [{ id: "ospf", label: "router ospf 1", children: [] }] },
  ],
};

const cables: MapItem = {
  id: "h",
  label: "Cable plant",
  children: [{ id: "h/0", label: "IDF1", children: [{ id: "h/0/0", label: "PP1", children: [{ id: "h/0/0/0", label: "1 — C-1", children: [] }] }] }],
};

function host(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "800");
  svg.setAttribute("height", "600");
  document.body.appendChild(svg);
  return svg;
}

describe("Markmap 1.x renders the app's trees with no network", () => {
  it("draws config and cable hierarchy trees as plain text", async () => {
    for (const item of [config, cables]) {
      const svg = host();
      const { map } = await createMarkmap(svg, item, { look, expandLevel: 9, duration: 0 });
      await map.renderData?.();
      expect(svg.textContent).toContain(item.label);
      expect(svg.querySelector("foreignObject")).toBeNull();
      map.destroy();
      svg.remove();
    }
  });

  it("exports a standalone SVG with every colour written in", async () => {
    const svg = host();
    const { map, engine } = await createMarkmap(svg, config, { look, expandLevel: 9, duration: 0 });
    const exported = engine.toSvg(map);
    expect(exported).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(exported).not.toContain("var(");
    expect(exported).not.toContain("<style>");
    // Labels stay text: markup in a config line is escaped, never parsed.
    expect(exported).toContain("&lt;uplink&gt;");
    expect(exported).toContain("&amp; more");
    expect(exported).not.toContain("<uplink>");
    // A search hit is bold; colours come from the look.
    expect(exported).toContain("font-weight:700");
    expect(exported).toContain(look.ink);
    expect(exported).toContain(look.line);
    expect(exported).toContain(look.palette[1]);
    expect(exported).toContain(look.palette[2]);
    // The only URL is the SVG namespace.
    expect(exported.replaceAll("http://www.w3.org/2000/svg", "")).not.toMatch(/https?:/);
    expect(liveMapSvg(svg)).toBe(exported);
    expect(liveMapSvg(document.createElementNS("http://www.w3.org/2000/svg", "svg"))).toBeNull();
    expect(liveMapSvg(null)).toBeNull();
    map.destroy();
    svg.remove();
  });

  it("folds below the expand level", async () => {
    const svg = host();
    const { map, engine } = await createMarkmap(svg, config, { look, expandLevel: 2, duration: 0 });
    const exported = engine.toSvg(map);
    expect(exported).toContain("Interfaces");
    expect(exported).not.toContain("router ospf 1");
    map.destroy();
    svg.remove();
  });

  it("finds the node under a point and ignores empty space", async () => {
    const svg = host();
    const { map } = await createMarkmap(svg, config, { look, expandLevel: 9, duration: 0 });
    const result = map.result;
    expect(result).toBeTruthy();
    expect(nodeIdAt(map, -100000, -100000)).toBeNull();
    map.destroy();
    svg.remove();
  });
});
