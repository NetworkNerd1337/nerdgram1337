import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, normalizeDocument, type CableMapDocument } from "../src/cableMap/model.js";
import { validateMap } from "../src/cableMap/grid.js";
import { main } from "../src/cli.js";
import { blankCircuit, emptyCircuitInventory, normalizeCircuitInventory } from "../src/circuits/model.js";
import { lintDocumentText } from "../src/documentDiagnostics.js";
import { clearDocumentHealthCache, documentHealthSummary, lintDocument, lintDocuments } from "../src/documentHealth.js";
import { withWarningsMuted } from "../src/documentMute.js";
import { emptyIpPlan, ipPlanFileText, normalizeIpPlan } from "../src/ipplans/model.js";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackDevice } from "../src/racks/model.js";
import { blankStep, emptyRunbook, normalizeRunbook } from "../src/runbooks/model.js";
import { TOOL_KINDS } from "../src/toolKinds.js";
import { checkToolDocument, listToolTemplates, toolTemplateDocument } from "../src/toolDocuments.js";
import { emptySite, normalizeSite } from "../src/sites/model.js";
import { makeTempDataDir } from "./helpers.js";

function map(labels: string[], circuit = ""): CableMapDocument {
  const doc = emptyCableMap("Lab");
  doc.runs = labels.map((label, index) => {
    const run = blankRun(`run-${index}`);
    const end = (panel: string) => ({ ...run.source, panel, port: String(index + 1) });
    return { ...run, label, ...(circuit ? { circuit } : {}), source: end("PP-A"), destination: end("PP-B") };
  });
  return doc;
}

function rackWith(devices: Partial<RackDevice>[]) {
  const doc = emptyRackElevation("Room");
  doc.racks = [{ ...(blankRow("racks", "r1") as (typeof doc.racks)[number]), name: "R1", heightU: "42" }];
  doc.devices = devices.map((device, index) => ({
    ...(blankRow("devices", `d${index + 1}`) as RackDevice),
    rack: "R1",
    position: String(index + 1),
    heightU: "1",
    name: `sw${index + 1}`,
    ...device,
  }));
  return doc;
}

