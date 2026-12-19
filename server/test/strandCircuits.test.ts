import { describe, expect, it } from "vitest";
import { blankStrand } from "../src/cableMap/fiberModel.js";
import { emptyCableMap, type CableMapDocument, type FiberTrunk } from "../src/cableMap/model.js";
import { circuitDirectory, circuitKey, strandCircuitUses, unknownStrandCircuits } from "../src/strandCircuits.js";

function trunk(id: string, label: string): FiberTrunk {
  return { id, label, media: "OS2", connector: "LC", strands: 12, sourcePanel: "MDF", destinationPanel: "IDF" };
}

function fiberMap(name: string): CableMapDocument {
  const map = emptyCableMap(name);
  map.trunks = [trunk("t1", "FDR-1"), trunk("t2", "")];
  map.strands = [
    { ...blankStrand("t1", 3), status: "lit", circuit: " exa-100 " },
    { ...blankStrand("t1", 1), status: "lit", circuit: "EXA-200" },
    { ...blankStrand("t2", 2), status: "reserved", circuit: "NOT-LISTED" },
    { ...blankStrand("t1", 5), status: "dark", circuit: "" },
    { ...blankStrand("gone", 1), circuit: "EXA-100" },
  ];
  return map;
}

describe("strand circuits", () => {
  it("keys circuit IDs trimmed and with case ignored", () => {
    expect(circuitKey("  Exa-100 ")).toBe("exa-100");
  });

  it("builds one directory from every inventory, first path wins", () => {
    const ids = circuitDirectory([
      { path: "West/Carriers.circuits.json", circuitIds: ["exa-100", "EXA-300"] },
      { path: "East/Carriers.circuits.json", circuitIds: ["EXA-100", " ", "EXA-200 "] },
    ]);
    expect(ids.get("exa-100")).toEqual({ id: "EXA-100", path: "East/Carriers.circuits.json" });
    expect(ids.get("exa-200")).toEqual({ id: "EXA-200", path: "East/Carriers.circuits.json" });
    expect(ids.get("exa-300")?.path).toBe("West/Carriers.circuits.json");
    expect(ids.size).toBe(3);
  });

  it("lists strand circuits no inventory defines, skipping blanks and missing cables", () => {
    const known = circuitDirectory([{ path: "Carriers.circuits.json", circuitIds: ["EXA-100", "EXA-200"] }]);
    expect(unknownStrandCircuits(fiberMap("Campus"), known)).toEqual([{ trunkId: "t2", trunk: "t2", strand: 2, circuit: "NOT-LISTED" }]);
    expect(unknownStrandCircuits(fiberMap("Campus"), new Map())).toHaveLength(3);
  });

  it("finds the strands that carry an inventory's circuits, in map, cable, and strand order", () => {
    const ids = new Map([
      ["exa-100", "EXA-100"],
      ["exa-200", "EXA-200"],
    ]);
    const uses = strandCircuitUses(
      [
        { path: "Sites/West.cablemap.json", document: fiberMap("West") },
        { path: "Sites/East.cablemap.json", document: fiberMap("East") },
      ],
      ids,
    );
    expect(uses.map((use) => `${use.path} ${use.trunk} ${use.strand} ${use.circuit}`)).toEqual([
      "Sites/East.cablemap.json FDR-1 1 EXA-200",
      "Sites/East.cablemap.json FDR-1 3 EXA-100",
      "Sites/West.cablemap.json FDR-1 1 EXA-200",
      "Sites/West.cablemap.json FDR-1 3 EXA-100",
    ]);
    expect(uses[0]).toMatchObject({ map: "East", trunkId: "t1", status: "lit" });
  });
});
