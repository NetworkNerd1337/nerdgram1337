import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, type CableMapDocument, type FiberTrunk } from "../src/cableMap/model.js";
import { blankCircuit, emptyCircuitInventory } from "../src/circuits/model.js";
import { deviceUsage } from "../src/deviceUsage.js";
import { parseDeviceRenames } from "../src/deviceUsageStore.js";
import { blankRow as planRow, emptyIpPlan, type IpPlanHost } from "../src/ipplans/model.js";
import { blankRow as rackRow, emptyRackElevation, type Rack, type RackDevice, type RackElevationDocument } from "../src/racks/model.js";
import { blankStep, emptyRunbook } from "../src/runbooks/model.js";
import { makeTempDataDir } from "./helpers.js";

/** Diagram paths whose hash the store reports as stale, so a write sees a conflict. */
const staleHash = new Set<string>();

vi.mock("../src/fsStore.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/fsStore.js")>();
  return {
    ...actual,
    readDiagramSourcesWithHash: async (...args: Parameters<typeof actual.readDiagramSourcesWithHash>) =>
      (await actual.readDiagramSourcesWithHash(...args)).map((file) => (staleHash.has(file.path) ? { ...file, hash: "0".repeat(64) } : file)),
  };
});

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };
const HALL = "Sites/Hall.racks.json";

function device(id: string, name: string, rack: string, role = ""): RackDevice {
  return { ...(rackRow("devices", id) as unknown as RackDevice), name, rack, role };
}

/** core-sw1 is unique. PP-01 is in both racks. */
function hall(): RackElevationDocument {
  const doc = emptyRackElevation("Hall");
  doc.fields.building = "HQ";
  doc.racks = [
    { ...(rackRow("racks", "k1") as unknown as Rack), name: "R1" },
    { ...(rackRow("racks", "k2") as unknown as Rack), name: "R2" },
  ];
  doc.devices = [device("d1", "core-sw1", "R1"), device("d2", "PP-01", "R1", "Patch panel"), device("d3", "PP-01", "R2", "Patch panel"), device("d4", "", "R2")];
  return doc;
}

function campus(): CableMapDocument {
  const map = emptyCableMap("Campus");
  const run = (id: string, label: string, rack: string, panel: string, building = "") => {
    const blank = blankRun(id);
    return { ...blank, label, source: { ...blank.source, rack, panel, building } };
  };
  map.rackElevations = [HALL];
  map.runs = [
    run("r1", "C-1", "r1", "pp-01"),
    run("r2", "C-2", "R2", "PP-01"),
    run("r3", "C-3", "", "PP-01"),
    run("r4", "C-4", "R1", "PP-01", "Annex"),
    run("r5", "C-5", "", "core-sw1"),
    { ...run("r6", "C-6", "R1", "PP-01"), trunkId: "t1", strand: "1" },
  ];
  map.trunks = [
    { id: "t1", label: "TR-1", media: "OS2", connector: "LC", strands: 12, sourcePanel: "PP-01", destinationPanel: "FAR" } as FiberTrunk,
    { id: "t2", label: "TR-2", media: "OS2", connector: "LC", strands: 12, sourcePanel: "PP-01", destinationPanel: "FAR" } as FiberTrunk,
  ];
  return map;
}

function carriers() {
  const doc = emptyCircuitInventory("Carriers");
  doc.circuits = [{ ...blankCircuit("c1"), circuitId: "EXA-100", aDevice: "Core-SW1", zDevice: "PP-01", notes: "core-sw1 port 1" }];
  return doc;
}

function plan(links: string[]) {
  const doc = emptyIpPlan("Plan");
  doc.rackElevations = links;
  doc.hosts = [{ ...(planRow("hosts", "h1") as unknown as IpPlanHost), address: "192.0.2.10", hostname: "core-sw1", device: "core-sw1" }];
  return doc;
}

function change(outcome = "") {
  const doc = emptyRunbook("Change");
  doc.fields.outcome = outcome;
  doc.steps = [
    { ...blankStep("s1", "Implementation"), task: "Reload", target: "core-sw1" },
    { ...blankStep("s2", "Implementation"), task: "Check", target: "core-sw1, core-sw2" },
  ];
  return doc;
}

