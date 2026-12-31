import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { neutralizeFormula, toCsv } from "../src/cableMap/csv.js";
import { addFiberTrunk, fillDownVisible, pasteVisible, seriesFill, templateSingleIdf, validateMap } from "../src/cableMap/grid.js";
import { blankRun, emptyCableMap, isCableMapPath, runId } from "../src/cableMap/model.js";
import {
  documentCsvRows,
  parseCableLabels,
  parseNeighborDraft,
  parseNetbox,
  parseScheduleCsv,
} from "../src/cableMap/parse.js";
import { sanitizeSvg } from "../src/cableMap/sanitizeSvg.js";
import { connectionMermaid, hierarchyLabel, hierarchySvg, hierarchyTree, rackLayout, traceCable } from "../src/cableMap/views.js";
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
    expect(parsed.runs[0]?.source.side).toBe("interface");
    expect(parsed.runs[0]?.destination.side).toBe("front");
    expect(parsed.runs[1]).toMatchObject({ label: "F-001", media: "OM4", connector: "LC", status: "planned" });
    expect(parsed.runs[1]?.source.side).toBe("rear");
    expect(parsed.runs[1]?.destination.side).toBe("rear");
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
    doc.runs[0] = { ...doc.runs[0]!, label: "  spaced label  ", notes: "keep  spaces" };
    doc.trunks = [{ id: "trunk-1", label: "MDF-IDF1", media: "OM4", connector: "LC", strands: 6, sourcePanel: "FPP1", destinationPanel: "FPP2" }];
    const again = parseScheduleCsv(toCsv(documentCsvRows(doc)));
    expect(again.runs.map((run) => run.label)).toEqual(doc.runs.map((run) => run.label));
    expect(again.runs[0]?.notes).toBe("keep  spaces");
    expect(again.runs[0]?.label).toBe("  spaced label  ");
    expect(again.runs[0]?.destination.outlet).toBe("W1-1");
    expect(again.trunks).toEqual(doc.trunks);
    const tabs = ["Cable ID", "Source room", "Notes"].join("\t") + "\n" + ["C-1", "IDF1", "from a sheet"].join("\t") + "\n";
    expect(parseScheduleCsv(tabs).runs[0]).toMatchObject({ label: "C-1", source: { room: "IDF1" }, notes: "from a sheet" });
    expect(toCsv([["=1+1"], ["+cmd"], ["-5"], ["+1"], ["-"], ["@sum"]])).toContain("'=1+1");
    expect(neutralizeFormula("-5")).toBe("-5");
    expect(neutralizeFormula("+1")).toBe("+1");
    expect(neutralizeFormula("-")).toBe("-");
    expect(neutralizeFormula("=1+1")).toBe("'=1+1");
    const guarded = parseScheduleCsv(toCsv([["Cable ID", "Notes"], ["-5", "'-5"], ["=1+1", "ok"]]));
    expect(guarded.runs.map((run) => run.label)).toEqual(["-5", "=1+1"]);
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
    expect(hierarchyTree(doc).children.map((item) => item.label)).toContain("B1");
    expect(traceCable(doc, doc.runs[0]!.label).steps.length).toBeGreaterThan(0);
    expect(traceCable(doc, "").warning).toMatch(/Choose a cable/);
    const attack = '<img src=x onerror="alert(1)">';
    const hostile = emptyCableMap("Plant");
    const run = blankRun(runId(0));
    run.source = { ...run.source, building: "B1", room: attack, rack: "R01", panel: "PP1", port: "1" };
    run.label = attack;
    hostile.runs = [run];
    // Labels are plain text: Markmap draws them as SVG text and never parses them.
    const tree = hierarchyTree(hostile);
    const labels = (item: { label: string; children: { label: string; children: never[] }[] }): string[] => [item.label, ...item.children.flatMap((child) => labels(child as never))];
    expect(labels(tree as never)).toContain(attack);
    expect(labels(tree as never)).toContain(`1 — ${attack}`);
    expect(hierarchyLabel("  ![pix](http://evil.example/pix.png)\u0007\u007f ")).toBe("![pix](http://evil.example/pix.png)");
    expect(hierarchyLabel("\u0000\u001f")).toBe("");
    const grouped = emptyCableMap("Grouped");
    grouped.name = "";
    const first = blankRun(runId(0));
    first.label = "C-1";
    first.source = { ...first.source, building: "B1", room: "MDF", rack: "R01", panel: "PP1", port: "1" };
    const second = blankRun(runId(1));
    second.label = "C-2";
    second.source = { ...second.source, building: "B1", room: "MDF", rack: "R01", panel: "PP1", port: "2" };
    const loose = blankRun(runId(2));
    loose.label = "";
    grouped.runs = [first, second, loose];
    const plant = hierarchyTree(grouped);
    expect(plant.label).toBe("Cable plant");
    expect(plant.id).toBe("h");
    const b1 = plant.children[0]!;
    expect(b1.label).toBe("B1");
    const panel = b1.children[0]!.children[0]!.children[0]!;
    expect(panel.label).toBe("PP1");
    expect(panel.children.map((item) => item.label)).toEqual(["1 — C-1", "2 — C-2"]);
    expect(panel.children.map((item) => item.id)).toEqual([`${panel.id}/0`, `${panel.id}/1`]);
    const site = plant.children[1]!;
    expect([site.label, site.children[0]!.label, site.children[0]!.children[0]!.label, site.children[0]!.children[0]!.children[0]!.label]).toEqual(["Site", "Room", "Rack", "Panel"]);
    expect(site.children[0]!.children[0]!.children[0]!.children[0]!.label).toBe(`port — ${loose.id}`);
    const ids = new Set<string>();
    const walk = (item: { id: string; children: unknown[] }) => {
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);
      for (const child of item.children) walk(child as never);
    };
    walk(plant);
    expect(hierarchyTree(emptyCableMap("Empty")).children).toEqual([{ id: "h/empty", label: "No cable runs yet", children: [] }]);
    const kept = parseScheduleCsv("Cable ID,Notes\n# trunks,still here\nC-2,ok\n");
    expect(kept.runs.map((run) => run.label)).toEqual(["# trunks", "C-2"]);
    const svg = sanitizeSvg(`${hierarchySvg(hostile)}<foreignObject><img src=x onerror="alert(1)"></foreignObject>`);
    expect(svg).not.toMatch(/<foreignObject/i);
    expect(svg).not.toMatch(/<img/i);
    expect(svg).not.toMatch(/<[^>]*\sonerror\s*=/i);
    const broken = [
      "<svg><script>alert(1)</script ></svg>",
      "<svg><scr<script></script>ipt>alert(1)</script></svg>",
      '<svg><g ononclick="x" click="y"/></svg>',
    ];
    for (const sample of broken) {
      const cleaned = sanitizeSvg(sample).toLowerCase();
      expect(cleaned, sample).not.toContain("<script");
      expect(cleaned, sample).not.toMatch(/\son[a-z]+\s*=/);
    }
    const idf1 = blankRun("a");
    idf1.source = { ...idf1.source, room: "IDF1", panel: "PP1", port: "1" };
    idf1.destination = { ...idf1.destination, room: "Office", panel: "PP9", port: "1" };
    idf1.label = "A";
    const idf2 = blankRun("b");
    idf2.source = { ...idf2.source, room: "IDF2", panel: "PP1", port: "1" };
    idf2.destination = { ...idf2.destination, room: "Office", panel: "PP8", port: "1" };
    idf2.label = "B";
    const onward = blankRun("c");
    onward.source = { ...onward.source, room: "Office", panel: "PP9", port: "1" };
    onward.destination = { ...onward.destination, room: "Closet", panel: "PP1", port: "2" };
    onward.label = "C";
    const traced = traceCable({ ...emptyCableMap("Trace"), runs: [idf2, idf1, onward] }, "A");
    expect(traced.steps.map((step) => step.runId)).toEqual(["a", "a", "a", "c", "c", "c"]);
    expect(traced.steps.some((step) => step.runId === "b")).toBe(false);
  });

  it("lists a cable at both ends in the hierarchy, and names each port once in a trace", () => {
    const doc = emptyCableMap("Plant");
    const run = blankRun(runId(0));
    run.label = "C-1";
    run.source = { ...run.source, building: "B1", room: "MDF", rack: "R01", panel: "PP1", port: "1" };
    run.destination = { ...run.destination, room: "Office", outlet: "WO-7" };
    doc.runs = [run];
    const building = hierarchyTree(doc).children;
    expect(building.map((item) => item.label)).toEqual(["B1"]);
    expect(building[0]!.children.map((item) => item.label)).toEqual(["MDF", "Office"]);
    expect(hierarchySvg(doc)).toContain("WO-7 — C-1");
    expect(traceCable(doc, "C-1").steps.map((step) => `${step.place} | ${step.detail}`)).toEqual([
      "B1 MDF R01 PP1 | Port 1",
      expect.stringContaining("C-1"),
      "Office | Outlet WO-7",
    ]);
  });

  it("merges a shared panel, draws the full rack, and pastes visible rows", () => {
    const first = blankRun("a");
    first.label = "C-1";
    first.source = { ...first.source, building: "B1", room: "IDF1", rack: "R1", panel: "PP1", port: "1" };
    first.destination = { ...first.destination, room: "Office", outlet: "W1" };
    const second = blankRun("b");
    second.label = "C-2";
    second.source = { ...second.source, building: "B1", room: "IDF1", rack: "R1", panel: "PP1", port: "2" };
    second.destination = { ...second.destination, room: "Office", panel: "PP2", port: "1" };
    const doc = { ...emptyCableMap("Merge"), panelSize: 4, runs: [second, first] };
    const mermaid = connectionMermaid(doc, "light");
    expect(mermaid.match(/n\d+\[/g)).toHaveLength(3);
    const panels = rackLayout(doc);
    const shared = panels.find((panel) => panel.panel === "PP1");
    expect(shared?.ports.map((port) => port.port)).toEqual(["1", "2", "3", "4"]);
    expect(shared?.ports.find((port) => port.port === "3")?.status).toBe("open");
    expect(panels.some((panel) => panel.panel === "W1")).toBe(true);
    const visible = ["b", "a"];
    const pasted = pasteVisible(doc, ["label", "source.port"], visible, "b", 0, "C-9\t9\nC-8\t8");
    expect(pasted.runs.find((run) => run.id === "b")).toMatchObject({ label: "C-9", source: { port: "9" } });
    expect(pasted.runs.find((run) => run.id === "a")).toMatchObject({ label: "C-8", source: { port: "8" } });
    const filled = fillDownVisible(pasted, "media", visible, "b", "Cat6", []);
    expect(filled.runs.map((run) => run.media)).toEqual(["Cat6", "Cat6"]);
  });

  it("rejects an open quote, maps smf to fiber, and reads a NetBox trace", () => {
    expect(parseScheduleCsv('Cable ID,Source panel\n"C-1,PP1\n').errors[0]).toMatch(/quote/i);
    const smf = parseNetbox(JSON.stringify({
      results: [{
        label: "F-2",
        type: "smf",
        color: "aa1409",
        a_terminations: [{ object: { name: "1", device: { name: "FPP1" } } }],
        b_terminations: [{ object: { name: "1", device: { name: "FPP2" } } }],
      }],
    }));
    expect(smf.runs[0]).toMatchObject({ media: "OS2", connector: "LC", color: "#aa1409" });
    const trace = parseNetbox(JSON.stringify({
      trace: [[
        { object_type: "dcim.interface", object: { name: "Eth1", device: { name: "leaf-a.example.net" } } },
        { object_type: "dcim.cable", object: { label: "C-20", type: "smf" } },
        { object_type: "dcim.frontport", object: { name: "20", device: { name: "PP1" } } },
      ]],
    }));
    expect(trace.errors).toEqual([]);
    expect(trace.runs[0]).toMatchObject({
      label: "C-20",
      connector: "LC",
      source: { panel: "leaf-a.example.net", port: "Eth1" },
      destination: { panel: "PP1", port: "20" },
    });
    const bare = parseNetbox(JSON.stringify([
      [
        { url: "http://netbox.example/api/dcim/interfaces/1/", name: "Eth1", device: { name: "leaf-a.example.net" } },
        { url: "http://netbox.example/api/dcim/cables/20/", label: "C-20", type: "smf" },
        { url: "http://netbox.example/api/dcim/front-ports/20/", name: "20", device: { name: "PP1" } },
      ],
    ]));
    expect(bare.errors).toEqual([]);
    expect(bare.runs[0]).toMatchObject({ label: "C-20", source: { panel: "leaf-a.example.net", port: "Eth1" }, destination: { panel: "PP1", port: "20" } });
    const modern = parseNetbox(JSON.stringify([
      {
        origin: { object_type: "dcim.interface", object: { name: "Eth1", device: { name: "leaf-a.example.net" } } },
        destination: { object_type: "dcim.frontport", object: { name: "20", device: { name: "PP1" } } },
        cable: { id: 20, label: "C-20", type: "smf", a_terminations: [], b_terminations: [] },
      },
    ]));
    expect(modern.errors).toEqual([]);
    expect(modern.runs[0]).toMatchObject({ label: "C-20", source: { panel: "leaf-a.example.net", port: "Eth1" }, destination: { panel: "PP1", port: "20" } });
    const nested = parseNetbox(JSON.stringify([[
      { url: "http://netbox.example/api/dcim/interfaces/1/", name: "Eth1", device: { name: "leaf-a.example.net" } },
      { url: "http://netbox.example/api/dcim/cables/21/", label: "C-21", type: "cat6", a_terminations: [{ object: { name: "Eth1", device: { name: "leaf-a.example.net" } } }], b_terminations: [] },
      { url: "http://netbox.example/api/dcim/front-ports/21/", name: "21", device: { name: "PP1" } },
    ]]));
    expect(nested.errors).toEqual([]);
    expect(nested.runs[0]).toMatchObject({ label: "C-21", source: { port: "Eth1" }, destination: { port: "21" } });
    const grouped = parseNetbox(JSON.stringify([
      [
        [{ url: "http://netbox.example/api/dcim/interfaces/1/", name: "Eth1", device: { name: "leaf-a.example.net" } }],
        { url: "http://netbox.example/api/dcim/cables/33/", label: "C-33", type: "smf", length: 12, length_unit: { value: "m", label: "Meters" }, color: "2196f3" },
        [
          { url: "http://netbox.example/api/dcim/front-ports/20/", name: "20", device: { name: "PP1" } },
          { url: "http://netbox.example/api/dcim/front-ports/21/", name: "21", device: { name: "PP1" } },
        ],
      ],
    ]));
    expect(grouped.errors).toEqual([]);
    expect(grouped.runs).toHaveLength(2);
    expect(grouped.runs[0]).toMatchObject({ label: "C-33", length: "12 m", color: "#2196f3", source: { panel: "leaf-a.example.net", port: "Eth1" }, destination: { panel: "PP1", port: "20" } });
    expect(grouped.runs[1]).toMatchObject({ destination: { port: "21" } });
    expect(grouped.warnings.some((warning) => warning.includes("more than one end"))).toBe(true);
  });

  it("keeps a few thousand runs inside the 8 MB cable map limit", () => {
    const doc = emptyCableMap("Large");
    doc.runs = Array.from({ length: 4000 }, (_, index) => {
      const run = blankRun(runId(index));
      run.label = `C-${index}`;
      run.source.panel = "PP1";
      run.source.port = String((index % 48) + 1);
      run.destination.outlet = `W-${index}`;
      run.media = "Cat6";
      return run;
    });
    expect(Buffer.byteLength(JSON.stringify(doc))).toBeLessThan(8_000_000);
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

    const taken = await request(api).put("/api/cablemaps/file").set(json).send({ path: saved.body.path, document: doc });
    expect(taken.status).toBe(409);
    expect(taken.body.code).toBe("exists");
    expect(taken.body.suggestedPath).toMatch(/2\.cablemap\.json$/);
    const before = await request(api).get("/api/cablemaps/file").query({ path: saved.body.path }).set("Host", HOST);
    const overwritten = await request(api).put("/api/cablemaps/file").set(json).send({
      path: saved.body.path,
      document: { ...before.body.document, name: "Replaced" },
      force: true,
    });
    expect(overwritten.status).toBe(200);
    const trash = await request(api).get("/api/trash").set("Host", HOST);
    expect(trash.body.items.some((item: { kind?: string; originalPath: string }) => item.kind === "cablemap" && item.originalPath === saved.body.path)).toBe(true);
    const replaced = await request(api).get("/api/cablemaps/file").query({ path: saved.body.path }).set("Host", HOST);
    expect(replaced.body.document.name).toBe("Replaced");
  });

  it("exports a connection diagram into a chosen folder next to the cable map", async () => {
    const doc = emptyCableMap("Lab");
    await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Sites/Lab.cablemap.json",
      document: doc,
    });
    const mermaid = connectionMermaid(doc, "light");
    const exported = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Lab",
      mermaid,
      folder: "Sites",
    });
    expect(exported.status).toBe(201);
    expect(exported.body.path).toBe("Sites/Lab.mmd");
    const slashed = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Lab slash",
      mermaid,
      folder: `Sites/${"/".repeat(50_000)}`,
    });
    expect(slashed.status).toBe(201);
    expect(slashed.body.path).toBe("Sites/Lab slash.mmd");
    const onDisk = await request(api).get("/api/file").query({ path: "Sites/Lab.mmd" }).set("Host", HOST);
    expect(onDisk.status).toBe(200);
    expect(onDisk.body.content).toBe(mermaid);
    const still = await request(api)
      .get("/api/cablemaps/file")
      .query({ path: "Sites/Lab.cablemap.json" })
      .set("Host", HOST);
    expect(still.body.document.name).toBe("Lab");
  });

  it("never overwrites a diagram: the same folder and name gets a number suffix", async () => {
    const doc = emptyCableMap("Lab");
    await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Sites/Lab.cablemap.json",
      document: doc,
    });
    const mermaid = connectionMermaid(doc, "light");
    const first = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Lab",
      mermaid,
      folder: "Sites",
    });
    expect(first.status).toBe(201);
    expect(first.body.path).toBe("Sites/Lab.mmd");
    const second = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Lab",
      mermaid,
      folder: "Sites",
    });
    expect(second.status).toBe(201);
    expect(second.body.path).toBe("Sites/Lab 2.mmd");
    const untouched = await request(api).get("/api/file").query({ path: "Sites/Lab.mmd" }).set("Host", HOST);
    expect(untouched.body.content).toBe(mermaid);
  });

  it("refuses a folder that escapes the data directory", async () => {
    const exported = await request(api).post("/api/cablemaps/diagram").set(json).send({
      name: "Lab",
      mermaid: "flowchart LR\n  a-->b\n",
      folder: "../secret",
    });
    expect(exported.status).toBe(400);
    expect(exported.body.error).toMatch(/escapes/);
  });

  it("locks a cable map and lists it with the open diagrams", async () => {
    const created = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Sites/Lab.cablemap.json",
      document: emptyCableMap("Lab"),
    });
    expect(created.status).toBe(200);
    const locked = await request(api).post("/api/lock").set(json).send({ path: "Sites/Lab.cablemap.json", sessionId: "tab-cable" });
    expect(locked.status).toBe(200);
    expect(locked.body.path).toBe("Sites/Lab.cablemap.json");
    expect(locked.body.token).toBeTruthy();
    const editors = await request(api).get("/api/editors").set("Host", HOST);
    expect(editors.body.editors.some((row: { path: string }) => row.path === "Sites/Lab.cablemap.json")).toBe(true);
    const refused = await request(api).post("/api/lock").set(json).send({ path: "notes.txt", sessionId: "tab-cable" });
    expect(refused.status).toBe(400);
    const escaped = await request(api).post("/api/lock").set(json).send({ path: "../secret.cablemap.json", sessionId: "tab-cable" });
    expect(escaped.status).toBe(400);
    const blocked = await request(api).delete("/api/cablemaps/file").set(json).send({ path: "Sites/Lab.cablemap.json" });
    expect(blocked.status).toBe(423);
    expect(blocked.body.error).toMatch(/cable map/);
    const replaced = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Sites/Lab.cablemap.json",
      document: { ...emptyCableMap("Lab"), name: "Replaced" },
      force: true,
      lockToken: locked.body.token,
    });
    expect(replaced.status).toBe(200);
    const foreign = await request(api).delete("/api/cablemaps/file").set(json).send({ path: "Sites/Lab.cablemap.json" });
    expect(foreign.status).toBe(423);
    const heartbeat = await request(api).post("/api/lock/heartbeat").set(json).send({
      path: "Sites/Lab.cablemap.json",
      token: locked.body.token,
    });
    expect(heartbeat.status).toBe(200);
    const removed = await request(api).delete("/api/cablemaps/file").set(json).send({
      path: "Sites/Lab.cablemap.json",
      lockToken: locked.body.token,
    });
    expect(removed.status).toBe(200);
    const trash = await request(api).get("/api/trash").set("Host", HOST);
    const item = trash.body.items.find((entry: { originalPath: string }) => entry.originalPath === "Sites/Lab.cablemap.json");
    expect(item?.kind).toBe("cablemap");
    const payload = path.join(process.env.NERDGRAM_DATA_DIR ?? "", ".meta", "trash", "items", item.id, "payload.cablemap.json");
    expect(await fs.stat(payload)).toBeTruthy();
    await request(api).post("/api/lock/release").set(json).send({ path: "Sites/Lab.cablemap.json", token: locked.body.token });
  });

  it("duplicates a cable map as Name (copy).cablemap.json and refuses a typed .mmd name", async () => {
    const created = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Echo.cablemap.json",
      document: emptyCableMap("Echo"),
    });
    expect(created.status).toBe(200);
    const copied = await request(api).post("/api/duplicate").set(json).send({ path: "Echo.cablemap.json" });
    expect(copied.status).toBe(201);
    expect(copied.body.path).toBe("Echo (copy).cablemap.json");
    const again = await request(api).post("/api/duplicate").set(json).send({ path: "Echo.cablemap.json" });
    expect(again.status).toBe(201);
    expect(again.body.path).toBe("Echo (copy 2).cablemap.json");
    const opened = await request(api).get("/api/cablemaps/file").query({ path: copied.body.path }).set("Host", HOST);
    expect(opened.body.document.name).toBe("Echo");
    const listed = await request(api).get("/api/cablemaps").set("Host", HOST);
    const copy = listed.body.maps.find((map: { path: string }) => map.path === "Echo (copy).cablemap.json");
    expect(copy.preview).toContain(">Echo (copy)<");
    expect(copy.preview).not.toContain(">Echo<");
    const renamedFile = await request(api).put("/api/cablemaps/file").set(json).send({
      path: "Echo two.cablemap.json",
      document: emptyCableMap("Echo empty"),
    });
    expect(renamedFile.status).toBe(200);
    const after = await request(api).get("/api/cablemaps").set("Host", HOST);
    const renamed = after.body.maps.find((map: { path: string }) => map.path === "Echo two.cablemap.json");
    expect(renamed.preview).toContain(">Echo two<");
    expect(renamed.preview).not.toContain("Echo empty");
    const rejected = await request(api).patch("/api/rename").set(json).send({
      from: "Echo.cablemap.json",
      to: "Echo.mmd.cablemap.json",
    });
    expect(rejected.status).toBe(400);
    expect(rejected.body.error).toMatch(/not \.mmd/);
    const still = await request(api).get("/api/cablemaps/file").query({ path: "Echo.cablemap.json" }).set("Host", HOST);
    expect(still.status).toBe(200);
  });
});
