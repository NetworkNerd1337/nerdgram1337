import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { blankRun, emptyCableMap, normalizeDocument, type CableEnd, type CableMapDocument, type CableRun } from "../src/cableMap/model.js";
import { cableRackWarnings, patchPanelPortUse, readRu, type LinkedElevation } from "../src/cableMap/rackCheck.js";
import { blankRow, emptyRackElevation, type Rack, type RackDevice, type RackElevationDocument } from "../src/racks/model.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
}

function rack(id: string, fields: Partial<Rack>): Rack {
  return { ...(blankRow("racks", id) as Rack), ...fields };
}

function device(id: string, fields: Partial<RackDevice>): RackDevice {
  return { ...(blankRow("devices", id) as RackDevice), ...fields };
}

/** Rack R1 (42U, bottom to top) with a 1U patch panel at U40 and a 2U switch at U10, and rack R2 numbered top to bottom. */
function hall(building = ""): RackElevationDocument {
  const doc = emptyRackElevation("Hall");
  doc.fields.building = building;
  doc.racks = [rack("k1", { name: "R1", heightU: "42" }), rack("k2", { name: "R2", heightU: "42", numbering: "Top to bottom" })];
  doc.devices = [
    device("d1", { rack: "R1", position: "40", heightU: "1", name: "PP-01", role: "Patch panel" }),
    device("d2", { rack: "R1", position: "10", heightU: "2", name: "sw-01", role: "Switch" }),
    device("d3", { rack: "R2", position: "1", heightU: "1", name: "PP-02", role: "Patch panel" }),
  ];
  return doc;
}

function end(fields: Partial<CableEnd>): CableEnd {
  return { building: "", floor: "", room: "", rack: "", ru: "", panel: "", port: "", side: "", outlet: "", ...fields };
}

function run(id: string, label: string, source: Partial<CableEnd>, destination: Partial<CableEnd>): CableRun {
  return { ...blankRun(id), label, source: end(source), destination: end(destination) };
}

function schedule(runs: CableRun[]): CableMapDocument {
  const map = emptyCableMap("Campus");
  map.runs = runs;
  return map;
}

const linked: LinkedElevation[] = [{ path: "Racks/Hall.racks.json", document: hall() }];

describe("cable map rack checks", () => {
  it("reads an RU written as 12, U12, or RU 12", () => {
    expect([readRu("12"), readRu("U12"), readRu("ru 12"), readRu("top"), readRu("")]).toEqual([12, 12, 12, null, null]);
  });

  it("warns about nothing without a linked rack elevation", () => {
    expect(cableRackWarnings(schedule([run("r1", "C-1", { rack: "R9", ru: "3" }, {})]), [])).toEqual([]);
  });

  it("warns about a rack the linked elevations do not list, and an RU with no device", () => {
    const map = schedule([
      run("r1", "C-1", { rack: "R1", ru: "U40", panel: "PP-01", port: "1" }, { rack: "r1", ru: "11" }),
      run("r2", "C-2", { rack: "R9", ru: "3" }, { rack: "R1", ru: "20" }),
      run("r3", "", { rack: "", ru: "5" }, { rack: "R1", ru: "high" }),
    ]);
    expect(cableRackWarnings(map, linked).map((warning) => warning.message)).toEqual([
      "C-2: rack R9 at the A end is not in the linked rack elevations.",
      "C-2: R1 U20 at the Z end has no device or patch panel in the linked rack elevations.",
    ]);
  });

  it("follows a top-to-bottom rack's rail labels", () => {
    const map = schedule([run("r1", "C-1", { rack: "R2", ru: "1" }, { rack: "R2", ru: "42" })]);
    expect(cableRackWarnings(map, linked).map((warning) => warning.message)).toEqual([
      "C-1: R2 U42 at the Z end has no device or patch panel in the linked rack elevations.",
    ]);
  });

  it("narrows by building when both sides name one", () => {
    const elevations: LinkedElevation[] = [{ path: "Hall.racks.json", document: hall("HQ") }];
    const map = schedule([run("r1", "C-1", { building: "Annex", rack: "R1", ru: "40" }, { building: "hq", rack: "R1", ru: "40" })]);
    expect(cableRackWarnings(map, elevations).map((warning) => warning.message)).toEqual([
      "C-1: rack R1 at the A end is not in the linked rack elevations.",
    ]);
  });

  it("counts each patch panel's distinct ports by panel name or RU", () => {
    const first = schedule([
      run("r1", "C-1", { rack: "R1", panel: "pp-01", port: "1" }, { rack: "R1", ru: "40", port: "2" }),
      run("r2", "C-2", { rack: "R1", ru: "U40", port: "1" }, { rack: "R1", ru: "10", port: "7" }),
      run("r3", "C-3", { rack: "R1", panel: "PP-01", port: "" }, {}),
    ]);
    const second = schedule([run("r1", "D-1", { rack: "R1", panel: "PP-01", port: "10" }, { rack: "R2", ru: "1", port: "3" })]);
    const panels = patchPanelPortUse(hall(), [
      { path: "A.cablemap.json", document: first },
      { path: "B.cablemap.json", document: { ...second, name: "Annex" } },
    ]);
    expect(panels).toEqual([
      {
        deviceId: "d1",
        name: "PP-01",
        rack: "R1",
        units: "U40",
        ports: ["1", "2", "10"],
        maps: [
          { path: "A.cablemap.json", name: "Campus", ports: 2 },
          { path: "B.cablemap.json", name: "Annex", ports: 1 },
        ],
      },
      { deviceId: "d3", name: "PP-02", rack: "R2", units: "U1", ports: ["3"], maps: [{ path: "B.cablemap.json", name: "Annex", ports: 1 }] },
    ]);
  });

  it("keeps rack links in the file only when there are some, and drops anything that is not a rack elevation", () => {
    const map = normalizeDocument({ ...schedule([]), rackElevations: ["/Racks/Hall.racks.json", "racks/hall.racks.json", "Other.ipplan.json", "../Up.racks.json", 4] });
    expect(map?.rackElevations).toEqual(["Racks/Hall.racks.json"]);
    expect("rackElevations" in (normalizeDocument(schedule([])) ?? {})).toBe(false);
  });
});