describe("Diagram health for tool documents", () => {
  let dir = "";
  let cleanup = async () => {};

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    clearDocumentHealthCache();
  });
  afterEach(async () => {
    clearDocumentHealthCache();
    await cleanup();
  });

  const save = async (name: string, document: unknown) => {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), typeof document === "string" ? document : JSON.stringify(document));
  };

  /** One document of each kind with one problem in it. */
  async function saveOneOfEach() {
    await save("Site/Cables.cablemap.json", map(["C-1", "C-1"]));
    const inventory = emptyCircuitInventory("WAN");
    inventory.circuits = [{ ...blankCircuit("c1"), circuitId: "CKT-1", contractEnd: "2001-01-01" }];
    await save("WAN.circuits.json", inventory);
    const runbook = emptyRunbook("Change");
    runbook.fields.changeNumber = "CHG-1";
    runbook.steps = [
      { ...blankStep("s1", "Validation"), task: "Check", duration: "soon" },
      { ...blankStep("s2", "Rollback"), task: "Undo" },
    ];
    await save("Change.runbook.json", runbook);
    await save("Room.racks.json", rackWith([{ serial: "SN-1" }, { serial: "sn-1" }]));
    await save("Plan.ipplan.json", { ...emptyIpPlan("Plan"), rackElevations: ["Gone.racks.json"] });
    await save("Campus.site.json", { ...emptySite("Campus"), links: [{ path: "Gone.mmd" }] });
  }

  it("checks every kind, and says where each finding is", async () => {
    await saveOneOfEach();
    const pass = await lintDocuments();
    expect(pass.checked).toBe(6);
    expect(new Set(pass.items.map((item) => item.kind))).toEqual(new Set(TOOL_KINDS));
    const byPath = Object.fromEntries(pass.items.map((item) => [item.path, item.diagnostics]));
    expect(byPath["Site/Cables.cablemap.json"]).toEqual([
      { severity: "warning", message: "Cable ID C-1 is on more than one run.", where: "Schedule", target: { cable: "C-1" } },
    ]);
    expect(byPath["WAN.circuits.json"]?.[0]).toMatchObject({ where: "Circuits", target: { row: "c1" } });
    expect(byPath["Change.runbook.json"]).toEqual([
      { severity: "warning", message: expect.stringContaining("not a number of minutes"), where: "Steps", target: { view: "steps", row: "s1" } },
    ]);
    expect(byPath["Room.racks.json"]).toEqual([
      { severity: "warning", message: "sw2: serial number sn-1 is also on sw1.", where: "Devices", target: { view: "devices", row: "d2" } },
    ]);
    expect(byPath["Plan.ipplan.json"]).toEqual([
      { severity: "warning", message: "Linked rack elevation Gone.racks.json could not be read.", where: "Plan", target: { view: "plan" } },
    ]);
    expect(byPath["Campus.site.json"]).toHaveLength(1);
    expect(byPath["Campus.site.json"]?.[0]).toMatchObject({ severity: "warning", message: expect.stringContaining("Gone") });
  });

  it("agrees with the check for one document", async () => {
    await saveOneOfEach();
    await save("Site/Cables.cablemap.json", { ...map(["C-1"], "CKT-9"), rackElevations: ["Room.racks.json"] });
    for (const item of (await lintDocuments()).items) {
      const { warnings } = await checkToolDocument(item.path);
      expect(item.diagnostics.map((diagnostic) => diagnostic.message)).toEqual((warnings as { message: string }[]).map((warning) => warning.message));
      expect(await lintDocument(item.path)).toEqual({ ...item, muted: false });
    }
  });

  it("reports a damaged file as an error, muted or not, and keeps checking the rest", async () => {
    await saveOneOfEach();
    await save("Broken.cablemap.json", '{"kind": "nerdgram.cablemap", "warningsMuted": true');
    await save("Other.racks.json", { kind: "something-else" });
    const pass = await lintDocuments();
    const errors = pass.items.filter((item) => item.diagnostics.some((diagnostic) => diagnostic.severity === "error"));
    expect(errors.map((item) => [item.path, item.diagnostics[0]?.message])).toEqual([
      ["Broken.cablemap.json", "That cable map file is not valid JSON."],
      ["Other.racks.json", expect.stringContaining("rack elevation")],
    ]);
    expect(pass.checked).toBe(8);
    expect(pass.items).toHaveLength(8);
    // The dashboard card shows when the damaged file changed, not 1970.
    const { body } = await request(createApp()).get("/api/cablemaps");
    expect(body.maps.find((item: { path: string }) => item.path === "Broken.cablemap.json").mtimeMs).toBeGreaterThan(0);
  });

  it("does not read an unchanged library again, and rechecks what a change affects", async () => {
    await saveOneOfEach();
    expect((await lintDocuments()).relinted).toBe(6);
    expect((await lintDocuments()).relinted).toBe(0);
    // A runbook is checked by itself.
    await save("Change.runbook.json", emptyRunbook("Change, edited"));
    expect((await lintDocuments()).relinted).toBe(1);
    // The plan links this elevation, so its warning goes when the file appears.
    await save("Gone.racks.json", rackWith([]));
    expect((await lintDocuments()).items.some((item) => item.path === "Plan.ipplan.json")).toBe(false);
    await fs.rm(path.join(dir, "Room.racks.json"));
    const pass = await lintDocuments();
    expect(pass.checked).toBe(6);
    expect(pass.items.some((item) => item.path === "Room.racks.json")).toBe(false);
  });

  it("mutes warnings in every kind through a save, and leaves the field out when unmuted", async () => {
    const documents = [
      ["A.cablemap.json", map(["C-1", "C-1"]), normalizeDocument],
      ["A.circuits.json", emptyCircuitInventory("A"), normalizeCircuitInventory],
      ["A.runbook.json", emptyRunbook("A"), normalizeRunbook],
      ["A.racks.json", rackWith([{ serial: "1" }, { serial: "1" }]), normalizeRackElevation],
      ["A.ipplan.json", { ...emptyIpPlan("A"), rackElevations: ["Gone.racks.json"] }, normalizeIpPlan],
      ["A.site.json", { ...emptySite("A"), links: [{ path: "Gone.mmd" }] }, normalizeSite],
    ] as const;
    for (const [name, document, normalize] of documents) {
      const muted = withWarningsMuted(document as { warningsMuted?: true }, true);
      const saved = normalize(JSON.parse(JSON.stringify(muted)));
      expect(saved?.warningsMuted, name).toBe(true);
      expect(Object.keys(withWarningsMuted(saved!, false))).not.toContain("warningsMuted");
      expect(Object.keys(normalize(document)!)).not.toContain("warningsMuted");
      await save(name, muted);
    }
    expect(ipPlanFileText({ ...emptyIpPlan("A"), warningsMuted: true })).toContain('"warningsMuted"');
    const pass = await lintDocuments();
    expect(pass.items).toEqual([]);
    expect(pass.muted).toEqual(documents.map(([name]) => name).sort());
    expect(await checkToolDocument("A.cablemap.json")).toMatchObject({ warnings: [], muted: true });
  });

  it("counts documents in the summary once a pass has run", async () => {
    await saveOneOfEach();
    expect(await documentHealthSummary()).toBeNull();
    const app = createApp();
    expect((await request(app).get("/api/diagram-lint/summary")).body.documents).toBeNull();
    const pass = (await request(app).get("/api/diagram-lint")).body;
    expect(pass.documents.items).toHaveLength(6);
    expect(pass.diagrams).toEqual(expect.any(Array));
    await save("Broken.circuits.json", "{");
    expect((await request(app).get("/api/diagram-lint/summary")).body.documents).toMatchObject({ checked: 7, errors: 1, warnings: 6, unreadable: 0, muted: 0 });
  });

  it("covers documents in the API and the CLI", async () => {
    await saveOneOfEach();
    const app = createApp();
    const { body: token } = await request(app).post("/api/tokens").set({ "Content-Type": "application/json" }).send({ name: "t", scope: "read" });
    const auth = { Authorization: `Bearer ${token.token}` };
    const all = await request(app).get("/api/v1/lint").set(auth);
    expect(all.body.documents.items).toHaveLength(6);
    const one = await request(app).get("/api/v1/lint").query({ path: "Room.racks.json" }).set(auth);
    expect(one.body).toMatchObject({ path: "Room.racks.json", kind: "racks", muted: false, diagnostics: [{ where: "Devices" }] });
    expect((await request(app).get("/api/v1/lint").query({ path: "Nope.racks.json" }).set(auth)).status).toBe(404);

    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    try {
      const { port } = server.address() as { port: number };
      const run = async (...args: string[]) => {
        let out = "";
        const code = await main([...args, "--url", `http://127.0.0.1:${port}`, "--token", token.token], { stdout: (chunk) => (out += chunk), stderr: (chunk) => (out += chunk), env: {} });
        return { code, out };
      };
      expect(await run("lint", "Room.racks.json")).toEqual({ code: 0, out: "Room.racks.json: warning: Devices: sw2: serial number sn-1 is also on sw1.\n" });
      expect((await run("lint", "Room.racks.json", "--strict")).code).toBe(1);
      expect((await run("lint")).out).toContain("Plan.ipplan.json: warning: Plan: Linked rack elevation");
      await save("Broken.circuits.json", "{");
      const broken = await run("lint");
      expect(broken.code).toBe(1);
      expect(broken.out).toContain("Broken.circuits.json: error: That circuit inventory file is not valid JSON.");
      // A file on disk needs no server.
      expect((await run("lint", path.join(dir, "Room.racks.json"))).out).toContain("serial number sn-1");
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

describe("checks added for each document type", () => {
  it("finds nothing in a built-in template but the change number left to fill in", async () => {
    for (const kind of TOOL_KINDS) {
      for (const template of await listToolTemplates(kind)) {
        const { diagnostics } = lintDocumentText(kind, JSON.stringify(await toolTemplateDocument(kind, template.id)));
        const messages = diagnostics.map((item) => item.message).filter((message) => message !== "The change number is blank.");
        expect(messages, `${kind} ${template.id}`).toEqual([]);
      }
    }
  });

  it("finds a run on a fiber cable or strand that is not there", () => {
    const doc = map(["C-1", "C-2", "C-3"]);
    doc.trunks = [{ id: "t1", label: "Riser", media: "OM4", connector: "LC", strands: 12, sourcePanel: "", destinationPanel: "" }];
    Object.assign(doc.runs[0]!, { trunkId: "t1", strand: "12" });
    Object.assign(doc.runs[1]!, { trunkId: "t1", strand: "13" });
    Object.assign(doc.runs[2]!, { trunkId: "t9", strand: "1" });
    expect(validateMap(doc).map((item) => item.message)).toEqual([
      "C-2 is on strand 13 of Riser, which has 12.",
      "C-3 is on fiber cable t9, which is not on the map.",
    ]);
  });

  it("compares the steps with the planned window", () => {
    const doc = emptyRunbook("Change");
    Object.assign(doc.fields, { changeNumber: "CHG-1", plannedStart: "2030-01-01 22:00", plannedEnd: "2030-01-01 23:00" });
    doc.steps = [
      { ...blankStep("s1", "Validation"), task: "Work", duration: "60" },
      { ...blankStep("s2", "Rollback"), task: "Undo", duration: "45" },
    ];
    expect(lintDocumentText("runbooks", JSON.stringify(doc)).diagnostics).toEqual([]);
    doc.steps[0]!.duration = "90";
    expect(lintDocumentText("runbooks", JSON.stringify(doc)).diagnostics[0]).toMatchObject({
      message: "The steps take 1 h 30 min, longer than the planned window of 1 h.",
      target: { view: "record", field: "plannedEnd" },
    });
  });

  it("finds a device identity used twice, and leaves placeholders and host names alone", () => {
    const messages = (devices: Partial<RackDevice>[]) => lintDocumentText("racks", JSON.stringify(rackWith(devices))).diagnostics.map((item) => item.message);
    expect(messages([{ mgmtAddress: "192.0.2.10/24", assetTag: "A1" }, { mgmtAddress: "192.0.2.10", assetTag: "A2" }])).toEqual([
      "sw2: management address 192.0.2.10 is also on sw1.",
    ]);
    expect(messages([{ mgmtAddress: "192.0.2.300" }])).toEqual(["sw1: management address 192.0.2.300 is not a valid address."]);
    expect(messages([{ mgmtAddress: "sw1.example.com", serial: "N/A", assetTag: "TBD" }, { mgmtAddress: "", serial: "n/a", assetTag: "tbd" }])).toEqual([]);
  });

  it("knows every circuit in an inventory of more than 200", async () => {
    const { dir, cleanup } = await makeTempDataDir();
    try {
      const inventory = emptyCircuitInventory("WAN");
      inventory.circuits = Array.from({ length: 250 }, (_, index) => ({ ...blankCircuit(`c${index}`), circuitId: `CKT-${index + 1}` }));
      await fs.writeFile(path.join(dir, "WAN.circuits.json"), JSON.stringify(inventory));
      await fs.writeFile(path.join(dir, "Lab.cablemap.json"), JSON.stringify(map(["C-1"], "CKT-250")));
      expect((await checkToolDocument("Lab.cablemap.json")).warnings).toEqual([]);
      // The editor checks against the listing.
      const listed = await request(createApp()).get("/api/circuits");
      expect(listed.body.inventories[0].circuitIds).toHaveLength(250);
    } finally {
      await cleanup();
    }
  });
});
