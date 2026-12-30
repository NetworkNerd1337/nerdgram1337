import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, type CableMapDocument, type FiberTrunk } from "../src/cableMap/model.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { rewritePortVlans, rewriteVlanList } from "../src/idDocuments.js";
import { blankRow as blankPlanRow, emptyIpPlan, type IpPlanDocument, type IpPlanVlan } from "../src/ipplans/model.js";
import { blankRow, emptyRackElevation, type RackElevationDocument, type RackPort } from "../src/racks/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function inventory(name: string, ...ids: string[]): CircuitInventoryDocument {
  const doc = emptyCircuitInventory(name);
  doc.circuits = ids.map((circuitId, index) => ({ ...blankCircuit(`c${index}`), circuitId }));
  return doc;
}

function cableMap(name: string, circuit: string): CableMapDocument {
  const map = emptyCableMap(name);
  map.runs = [
    { ...blankRun("r1"), label: "B1-01", circuit },
    { ...blankRun("r2"), label: "B1-02", circuit: "OTHER-1" },
    { ...blankRun("r3"), label: "B1-03", trunkId: "t1", strand: "4" },
  ];
  map.trunks = [{ id: "t1", label: "TRUNK-A", media: "OS2", connector: "LC", strands: 12, sourcePanel: "P1", destinationPanel: "P2" } as FiberTrunk];
  map.strands = [{ trunkId: "t1", strand: 4, status: "lit", circuit: circuit.toLowerCase(), service: "", aEnd: "", zEnd: "", wavelength: "", loss: "", notes: "" }];
  return map;
}

function elevation(name: string): RackElevationDocument {
  const doc = emptyRackElevation(name);
  const port = (id: string, vlan: string, taggedVlans: string) => ({ ...(blankRow("ports", id) as RackPort), rack: "R1", device: "sw1", name: id, vlan, taggedVlans });
  doc.ports = [port("p1", "25", ""), port("p2", "1", "20-30"), port("p3", "", "all"), port("p4", "40", "none")];
  return doc;
}

function plan(name: string, racks: string[], ...vlans: [string, string][]): IpPlanDocument {
  const doc = emptyIpPlan(name);
  doc.vlans = vlans.map(([vlanId, vrf], index) => ({ ...(blankPlanRow("vlans", `v${index}`) as IpPlanVlan), vlanId, vrf }));
  doc.rackElevations = racks;
  return doc;
}

describe("rewriteVlanList", () => {
  const move = (text: string, ...moves: [number, number][]) => rewriteVlanList(text, new Map(moves));

  it("splits a range only around the changed ID", () => {
    expect(move("20-30", [25, 125])).toBe("20-24,26-30,125");
    expect(move("20-30", [20, 120])).toBe("21-30,120");
    expect(move("20-30", [30, 5])).toBe("5,20-29");
    expect(move("20-21", [21, 22])).toBe("20,22");
    expect(move("10, 20-30, 40", [10, 110])).toBe("20-30, 40, 110");
  });

  it("does not add an ID the list already holds", () => {
    expect(move("25,125", [25, 125])).toBe("125");
    expect(move("20-30,100-200", [25, 125])).toBe("20-24,26-30,100-200");
    expect(move("25,25", [25, 125])).toBe("125");
  });

  it("reads every change against the old IDs, so two can swap", () => {
    expect(move("10,20,30", [10, 20], [20, 10])).toBe("10,20,30");
  });

  it("leaves all, none, blank, other IDs, and text that is not a list alone", () => {
    for (const text of ["all", "None", "", "10,20-24", "25,core"]) expect(move(text, [25, 125])).toBeNull();
  });
});

describe("rewritePortVlans", () => {
  it("changes a port's VLAN and tagged VLANs, and nothing else", () => {
    const doc = elevation("Hall");
    const next = rewritePortVlans(doc, new Map([[25, 125]]))!;
    expect(next.ports.map((port) => [port.vlan, port.taggedVlans])).toEqual([["125", ""], ["1", "20-24,26-30,125"], ["", "all"], ["40", "none"]]);
    expect(next.ports[2]).toBe(doc.ports[2]);
    expect(rewritePortVlans(doc, new Map([[99, 100]]))).toBeNull();
  });
});