describe("cable map rack links on disk", () => {
  let dir = "";
  let cleanup: () => Promise<void> = async () => {};
  let api: ReturnType<typeof app>;

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    api = app();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("lists a rack elevation's patch panel ports and rewrites the link on a rename", async () => {
    await fs.mkdir(path.join(dir, "Racks"));
    expect((await request(api).put("/api/racks/file").set(json).send({ path: "Racks/Hall.racks.json", document: hall() })).status).toBeLessThan(300);
    const map = schedule([run("r1", "C-1", { rack: "R1", panel: "PP-01", port: "4" }, { rack: "R1", ru: "11", port: "1" })]);
    map.rackElevations = ["Racks/Hall.racks.json"];
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Campus.cablemap.json", document: map })).status).toBe(200);
    const unlinked = schedule([run("r1", "X-1", { rack: "R1", panel: "PP-01", port: "9" }, {})]);
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Other.cablemap.json", document: unlinked })).status).toBe(200);

    const use = await request(api).get("/api/racks/cablemaps").query({ path: "Racks/Hall.racks.json" }).set("Host", HOST);
    expect(use.status).toBe(200);
    expect(use.body.maps).toEqual([{ path: "Campus.cablemap.json", name: "Campus" }]);
    expect(use.body.panels[0]).toMatchObject({ name: "PP-01", ports: ["4"] });
    expect((await request(api).get("/api/racks/cablemaps").set("Host", HOST)).status).toBe(400);
    expect((await request(api).get("/api/racks/cablemaps").query({ path: "Campus.cablemap.json" }).set("Host", HOST)).status).toBe(400);

    const asks = await request(api).patch("/api/rename").set(json).send({ from: "Racks/Hall.racks.json", to: "Racks/Row1.racks.json" });
    expect(asks.status).toBe(409);
    expect(asks.body.files).toContain("Campus.cablemap.json");
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Racks/Hall.racks.json", to: "Racks/Row1.racks.json", updateLinks: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.updated).toContain("Campus.cablemap.json");
    const stored = JSON.parse(await fs.readFile(path.join(dir, "Campus.cablemap.json"), "utf8"));
    expect(stored.rackElevations).toEqual(["Racks/Row1.racks.json"]);
    expect(stored.runs).toHaveLength(1);
    const moved = await request(api).patch("/api/rename").set(json).send({ from: "Racks", to: "Hall racks", updateLinks: true });
    expect(moved.status).toBe(200);
    expect(JSON.parse(await fs.readFile(path.join(dir, "Campus.cablemap.json"), "utf8")).rackElevations).toEqual(["Hall racks/Row1.racks.json"]);
  });

  it("adds the rack warnings to the automation API check, and names a link it cannot read", async () => {
    expect((await request(api).put("/api/racks/file").set(json).send({ path: "Hall.racks.json", document: hall() })).status).toBeLessThan(300);
    const map = schedule([run("r1", "C-1", { rack: "R9", ru: "3" }, { rack: "R1", ru: "40" })]);
    map.rackElevations = ["Hall.racks.json", "Gone.racks.json"];
    expect((await request(api).put("/api/cablemaps/file").set(json).send({ path: "Campus.cablemap.json", document: map })).status).toBe(200);
    const created = await request(api).post("/api/tokens").set(json).send({ name: "reader", scope: "read" });
    expect(created.status).toBe(201);
    const checked = await request(api)
      .get("/api/v1/cablemaps/check")
      .query({ path: "Campus.cablemap.json" })
      .set("Host", HOST)
      .set("Authorization", `Bearer ${created.body.token as string}`);
    expect(checked.status).toBe(200);
    const messages = (checked.body.warnings as { message: string }[]).map((warning) => warning.message);
    expect(messages).toContain("Linked rack elevation Gone.racks.json could not be read.");
    expect(messages).toContain("C-1: rack R9 at the A end is not in the linked rack elevations.");
    expect(messages.some((message) => message.includes("U40"))).toBe(false);
  });
});
