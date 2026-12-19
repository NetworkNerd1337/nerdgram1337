import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cableLabelLine, cableIndex, planCableLabels } from "../src/cableMap/diagramLabels.js";
import { blankRun, emptyCableMap, type CableMapDocument } from "../src/cableMap/model.js";
import { writeCableMap } from "../src/cableMap/store.js";
import { circuitLabelLines, contractState, planCircuitLabels } from "../src/circuits/diagramLabels.js";
import { isoDay } from "../src/circuits/grid.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { writeCircuitInventory } from "../src/circuits/store.js";
import {
  cableTag,
  cableTagId,
  circuitTag,
  circuitTagId,
  clearLayerTags,
  decodeTagValue,
  encodeTagValue,
  layerChoices,
  layersLockMessage,
  parseElementTags,
} from "../src/diagramLayers.js";
import { sourceWithDiagramLabels } from "../src/diagramLabelSource.js";
import { withDiagramLabels } from "../src/diagramLabels.js";
import { applyDiagramPatch, parseDiagram } from "../src/frontMatter.js";
import { linkedDocuments, withLinkedDocumentRewrites } from "../src/linkedDocuments.js";
import { makeTempDataDir } from "./helpers.js";

const TODAY = isoDay("2026-12-18") ?? 0;

/** A small synthetic cable map. IDs and lengths are made up. */
function cables(): CableMapDocument {
  const doc = emptyCableMap("Lab cables");
  doc.runs = [
    { ...blankRun("r1"), label: "B1-02-R3-P1-12", media: "OS2", length: "30 m" },
    { ...blankRun("r2"), label: "Patch 7", media: "Cat6A", length: "" },
  ];
  doc.trunks = [{ id: "t1", label: "TRUNK-A", media: "OM4", connector: "LC", strands: 24, sourcePanel: "", destinationPanel: "", length: "120 m" }];
  return doc;
}

/** A small synthetic inventory. Carriers and IDs are made up. */
function circuits(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Lab circuits");
  const row = (id: string, fields: Record<string, string>) => ({ ...blankCircuit(id), ...fields });
  doc.circuits = [
    row("c1", { circuitId: "EXA-100", carrier: "Example Fiber", bandwidth: "1 Gbps", contractEnd: "2028-06-30" }),
    row("c2", { circuitId: "EXA-200", carrier: "Example Fiber", bandwidth: "500 Mbps", contractEnd: "2027-01-15" }),
    row("c3", { circuitId: "EXA-300", carrier: "Sample Net", bandwidth: "100 Mbps", contractEnd: "2026-11-30" }),
    row("c4", { circuitId: "EXA-400", carrier: "Sample Net", bandwidth: "", contractEnd: "2026-11-30", status: "disconnected" }),
  ];
  return doc;
}

const ON = "---\nnerdgram:\n  cableLabels: true\n  circuitLabels: true\n---\n";

