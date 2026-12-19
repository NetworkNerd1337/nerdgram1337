import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { isoDay } from "../../server/src/circuits/grid.ts";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../../server/src/circuits/model.ts";
import { blankRow, emptyRackElevation, type RackDevice, type RackElevationDocument } from "../../server/src/racks/model.ts";
import { parseDiagram } from "../src/lib/frontMatter";
import { labeledSource } from "../src/lib/ipLabels";
import {
  addIdTags,
  cableChoices,
  checkIdTags,
  circuitChoices,
  deviceChoices,
  idsOnlyIn,
  linkDocumentInSource,
  removeIdTags,
  setLabelsInSource,
  unlinkDocumentInSource,
} from "../src/lib/linkedDocs";

const TODAY = isoDay("2026-12-18") ?? 0;

/** Synthetic cable map. IDs and lengths are made up. */
function cables(name = "Lab cables"): CableMapDocument {
  const doc = emptyCableMap(name);
  doc.runs = [
    { ...blankRun("r1"), label: "B1-02-R3-P1-12", media: "OS2", length: "30 m" },
    { ...blankRun("r2"), label: "Patch 7", media: "Cat6A", length: "" },
    { ...blankRun("r3"), label: "", media: "Cat6", length: "2 m" },
  ];
  doc.trunks = [{ id: "t1", label: "TRUNK-A", media: "OM4", connector: "LC", strands: 24, sourcePanel: "", destinationPanel: "", length: "120 m" }];
  return doc;
}

/** Synthetic inventory. Carriers and IDs are made up. */
function circuits(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Lab circuits");
  const row = (id: string, fields: Record<string, string>) => ({ ...blankCircuit(id), ...fields });
  doc.circuits = [
    row("c1", { circuitId: "EXA-100", carrier: "Example Fiber", bandwidth: "1 Gbps", contractEnd: "2028-06-30" }),
    row("c2", { circuitId: "EXA-200", carrier: "Example Fiber", bandwidth: "500 Mbps", contractEnd: "2027-01-15" }),
    row("c3", { circuitId: "EXA-300", carrier: "Sample Net", bandwidth: "100 Mbps", contractEnd: "2026-11-30" }),
  ];
  return doc;
}

const BODY = "flowchart LR\n  hq[HQ] --> br1[Branch]\n  hq --> br2[Branch 2]\n";

