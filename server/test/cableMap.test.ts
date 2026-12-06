import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { toCsv } from "../src/cableMap/csv.js";
import { addFiberTrunk, seriesFill, templateSingleIdf, validateMap } from "../src/cableMap/grid.js";
import { emptyCableMap, isCableMapPath } from "../src/cableMap/model.js";
import {
  parseCableLabels,
  parseNeighborDraft,
  parseNetbox,
  parseScheduleCsv,
  scheduleRows,
} from "../src/cableMap/parse.js";
import { connectionMermaid, hierarchyMarkdown, traceCable } from "../src/cableMap/views.js";
import { isDataFileName } from "../src/dataFiles.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const samples = path.join(root, "docs/samples/cables");

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

const json = { Host: HOST, "Content-Type": "application/json" };

async function sample(name: string): Promise<string> {
  return fs.readFile(path.join(samples, name), "utf8");
}

describe("cable map parsers", () => {
  it("reads TIA-606 labels and keeps a line that does not match", async () => {
    const parsed = parseCableLabels(await sample("labels.txt"));
    expect(parsed.errors).toEqual([]);
    expect(parsed.runs[0]).toMatchObject({
      label: "B1-F2-IDF3-R02-PP1-14",
      source: { building: "B1", floor: "F2", room: "IDF3", rack: "R02", panel: "PP1", port: "14" },
    });
    expect(parsed.runs[2]?.label).toBe("not a label");
    expect(parsed.warnings.some((warning) => warning.includes("not a label"))).toBe(true);
    expect(parseCableLabels("  \n").errors[0]).toMatch(/at least one/);
  });

  it("drafts switch links from CDP and interface descriptions", async () => {
    const parsed = parseNeighborDraft(await sample("cdp-neighbors.txt"), await sample("descriptions.txt"));
    expect(parsed.runs).toHaveLength(2);
    expect(parsed.runs[0]).toMatchObject({
      source: { panel: "leaf-a.example.net", port: "Gi1/0/1" },
      destination: { panel: "spine-a.example.net", port: "Gi1/0/48" },
    });
    expect(parsed.runs[0]?.notes).toMatch(/PP2-14 to IDF3/);
    expect(parsed.warnings.some((warning) => warning.includes("PP2-14"))).toBe(true);
    expect(parseNeighborDraft("hostname only", "").errors[0]).toMatch(/not CDP or LLDP/);
    expect(parseNeighborDraft("", "").errors[0]).toMatch(/Paste CDP or LLDP/);
  });

  it("reads a NetBox cable export", async () => {
    const parsed = parseNetbox(await sample("netbox.json"));
    expect(parsed.errors).toEqual([]);
    expect(parsed.runs[0]).toMatchObject({
      label: "C-014",
      media: "Cat6",
      status: "installed",
      source: { panel: "leaf-a.example.net", port: "Ethernet1" },
      destination: { panel: "PP1", port: "14" },
      length: "25 m",
    });
    expect(parsed.runs[1]).toMatchObject({ label: "F-001", media: "OM4", connector: "LC", status: "planned" });
    const csv = "label,termination_a,termination_b,type,status\nC-9,leaf-a.example.net:Ethernet2,PP1:9,cat6a,connected\n";
    expect(parseNetbox(csv).runs[0]?.destination.port).toBe("9");
    expect(parseNetbox("{").errors[0]).toMatch(/not valid JSON/);
    expect(parseNetbox("").errors[0]).toMatch(/Paste a NetBox/);
  });

  it("maps a cable schedule and round-trips CSV", async () => {
    const parsed = parseScheduleCsv(await sample("schedule.csv"));
    expect(parsed.errors).toEqual([]);
    expect(parsed.runs[0]).toMatchObject({
      label: "B1-2-IDF1-R01-PP1-1",
      source: { building: "B1", room: "IDF1", panel: "PP1", port: "1" },
      destination: { room: "Office", outlet: "W1-1" },
      notes: "Home run, blue",
      media: "Cat6",
    });
    const doc = emptyCableMap("Round trip");
    doc.runs = parsed.runs;
    const again = parseScheduleCsv(toCsv(scheduleRows(doc)));
    expect(again.runs.map((run) => run.label)).toEqual(parsed.runs.map((run) => run.label));
    expect(again.runs[0]?.notes).toBe("Home run, blue");
    expect(again.runs[0]?.destination.outlet).toBe("W1-1");
    expect(parseScheduleCsv("").errors[0]).toMatch(/Paste a cable schedule/);
    expect(parseScheduleCsv("nothing,useful\n").errors[0]).toMatch(/Choose which columns/);
  });

  it("validates, fills a series, and builds a fiber trunk", () => {
    const doc = templateSingleIdf();
    doc.runs[1] = { ...doc.runs[1]!, source: { ...doc.runs[0]!.source } };
    const warnings = validateMap(doc);
    expect(warnings.some((warning) => warning.message.includes("also used"))).toBe(true);
    const filled = seriesFill(doc, "source.port", 0, 3, "1");
    expect(filled.runs.slice(0, 3).map((run) => run.source.port)).toEqual(["1", "2", "3"]);
    const trunked = addFiberTrunk(emptyCableMap("Trunks"), {
      label: "MDF-IDF1",
      strands: 4,
      media: "OM4",
      connector: "LC",
      source: { room: "MDF", panel: "FPP1" },
      destination: { room: "IDF1", panel: "FPP1" },
    });
    expect(trunked.trunks).toHaveLength(1);
    expect(trunked.runs.map((run) => run.strand)).toEqual(["1", "2", "3", "4"]);
    expect(connectionMermaid(doc, "dark")).toContain("theme: dark");
    expect(connectionMermaid(doc, "light")).toContain("theme: neutral");
    expect(hierarchyMarkdown(doc)).toContain("## B1");
    expect(traceCable(doc, doc.runs[0]!.label).steps.length).toBeGreaterThan(0);
    expect(traceCable(doc, "").warning).toMatch(/Choose a cable/);
  });
});

