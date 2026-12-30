import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument, type FiberTrunk } from "../../server/src/cableMap/model.ts";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import type { IpPlanUsage } from "../../server/src/ipplans/links.ts";
import { emptyIpPlan, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import type { LinkedIdUsage } from "../../server/src/linkedIdUsage.ts";
import { cableIdRows, changedId, circuitIdRows, pathsForId, pickedRetags, retagSummary, usedIdChanges } from "../src/lib/linkedIdChanges";
import { emptyRackElevation } from "../../server/src/racks/model.ts";
import { renamedDevice } from "../src/racks/deviceRenames";
import { changedValue, usedValueChanges } from "../src/ipplans/usedValueChanges";

const USAGE: LinkedIdUsage = {
  path: "Campus.cablemap.json",
  diagrams: [
    { path: "Core.mmd", title: "Core", elements: [], ids: ["B1-01", "TRUNK-A"] },
    { path: "Edge.mmd", title: "Edge", elements: [], ids: ["B1-01"] },
  ],
  ids: { "B1-01": ["Core.mmd", "Edge.mmd"], "TRUNK-A": ["Core.mmd"] },
};

const CORE = { kind: "diagram", path: "Core.mmd", name: "Core", detail: "", why: "" };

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
      { retag: { from: "B1-01", to: "B2-01" }, from: "B1-01", to: "B2-01", documents: [CORE, { ...CORE, path: "Edge.mmd", name: "Edge" }] },
      { retag: { from: "TRUNK-A", to: "TRUNK-B" }, from: "TRUNK-A", to: "TRUNK-B", documents: [CORE] },
    ]);
  });

  it("leaves out a blank ID, a case-only change, a deleted row, and unused IDs", () => {
    const before = map(["B1-01", "B1-02"]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["", "B9"])), USAGE)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["b1-01", "B1-02"], "trunk-a")), USAGE)).toEqual([]);
    const deleted = { ...before, runs: before.runs.slice(1) };
    expect(usedIdChanges(cableIdRows(before), cableIdRows(deleted), USAGE)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["B2-01", "B1-02"])), null)).toEqual([]);
    expect(usedIdChanges(cableIdRows(before), cableIdRows(map(["B2-01", "B1-02"])), { ...USAGE, diagrams: [], ids: {} })).toEqual([]);
  });

  it("matches circuit IDs with case ignored and names each one once", () => {
    const usage: LinkedIdUsage = { path: "Wan.circuits.json", diagrams: [{ path: "Wan.mmd", title: "Wan", elements: [], ids: ["EXA-100"] }], ids: { "EXA-100": ["Wan.mmd"] } };
    const before = emptyCircuitInventory("Wan");
    before.circuits = [
      { ...blankCircuit("c1"), circuitId: "exa-100" },
      { ...blankCircuit("c2"), circuitId: "EXA-100" },
    ];
    const after = { ...before, circuits: before.circuits.map((row) => ({ ...row, circuitId: "EXA-101" })) };
    expect(usedIdChanges(circuitIdRows(before), circuitIdRows(after), usage)).toMatchObject([{ retag: { from: "exa-100", to: "EXA-101" }, documents: [{ path: "Wan.mmd" }] }]);
    expect(pathsForId(usage, " Exa-100 ")).toEqual(["Wan.mmd"]);
    expect(pathsForId(usage, "")).toEqual([]);
  });

  it("offers cable maps that carry a circuit no diagram uses, and says why one is in doubt", () => {
    const use = { kind: "cablemap" as const, path: "Campus.cablemap.json", name: "Campus", id: "EXA-100", runs: 2, strands: 1, suggested: true };
    const usage: LinkedIdUsage = {
      path: "Wan.circuits.json",
      diagrams: [],
      ids: {},
      documents: [use, { ...use, path: "Plant.cablemap.json", name: "Plant", runs: 0, suggested: false, reason: "shared", others: ["Old carriers"] }],
    };
    const before = emptyCircuitInventory("Wan");
    before.circuits = [{ ...blankCircuit("c1"), circuitId: "exa-100" }];
    const after = { ...before, circuits: [{ ...before.circuits[0]!, circuitId: "EXA-101" }] };
    const changes = usedIdChanges(circuitIdRows(before), circuitIdRows(after), usage);
    expect(changes[0]?.documents.map((doc) => [doc.name, doc.detail, doc.why])).toEqual([
      ["Campus", "2 cable runs, 1 fiber strand", ""],
      ["Plant", "1 fiber strand", "Old carriers lists this ID too"],
    ]);
    expect(pickedRetags(changes, [new Set(["Campus.cablemap.json"])])).toEqual([{ from: "exa-100", to: "EXA-101", paths: ["Campus.cablemap.json"] }]);
    expect(pickedRetags(changes, [new Set()])).toEqual([]);
  });

  it("offers linked rack elevations for a changed VLAN, once for each ID", () => {
    const row = { id: "v1", vlanId: "25" } as IpPlanVlan;
    const before = { ...emptyIpPlan("Lab"), vlans: [row, { ...row, id: "v2" }] };
    const after = { ...before, vlans: before.vlans.map((item) => ({ ...item, vlanId: "125" })) };
    const usage: IpPlanUsage = {
      path: "Lab.ipplan.json",
      diagrams: [],
      vlans: {},
      subnets: {},
      documents: [{ kind: "racks", path: "Hall.racks.json", name: "Hall", id: "25", ports: 1, suggested: false, reason: "repeated" }],
    };
    expect(usedValueChanges(before, after, usage)).toEqual([
      {
        retag: { kind: "vlan", from: 25, to: 125 },
        from: "VLAN 25",
        to: "VLAN 125",
        documents: [{ kind: "racks", path: "Hall.racks.json", name: "Hall", detail: "1 port", why: "This plan lists the VLAN more than once" }],
      },
    ]);
  });

  it("sums up a retag", () => {
    expect(retagSummary({ updated: ["A.mmd"], skippedLocked: ["B.mmd"], skippedChanged: ["C.mmd", "D.mmd"] })).toBe(
      "Updated 1 document: A.mmd. Skipped because someone is editing: B.mmd. Skipped because they changed while this ran: C.mmd, D.mmd.",
    );
    expect(retagSummary({ updated: [], skippedLocked: [], skippedChanged: [] })).toBe("No other document needed a change.");
  });
});