describe("cable and circuit links in the editor", () => {
  it("lists runs and trunks with a Cable ID, and circuits with a circuit ID", () => {
    const cable = cableChoices(cables());
    expect(cable.map((choice) => choice.id)).toEqual(["B1-02-R3-P1-12", "Patch 7", "TRUNK-A"]);
    expect(cable[0]?.detail).toContain("OS2 · 30 m");
    expect(cable[2]?.detail).toContain("Fiber trunk");
    expect(circuitChoices(circuits()).map((choice) => choice.key)).toEqual(["exa-100", "exa-200", "exa-300"]);
  });

  it("links a document once, turns layers on, and unlinks it", () => {
    const linked = linkDocumentInSource(BODY, "cable", "/Sites/Lab.cablemap.json");
    expect(parseDiagram(linked).cableMaps).toEqual(["Sites/Lab.cablemap.json"]);
    expect(parseDiagram(linked).layers).toBe(true);
    expect(linkDocumentInSource(linked, "cable", "Sites/Lab.cablemap.json")).toBe(linked);
    const both = linkDocumentInSource(linked, "circuit", "Lab.circuits.json");
    expect(parseDiagram(both).circuitInventories).toEqual(["Lab.circuits.json"]);
    const off = unlinkDocumentInSource(both, "cable", "Sites/Lab.cablemap.json");
    expect(parseDiagram(off).cableMaps).toEqual([]);
    expect(parseDiagram(off).circuitInventories).toEqual(["Lab.circuits.json"]);
    expect(parseDiagram(setLabelsInSource(off, "circuit", true)).circuitLabels).toBe(true);
    expect(parseDiagram(setLabelsInSource(setLabelsInSource(off, "circuit", true), "circuit", false)).circuitLabels).toBe(false);
  });

  it("turns a kind's labels off with its last document, and leaves the other kind alone", () => {
    let source = linkDocumentInSource(BODY, "cable", "A.cablemap.json");
    source = linkDocumentInSource(source, "cable", "B.cablemap.json");
    source = linkDocumentInSource(source, "circuit", "Lab.circuits.json");
    source = setLabelsInSource(setLabelsInSource(source, "cable", true), "circuit", true);
    const one = unlinkDocumentInSource(source, "cable", "A.cablemap.json");
    expect(parseDiagram(one).cableLabels).toBe(true);
    const none = unlinkDocumentInSource(one, "cable", "B.cablemap.json");
    expect(parseDiagram(none).cableMaps).toEqual([]);
    expect(none).not.toContain("cableLabels");
    expect(parseDiagram(none).circuitLabels).toBe(true);
    const neither = unlinkDocumentInSource(none, "circuit", "Lab.circuits.json");
    expect(neither).not.toContain("circuitLabels");
    expect(parseDiagram(neither).layers).toBe(true);
  });

  it("adds encoded tags, skips IDs a link already has, and removes only the given IDs", () => {
    const first = addIdTags(BODY, "cable", ["hq>br1#0"], ["Patch 7"]);
    expect(first.added).toBe(1);
    expect(first.source).toContain("%% nerdgram:tag hq>br1#0 cable:Patch%207");
    const again = addIdTags(first.source, "cable", ["hq>br1#0"], ["patch 7", "B1-02-R3-P1-12"]);
    expect(again.added).toBe(1);
    const withCircuit = addIdTags(again.source, "circuit", ["hq>br1#0", "hq>br2#0"], ["EXA-100"]);
    expect(withCircuit.added).toBe(2);
    const removed = removeIdTags(withCircuit.source, "cable", new Set(["patch 7"]));
    expect(removed.removed).toBe(1);
    expect(removed.elements).toBe(1);
    expect(removed.source).not.toContain("Patch%207");
    expect(removed.source).toContain("cable:B1-02-R3-P1-12");
    expect(removed.source).toContain("circuit:EXA-100");
    const gone = removeIdTags(removed.source, "circuit", new Set(["exa-100"]));
    expect(gone.source).not.toContain("nerdgram:tag hq>br2#0");
  });

  it("keeps IDs another linked document also defines", () => {
    const other = emptyCableMap("Other");
    other.runs = [{ ...blankRun("x"), label: "patch 7" }];
    const only = idsOnlyIn("cable", cables(), [other]);
    expect([...only].sort()).toEqual(["b1-02-r3-p1-12", "trunk-a"]);
  });

  it("reports missing documents, unknown IDs, and ending terms once all have loaded", () => {
    let source = linkDocumentInSource(BODY, "circuit", "Lab.circuits.json");
    source = addIdTags(source, "circuit", ["hq>br1#0"], ["EXA-200", "EXA-300", "EXA-999", "EXA-100"]).source;
    const ready = { path: "Lab.circuits.json", status: "ready" as const, document: circuits() };
    expect(checkIdTags(source, "circuit", [ready, { path: "Gone.circuits.json", status: "loading" }], TODAY).unknown).toEqual([]);
    const check = checkIdTags(source, "circuit", [ready, { path: "Gone.circuits.json", status: "missing" }], TODAY);
    expect(check.missing).toEqual(["Gone.circuits.json"]);
    expect(check.unknown).toEqual(["EXA-999"]);
    expect(check.contracts.map((item) => [item.id, item.state.kind, item.state.date])).toEqual([
      ["EXA-200", "ends", "2027-01-15"],
      ["EXA-300", "ended", "2026-11-30"],
    ]);
  });

  it("draws cable labels from ready maps only", () => {
    let source = setLabelsInSource(linkDocumentInSource(BODY, "cable", "Lab.cablemap.json"), "cable", true);
    source = addIdTags(source, "cable", ["hq>br1#0"], ["B1-02-R3-P1-12"]).source;
    const ready = labeledSource(source, { cableMaps: [{ path: "Lab.cablemap.json", status: "ready", document: cables() }] });
    expect(ready).toContain('hq[HQ] -->|"B1-02-R3-P1-12 · OS2 · 30 m"| br1[Branch]');
    const loading = labeledSource(source, { cableMaps: [{ path: "Lab.cablemap.json", status: "loading" }] });
    expect(loading).toContain('hq[HQ] -->|"B1-02-R3-P1-12"| br1[Branch]');
    expect(loading).not.toContain("⚠");
    const missing = labeledSource(source, { cableMaps: [{ path: "Lab.cablemap.json", status: "missing" }] });
    expect(missing).toContain("B1-02-R3-P1-12 ⚠ not in cable map");
  });
});