describe("cable and circuit tags", () => {
  it("encode white space and percent signs, and read back the ID", () => {
    expect(encodeTagValue("Patch 7")).toBe("Patch%207");
    expect(encodeTagValue("50%")).toBe("50%25");
    expect(decodeTagValue("Patch%207")).toBe("Patch 7");
    expect(cableTag("Patch 7")).toBe("cable:Patch%207");
    expect(cableTagId("cable:Patch%207")).toBe("Patch 7");
    expect(circuitTag("EXA-100")).toBe("circuit:EXA-100");
    expect(circuitTagId("circuit:EXA-100")).toBe("EXA-100");
    expect(cableTagId("cable:")).toBeNull();
    expect(circuitTagId("vlan:10")).toBeNull();
  });

  it("are not free tags, do not lock layers, and survive removing the tags that keep layers on", () => {
    const source = "flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 cable:X1 circuit:C1\n  %% nerdgram:tag A l2\n";
    const catalog = layerChoices(parseElementTags(source));
    expect(catalog.free).toBe(false);
    expect(layersLockMessage(source)).toContain("L2");
    expect(layersLockMessage("flowchart LR\n  %% nerdgram:tag A>B#0 cable:X1\n")).toBeNull();
    const cleared = clearLayerTags(source, "all");
    expect(cleared.source).toContain("%% nerdgram:tag A>B#0 cable:X1 circuit:C1");
    expect(cleared.source).not.toContain(" l2");
    expect(clearLayerTags(source, "free").removed).toBe(0);
  });

  it("can be removed on their own, with the IP plan values, or with every tag", () => {
    const source =
      "flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 cable:X1 circuit:C1 vlan:10\n  %% nerdgram:tag A l1 subnet:10.0.0.0/24\n  %% nerdgram:tag B site:atl\n";
    const cable = clearLayerTags(source, "cable");
    expect(cable.removed).toBe(1);
    expect(cable.source).toContain("%% nerdgram:tag A>B#0 circuit:C1 vlan:10\n");
    const circuit = clearLayerTags(source, "circuit");
    expect(circuit.removed).toBe(1);
    expect(circuit.source).toContain("%% nerdgram:tag A>B#0 cable:X1 vlan:10\n");
    const ip = clearLayerTags(source, "ip");
    expect(ip.removed).toBe(2);
    expect(ip.source).toContain("%% nerdgram:tag A>B#0 cable:X1 circuit:C1\n");
    expect(ip.source).toContain("%% nerdgram:tag A l1\n");
    expect(ip.source).toContain("%% nerdgram:tag B site:atl\n");
    const every = clearLayerTags(source, "every");
    expect(every.removed).toBe(6);
    expect(every.source).toBe("flowchart LR\n  A --> B\n");
  });
});

describe("front matter", () => {
  it("reads and writes the linked lists and the label switches", () => {
    const patched = applyDiagramPatch("flowchart LR\n  A --> B\n", {
      cableMaps: ["/Lab/cables.cablemap.json", "Lab/cables.cablemap.json"],
      cableLabels: true,
      circuitInventories: ["WAN\\lab.circuits.json"],
      circuitLabels: true,
    });
    const parsed = parseDiagram(patched.source);
    expect(parsed.cableMaps).toEqual(["Lab/cables.cablemap.json"]);
    expect(parsed.circuitInventories).toEqual(["WAN/lab.circuits.json"]);
    expect(parsed.cableLabels).toBe(true);
    expect(parsed.circuitLabels).toBe(true);
    const off = applyDiagramPatch(patched.source, { cableMaps: [], cableLabels: false, circuitInventories: null, circuitLabels: null });
    expect(off.source).not.toMatch(/cableMaps|cableLabels|circuitInventories|circuitLabels/);
  });
});

describe("cable labels", () => {
  it("shows ID, media, and length for runs and trunks, ignoring case, and leaves blanks out", () => {
    const index = cableIndex([cables()]);
    expect(cableLabelLine(index.get("b1-02-r3-p1-12")!)).toBe("B1-02-R3-P1-12 · OS2 · 30 m");
    expect(cableLabelLine(index.get("patch 7")!)).toBe("Patch 7 · Cat6A");
    expect(cableLabelLine(index.get("trunk-a")!)).toBe("TRUNK-A · OM4 · 120 m");
  });

  it("labels each tagged link and warns about an ID no linked map has", () => {
    const source = `${ON}flowchart LR\n  A --> B\n  B --> C\n  %% nerdgram:tag A>B#0 cable:b1-02-r3-p1-12 cable:Patch%207\n  %% nerdgram:tag B>C#0 cable:GONE-1\n  %% nerdgram:tag A cable:TRUNK-A\n`;
    const plan = planCableLabels(source, [cables()]);
    expect(plan.links.get("A>B#0")).toEqual(["B1-02-R3-P1-12 · OS2 · 30 m", "Patch 7 · Cat6A"]);
    expect(plan.links.get("B>C#0")).toEqual(["GONE-1 ⚠ not in cable map"]);
    expect(plan.nodes.size).toBe(0);
  });
});

