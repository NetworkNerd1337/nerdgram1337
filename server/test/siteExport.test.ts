import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { execFileSync } from "node:child_process";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap } from "../src/cableMap/model.js";
import { main } from "../src/cli.js";
import { readZip } from "../src/diagramImport/zip.js";
import { normalizeCircuitInventory } from "../src/circuits/model.js";
import { normalizeIpPlan } from "../src/ipplans/model.js";
import { blankRow, emptyRackElevation, type RackDevice } from "../src/racks/model.js";
import { closeRenderer } from "../src/renderDiagram.js";
import { blankStep, emptyRunbook } from "../src/runbooks/model.js";
import { emptyRowChoice, emptySite, type SiteDocument, type SiteLink } from "../src/sites/model.js";
import { makeTempDataDir } from "./helpers.js";
import { otherSite, sharedInventory, sharedPlan } from "./siteTestData.js";

const json = { "Content-Type": "application/json" };
const DIAGRAM = "flowchart LR\n  A[Core] --> B[Edge]\n";

/** Exports through the API and the CLI. The copies are made by the built client, so run `npm run build` first. */
describe("site package export", () => {
  let dir = "";
  let cleanup = async () => {};
  let server: http.Server;
  let url = "";
  let token = "";

  beforeEach(async () => {
    ({ dir, cleanup } = await makeTempDataDir());
    const app = createApp();
    token = (await request(app).post("/api/tokens").set(json).send({ name: "t", scope: "read-write" })).body.token;
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    await cleanup();
  });
  afterAll(() => closeRenderer());

  const write = async (file: string, content: unknown) => {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  };
  const site = (name: string, links: (string | SiteLink)[]): SiteDocument => ({ ...emptySite(name), links: links.map((link) => (typeof link === "string" ? { path: link } : link)) });

  async function exported(file: string, query: Record<string, string> = {}) {
    const answer = await fetch(`${url}/api/v1/sites/export?${new URLSearchParams({ path: file, ...query })}`, { headers: { Authorization: `Bearer ${token}` } });
    const bytes = Buffer.from(await answer.arrayBuffer());
    expect(answer.status, bytes.subarray(0, 300).toString("utf8")).toBe(200);
    const files = new Map(query.format === "tar.gz" ? [] : readZip(bytes).map((entry) => [entry.name, Buffer.from(entry.bytes)] as const));
    const text = (name: string) => files.get(name)?.toString("utf8") ?? "";
    return { answer, bytes, files, names: [...files.keys()].sort(), text, manifest: files.size > 0 ? JSON.parse(text([...files.keys()].find((name) => name.endsWith("/manifest.json"))!)) : null };
  }

  /** Every file in the library with its bytes and time, to show that an export changed none. */
  async function snapshot(): Promise<string[]> {
    const names = (await fs.readdir(dir, { recursive: true })).filter((name) => !name.startsWith(".meta"));
    return Promise.all(names.sort().map(async (name) => {
      const stat = await fs.stat(path.join(dir, name));
      return `${name} ${stat.isFile() ? `${stat.mtimeMs} ${await fs.readFile(path.join(dir, name), "base64")}` : "folder"}`;
    }));
  }

  async function everyKind(): Promise<SiteDocument> {
    const map = emptyCableMap("Core");
    const run = blankRun("r1");
    map.runs = [{ ...run, label: "C-1", source: { ...run.source, rack: "R1", panel: "PP-A", port: "1" }, destination: { ...run.destination, rack: "R2", panel: "PP-B", port: "1" } }];
    const racks = emptyRackElevation("Core");
    racks.racks = [{ ...(blankRow("racks", "r1") as (typeof racks.racks)[number]), name: "R1", heightU: "12" }];
    racks.devices = [{ ...(blankRow("devices", "d1") as RackDevice), rack: "R1", position: "10", heightU: "1", name: "lab-sw-1" }];
    const change = emptyRunbook("Core");
    change.fields.changeNumber = "CHG-1";
    change.steps = [{ ...blankStep("s1", "Implementation"), task: "Move the uplink", target: "Lab/Core.mmd" }];
    // One name for every type, and a folder with the same name in other letter case.
    await write("Lab/Core.mmd", DIAGRAM);
    await write("Lab/Core.cablemap.json", map);
    await write("Lab/Core.racks.json", racks);
    await write("Lab/Core.circuits.json", sharedInventory());
    await write("Lab/Core.ipplan.json", sharedPlan());
    await write("Lab/Core.runbook.json", change);
    await write("lab2/core.mmd", DIAGRAM);
    return site("Lab A", ["Lab/Core.mmd", "Lab/Core.cablemap.json", "Lab/Core.racks.json", "Lab/Core.circuits.json", "Lab/Core.ipplan.json", "Lab/Core.runbook.json", "lab2/core.mmd"]);
  }

  it("puts common copies beside every type, the same in both formats, and changes nothing in the library", async () => {
    await write("Lab.site.json", await everyKind());
    const before = await snapshot();
    const { answer, names, files, text, manifest } = await exported("Lab.site.json");
    expect(answer.headers.get("content-type")).toBe("application/zip");
    expect(names).toEqual(
      [
        "index.html",
        "manifest.json",
        "documents/Lab/Core.mmd",
        "documents/Lab/Core.pdf",
        "documents/Lab/Core.png",
        "documents/Lab/Core.html",
        "documents/Lab/Core.cablemap.json",
        "documents/Lab/Core-cable-map.pdf",
        "documents/Lab/Core-cable-map.png",
        "documents/Lab/Core-cable-map-panels.png",
        "documents/Lab/Core-cable-map.csv",
        "documents/Lab/Core.racks.json",
        "documents/Lab/Core-racks.pdf",
        "documents/Lab/Core-racks.png",
        "documents/Lab/Core-racks.csv",
        "documents/Lab/Core.circuits.json",
        "documents/Lab/Core-circuits.pdf",
        "documents/Lab/Core-circuits.csv",
        "documents/Lab/Core.ipplan.json",
        "documents/Lab/Core-ip-plan.pdf",
        "documents/Lab/Core-ip-plan.csv",
        "documents/Lab/Core.runbook.json",
        "documents/Lab/Core-runbook.pdf",
        "documents/Lab/Core-runbook.csv",
        "documents/lab2/core.mmd",
        "documents/lab2/core.pdf",
        "documents/lab2/core.png",
        "documents/lab2/core.html",
      ]
        .map((name) => `Lab A/${name}`)
        .sort(),
    );
    for (const [name, data] of files) {
      if (name.endsWith(".pdf")) expect(data.subarray(0, 5).toString("latin1"), name).toBe("%PDF-");
      if (name.endsWith(".png")) expect([...data.subarray(0, 4)], name).toEqual([0x89, 0x50, 0x4e, 0x47]);
    }
    // An original is the saved file, byte for byte.
    expect(text("Lab A/documents/Lab/Core.mmd")).toBe(DIAGRAM);
    expect(files.get("Lab A/documents/Lab/Core.ipplan.json")).toEqual(await fs.readFile(path.join(dir, "Lab/Core.ipplan.json")));
    expect(text("Lab A/documents/Lab/Core-cable-map.csv")).toContain("PP-A");
    expect(text("Lab A/documents/Lab/Core-runbook.csv")).toContain("Move the uplink");
    expect(manifest).toMatchObject({ kind: "nerdgram.site-export", name: "Lab A", libraryPath: "Lab.site.json", leftOut: [] });
    expect(manifest.documents.map((item: { included: string }) => item.included)).toEqual(Array(7).fill("whole"));
    // Every file the manifest and the page name is in the archive, and the page asks no other host for anything.
    for (const item of manifest.documents) for (const file of item.files) expect(names).toContain(`Lab A/${file.path}`);
    const index = text("Lab A/index.html");
    for (const [, href] of index.matchAll(/href="([^"#]+)"/g)) expect(names).toContain(`Lab A/${decodeURIComponent(href!)}`);
    for (const name of names.filter((item) => item.endsWith(".html"))) expect(text(name), name).not.toMatch(/(src|href)="(https?:)?\/\/|@import|url\((['"]?)https?:/);

    const tar = await exported("Lab.site.json", { format: "tar.gz" });
    expect(tar.answer.headers.get("content-type")).toBe("application/gzip");
    const listed = execFileSync("tar", ["-tzf", "-"], { input: tar.bytes, encoding: "utf8" }).trim().split("\n").sort();
    expect(listed).toEqual(names);
    expect(await snapshot()).toEqual(before);
  }, 120_000);

  it("holds nothing of another site in a document that is included in part", async () => {
    await write("WAN.circuits.json", sharedInventory());
    await write("Plan.ipplan.json", sharedPlan());
    await write("Lab A.racks.json", emptyRackElevation("Hall"));
    // Labels that a diagram reads from the shared inventory follow the same choice.
    await write("Core.mmd", '---\nnerdgram:\n  layers: true\n  circuitLabels: true\n  circuitInventories:\n    - WAN.circuits.json\n---\nflowchart LR\n  A --> B\n  %% nerdgram:tag A>B circuit:CKT-A1\n');
    const rows = emptyRowChoice(["Lab A"]);
    await write("Lab.site.json", site("Hall A", [{ path: "WAN.circuits.json", rows }, { path: "Plan.ipplan.json", rows }, "Lab A.racks.json", "Core.mmd"]));
    const { files, text, manifest } = await exported("Lab.site.json");
    for (const [name, data] of files) {
      if (/\.(png|pdf)$/.test(name)) continue;
      expect(data.toString("utf8").match(otherSite)?.[0], name).toBeUndefined();
    }
    const inventory = normalizeCircuitInventory(JSON.parse(text("Hall A/documents/WAN.circuits.json")));
    expect(inventory?.circuits.map((row) => row.circuitId)).toEqual(["CKT-A1", "CKT-A2"]);
    const plan = normalizeIpPlan(JSON.parse(text("Hall A/documents/Plan.ipplan.json")));
    expect(plan?.subnets).toHaveLength(2);
    expect(plan?.overlapApprovals).toHaveLength(1);
    expect(plan?.rackElevations).toEqual(["Lab A.racks.json"]);
    expect(manifest.documents.map((item: { included: string; rows?: object }) => [item.included, item.rows])).toEqual([
      ["partial", { circuits: 2 }],
      ["partial", { subnets: 2 }],
      ["whole", undefined],
      ["whole", undefined],
    ]);
  }, 120_000);

  it("names what has no copy or is missing, keeps the original, and adds HTML for other scripts", async () => {
    await write("Broken.mmd", "flowchart LR\n  A[[[ --> B\n");
    const inventory = sharedInventory();
    inventory.name = "回線";
    await write("回線.circuits.json", inventory);
    await write("Réseau 東京.mmd", "flowchart LR\n  A[東京] --> B[Café]\n");
    await write("Lab.site.json", site("東京 DC", ["Broken.mmd", "回線.circuits.json", "Réseau 東京.mmd", "Gone.mmd"]));
    const { answer, names, text, manifest } = await exported("Lab.site.json");
    expect(answer.headers.get("x-nerdgram-problems")).toBe("2");
    expect(names.filter((name) => name.includes("Broken"))).toEqual(["東京 DC/documents/Broken.mmd"]);
    expect(names).toEqual(expect.arrayContaining(["東京 DC/documents/回線-circuits.html", "東京 DC/documents/回線-circuits.csv", "東京 DC/documents/Réseau 東京.html"]));
    expect(text("東京 DC/documents/回線-circuits.html")).toContain("回線");
    expect(manifest.leftOut).toEqual([{ type: "diagram", libraryPath: "Gone.mmd", reason: "This document is not in the library." }]);
    expect(manifest.documents[0].problem).toContain("No copy could be made");
    const index = text("東京 DC/index.html");
    expect(index).toContain("Gone");
    expect(index).toContain("Broken");
  }, 120_000);

  it("leaves out the originals or adds the data files when asked", async () => {
    // Generated by the app, so its front matter names the data file as a real one does.
    const made = await request(server).post("/api/tokens").set(json).send({ name: "w", scope: "read-write" });
    const generated = await request(server)
      .post("/api/v1/generate")
      .set({ ...json, Authorization: `Bearer ${made.body.token}` })
      .send({ path: "Gen.mmd", text: "Local Device,Remote Device\nA,B\n", format: "csv" });
    expect(generated.status, JSON.stringify(generated.body)).toBeLessThan(300);
    await write("Lab.site.json", site("Lab", ["Gen.mmd"]));
    expect((await exported("Lab.site.json", { originals: "0" })).names).toEqual(["Lab/documents/Gen.html", "Lab/documents/Gen.pdf", "Lab/documents/Gen.png", "Lab/index.html", "Lab/manifest.json"]);
    expect((await exported("Lab.site.json", { data: "1" })).text("Lab/documents/Gen.csv")).toContain("Remote Device");
  }, 120_000);

  it("refuses a bad request, and shows and exports from the command line", async () => {
    await write("Core.mmd", DIAGRAM);
    await write("Lab.site.json", site("Lab", ["Core.mmd"]));
    await write("Holed.site.json", site("Holed", ["Core.mmd", "Gone.mmd"]));
    const status = async (query: Record<string, string>, auth = `Bearer ${token}`) =>
      (await fetch(`${url}/api/v1/sites/export?${new URLSearchParams(query)}`, { headers: { Authorization: auth } })).status;
    expect(await status({ path: "Lab.site.json", format: "rar" })).toBe(400);
    expect(await status({ path: "Core.mmd" })).toBe(400);
    expect(await status({ path: "Gone.site.json" })).toBe(404);
    expect(await status({ path: "../Lab.site.json" })).toBe(400);
    expect(await status({ path: "Lab.site.json" }, "")).toBe(401);

    const run = async (...args: string[]) => {
      let out = "";
      const add = (chunk: string) => void (out += chunk);
      return { code: await main([...args, "--url", url, "--token", token], { stdout: add, stderr: add, env: {} }), out: () => out };
    };
    const shown = await run("site", "show", "Holed.site.json");
    expect(shown.code).toBe(0);
    expect(shown.out()).toContain("Documents (2)");
    expect(shown.out()).toContain("not in the library");

    await write("Hall.racks.json", { kind: "nerdgram.racks", version: 1, name: "Hall" });
    await write("Plan.ipplan.json", { kind: "nerdgram.ipplan", version: 1, name: "Plan" });
    await write("Pair.site.json", site("Pair", ["Plan.ipplan.json", "Hall.racks.json"]));
    const missing = await run("site", "link", "Pair.site.json");
    expect(missing.out()).toContain("Plan.ipplan.json to Hall.racks.json");
    expect(missing.out()).toContain("Nothing to compare yet");
    expect((await run("site", "link", "Pair.site.json", "Plan.ipplan.json")).code).toBe(2);
    const linked = await run("site", "link", "Pair.site.json", "Plan.ipplan.json", "Hall.racks.json");
    expect(linked.code, linked.out()).toBe(0);
    expect(linked.out()).toContain("Linked Plan.ipplan.json to Hall.racks.json");
    expect((await run("site", "link", "Pair.site.json", "--suggested")).out()).toContain("Nothing to link.");
    expect((await run("site", "link", "Pair.site.json")).out()).toContain("is linked.");

    const target = path.join(dir, "..", `${path.basename(dir)}-out`);
    try {
      const zip = await run("site", "export", "Lab.site.json", "-o", path.join(target, "lab.zip"), "--no-originals");
      expect(zip.code, zip.out()).toBe(0);
      expect(readZip(await fs.readFile(path.join(target, "lab.zip"))).map((entry) => entry.name)).not.toContain("Lab/documents/Core.mmd");
      // A document left out is worth failing a script for, and the archive is still written.
      const holed = await run("site", "export", "Holed.site.json", "-o", path.join(target, "holed.tgz"), "--json");
      expect(holed.code).toBe(1);
      expect(JSON.parse(holed.out())).toMatchObject({ ok: false, format: "tar.gz", problems: 1 });
      expect((await fs.stat(path.join(target, "holed.tgz"))).size).toBeGreaterThan(0);
      expect((await run("site", "export", "Lab.site.json", "-o", path.join(target, "lab.7z"))).code).toBe(2);
      expect((await run("site", "export", "Core.mmd", "-o", path.join(target, "x.zip"))).code).toBe(2);
    } finally {
      await fs.rm(target, { recursive: true, force: true });
    }
  }, 120_000);
});