/** Synthetic elevation. Names are made up. */
function racks(): RackElevationDocument {
  const doc = emptyRackElevation("Lab racks");
  const device = (id: string, fields: Partial<RackDevice>) => ({ ...(blankRow("devices", id) as RackDevice), ...fields });
  doc.devices = [
    device("d1", { name: "core sw 01", rack: "R01", position: "40", heightU: "2", role: "Switch", manufacturer: "Example", model: "X9000" }),
    device("d2", { name: "Core SW 01", rack: "R02", position: "1" }),
    device("d3", { name: "", rack: "R01", position: "3" }),
  ];
  return doc;
}

describe("rack elevation links in the editor", () => {
  const SOURCE = "flowchart LR\n  core --> edge\n";

  it("lists named devices once, with the rack, units, role, and model", () => {
    expect(deviceChoices(racks())).toEqual([{ key: "core sw 01", id: "core sw 01", detail: "Rack R01 U40–U41 · Switch · Example X9000" }]);
  });

  it("links an elevation with no labels key, tags nodes, and unlinks it", () => {
    const linked = linkDocumentInSource(SOURCE, "rack", "Sites/Lab.racks.json");
    expect(parseDiagram(linked).rackElevations).toEqual(["Sites/Lab.racks.json"]);
    expect(parseDiagram(linked).layers).toBe(true);
    expect(setLabelsInSource(linked, "rack", true)).toBe(linked);
    const tagged = addIdTags(linked, "rack", ["core"], ["core sw 01"]);
    expect(tagged.added).toBe(1);
    expect(tagged.source).toContain("%% nerdgram:tag core device:core%20sw%2001");
    expect(addIdTags(tagged.source, "rack", ["core"], ["CORE SW 01"]).added).toBe(0);
    const unlinked = unlinkDocumentInSource(tagged.source, "rack", "Sites/Lab.racks.json");
    expect(parseDiagram(unlinked).rackElevations).toEqual([]);
    expect(unlinked).toContain("device:core%20sw%2001");
    const ids = idsOnlyIn("rack", racks(), []);
    expect([...ids]).toEqual(["core sw 01"]);
    expect(removeIdTags(unlinked, "rack", ids)).toMatchObject({ removed: 1, elements: 1 });
  });

  it("reports unknown devices once the elevation has loaded", () => {
    const source = `${linkDocumentInSource(SOURCE, "rack", "Lab.racks.json")}  %% nerdgram:tag core device:core%20sw%2001\n  %% nerdgram:tag edge device:edge-9\n`;
    expect(checkIdTags(source, "rack", [{ path: "Lab.racks.json", status: "loading" }])).toEqual({ missing: [], unknown: [], contracts: [] });
    expect(checkIdTags(source, "rack", [{ path: "Lab.racks.json", status: "ready", document: racks() }])).toEqual({
      missing: [],
      unknown: ["edge-9"],
      contracts: [],
    });
  });
});