describe("circuit labels", () => {
  it("shows carrier, bandwidth, and ID, with a contract warning inside the window or after it ends", () => {
    const index = circuits().circuits;
    expect(circuitLabelLines(index[0]!, TODAY)).toEqual(["Example Fiber · 1 Gbps · EXA-100"]);
    expect(circuitLabelLines(index[1]!, TODAY)).toEqual(["Example Fiber · 500 Mbps · EXA-200", "⚠ ends 2027-01-15"]);
    expect(circuitLabelLines(index[2]!, TODAY)).toEqual(["Sample Net · 100 Mbps · EXA-300", "⚠ ended 2026-11-30"]);
    expect(circuitLabelLines(index[3]!, TODAY)).toEqual(["Sample Net · EXA-400"]);
    expect(contractState(index[1]!, TODAY)).toEqual({ kind: "ends", date: "2027-01-15", days: 28 });
  });

  it("labels each tagged link and warns about an ID no linked inventory has", () => {
    const source = `${ON}flowchart LR\n  hq --> br1\n  hq --> br2\n  %% nerdgram:tag hq>br1#0 circuit:exa-200\n  %% nerdgram:tag hq>br2#0 circuit:NOPE-9\n`;
    const plan = planCircuitLabels(source, [circuits()], TODAY);
    expect(plan.links.get("hq>br1#0")).toEqual(["Example Fiber · 500 Mbps · EXA-200", "⚠ ends 2027-01-15"]);
    expect(plan.links.get("hq>br2#0")).toEqual(["NOPE-9 ⚠ not in inventory"]);
  });
});

describe("combined labels", () => {
  it("writes IP, cable, and circuit lines on one link in that order", () => {
    const source = "---\nnerdgram:\n  ipLabels: true\n  cableLabels: true\n  circuitLabels: true\n---\nflowchart LR\n  hq[HQ] --> br1[Branch]\n  %% nerdgram:tag hq>br1#0 vlan:10 cable:B1-02-R3-P1-12 circuit:EXA-100\n";
    const out = withDiagramLabels(source, { cableMaps: [cables()], circuitInventories: [circuits()], today: TODAY });
    expect(out).toContain('hq[HQ] -->|"VLAN 10<br/>B1-02-R3-P1-12 · OS2 · 30 m<br/>Example Fiber · 1 Gbps · EXA-100"| br1[Branch]');
  });

  it("draws only the kinds that are on, and leaves other diagrams alone", () => {
    const tagged = "flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 cable:B1-02-R3-P1-12 circuit:EXA-100\n";
    expect(withDiagramLabels(tagged, { cableMaps: [cables()] })).toBe(tagged);
    const cableOnly = `---\nnerdgram:\n  cableLabels: true\n---\n${tagged}`;
    const out = withDiagramLabels(cableOnly, { cableMaps: [cables()], circuitInventories: [circuits()] });
    expect(out).toContain('A -->|"B1-02-R3-P1-12 · OS2 · 30 m"| B');
    expect(out).not.toContain("Example Fiber");
    const sequence = `${ON}sequenceDiagram\n  A->>B: hi\n`;
    expect(withDiagramLabels(sequence, { cableMaps: [cables()] })).toBe(sequence);
  });
});