describe("what an edit changes, before anyone knows where it is used", () => {
  it("names a changed Cable ID, and ignores case, blanks, and new rows", () => {
    expect(changedId(cableIdRows(map(["B1-01"])), cableIdRows(map(["B2-01"])))).toBe("B1-01");
    expect(changedId(cableIdRows(map(["B1-01"])), cableIdRows(map(["b1-01", "NEW"])))).toBe("");
    expect(changedId(cableIdRows(map(["B1-01"])), cableIdRows(map([""])))).toBe("");
  });

  it("names a changed VLAN or prefix, and a renamed device", () => {
    const plan = (vlanId: string, prefix: string) => ({ ...emptyIpPlan("P"), vlans: [{ id: "v", vlanId }] as IpPlanVlan[], subnets: [{ id: "s", prefix }] as ReturnType<typeof emptyIpPlan>["subnets"] });
    expect(changedValue(plan("10", "192.0.2.0/25"), plan("20", "192.0.2.0/25"))).toBe("VLAN 10");
    expect(changedValue(plan("10", "192.0.2.0/25"), plan("10", "192.0.2.0/24"))).toBe("192.0.2.0/25");
    expect(changedValue(plan("10", "192.0.2.0/25"), plan("", "x"))).toBe("");
    const racks = (name: string) => ({ ...emptyRackElevation("R"), devices: [{ id: "d", name }] as ReturnType<typeof emptyRackElevation>["devices"] });
    expect(renamedDevice(racks("sw1"), racks("sw2"))).toBe("sw1");
    expect(renamedDevice(racks("sw1"), racks("SW1"))).toBe("");
  });
});
