import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { diffDiagrams } from "../src/diagramDiff.js";
import {
  DATA_LIMITS,
  extractGenerated,
  importDiagramData,
  readDataSource,
  renderRefresh,
} from "../src/diagramData.js";
import { applyDiagramPatch } from "../src/frontMatter.js";
import { applyLayer, layerChoices, parseElementTags } from "../src/diagramLayers.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sampleText = fs.readFileSync(path.join(root, "docs/samples/network/campus.network.json"), "utf8");

function generated(view: "l2" | "l3" | "layered", extra: Record<string, unknown> = {}) {
  return importDiagramData({ text: sampleText, format: "network", view, sourceFile: "campus.network.json", ...extra });
}

describe("layered network view", () => {
  it("draws both graphs, writes tags, and turns layers on", () => {
    const result = generated("layered");
    expect(result.errors).toEqual([]);
    expect(result.mermaid).toContain("layers: true");
    expect(readDataSource(result.mermaid)?.view).toBe("layered");
    const body = extractGenerated(result.mermaid) ?? "";
    expect(body).toContain("core-rtr -->|");
    expect(body).toContain("%% nerdgram:tag core-rtr l1 l2 l3 site:hq");
    expect(body).toContain("%% nerdgram:tag access-b l1 l2 l3 site:branch");
    expect(body).toContain("vlan:10,20,30-40,99");
    expect(body).toContain("vrf:default");
    expect(body).toContain("vrf:GUEST");
    expect(body).toContain("%% nerdgram:tag core-rtr>dist-sw#0 l1 l2");
    expect(body).toContain("%% nerdgram:tag core-rtr>dist-sw#1 l1 l3 vrf:default");
    expect(body).toContain("%% nerdgram:tag net_GUEST_10_1_20_0_24 l3");
    expect(body).not.toMatch(/%% nerdgram:tag net_\S+ l1/);
    expect(body).not.toMatch(/%% nerdgram:tag \S+>net_\S+#\d+ l1/);

    const tags = parseElementTags(result.mermaid);
    const choices = layerChoices(tags);
    expect(choices.l1).toBe(true);
    expect(choices.l2).toBe(true);
    expect(choices.l3).toBe(true);
    expect(choices.vlans).toContain(35);
    expect(choices.vrfs).toEqual(expect.arrayContaining(["default", "GUEST"]));
    expect(choices.sites).toEqual(expect.arrayContaining(["hq", "branch"]));
    const nodes = [...tags.nodes.keys()].map((id) => ({ id }));
    const edges = result.model.edges.map((edge) => ({ from: edge.source, to: edge.target }));
    const vlan = applyLayer(tags, nodes, edges, { kind: "vlan", id: 35 });
    expect(vlan.edges.some((edge) => edge.from === "core-rtr" && edge.to === "dist-sw")).toBe(true);
    expect(applyLayer(tags, nodes, edges, { kind: "vlan", id: 50 }).edges).toEqual([]);
    expect(applyLayer(tags, nodes, edges, { kind: "site", name: "branch" }).nodes).toContain("access-b");
    expect(applyLayer(tags, nodes, edges, { kind: "vrf", name: "GUEST" }).edges.length).toBeGreaterThan(0);
  });

  it("shows only the links tagged for the chosen layer on the campus diagram", () => {
    const result = generated("layered");
    const tags = parseElementTags(result.mermaid);
    const nodes = [...tags.nodes.keys()].map((id) => ({ id }));
    const edges = result.model.edges.map((edge) => ({ from: edge.source, to: edge.target }));
    const shown = (id: "l2" | "l3") =>
      new Set(
        applyLayer(tags, nodes, edges, { kind: "layer", id }).edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`),
      );
    const l2 = shown("l2");
    const l3 = shown("l3");
    const all = applyLayer(tags, nodes, edges, { kind: "all" }).edges;
    const l2Only: string[] = [];
    const l3Only: string[] = [];
    for (const edge of all) {
      const key = `${edge.from}>${edge.to}#${edge.n}`;
      const list = tags.links.get(key) ?? [];
      if (list.includes("l2") && !list.includes("l3")) l2Only.push(key);
      if (list.includes("l3") && !list.includes("l2")) l3Only.push(key);
    }
    const deviceL3 = l3Only.filter((key) => {
      const pair = key.slice(0, key.lastIndexOf("#"));
      const [from, to] = pair.split(">");
      return from && to && !from.startsWith("net_") && !to.startsWith("net_");
    });
    expect(l2Only).toHaveLength(6);
    expect(deviceL3).toHaveLength(3);
    for (const key of l2Only) expect(l3.has(key)).toBe(false);
    for (const key of l3Only) expect(l2.has(key)).toBe(false);
    for (const key of l2) expect(tags.links.get(key)).toContain("l2");
    for (const key of l3) expect(tags.links.get(key)).toContain("l3");
    const branch = applyLayer(tags, nodes, edges, { kind: "site", name: "branch" });
    expect(branch.nodes).toContain("access-b");
    expect(applyLayer(tags, nodes, edges, { kind: "vlan", id: 35 }).edges.length).toBeGreaterThan(0);
    expect(applyLayer(tags, nodes, edges, { kind: "vrf", name: "GUEST" }).edges.length).toBeGreaterThan(0);
  });

  it("keeps a hand tag outside the markers and leaves layers as the user set it", () => {
    const created = generated("layered");
    const noted = created.mermaid.replace("%% nerdgram:generated\n", "%% nerdgram:tag hand-node l1\n%% nerdgram:generated\n");
    const off = applyDiagramPatch(noted, { layers: false });
    expect(off.ok).toBe(false);
    const kept = renderRefresh(noted, created.model, created.source);
    expect(kept).toContain("layers: true");
    expect(kept).toContain("%% nerdgram:tag hand-node l1");
    expect(extractGenerated(kept)).toContain("%% nerdgram:tag core-rtr l1 l2 l3 site:hq");
    expect(extractGenerated(kept)).not.toContain("hand-node");
    const cleared = noted.replace(/\n  layers: true\n/, "\n");
    const refreshed = renderRefresh(cleared, created.model, created.source);
    expect(refreshed).not.toContain("layers:");
    expect(refreshed).toContain("%% nerdgram:tag hand-node l1");
  });

  it("does not treat a tag-only edit as a node or link change", () => {
    const created = generated("layered");
    const edited = created.mermaid.replace("site:branch", "site:lab");
    const diff = diffDiagrams(created.mermaid, edited);
    expect(diff.nodes.added).toEqual([]);
    expect(diff.nodes.removed).toEqual([]);
    expect(diff.nodes.changed).toEqual([]);
    expect(diff.edges.added).toEqual([]);
    expect(diff.edges.removed).toEqual([]);
    expect(diff.edges.changed).toEqual([]);
  });

  it("leaves l2 and l3 diagrams without layers or element tags", () => {
    for (const view of ["l2", "l3"] as const) {
      const result = generated(view);
      expect(result.errors).toEqual([]);
      expect(result.mermaid).not.toContain("layers:");
      expect(result.mermaid).not.toContain("nerdgram:tag");
    }
  });

  it("rejects groupBy and vlan for the layered view", () => {
    expect(() => generated("layered", { groupBy: "site" })).toThrow(/tags in the layered view/);
    expect(() => generated("layered", { vlan: 20 })).toThrow(/tags in the layered view/);
    expect(generated("layered", { groupBy: "none" }).errors).toEqual([]);
    expect(generated("layered", { groupBy: "" }).errors).toEqual([]);
  });

  it("counts a segment node toward the layered limit when Layer 2 is still under it", () => {
    const count = DATA_LIMITS.maxNodes;
    const devices = Array.from({ length: count }, (_, index) => ({ name: `d${index}` }));
    const interfaces = devices.map((device, index) => ({
      device: device.name,
      name: "Gi0/1",
      ipv4: [{ address: `10.8.${Math.floor(index / 254)}.${(index % 254) + 1}`, prefix: 16 }],
    }));
    const text = JSON.stringify({ schemaVersion: 1, devices, interfaces, links: [] });
    const layer2 = importDiagramData({ text, format: "network", view: "l2", sourceFile: "wide.network.json" });
    expect(layer2.errors).toEqual([]);
    expect(layer2.model.nodes.length).toBe(count);
    expect(() => importDiagramData({ text, format: "network", view: "layered", sourceFile: "wide.network.json" })).toThrow(
      /layered view can have at most/,
    );
  });
});
