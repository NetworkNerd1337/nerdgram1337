import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, type CableMapDocument } from "../src/cableMap/model.js";
import { main } from "../src/cli.js";
import { checkToolDocument } from "../src/toolDocuments.js";
import { makeTempDataDir } from "./helpers.js";

const json = { "Content-Type": "application/json" };

function map(circuits: string[]): CableMapDocument {
  const doc = emptyCableMap("Lab");
  doc.runs = circuits.map((circuit, index) => {
    const run = blankRun(`run-${index}`);
    const end = (panel: string) => ({ ...run.source, site: "Lab", rack: "R1", panel, port: String(index + 1) });
    return { ...run, label: `C-${index + 1}`, circuit, source: end("PP-A"), destination: end("PP-B") };
  });
  return doc;
}

describe("tool documents from the CLI", () => {
  let dir = "";
  let cleanup = async () => {};
  let server: http.Server;
  let flags: string[] = [];

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    const app = createApp();
    const created = await request(app).post("/api/tokens").set(json).send({ name: "cli", scope: "read" });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    flags = ["--url", `http://127.0.0.1:${(server.address() as AddressInfo).port}`, "--token", created.body.token];
  });
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await cleanup();
  });

  const save = (name: string, document: unknown) => fs.writeFile(path.join(dir, name), JSON.stringify(document));

  async function run(...args: string[]) {
    let stdout = "";
    let stderr = "";
    const code = await main([...args, ...flags], { stdout: (chunk) => (stdout += chunk), stderr: (chunk) => (stderr += chunk), env: {} });
    return { code, stdout, stderr };
  }

  async function saveInventory() {
    const { CIRCUIT_TEMPLATES } = await import("../src/circuits/templates.js");
    const document = CIRCUIT_TEMPLATES[0]!.build();
    document.circuits[0]!.circuitId = "CKT-1";
    await save("WAN.circuits.json", document);
  }

  it("reports a run and a strand whose circuit no inventory lists", async () => {
    const doc = map(["ckt-1", "CKT-404", ""]);
    doc.trunks = [{ id: "t1", label: "Backbone", media: "OM4", connector: "LC", strands: 12, sourcePanel: "", destinationPanel: "" }];
    doc.strands = [{ trunkId: "t1", strand: 2, status: "", circuit: "CKT-405", service: "", aEnd: "", zEnd: "", wavelength: "", loss: "", notes: "" }];
    await save("Lab.cablemap.json", doc);
    const unknown = async () =>
      ((await checkToolDocument("Lab.cablemap.json")).warnings as { message: string }[]).map((item) => item.message).filter((text) => /circuit inventory/.test(text));
    expect(await unknown()).toEqual([]);
    await saveInventory();
    expect(await unknown()).toEqual([
      "C-2 carries CKT-404, which is not in any circuit inventory.",
      "Strand 2 of Backbone carries CKT-405, which is not in any circuit inventory.",
    ]);
  });

  it("check exits 1 on a warning, 0 when clean, and 2 for a diagram", async () => {
    await saveInventory();
    await save("Lab.cablemap.json", map(["CKT-404"]));
    const bad = await run("check", "Lab.cablemap.json");
    expect(bad.code).toBe(1);
    expect(bad.stdout).toContain("Lab.cablemap.json: C-1 carries CKT-404, which is not in any circuit inventory.");
    expect(JSON.parse((await run("check", "Lab.cablemap.json", "--json")).stdout)).toMatchObject({ ok: false, kind: "cablemaps", path: "Lab.cablemap.json" });
    await save("Clean.cablemap.json", emptyCableMap("Clean"));
    expect(await run("check", "Clean.cablemap.json")).toMatchObject({ code: 0, stdout: "No problems.\n" });
    expect((await run("check", "Notes.mmd")).code).toBe(2);
    expect((await run("check")).code).toBe(2);
    expect(await run("check", "Gone.cablemap.json")).toMatchObject({ code: 1, stdout: "" });
  });

  it("impact prints what depends on a cable, and refuses a bad kind, a missing name, and a shared one", async () => {
    const doc = map(["CKT-404", "", ""]);
    doc.runs[1]!.label = "Twin";
    doc.runs[2]!.label = "Twin";
    await save("Lab.cablemap.json", doc);
    const found = await run("impact", "cable", "Lab.cablemap.json", "C-1");
    expect(found.code).toBe(0);
    expect(found.stdout).toMatch(/^C-1 · .*Lab\.cablemap\.json/);
    expect(found.stdout).toMatch(/Circuits \(1\)\n {2}CKT-404 .*in no circuit inventory/);
    expect(JSON.parse((await run("impact", "cable", "Lab.cablemap.json", "C-1", "--json")).stdout)).toMatchObject({ ok: true, subject: { id: "run-0" } });
    expect(await run("impact", "shelf", "Lab.cablemap.json", "C-1")).toMatchObject({ code: 1, stderr: expect.stringContaining("kind must be one of") });
    expect(await run("impact", "cable", "Lab.cablemap.json", "C-9")).toMatchObject({ code: 1, stderr: expect.stringContaining("no cable named C-9") });
    expect(await run("impact", "cable", "Lab.cablemap.json", "Twin")).toMatchObject({ code: 1, stderr: expect.stringContaining("Send its row id") });
    expect((await run("impact", "cable", "Lab.cablemap.json")).code).toBe(2);
  });

  it("impact takes several items as one outage, and writes a change runbook draft", async () => {
    await save("Lab.cablemap.json", map(["CKT-404", "", ""]));
    const both = ["impact", "cable", "Lab.cablemap.json", "C-1", "+", "cable", "Lab.cablemap.json", "run-1"];
    const found = await run(...both, "--json");
    expect(JSON.parse(found.stdout)).toMatchObject({ subjects: [{ id: "run-0" }, { id: "run-1" }] });
    expect((await run(...both, "+")).code).toBe(2);
    const draft = [...both, "--runbook", "Changes/Swap.runbook.json"];
    expect(await run(...draft)).toMatchObject({ code: 1, stdout: "" });
    const writer = await request(server).post("/api/tokens").set(json).send({ name: "writer", scope: "read-write" });
    flags = [...flags.slice(0, 3), writer.body.token];
    const made = await run(...draft);
    expect(made).toMatchObject({ code: 0, stdout: expect.stringMatching(/^Created Changes\/Swap\.runbook\.json with \d+ steps\.\n$/) });
    expect(await run(...draft)).toMatchObject({ code: 1, stderr: expect.stringContaining("already exists") });
  });

  it("trace prints each hop, and exits 1 when no cable matches", async () => {
    await save("Lab.cablemap.json", map([""]));
    const found = await run("trace", "Lab.cablemap.json", "C-1");
    expect(found.code).toBe(0);
    expect(found.stdout.split("\n").map((line) => line.split(":")[0])).toEqual(["Source", "Cable", "Destination", ""]);
    const missing = await run("trace", "Lab.cablemap.json", "Nope", "--json");
    expect(missing.code).toBe(1);
    expect(JSON.parse(missing.stdout)).toMatchObject({ ok: false, steps: [], warning: expect.stringContaining("No cable matches") });
    expect((await run("trace", "Lab.cablemap.json")).code).toBe(2);
  });

  it("trace --strand follows a fiber strand through its splices", async () => {
    const cable = (id: string, label: string, from: string, to: string) => ({ id, label, media: "OS2", connector: "LC", strands: 12, sourcePanel: from, destinationPanel: to });
    const splice = (id: string, strand: number, loss: string) => ({
      id, closureId: "c1", tray: "1", slot: String(strand), fromTrunk: "a", fromStrand: strand, toTrunk: "b", toStrand: strand, type: "Fusion", loss, notes: "",
    });
    const doc = {
      ...emptyCableMap("Fiber"),
      trunks: [cable("a", "Feed-A", "MDF", "Vault-1"), cable("b", "Feed-B", "Vault-1", "IDF"), cable("x", "Twin", "", ""), cable("y", "Twin", "", "")],
      closures: [{ id: "c1", label: "Vault-1", kind: "Vault", building: "", room: "", location: "", cables: ["a", "b"], notes: "" }],
      splices: [splice("s1", 1, "0.05"), splice("s2", 2, "")],
    };
    await save("Fiber.cablemap.json", doc);
    const trace = (...args: string[]) => run("trace", "Fiber.cablemap.json", ...args);
    const spliced = await trace("feed-a", "--strand", "1");
    expect(spliced.code, spliced.stderr).toBe(0);
    const lines = spliced.stdout.trim().split("\n");
    expect(lines.map((line) => line.split(":")[0])).toEqual(["A end", "Strand", "Splice", "Strand", "Z end", "1 splice · Splice loss 0.05 dB."]);
    expect([lines[0], lines[2], lines[4]].join()).toMatch(/MDF.*Vault-1.*IDF/);
    expect((await trace("Feed-A", "--strand", "2")).stdout).toContain("1 splice · No splice on this path has a loss yet.");
    const body = JSON.parse((await trace("a", "--strand", "1", "--json")).stdout) as { hops: Record<string, unknown>[] };
    expect(body).toMatchObject({ ok: true, cable: "Feed-A", cableId: "a", strand: 1, splices: 1, totalLoss: 0.05, lossCount: 1, warning: null });
    expect(body.hops[1]).toEqual({ kind: "strand", trunkId: "a", cable: "Feed-A", strand: 1, colors: expect.any(String), status: expect.any(String), circuit: "" });
    const dark = await trace("Feed-B", "--strand", "9");
    expect(dark).toMatchObject({ code: 0 });
    expect(dark.stdout).toMatch(/0 splices\n$/);
    expect(await trace("Feed-C", "--strand", "1")).toMatchObject({ code: 1, stderr: expect.stringContaining("no fiber cable named Feed-C") });
    expect(await trace("Feed-A", "--strand", "13")).toMatchObject({ code: 1, stderr: expect.stringContaining("Choose a strand from 1 to 12.") });
    expect(await trace("Twin", "--strand", "1")).toMatchObject({ code: 1, stderr: expect.stringContaining("Send its row id") });
    expect((await trace("Feed-A", "--strand", "x")).code).toBe(2);
  });

  it("next-free lists free prefixes without writing the plan", async () => {
    const { emptyIpPlan } = await import("../src/ipplans/model.js");
    await save("Plan.ipplan.json", emptyIpPlan("Plan"));
    const before = await fs.readFile(path.join(dir, "Plan.ipplan.json"), "utf8");
    expect(await run("next-free", "Plan.ipplan.json", "10.20.0.0/16", "/24", "--count", "2")).toMatchObject({ code: 0, stdout: "10.20.0.0/24\n10.20.1.0/24\n" });
    expect(JSON.parse((await run("next-free", "Plan.ipplan.json", "10.20.0.0/16", "24", "--vrf", "guest", "--json")).stdout)).toMatchObject({ ok: true, vrf: "guest", length: 24 });
    expect((await run("next-free", "Plan.ipplan.json", "10.20.0.0/16", "24", "--count", "99")).stderr).toContain("count must be from 1 to 64");
    expect((await run("next-free", "Plan.ipplan.json", "10.20.0.0/16")).code).toBe(2);
    expect(await fs.readFile(path.join(dir, "Plan.ipplan.json"), "utf8")).toBe(before);
  });

  it("free-ports and rack-space list what the rack elevation has room for", async () => {
    const { blankRow, emptyRackElevation } = await import("../src/racks/model.js");
    const port = (name: string, status: string) => ({ ...blankRow("ports", name), rack: "R1", device: "sw1", name, status, type: "RJ45", speed: "1G" });
    await save("Hall.racks.json", {
      ...emptyRackElevation("Hall"),
      racks: [{ ...blankRow("racks", "r1"), name: "R1", heightU: "4", powerBudget: "500" }],
      devices: [{ ...blankRow("devices", "d1"), rack: "R1", name: "sw1", position: "1", role: "Switch", powerTypical: "100" }],
      ports: [port("Gi1/0/1", "Free"), port("Gi1/0/2", "Reserved")],
    });
    expect((await run("free-ports", "Hall.racks.json", "--device", "sw1")).stdout).toBe("R1 sw1 Gi1/0/1 · RJ45, 1G\nLeft out by status, with nothing recorded on them: 1 Reserved.\n");
    expect((await run("rack-space", "Hall.racks.json", "2", "--full-depth", "--power", "300")).stdout).toBe(
      "R1 · U2 to U4 · 3U free\n  Power budget: 100 W left · PDU feeds: Not recorded · Weight: Not recorded · Outlets: Not recorded\n",
    );
    expect((await run("rack-space", "Hall.racks.json", "4")).stdout).toBe("(no gap that size)\n");
    expect(JSON.parse((await run("rack-space", "Hall.racks.json", "1", "--json")).stdout)).toMatchObject({ ok: true, total: 1 });
    expect((await run("rack-space", "Hall.racks.json")).code).toBe(2);
    expect((await run("free-ports", "Plan.ipplan.json")).code).toBe(2);
  });
});