describe("lens label filter", () => {
  const ALL = "---\nnerdgram:\n  ipLabels: true\n  cableLabels: true\n  circuitLabels: true\n---\n";
  const tagged = `${ALL}flowchart LR\n  hq[HQ] --> br1[Branch]\n  %% nerdgram:tag hq>br1#0 vlan:10 subnet:10.9.0.0/30 cable:B1-02-R3-P1-12 circuit:EXA-100\n`;
  const docs = { cableMaps: [cables()], circuitInventories: [circuits()], today: TODAY };

  it("draws only the kinds the lens keeps", () => {
    expect(withDiagramLabels(tagged, { ...docs, show: { ip: false, cable: true, circuit: false } })).toContain('hq[HQ] -->|"B1-02-R3-P1-12 · OS2 · 30 m"| br1[Branch]');
    expect(withDiagramLabels(tagged, { ...docs, show: { ip: false, cable: false, circuit: true } })).toContain('hq[HQ] -->|"Example Fiber · 1 Gbps · EXA-100"| br1[Branch]');
    expect(withDiagramLabels(tagged, { ...docs, show: { ip: "vlans", cable: false, circuit: false } })).toContain('hq[HQ] -->|"VLAN 10"| br1[Branch]');
    expect(withDiagramLabels(tagged, { ...docs, show: { ip: true, cable: false, circuit: false } })).toContain('hq[HQ] -->|"VLAN 10 · 10.9.0.0/30"| br1[Branch]');
  });

  it("never turns on a kind the file turns off", () => {
    const cableOnly = tagged.replace("  ipLabels: true\n", "").replace("  circuitLabels: true\n", "");
    expect(withDiagramLabels(cableOnly, { ...docs, show: { ip: true, cable: false, circuit: true } })).not.toContain("-->|");
  });
});

describe("linked document renames", () => {
  it("rewrites cable map and circuit inventory paths with one rewrite per diagram", () => {
    const content = "---\nnerdgram:\n  cableMaps:\n    - Lab/cables.cablemap.json\n  circuitInventories:\n    - Lab/wan.circuits.json\n---\nflowchart LR\n  A --> B\n";
    const sources = [{ path: "One.mmd", content }];
    const moved = withLinkedDocumentRewrites(sources, [], "Lab", "Sites/Lab", true);
    expect(moved).toHaveLength(1);
    expect(linkedDocuments(moved[0]!.content, "cableMaps")).toEqual(["Sites/Lab/cables.cablemap.json"]);
    expect(linkedDocuments(moved[0]!.content, "circuitInventories")).toEqual(["Sites/Lab/wan.circuits.json"]);
    const renamed = withLinkedDocumentRewrites(sources, [], "Lab/wan.circuits.json", "Lab/core.circuits.json", false);
    expect(linkedDocuments(renamed[0]!.content, "circuitInventories")).toEqual(["Lab/core.circuits.json"]);
    expect(linkedDocuments(renamed[0]!.content, "cableMaps")).toEqual(["Lab/cables.cablemap.json"]);
    expect(withLinkedDocumentRewrites(sources, [], "Other", "Else", true)).toEqual([]);
  });
});

describe("server renders", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("reads the linked cable maps and inventories", async () => {
    await writeCableMap("Lab/cables.cablemap.json", cables());
    await writeCircuitInventory("Lab/wan.circuits.json", circuits());
    const head = "---\nnerdgram:\n  cableLabels: true\n  circuitLabels: true\n  cableMaps:\n    - Lab/cables.cablemap.json\n  circuitInventories:\n    - Lab/wan.circuits.json\n    - Lab/gone.circuits.json\n---\n";
    const source = `${head}flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 cable:TRUNK-A circuit:EXA-100\n`;
    expect(await sourceWithDiagramLabels(source)).toContain('A -->|"TRUNK-A · OM4 · 120 m<br/>Example Fiber · 1 Gbps · EXA-100"| B');
  });
});

describe("labels while linked documents load", () => {
  it("show the tagged ID alone, with no not-found mark", () => {
    const source = `${ON}flowchart LR\n  hq[HQ] --> br1[Branch]\n  %% nerdgram:tag hq>br1#0 cable:B1-02-R3-P1-12 circuit:EXA-100\n`;
    const drawn = withDiagramLabels(source, { cableMaps: null, circuitInventories: null, today: TODAY });
    expect(drawn).toContain('hq[HQ] -->|"B1-02-R3-P1-12<br/>EXA-100"| br1[Branch]');
    expect(drawn).not.toContain("⚠");
  });
});
