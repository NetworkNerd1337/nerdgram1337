import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument, type FiberTrunk } from "../../server/src/cableMap/model.ts";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import type { LinkedIdUsage } from "../../server/src/linkedIdUsage.ts";
import { cableIdRows, circuitIdRows, pathsForId, retagSummary, usedIdChanges } from "../src/lib/linkedIdChanges";

const USAGE: LinkedIdUsage = {
  path: "Campus.cablemap.json",
  diagrams: [
    { path: "Core.mmd", title: "Core", elements: [], ids: ["B1-01", "TRUNK-A"] },
    { path: "Edge.mmd", title: "Edge", elements: [], ids: ["B1-01"] },
  ],
  ids: { "B1-01": ["Core.mmd", "Edge.mmd"], "TRUNK-A": ["Core.mmd"] },
};

function map(labels: string[], trunk = "TRUNK-A"): CableMapDocument {
  const doc = emptyCableMap("Campus");
  doc.runs = labels.map((label, index) => ({ ...blankRun(`r${index + 1}`), label }));
  doc.trunks = [{ id: "t1", label: trunk, media: "OS2", connector: "LC", strands: 12, sourcePanel: "", destinationPanel: "" } as FiberTrunk];
  return doc;
}

describe("usedIdChanges", () => {
  it("offers a renamed Cable ID or trunk label that diagrams use, matched by row", () => {
    const before = map(["B1-01", "B1-02"]);
    const after = map(["B2-01", "B1-03"], "TRUNK-B");
    expect(usedIdChanges(cableIdRows(before), cableIdRows(after), USAGE)).toEqual([
      { retag: { from: "B1-01", to: "B2-01" }, paths: ["Core.mmd", "Edge.mmd"] },
      { retag: { from: "TRUNK-A", to: "TRUNK-B" }, paths: ["Core.mmd"] },
    ]);
  });

  it("leaves out a blank ID, a case-only change, a deleted row, and unused IDs", () => {
    const before = map(["B1-01", "B1-02"]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["", "B9"])), USAGE)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["b1-01", "B1-02"], "trunk-a")), USAGE)).toEqual([]);
    const deleted = { ...before, runs: before.runs.slice(1) };
    expect(usedIdChanges(cableIdRows(before), cableIdRows(deleted), USAGE)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["B2-01", "B1-02"])), null)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["B2-01", "B1-02"])), { ...USAGE, diagrams: [] })).toEqual([]);
  });

  it("matches circuit IDs with case ignored and names each one once", () => {
    const usage: LinkedIdUsage = { path: "Wan.circuits.json", diagrams: [{ path: "Wan.mmd", title: "Wan", elements: [], ids: ["EXA-100"] }], ids: { "EXA-100": ["Wan.mmd"] } };
    const before = emptyCircuitInventory("Wan");
    before.circuits = [
      { ...blankCircuit("c1"), circuitId: "exa-100" },
      { ...blankCircuit("c2"), circuitId: "EXA-100" },
    ];
    const after = { ...before, circuits: before.circuits.map((row) => ({ ...row, circuitId: "EXA-101" })) };
    expect(usedIdChanges(circuitIdRows(before), circuitIdRows(after), usage)).toEqual([{ retag: { from: "exa-100", to: "EXA-101" }, paths: ["Wan.mmd"] }]);
    expect(pathsForId(usage, " Exa-100 ")).toEqual(["Wan.mmd"]);
    expect(pathsForId(usage, "")).toEqual([]);
  });

  it("sums up a retag", () => {
    expect(retagSummary({ updated: ["A.mmd"], skippedLocked: ["B.mmd"], skippedChanged: ["C.mmd", "D.mmd"] })).toBe(
      "Updated 1 diagram: A.mmd. Skipped because someone is editing: B.mmd. Skipped because they changed while this ran: C.mmd, D.mmd.",
    );
    expect(retagSummary({ updated: [], skippedLocked: [], skippedChanged: [] })).toBe("No diagram needed a change.");
  });
});
