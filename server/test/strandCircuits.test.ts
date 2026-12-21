import { describe, expect, it } from "vitest";
import { addClosure, addFiberCable, addSplice, setStrandField, updateSpliceField } from "../src/cableMap/fiber.js";
import { blankStrand } from "../src/cableMap/fiberModel.js";
import { addRun, updateRun } from "../src/cableMap/grid.js";
import { documentCsvRows, parseScheduleCsv } from "../src/cableMap/parse.js";
import { emptyCableMap, fieldValue, normalizeDocument, withField, type CableMapDocument, type FiberTrunk } from "../src/cableMap/model.js";
import {
  circuitDirectory,
  circuitKey,
  runCircuitUses,
  strandCircuitUses,
  strandRoute,
  unknownRunCircuits,
  unknownStrandCircuits,
} from "../src/strandCircuits.js";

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

/** Two fiber cables spliced at SC-1, strand 3 to strand 3, with a run patched to strand 3 of the first. */
function splicedMap(): CableMapDocument {
  const first = addFiberCable(emptyCableMap("Campus"), { label: "FDR-1", media: "OS2", strands: 12, strandsPerTube: 12, aEnd: "MDF FPP-1", zEnd: "SC-1" });
  const second = addFiberCable(first.doc, { label: "FDR-2", media: "OS2", strands: 12, strandsPerTube: 12, aEnd: "SC-1", zEnd: "IDF FPP-2" });
  const closure = addClosure(second.doc, { label: "SC-1", kind: "closure" });
  const splice = addSplice(closure.doc, closure.id);
  let doc = updateSpliceField(splice.doc, splice.id, "fromStrand", "3");
  doc = updateSpliceField(doc, splice.id, "toStrand", "3");
  doc = updateSpliceField(doc, splice.id, "loss", "0.05");
  doc = setStrandField(doc, first.id, 3, "circuit", "EXA-100");
  doc = addRun(doc);
  doc = addRun(doc);
  doc = addRun(doc);
  const [direct, patched, other] = doc.runs;
  doc = updateRun(doc, direct!.id, "label", "C-1");
  doc = updateRun(doc, direct!.id, "source.room", "MDF");
  doc = updateRun(doc, direct!.id, "source.panel", "FPP-1");
  doc = updateRun(doc, direct!.id, "source.port", "3");
  doc = updateRun(doc, direct!.id, "destination.room", "IDF");
  doc = updateRun(doc, direct!.id, "circuit", " exa-200 ");
  doc = updateRun(doc, patched!.id, "label", "C-2");
  doc = updateRun(doc, patched!.id, "trunkId", first.id);
  doc = updateRun(doc, patched!.id, "strand", "3");
  doc = updateRun(doc, other!.id, "label", "C-3");
  doc = updateRun(doc, other!.id, "circuit", "LOCAL-9");
  return doc;
}

describe("cable run circuits", () => {
  it("leaves a blank run circuit out of the file and keeps a set one", () => {
    const doc = splicedMap();
    const saved = JSON.parse(JSON.stringify(doc)) as CableMapDocument;
    expect(saved.runs[0]).toHaveProperty("circuit", " exa-200 ");
    expect(saved.runs[1]).not.toHaveProperty("circuit");
    const cleared = withField(saved.runs[0]!, "circuit", "  ");
    expect(cleared).not.toHaveProperty("circuit");
    expect(fieldValue(cleared, "circuit")).toBe("");
    const read = normalizeDocument({ ...saved, runs: [{ ...saved.runs[0], circuit: "" }, saved.runs[0]] });
    expect(read?.runs[0]).not.toHaveProperty("circuit");
    expect(read?.runs[1]?.circuit).toBe(" exa-200 ");
  });

  it("reads and writes the Circuit column in CSV", () => {
    const parsed = parseScheduleCsv("Cable ID,Source panel,Source port,Destination panel,Destination port,Circuit ID\nC-9,FPP-1,1,FPP-2,1,EXA-300\n");
    expect(parsed.runs[0]?.circuit).toBe("EXA-300");
    const rows = documentCsvRows(splicedMap());
    const column = rows[0]!.indexOf("Circuit");
    expect(column).toBeGreaterThan(-1);
    expect(rows[1]![column]).toBe(" exa-200 ");
  });

  it("lists run circuits no inventory defines, in schedule order", () => {
    const known = circuitDirectory([{ path: "Carriers.circuits.json", circuitIds: ["EXA-100", "EXA-200"] }]);
    expect(unknownRunCircuits(splicedMap(), known)).toEqual([{ runId: splicedMap().runs[2]!.id, label: "C-3", circuit: "LOCAL-9" }]);
  });

  it("finds runs that carry a circuit directly or through the strand they are patched to", () => {
    const ids = new Map([
      ["exa-100", "EXA-100"],
      ["exa-200", "EXA-200"],
    ]);
    const uses = runCircuitUses([{ path: "Sites/Campus.cablemap.json", document: splicedMap() }], ids);
    expect(uses.map((use) => `${use.label} ${use.circuit}`)).toEqual(["C-1 EXA-200", "C-2 EXA-100"]);
    expect(uses[0]).toMatchObject({ map: "Campus", from: "MDF FPP-1 3", to: "IDF" });
    expect(uses[0]).not.toHaveProperty("via");
    expect(uses[1]?.via).toMatchObject({ trunk: "FDR-1", strand: 3 });
  });

  it("gives each strand that carries a circuit its route across the splice points", () => {
    const doc = splicedMap();
    const trunk = doc.trunks[0]!;
    expect(strandRoute(doc, trunk.id, 3)).toMatchObject({ splices: ["SC-1"], totalLoss: 0.05 });
    const uses = strandCircuitUses([{ path: "Sites/Campus.cablemap.json", document: doc }], new Map([["exa-100", "EXA-100"]]));
    expect(uses).toHaveLength(1);
    expect(uses[0]?.route.splices).toEqual(["SC-1"]);
    expect(uses[0]?.route.from).toContain("MDF FPP-1");
    expect(uses[0]?.route.to).toContain("IDF FPP-2");
  });
});