describe("cable map files stay apart from diagrams", () => {
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("saves, reopens, conflicts, and restores without touching .mmd files", async () => {
    const diagram = "flowchart LR\n  a-->b\n";
    const createdDiagram = await request(api).put("/api/file").set(json).send({ path: "Welcome.mmd", content: diagram });
    expect(createdDiagram.status).toBe(200);

    const doc = templateSingleIdf();
    const saved = await request(api).put("/api/cablemaps/file").set(json).send({ path: "Sites/Single IDF.cablemap.json", document: doc });
    expect(saved.status).toBe(200);
    expect(saved.body.path).toBe("Sites/Single IDF.cablemap.json");
    expect(isCableMapPath(saved.body.path)).toBe(true);
    expect(isDataFileName(saved.body.path)).toBe(false);

    const tree = await request(api).get("/api/tree").set("Host", HOST);
    expect(JSON.stringify(tree.body)).not.toContain("cablemap");
    expect(JSON.stringify(tree.body)).toContain("Welcome.mmd");

    const listed = await request(api).get("/api/cablemaps").set("Host", HOST);
    expect(listed.body.maps.map((map: { path: string }) => map.path)).toEqual(["Sites/Single IDF.cablemap.json"]);

    const opened = await request(api).get("/api/cablemaps/file").query({ path: saved.body.path }).set("Host", HOST);
    expect(opened.body.document.runs).toHaveLength(doc.runs.length);
    expect(opened.body.hash).toBe(saved.body.hash);

    const stale = await request(api).put("/api/cablemaps/file").set(json).send({
      path: saved.body.path,
      document: { ...opened.body.document, name: "Other" },
      expectedHash: "stale",
    });
    expect(stale.status).toBe(409);

    const forced = await request(api).put("/api/cablemaps/file").set(json).send({
      path: saved.body.path,
      document: { ...opened.body.document, name: "Renamed map" },
      force: true,
    });
    expect(forced.status).toBe(200);

    const diagramAfter = await request(api).get("/api/file").query({ path: "Welcome.mmd" }).set("Host", HOST);
    expect(diagramAfter.body.content).toBe(diagram);

    await request(api).post("/api/favorites/toggle").set(json).send({ path: saved.body.path });
    const trashed = await request(api).delete("/api/cablemaps/file").set(json).send({ path: saved.body.path });
    expect(trashed.status).toBe(200);
    expect(trashed.body.kind).toBe("cablemap");
    const gone = await request(api).get("/api/cablemaps").set("Host", HOST);
    expect(gone.body.maps).toEqual([]);

    const restored = await request(api).post("/api/trash/restore").set(json).send({ id: trashed.body.id });
    expect(restored.status).toBe(200);
    expect(restored.body.path).toBe(saved.body.path);
    const back = await request(api).get("/api/cablemaps/file").query({ path: saved.body.path }).set("Host", HOST);
    expect(back.body.document.name).toBe("Renamed map");
    const diagramStill = await request(api).get("/api/file").query({ path: "Welcome.mmd" }).set("Host", HOST);
    expect(diagramStill.body.content).toBe(diagram);

    const exported = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Welcome",
      mermaid: connectionMermaid(doc, "light"),
    });
    expect(exported.status).toBe(201);
    expect(exported.body.path).not.toBe("Welcome.mmd");
    expect(exported.body.path.endsWith(".mmd")).toBe(true);
    const original = await request(api).get("/api/file").query({ path: "Welcome.mmd" }).set("Host", HOST);
    expect(original.body.content).toBe(diagram);
  });
});
