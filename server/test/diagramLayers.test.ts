import { afterAll, describe, expect, it } from "vitest";
import { applyDiagramPatch } from "../src/frontMatter.js";
import {
  applyLayer,
  choiceId,
  clearLayerTags,
  layerChoices,
  parseChoiceId,
  layersLockMessage,
  mermaidEdgeIndex,
  parseElementTags,
  vlanIds,
} from "../src/diagramLayers.js";
import { closeRenderer, renderDiagram } from "../src/renderDiagram.js";

const base = "flowchart LR\n  A[A] --> B[B]\n  A --> B\n  B --> C[C]\n";

describe("element tags", () => {
  it("reads node refs, link refs with #n, ranges, and ignores duplicates and bad lines", () => {
    const source = [
      base,
      "%% nerdgram:tag core-rtr l1 l3 site:atl",
      "%% nerdgram:tag core-rtr l3 l3",
      "%% nerdgram:tag core-rtr>dist-sw#0 l1 l2 vlan:10,20,30-40",
      "%% nerdgram:tag core-rtr>dist-sw l3 vrf:GUEST",
      "%% nerdgram:tag",
      "%% nerdgram:tag only-a-ref",
      "%% nerdgram:tag bad> l2",
      "%% nerdgram:tagnot core-rtr l2",
      "%% comment core-rtr l2",
    ].join("\n");
    const tags = parseElementTags(source);
    expect(tags.nodes.get("core-rtr")).toEqual(["l1", "l3", "site:atl"]);
    expect(tags.links.get("core-rtr>dist-sw#0")).toEqual(["l1", "l2", "vlan:10,20,30-40", "l3", "vrf:GUEST"]);
    expect(tags.links.has("core-rtr>dist-sw#1")).toBe(false);
    expect(vlanIds("vlan:10,20,30-40")).toContain(35);
    expect(vlanIds("vlan:50")).toEqual([50]);
    expect(vlanIds("vlan:")).toBeNull();
    expect(vlanIds("vlan:0")).toBeNull();
    expect(vlanIds("vlan:40-30")).toBeNull();
    expect(mermaidEdgeIndex(0)).toBe(0);
    expect(mermaidEdgeIndex(1)).toBe(2);
    expect(mermaidEdgeIndex(2)).toBe(3);
  });

  it("shows an untagged link only when both ends carry the view, and matches a VLAN range", () => {
    const tags = parseElementTags(
      [
        "%% nerdgram:tag A l3",
        "%% nerdgram:tag B l3",
        "%% nerdgram:tag A>B#1 vlan:30-40",
        "%% nerdgram:tag B>C l2",
      ].join("\n"),
    );
    const nodes = [{ id: "A" }, { id: "B" }, { id: "C" }];
    const edges = [
      { from: "A", to: "B" },
      { from: "A", to: "B" },
      { from: "B", to: "C" },
    ];
    const l3 = applyLayer(tags, nodes, edges, { kind: "layer", id: "l3" });
    expect(l3.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`)).toEqual(["A>B#0", "A>B#1"]);
    expect(l3.nodes.sort()).toEqual(["A", "B"]);
    const vlan = applyLayer(tags, nodes, edges, { kind: "vlan", id: 35 });
    expect(vlan.edges).toEqual([{ from: "A", to: "B", n: 1 }]);
    expect(vlan.nodes.sort()).toEqual(["A", "B"]);
    expect(applyLayer(tags, nodes, edges, { kind: "vlan", id: 50 }).edges).toEqual([]);
    const all = applyLayer(tags, nodes, edges, { kind: "all" });
    expect(all.nodes).toEqual(["A", "B", "C"]);
    expect(all.edges).toHaveLength(3);
  });

  it("shows a layer-tagged link only in the layer it names, and keeps a node-only diagram", () => {
    const tags = parseElementTags(
      [
        "%% nerdgram:tag A l1 l2 l3",
        "%% nerdgram:tag B l1 l2 l3",
        "%% nerdgram:tag C l3",
        "%% nerdgram:tag A>B#0 l1 l2 vlan:10",
        "%% nerdgram:tag A>B#1 l3 vrf:default",
      ].join("\n"),
    );
    const nodes = [{ id: "A" }, { id: "B" }, { id: "C" }];
    const edges = [
      { from: "A", to: "B" },
      { from: "A", to: "B" },
      { from: "A", to: "C" },
    ];
    const keys = (id: "l1" | "l2" | "l3") =>
      applyLayer(tags, nodes, edges, { kind: "layer", id }).edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`);
    expect(keys("l2")).toEqual(["A>B#0"]);
    expect(keys("l3")).toEqual(["A>B#1", "A>C#0"]);
    expect(keys("l1")).toEqual(["A>B#0"]);

    const hand = parseElementTags(["%% nerdgram:tag A l3", "%% nerdgram:tag B l3"].join("\n"));
    expect(applyLayer(hand, nodes, [{ from: "A", to: "B" }], { kind: "layer", id: "l3" }).edges).toEqual([
      { from: "A", to: "B", n: 0 },
    ]);
  });

  it("refuses to turn layers off while a view has content, and allows l1 alone", () => {
    const samples = [
      ["L2", "%% nerdgram:tag A l2"],
      ["L3", "%% nerdgram:tag A l3"],
      ["VLAN", "%% nerdgram:tag A vlan:10"],
      ["VRF", "%% nerdgram:tag A vrf:GUEST"],
      ["site", "%% nerdgram:tag A site:atl"],
      ["free tags", "%% nerdgram:tag A campus"],
    ] as const;
    for (const [name, line] of samples) {
      const source = `---\nnerdgram:\n  layers: true\n---\n${base}${line}\n`;
      const blocked = applyDiagramPatch(source, { layers: false });
      expect(blocked.ok).toBe(false);
      if (blocked.ok) continue;
      expect(blocked.error).toContain(name);
      expect(blocked.source).toBe(source);
    }
    const onlyL1 = `---\nnerdgram:\n  layers: true\n---\n${base}%% nerdgram:tag A l1\n`;
    const off = applyDiagramPatch(onlyL1, { layers: false });
    expect(off.ok).toBe(true);
    if (!off.ok) return;
    expect(off.source).not.toContain("layers:");
    expect(off.source).toContain("%% nerdgram:tag A l1");
    expect(layersLockMessage(base)).toBeNull();
    expect(applyDiagramPatch(base, { layers: false }).ok).toBe(true);
  });

  it("clears one view without touching the others, and clear all then off restores the base", () => {
    const on = applyDiagramPatch(base, { layers: true });
    expect(on.ok).toBe(true);
    if (!on.ok) return;
    const tagged =
      on.source +
      "%% nerdgram:tag A l1 l2\n%% nerdgram:tag A>B#0 l3 vlan:10 site:atl\n%% nerdgram:tag C campus\n";
    const style = "  style A fill:#fff\n";
    const withStyle = tagged.replace("flowchart LR\n", `flowchart LR\n${style}`);
    const cleared = clearLayerTags(withStyle, "l2");
    expect(cleared.removed).toBe(1);
    expect(cleared.source).toContain("%% nerdgram:tag A l1\n");
    expect(cleared.source).toContain("%% nerdgram:tag A>B#0 l3 vlan:10 site:atl\n");
    expect(cleared.source).toContain(style);
    expect(cleared.source).toContain("%% nerdgram:tag C campus\n");
    const all = clearLayerTags(withStyle, "all");
    expect(all.source).toContain("%% nerdgram:tag A l1\n");
    expect(all.source).not.toContain("l2");
    expect(all.source).not.toContain("l3");
    expect(all.source).not.toContain("vlan:");
    expect(all.source).not.toContain("campus");
    const bare = clearLayerTags(tagged, "all");
    const restored = applyDiagramPatch(bare.source, { layers: false });
    expect(restored).toEqual({ ok: true, source: base + "%% nerdgram:tag A l1\n" });
    const noL1 = clearLayerTags(on.source + "%% nerdgram:tag A l2 site:atl\n%% nerdgram:tag B vlan:10\n", "all");
    const back = applyDiagramPatch(noL1.source, { layers: false });
    expect(back).toEqual({ ok: true, source: base });
  });
});