function diagram(link: string): string {
  const front = link ? `---\nnerdgram:\n  rackElevations:\n    - ${link}\n---\n` : "";
  return `${front}flowchart LR\n  A[core-sw1] --> B\n  %% nerdgram:tag A device:core-sw1 vlan:10\n`;
}

describe("deviceUsage", () => {
  it("matches a cable end by rack, place, and name, and takes a blank rack only for a unique name in a linked map", () => {
    const usage = deviceUsage(HALL, hall(), [{ kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", document: campus() }]);
    expect(usage.devices.map((item) => [item.name, item.rack, item.shared])).toEqual([
      ["core-sw1", "R1", false],
      ["PP-01", "R1", true],
      ["PP-01", "R2", true],
    ]);
    const where = (index: number) => usage.devices[index]!.documents.flatMap((doc) => doc.uses.map((use) => `${use.where} ${use.field}`));
    expect(where(0)).toEqual(["Cable C-5 A end panel"]);
    // The strand run puts TR-1 in R1. Nothing says which rack TR-2 is in.
    expect(where(1)).toEqual(["Cable C-1 A end panel", "Cable C-6 A end panel", "Fiber cable TR-1 A end"]);
    expect(where(2)).toEqual(["Cable C-2 A end panel"]);
    expect(usage.devices[1]!.documents[0]!.suggested).toBe(true);
    const unlinked = { ...campus(), rackElevations: [] };
    const loose = deviceUsage(HALL, hall(), [{ kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", document: unlinked }], "CORE-SW1");
    expect(loose.devices).toHaveLength(1);
    expect(loose.devices[0]!.documents).toEqual([]);
  });

  it("does not take a fiber cable end that names a splice point for a patch panel", () => {
    const map = campus();
    map.closures = [{ id: "x1", label: "PP-01", building: "", room: "", location: "", notes: "", cables: [] }] as unknown as CableMapDocument["closures"];
    const usage = deviceUsage(HALL, hall(), [{ kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", document: map }], "PP-01");
    expect(usage.devices[0]!.documents[0]!.uses.map((use) => use.where)).toEqual(["Cable C-1", "Cable C-6"]);
  });

  it("leaves out a document that links only another elevation, and does not suggest doubtful ones", () => {
    const usage = deviceUsage(HALL, hall(), [
      { kind: "diagram", path: "Linked.mmd", name: "Linked", source: diagram(HALL) },
      { kind: "diagram", path: "Loose.mmd", name: "Loose", source: diagram("") },
      { kind: "diagram", path: "Other.mmd", name: "Other", source: diagram("Other.racks.json") },
      { kind: "circuits", path: "Carriers.circuits.json", name: "Carriers", document: carriers() },
      { kind: "ipplan", path: "Other.ipplan.json", name: "Plan", document: plan(["Other.racks.json"]) },
      { kind: "runbook", path: "Open.runbook.json", name: "Open", document: change() },
      { kind: "runbook", path: "Done.runbook.json", name: "Done", document: change("Successful") },
      { kind: "racks", path: "Future.racks.json", name: "Future", document: hall() },
      { kind: "racks", path: HALL, name: "Hall", document: hall() },
    ]);
    const core = usage.devices[0]!;
    expect(core.documents.map((doc) => [doc.path, doc.count, doc.suggested])).toEqual([
      ["Linked.mmd", 1, true],
      ["Loose.mmd", 1, true],
      ["Carriers.circuits.json", 1, true],
      ["Done.runbook.json", 1, false],
      ["Open.runbook.json", 1, true],
      ["Future.racks.json", 1, false],
    ]);
    expect(core.documents[0]!.uses).toEqual([{ where: "Line 8", field: "Device tag", target: { line: 8 } }]);
    // PP-01 is in two racks and a circuit names no rack.
    expect(usage.devices[1]!.documents.find((doc) => doc.kind === "circuits")!.suggested).toBe(false);
  });

  it("validates changes", () => {
    expect(parseDeviceRenames([{ from: " a ", to: "b", rack: " R1 " }, { from: "c", to: "c" }])).toEqual([{ from: "a", to: "b", rack: "R1" }]);
    expect(parseDeviceRenames([{ from: "a", to: "b", rack: "R1" }, { from: "A", to: "c", rack: "R2" }])).toHaveLength(2);
    expect(() => parseDeviceRenames([])).toThrow("changes is required");
    expect(() => parseDeviceRenames([{ from: "a", to: " " }])).toThrow("the new device name");
    expect(() => parseDeviceRenames([{ from: "a", to: "b" }, { from: "A", to: "c" }])).toThrow("more than once");
    expect(() => parseDeviceRenames([{ from: "a", to: "b".repeat(201) }])).toThrow("at most 200");
    expect(() => parseDeviceRenames([{ from: "a", to: "b\nc" }])).toThrow("one line");
    expect(() => parseDeviceRenames([{ from: "a", to: "b", paths: [1] }])).toThrow("list of library paths");
    expect(() => parseDeviceRenames([{ from: "a", to: "b", rack: 4 }])).toThrow("rack name");
  });
});

describe("device where used and rename routes", () => {
  let dir = "";
  let cleanup: () => Promise<void> = async () => undefined;
  let api: ReturnType<typeof createApp>;

  const read = async (file: string) => fs.readFile(path.join(dir, file), "utf8");
  const doc = async (file: string) => JSON.parse(await read(file));
  const usage = (query: Record<string, string>) => request(api).get("/api/racks/usage").query(query).set("Host", HOST);
  const rename = (changes: unknown, file = HALL) => request(api).post("/api/racks/rename-devices").set(json).send({ path: file, changes });

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    staleHash.clear();
    api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
    await fs.mkdir(path.join(dir, "Sites"));
    const put = async (kind: string, file: string, document: unknown) => {
      const saved = await request(api).put(`/api/${kind}/file`).set(json).send({ path: file, document });
      expect(saved.status, `${file} ${JSON.stringify(saved.body)}`).toBe(200);
    };
    await put("racks", HALL, hall());
    await put("racks", "Sites/Future.racks.json", hall());
    await put("cablemaps", "Sites/Campus.cablemap.json", campus());
    await put("circuits", "Carriers.circuits.json", carriers());
    await put("ipplans", "Plan.ipplan.json", plan([HALL]));
    await put("runbooks", "Change.runbook.json", change());
    for (const [file, content] of [["Linked.mmd", diagram(HALL)], ["Locked.mmd", diagram(HALL)], ["Stale.mmd", diagram(HALL)]] as const) {
      expect((await request(api).put("/api/file").set(json).send({ path: file, content })).status).toBe(200);
    }
  });

  afterEach(async () => {
    staleHash.clear();
    await cleanup();
  });

  it("lists every document that uses a device", async () => {
    const all = await usage({ path: HALL });
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(all.body.devices[0].documents.map((item: { path: string }) => item.path)).toEqual([
      "Linked.mmd",
      "Locked.mmd",
      "Stale.mmd",
      "Sites/Campus.cablemap.json",
      "Carriers.circuits.json",
      "Change.runbook.json",
      "Sites/Future.racks.json",
      "Plan.ipplan.json",
    ]);
    expect((await usage({ path: HALL, device: "CORE-sw1" })).body.devices).toHaveLength(1);
    expect((await usage({ path: HALL, device: "nope" })).status).toBe(404);
    expect((await usage({})).status).toBe(400);
    expect((await usage({ path: "Nope.racks.json" })).status).toBe(404);
  });

  it("renames the device everywhere it is suggested, skipping locked and changed files", async () => {
    expect((await request(api).post("/api/lock").set(json).send({ path: "Locked.mmd", sessionId: "tab-other" })).status).toBe(200);
    staleHash.add("Stale.mmd");
    const done = await rename([{ from: "core-sw1", to: "core sw9" }]);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(done.body).toEqual({
      updated: [HALL, "Linked.mmd", "Sites/Campus.cablemap.json", "Carriers.circuits.json", "Change.runbook.json", "Plan.ipplan.json"],
      skippedLocked: ["Locked.mmd"],
      skippedChanged: ["Stale.mmd"],
      skippedInvalid: [],
    });
    expect((await doc(HALL)).devices[0].name).toBe("core sw9");
    expect((await doc("Sites/Future.racks.json")).devices[0].name).toBe("core-sw1");
    expect(await read("Linked.mmd")).toContain("%% nerdgram:tag A device:core%20sw9 vlan:10");
    expect(await read("Linked.mmd")).toContain("A[core-sw1]");
    expect(await read("Locked.mmd")).toContain("device:core-sw1");
    expect((await doc("Carriers.circuits.json")).circuits[0]).toMatchObject({ aDevice: "core sw9", zDevice: "PP-01", notes: "core-sw1 port 1" });
    expect((await doc("Plan.ipplan.json")).hosts[0]).toMatchObject({ device: "core sw9", hostname: "core-sw1" });
    expect((await doc("Change.runbook.json")).steps.map((step: { target: string }) => step.target)).toEqual(["core sw9", "core-sw1, core-sw2"]);
    expect((await doc("Sites/Campus.cablemap.json")).runs[4].source.panel).toBe("core sw9");
    const history = await request(api).get("/api/history").query({ path: "Carriers.circuits.json" }).set("Host", HOST);
    expect(history.body.revisions.length).toBeGreaterThanOrEqual(1);
  });

  it("needs a rack for a shared name and changes only that rack's cable ends", async () => {
    const vague = await rename([{ from: "PP-01", to: "PP-A" }]);
    expect(vague.status).toBe(400);
    expect(vague.body.code).toBe("ambiguous");
    expect((await rename([{ from: "PP-01", to: "PP-A", rack: "R7" }])).status).toBe(404);
    const done = await rename([{ from: "PP-01", to: "PP-A", rack: "r1" }]);
    expect(done.body.updated).toEqual([HALL, "Sites/Campus.cablemap.json"]);
    expect((await doc(HALL)).devices.map((item: { name: string }) => item.name)).toEqual(["core-sw1", "PP-A", "PP-01", ""]);
    const map = await doc("Sites/Campus.cablemap.json");
    expect(map.runs.map((run: { source: { panel: string } }) => run.source.panel)).toEqual(["PP-A", "PP-01", "PP-01", "PP-01", "core-sw1", "PP-A"]);
    expect(map.trunks.map((trunk: { sourcePanel: string }) => trunk.sourcePanel)).toEqual(["PP-A", "PP-01"]);
    expect((await doc("Carriers.circuits.json")).circuits[0].zDevice).toBe("PP-01");
  });

  it("changes only the chosen paths, after an editor saved the new name", async () => {
    const saved = await request(api).get("/api/racks/file").query({ path: HALL }).set("Host", HOST);
    const next = saved.body.document as RackElevationDocument;
    next.devices[0]!.name = "core-sw9";
    expect((await request(api).put("/api/racks/file").set(json).send({ path: HALL, document: next, expectedHash: saved.body.hash })).status).toBe(200);
    const done = await rename([{ from: "core-sw1", to: "core-sw9", rack: "R1", paths: ["Carriers.circuits.json", "Sites/Future.racks.json", "Nope.mmd"] }]);
    expect(done.body.updated).toEqual(["Carriers.circuits.json", "Sites/Future.racks.json"]);
    expect(await read("Linked.mmd")).toContain("device:core-sw1");
  });

  it("swaps two names in one call", async () => {
    const done = await rename([{ from: "core-sw1", to: "PP-01" }, { from: "PP-01", to: "core-sw1", rack: "R1", paths: [HALL, "Carriers.circuits.json"] }]);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await doc("Carriers.circuits.json")).circuits[0]).toMatchObject({ aDevice: "PP-01", zDevice: "core-sw1" });
    expect((await doc(HALL)).devices.slice(0, 2).map((item: { name: string }) => item.name)).toEqual(["PP-01", "core-sw1"]);
  });

  it("changes nothing when someone is editing the rack elevation", async () => {
    expect((await request(api).post("/api/lock").set(json).send({ path: HALL, sessionId: "tab-other" })).status).toBe(200);
    expect((await rename([{ from: "core-sw1", to: "core-sw9" }])).status).toBe(423);
    expect(await read("Linked.mmd")).toContain("device:core-sw1");
  });
});