describe("carrying an ID into other tool documents", () => {
  let data: { dir: string; cleanup: () => Promise<void> };
  let api: ReturnType<typeof createApp>;

  beforeEach(async () => {
    data = await makeTempDataDir();
    api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
  });
  afterEach(() => data.cleanup());

  const put = async (tool: string, path: string, document: unknown) =>
    expect((await request(api).put(`/api/${tool}/file`).set(json).send({ path, document })).status).toBe(200);
  const read = async (tool: string, path: string) => (await request(api).get(`/api/${tool}/file`).query({ path }).set("Host", HOST)).body.document;
  const usage = async (tool: string, path: string) => (await request(api).get(`/api/${tool}/usage`).query({ path }).set("Host", HOST)).body.documents;
  const retag = (tool: string, path: string, changes: unknown[]) => request(api).post(`/api/${tool}/retag`).set(json).send({ path, changes });

  it("changes a circuit ID on the runs and strands of a chosen cable map only", async () => {
    await put("circuits", "Wan.circuits.json", inventory("WAN", "EXA-100", "EXA-200"));
    await put("cablemaps", "Campus.cablemap.json", cableMap("Campus", "EXA-100"));
    await put("cablemaps", "Plant.cablemap.json", cableMap("Plant", "EXA-100"));
    expect(await usage("circuits", "Wan.circuits.json")).toEqual([
      { kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", id: "EXA-100", runs: 1, strands: 1, suggested: true },
      { kind: "cablemap", path: "Plant.cablemap.json", name: "Plant", id: "EXA-100", runs: 1, strands: 1, suggested: true },
    ]);

    // Without paths, a call changes diagrams only, as it always has.
    const plain = await retag("circuits", "Wan.circuits.json", [{ from: "EXA-100", to: "EXA-101" }]);
    expect(plain.body).toEqual({ updated: [], skippedLocked: [], skippedChanged: [] });

    const chosen = await retag("circuits", "Wan.circuits.json", [{ from: "exa-100", to: "EXA-101", paths: ["Campus.cablemap.json"] }]);
    expect(chosen.body).toEqual({ updated: ["Campus.cablemap.json"], skippedLocked: [], skippedChanged: [], skippedInvalid: [] });
    const campus = await read("cablemaps", "Campus.cablemap.json");
    expect(campus.runs.map((run: { circuit?: string }) => run.circuit ?? "")).toEqual(["EXA-101", "OTHER-1", ""]);
    expect(campus.strands[0].circuit).toBe("EXA-101");
    expect((await read("cablemaps", "Plant.cablemap.json")).runs[0].circuit).toBe("EXA-100");
    const history = await request(api).get("/api/history").query({ path: "Campus.cablemap.json" }).set("Host", HOST);
    expect(JSON.stringify(history.body)).toContain("Campus.cablemap.json");
  });

  it("does not suggest a cable map when another inventory lists the ID, or this one lists it twice", async () => {
    await put("circuits", "Wan.circuits.json", inventory("WAN", "EXA-100"));
    await put("circuits", "Old.circuits.json", inventory("Old carriers", "exa-100"));
    await put("circuits", "Twice.circuits.json", inventory("Twice", "DUP-1", "DUP-1"));
    await put("cablemaps", "Campus.cablemap.json", cableMap("Campus", "EXA-100"));
    await put("cablemaps", "Dup.cablemap.json", cableMap("Dup", "DUP-1"));
    expect(await usage("circuits", "Wan.circuits.json")).toEqual([
      expect.objectContaining({ path: "Campus.cablemap.json", suggested: false, reason: "shared", others: ["Old carriers"] }),
    ]);
    expect(await usage("circuits", "Twice.circuits.json")).toEqual([expect.objectContaining({ suggested: false, reason: "repeated" })]);
  });

  it("changes a VLAN on the ports of a linked rack elevation that a change names", async () => {
    await put("racks", "Hall.racks.json", elevation("Hall"));
    await put("racks", "Annex.racks.json", elevation("Annex"));
    await put("ipplans", "Lab.ipplan.json", plan("Lab", ["Hall.racks.json"], ["25", ""], ["40", ""], ["99", ""]));
    expect(await usage("ipplans", "Lab.ipplan.json")).toEqual([
      { kind: "racks", path: "Hall.racks.json", name: "Hall", id: "25", ports: 2, suggested: true },
      { kind: "racks", path: "Hall.racks.json", name: "Hall", id: "40", ports: 1, suggested: true },
    ]);
    const change = { kind: "vlan", from: 25, to: 125 };
    expect((await retag("ipplans", "Lab.ipplan.json", [change])).body).toEqual({ updated: [], skippedLocked: [], skippedChanged: [] });
    // An elevation the plan does not link is never changed, even when it is named.
    const chosen = await retag("ipplans", "Lab.ipplan.json", [{ ...change, paths: ["Hall.racks.json", "Annex.racks.json"] }]);
    expect(chosen.body.updated).toEqual(["Hall.racks.json"]);
    expect((await read("racks", "Hall.racks.json")).ports.map((port: RackPort) => port.vlan || port.taggedVlans)).toEqual(["125", "1", "all", "40"]);
    expect((await read("racks", "Annex.racks.json")).ports[0].vlan).toBe("25");
  });

  it("does not suggest an elevation that another plan links, or a VLAN in two VRFs", async () => {
    await put("racks", "Hall.racks.json", elevation("Hall"));
    await put("ipplans", "Lab.ipplan.json", plan("Lab", ["Hall.racks.json"], ["25", "RED"], ["25", "BLUE"], ["40", ""]));
    expect((await usage("ipplans", "Lab.ipplan.json")).map((use: { id: string; suggested: boolean; reason?: string }) => [use.id, use.suggested, use.reason])).toEqual([
      ["25", false, "repeated"],
      ["40", true, undefined],
    ]);
    await put("ipplans", "Other.ipplan.json", plan("Other", ["hall.racks.json"], ["7", ""]));
    for (const use of await usage("ipplans", "Lab.ipplan.json")) expect(use).toMatchObject({ suggested: false, reason: "shared", others: ["Other"] });
  });

  it("skips and names a document someone is editing, and validates paths", async () => {
    await put("circuits", "Wan.circuits.json", inventory("WAN", "EXA-100"));
    await put("cablemaps", "Campus.cablemap.json", cableMap("Campus", "EXA-100"));
    expect((await request(api).post("/api/lock").set(json).send({ path: "Campus.cablemap.json", sessionId: "session-1" })).status).toBeLessThan(300);
    const change = { from: "EXA-100", to: "EXA-101" };
    const skipped = await retag("circuits", "Wan.circuits.json", [{ ...change, paths: ["Campus.cablemap.json"] }]);
    expect(skipped.body).toEqual({ updated: [], skippedLocked: ["Campus.cablemap.json"], skippedChanged: [], skippedInvalid: [] });
    expect((await retag("circuits", "Wan.circuits.json", [{ ...change, paths: "Campus.cablemap.json" }])).status).toBe(400);
    expect((await retag("ipplans", "Lab.ipplan.json", [{ kind: "vlan", from: 1, to: 2, paths: [3] }])).status).toBe(400);
  });
});