describe("rendered parallel edges", () => {
  afterAll(async () => {
    await closeRenderer();
  });

  it("numbers two edges between the same nodes L_A_B_0 and L_A_B_1", async () => {
    const rendered = await renderDiagram({
      source: "flowchart LR\n  A[A] --> B[B]\n  A --> B\n",
      format: "svg",
    });
    const svg = rendered.body.toString("utf8");
    expect(svg).toContain('data-id="L_A_B_0"');
    expect(svg).toContain('data-id="L_A_B_2"');
    expect(svg).not.toContain("L_A_B_1");
  }, 60_000);
});

describe("circuit view", () => {
  const source = "flowchart LR\n  isp --> edge\n  edge --> core\n  core --> idf\n%% nerdgram:tag isp>edge#0 l1 circuit:EXA-100\n%% nerdgram:tag core>idf#0 l1 l2\n";
  const nodes = [{ id: "isp" }, { id: "edge" }, { id: "core" }, { id: "idf" }];
  const edges = [
    { from: "isp", to: "edge" },
    { from: "edge", to: "core" },
    { from: "core", to: "idf" },
  ];

  it("keeps links tagged with a circuit and their end nodes", () => {
    const shown = applyLayer(parseElementTags(source), nodes, edges, { kind: "circuit" });
    expect(shown.edges).toEqual([{ from: "isp", to: "edge", n: 0 }]);
    expect(shown.nodes.sort()).toEqual(["edge", "isp"]);
  });

  it("lists circuits in the catalog and stores the choice as circuits", () => {
    expect(layerChoices(parseElementTags(source)).circuits).toBe(true);
    expect(layerChoices(parseElementTags("flowchart LR\n  A --> B\n%% nerdgram:tag A l2\n")).circuits).toBe(false);
    expect(choiceId({ kind: "circuit" })).toBe("circuits");
    expect(parseChoiceId("circuits")).toEqual({ kind: "circuit" });
  });
});
