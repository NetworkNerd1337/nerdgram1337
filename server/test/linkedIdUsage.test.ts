import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, type CableMapDocument, type FiberTrunk } from "../src/cableMap/model.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { cableMapIds, circuitInventoryIds, linkedIdUsage, retagLinkedIds } from "../src/linkedIdUsage.js";
import { parseLinkedIdChanges } from "../src/linkedIdUsageStore.js";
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

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
}

function cableMap(): CableMapDocument {
  const map = emptyCableMap("Campus");
  map.runs = [
    { ...blankRun("r1"), label: "B1-01" },
    { ...blankRun("r2"), label: "B1 Core 02" },
    { ...blankRun("r3"), label: "" },
  ];
  map.trunks = [
    { id: "t1", label: "TRUNK-A", media: "OS2", connector: "LC", strands: 12, sourcePanel: "P1", destinationPanel: "P2" } as FiberTrunk,
  ];
  return map;
}

function inventory(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Carriers");
  doc.circuits = [
    { ...blankCircuit("c1"), circuitId: "EXA-100", carrier: "Example Fiber" },
    { ...blankCircuit("c2"), circuitId: "EXA-200", carrier: "Example Fiber" },
  ];
  return doc;
}

const CABLE_DIAGRAM = [
  "---",
  "title: Core links",
  "nerdgram:",
  "  layers: true",
  "  cableMaps:",
  "    - Sites/Campus.cablemap.json",
  "---",
  "flowchart LR",
  "  A --> B",
  "  B --> C",
  "  %% nerdgram:tag A>B cable:b1-01 vlan:10",
  "  %% nerdgram:tag B>C cable:B1%20Core%2002 cable:OTHER-9",
  "  %% nerdgram:tag C cable:TRUNK-A",
  "",
].join("\n");

describe("linkedIdUsage", () => {
  it("lists linked diagrams and the elements that tag each ID, in the document's spelling", () => {
    const ids = cableMapIds(cableMap());
    expect([...ids.values()]).toEqual(["B1-01", "B1 Core 02", "TRUNK-A"]);
    const untagged = "---\nnerdgram:\n  cableMaps:\n    - Sites/Campus.cablemap.json\n---\nflowchart LR\n  X --> Y\n";
    const unlinked = "flowchart LR\n  A --> B\n  %% nerdgram:tag A>B cable:B1-01\n";
    const usage = linkedIdUsage("cable", "Sites/Campus.cablemap.json", ids, [
      { path: "Core.mmd", content: CABLE_DIAGRAM },
      { path: "Empty.mmd", content: untagged },
      { path: "Loose.mmd", content: unlinked },
    ]);
    expect(usage.path).toBe("Sites/Campus.cablemap.json");
    expect(usage.diagrams.map((item) => item.path)).toEqual(["Core.mmd", "Empty.mmd"]);
    const core = usage.diagrams[0]!;
    expect(core.title).toBe("Core links");
    expect(core.elements).toEqual([
      { kind: "node", ref: "C", ids: ["TRUNK-A"] },
      { kind: "link", ref: "A>B#0", ids: ["B1-01"] },
      { kind: "link", ref: "B>C#0", ids: ["B1 Core 02"] },
    ]);
    expect(usage.diagrams[1]).toMatchObject({ title: "Empty", elements: [], ids: [] });
    expect(usage.ids).toEqual({ "B1 Core 02": ["Core.mmd"], "B1-01": ["Core.mmd"], "TRUNK-A": ["Core.mmd"] });
  });

  it("reads circuit IDs and leaves cable tags out of a circuit scan", () => {
    const source = "---\nnerdgram:\n  circuitInventories:\n    - Carriers.circuits.json\n---\nflowchart LR\n  A --> B\n  %% nerdgram:tag A>B circuit:exa-200 cable:EXA-100\n";
    const usage = linkedIdUsage("circuit", "Carriers.circuits.json", circuitInventoryIds(inventory()), [{ path: "Wan.mmd", content: source }]);
    expect(usage.ids).toEqual({ "EXA-200": ["Wan.mmd"] });
    expect(usage.diagrams[0]!.elements).toEqual([{ kind: "link", ref: "A>B#0", ids: ["EXA-200"] }]);
  });

  it("retags with case ignored, encodes spaces, and keeps other tags", () => {
    const next = retagLinkedIds("cable", CABLE_DIAGRAM, [
      { from: "B1-01", to: "B2-01" },
      { from: "b1 core 02", to: "B2 Core 02" },
    ]);
    expect(next.changed).toBe(2);
    expect(next.source).toContain("%% nerdgram:tag A>B cable:B2-01 vlan:10");
    expect(next.source).toContain("%% nerdgram:tag B>C cable:B2%20Core%2002 cable:OTHER-9");
    expect(next.source).toContain("%% nerdgram:tag C cable:TRUNK-A");
    const swapped = retagLinkedIds("circuit", "flowchart LR\n  %% nerdgram:tag A circuit:X circuit:cable:X\n  %% nerdgram:tag B circuit:Y\n", [
      { from: "X", to: "Y" },
      { from: "Y", to: "X" },
    ]);
    expect(swapped.source).toBe("flowchart LR\n  %% nerdgram:tag A circuit:Y circuit:cable:X\n  %% nerdgram:tag B circuit:X\n");
    const merged = retagLinkedIds("cable", "flowchart LR\n  %% nerdgram:tag A cable:ONE cable:TWO\n", [{ from: "ONE", to: "TWO" }]);
    expect(merged.source).toBe("flowchart LR\n  %% nerdgram:tag A cable:TWO\n");
    expect(retagLinkedIds("cable", CABLE_DIAGRAM, []).changed).toBe(0);
  });

  it("validates changes", () => {
    expect(parseLinkedIdChanges([{ from: " A ", to: "B" }, { from: "C", to: "C" }], "Cable ID")).toEqual([{ from: "A", to: "B" }]);
    expect(() => parseLinkedIdChanges([], "Cable ID")).toThrow("changes is required");
    expect(() => parseLinkedIdChanges([{ from: "A", to: " " }], "circuit ID")).toThrow("the new circuit ID");
    expect(() => parseLinkedIdChanges([{ from: "A", to: "B" }, { from: "a", to: "C" }], "Cable ID")).toThrow("more than once");
    expect(() => parseLinkedIdChanges([{ from: "A", to: "x".repeat(201) }], "Cable ID")).toThrow("at most 200");
    expect(() => parseLinkedIdChanges(Array.from({ length: 501 }, (_, i) => ({ from: `A${i}`, to: `B${i}` })), "Cable ID")).toThrow("At most 500");
  });
});

