/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from "vitest";
import { createMarkmap, isAbortError, liveMapSvg, nodeIdAt, watchUserView, type MapItem, type MapLook } from "../src/lib/markmapEngine";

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
  it("builds nothing for an aborted request, so the live map keeps its wheel zoom and drag pan", async () => {
    const svg = host();
    const { map } = await createMarkmap(svg, config, { look, expandLevel: 9, duration: 0 });
    const zoomListeners = () => ((svg as unknown as { __on?: { type: string }[] }).__on ?? []).map((item) => item.type);
    expect(zoomListeners()).toContain("wheel");
    const abort = new AbortController();
    const late = createMarkmap(svg, config, { look, expandLevel: 9, duration: 0, signal: abort.signal });
    abort.abort();
    const error = await late.catch((caught: unknown) => caught);
    expect(isAbortError(error)).toBe(true);
    // The live map still owns the svg: its class and its d3 zoom listeners are all there.
    expect(svg.classList.contains("markmap")).toBe(true);
    expect([...svg.classList].filter((name) => name.startsWith("markmap-"))).toHaveLength(1);
    expect(svg.querySelectorAll(":scope > g")).toHaveLength(1);
    expect(zoomListeners()).toEqual(expect.arrayContaining(["wheel", "mousedown"]));
    map.destroy();
    svg.remove();
  });

  it("restores closed branches in place of the expand level", async () => {
    const svg = host();
    const { map, engine } = await createMarkmap(svg, config, { look, expandLevel: 9, duration: 0, foldedIds: ["interfaces"] });
    expect([...map.foldedIds]).toEqual(["interfaces"]);
    const exported = engine.toSvg(map);
    expect(exported).toContain("router ospf 1");
    expect(exported).not.toContain("GigabitEthernet0/0");
    map.destroy();
    svg.remove();
  });

  it("knows when the user moved the view or opened a branch, and not when the app zoomed", async () => {
    const svg = host();
    const { map } = await createMarkmap(svg, config, { look, expandLevel: 9, duration: 0 });
    const view = watchUserView(map);
    expect(view.moved()).toBe(false);
    map.zoomBy(2);
    map.fit();
    expect(view.moved()).toBe(false);
    // happy-dom has no SVG point math. Without createSVGPoint, d3 reads the pointer from the box.
    Object.defineProperty(svg, "createSVGPoint", { value: undefined });
    svg.dispatchEvent(new WheelEvent("wheel", { deltaY: -120, clientX: 20, clientY: 20, bubbles: true, cancelable: true }));
    expect(view.moved()).toBe(true);
    view.settle();
    expect(view.moved()).toBe(false);
    map.toggle("routing");
    expect(view.moved()).toBe(true);
    view.settle();
    view.mark();
    expect(view.moved()).toBe(true);
    view.settle();
    view.stop();
    map.toggle("routing");
    expect(view.moved()).toBe(false);
    map.destroy();
    svg.remove();
  });
});