describe("cable map and circuit inventory Where used routes", () => {
  let dir = "";
  let cleanup: () => Promise<void> = async () => undefined;
  let api: ReturnType<typeof app>;

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    api = app();
    staleHash.clear();
  });

  afterEach(async () => {
    staleHash.clear();
    await cleanup();
  });

  it("reports usage and retags a cable map's diagrams, skipping locked and changed ones", async () => {
    await fs.mkdir(path.join(dir, "Sites"));
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Sites/Campus.cablemap.json", document: cableMap() })).status).toBe(200);
    const unlinked = "flowchart LR\n  A --> B\n  %% nerdgram:tag A>B cable:B1-01\n";
    for (const [file, content] of [
      ["Core.mmd", CABLE_DIAGRAM],
      ["Edge.mmd", CABLE_DIAGRAM.replace("title: Core links", "title: Edge links")],
      ["Stale.mmd", CABLE_DIAGRAM.replace("title: Core links", "title: Stale links")],
      ["Loose.mmd", unlinked],
    ] as const) {
      expect((await request(api).put("/api/file").set(json).send({ path: file, content })).status).toBe(200);
    }

    const usage = await request(api).get("/api/cablemaps/usage").query({ path: "Sites/Campus.cablemap.json" }).set("Host", HOST);
    expect(usage.status).toBe(200);
    expect(usage.body.diagrams.map((item: { path: string }) => item.path)).toEqual(["Core.mmd", "Edge.mmd", "Stale.mmd"]);
    expect(usage.body.ids["B1-01"]).toEqual(["Core.mmd", "Edge.mmd", "Stale.mmd"]);
    expect((await request(api).get("/api/cablemaps/usage").set("Host", HOST)).status).toBe(400);
    expect((await request(api).get("/api/cablemaps/usage").query({ path: "Nope.cablemap.json" }).set("Host", HOST)).status).toBe(404);

    const locked = await request(api).post("/api/lock").set(json).send({ path: "Edge.mmd", sessionId: "tab-other" });
    expect(locked.status).toBe(200);
    staleHash.add("Stale.mmd");
    const bad = await request(api).post("/api/cablemaps/retag").set(json).send({ path: "Sites/Campus.cablemap.json", changes: [{ from: "B1-01" }] });
    expect(bad.status).toBe(400);
    const retagged = await request(api)
      .post("/api/cablemaps/retag")
      .set(json)
      .send({ path: "Sites/Campus.cablemap.json", changes: [{ from: "B1-01", to: "B2-01" }] });
    expect(retagged.status, JSON.stringify(retagged.body)).toBe(200);
    expect(retagged.body).toEqual({ updated: ["Core.mmd"], skippedLocked: ["Edge.mmd"], skippedChanged: ["Stale.mmd"] });
    expect(await fs.readFile(path.join(dir, "Core.mmd"), "utf8")).toContain("%% nerdgram:tag A>B cable:B2-01 vlan:10");
    expect(await fs.readFile(path.join(dir, "Edge.mmd"), "utf8")).toContain("cable:b1-01");
    expect(await fs.readFile(path.join(dir, "Stale.mmd"), "utf8")).toContain("cable:b1-01");
    expect(await fs.readFile(path.join(dir, "Loose.mmd"), "utf8")).toBe(unlinked);
    const history = await request(api).get("/api/history").query({ path: "Core.mmd" }).set("Host", HOST);
    expect(history.body.revisions.length).toBeGreaterThanOrEqual(1);
  });

  it("lists the cable runs and fiber strands in the library that carry an inventory's circuits", async () => {
    expect((await request(api).put("/api/circuits/file").set(json).send({ path: "Carriers.circuits.json", document: inventory() })).status).toBe(200);
    const map = cableMap();
    map.runs[0] = { ...map.runs[0]!, circuit: "EXA-100", source: { ...map.runs[0]!.source, room: "MDF", panel: "P1", port: "1" } };
    map.runs[1] = { ...map.runs[1]!, trunkId: "t1", strand: "4" };
    map.strands = [
      { trunkId: "t1", strand: 4, status: "lit", circuit: "exa-200", service: "", aEnd: "", zEnd: "", wavelength: "", loss: "", notes: "" },
      { trunkId: "t1", strand: 6, status: "lit", circuit: "OTHER-1", service: "", aEnd: "", zEnd: "", wavelength: "", loss: "", notes: "" },
    ];
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Sites/Campus.cablemap.json", document: map })).status).toBe(200);
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Empty.cablemap.json", document: cableMap() })).status).toBe(200);
    const usage = await request(api).get("/api/circuits/usage").query({ path: "Carriers.circuits.json" }).set("Host", HOST);
    expect(usage.status).toBe(200);
    expect(usage.body.diagrams).toEqual([]);
    expect(usage.body.strands).toEqual([
      {
        path: "Sites/Campus.cablemap.json",
        map: "Campus",
        trunkId: "t1",
        trunk: "TRUNK-A",
        strand: 4,
        status: "lit",
        circuit: "EXA-200",
        route: { from: "P1 · A end of TRUNK-A", to: "P2 · Z end of TRUNK-A", splices: [], totalLoss: null },
      },
    ]);
    expect(usage.body.runs).toEqual([
      { path: "Sites/Campus.cablemap.json", map: "Campus", runId: "r1", label: "B1-01", from: "MDF P1 1", to: "", status: "", circuit: "EXA-100" },
      {
        path: "Sites/Campus.cablemap.json",
        map: "Campus",
        runId: "r2",
        label: "B1 Core 02",
        from: "",
        to: "",
        status: "",
        circuit: "EXA-200",
        via: { trunkId: "t1", trunk: "TRUNK-A", strand: 4 },
      },
    ]);
    const cables = await request(api).get("/api/cablemaps/usage").query({ path: "Sites/Campus.cablemap.json" }).set("Host", HOST);
    expect(cables.body.strands).toBeUndefined();
    expect(cables.body.runs).toBeUndefined();
  });

  it("reports usage and retags a circuit inventory's diagrams", async () => {
    expect((await request(api).put("/api/circuits/file").set(json).send({ path: "Carriers.circuits.json", document: inventory() })).status).toBe(200);
    const source = "---\nnerdgram:\n  circuitInventories:\n    - Carriers.circuits.json\n---\nflowchart LR\n  A --> B\n  %% nerdgram:tag A>B circuit:EXA-100\n";
    await request(api).put("/api/file").set(json).send({ path: "Wan.mmd", content: source });
    const usage = await request(api).get("/api/circuits/usage").query({ path: "Carriers.circuits.json" }).set("Host", HOST);
    expect(usage.status).toBe(200);
    expect(usage.body.ids).toEqual({ "EXA-100": ["Wan.mmd"] });
    expect(usage.body.strands).toEqual([]);
    expect(usage.body.runs).toEqual([]);
    expect((await request(api).get("/api/circuits/usage").query({ path: "Carriers.cablemap.json" }).set("Host", HOST)).status).toBe(400);
    const retagged = await request(api)
      .post("/api/circuits/retag")
      .set(json)
      .send({ path: "Carriers.circuits.json", changes: [{ from: "exa-100", to: "EXA-101" }] });
    expect(retagged.body).toEqual({ updated: ["Wan.mmd"], skippedLocked: [], skippedChanged: [] });
    expect(await fs.readFile(path.join(dir, "Wan.mmd"), "utf8")).toContain("%% nerdgram:tag A>B circuit:EXA-101");
  });
});
