import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { dataFileExtension } from "../src/dataFiles.js";
import { listWorkspaceTags } from "../src/tags.js";
import { isDataFile, syncFilter } from "../src/sync/layout.js";
import { importRackTable, rackElevationCsvRows, rackImportSummary, tableCsvRows } from "../src/racks/csv.js";
import { diffRackElevationText } from "../src/racks/diff.js";
import { deviceRailLabels, elevationRackCount, elevationRows, rackElevationSvg, rolesInUse } from "../src/racks/elevation.js";
import {
  addRow,
  bulkEditRows,
  deleteRows,
  deviceUnits,
  duplicateRow,
  filterRows,
  groupRows,
  moveRows,
  rackElevationSummary,
  updateRow,
  validateRackElevation,
} from "../src/racks/grid.js";
import { itemSpan, rackRows, rackTotals } from "../src/racks/layout.js";
import {
  RACKS_KIND,
  blankRow,
  emptyRackElevation,
  isRacksPath,
  normalizeRackElevation,
  racksFileName,
  withSiteField,
  type Rack,
  type RackDevice,
  type RackElevationDocument,
  type RackPdu,
} from "../src/racks/model.js";
import { racksPreviewSvg } from "../src/racks/preview.js";
import {
  RACKS_TEMPLATES,
  RACKS_TEMPLATE_CATEGORY,
  isRacksTemplateId,
  racksTemplateById,
  racksTemplateSummary,
} from "../src/racks/templates.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

function rack(id: string, fields: Partial<Rack>): Rack {
  return { ...(blankRow("racks", id) as Rack), ...fields };
}

function device(id: string, fields: Partial<RackDevice>): RackDevice {
  return { ...(blankRow("devices", id) as RackDevice), ...fields };
}

function pdu(id: string, fields: Partial<RackPdu>): RackPdu {
  return { ...(blankRow("pdus", id) as RackPdu), ...fields };
}

/** Two synthetic racks in one row. Names are made up. */
function sample(name = "Lab row"): RackElevationDocument {
  let doc = emptyRackElevation(name);
  doc = withSiteField(doc, "site", "LAB1");
  doc = withSiteField(doc, "room", "Room 2");
  doc.racks = [
    rack("r1", { name: "A01", row: "Row A", rowPosition: "1", heightU: "42", powerBudget: "2000", maxWeight: "500", role: "Network", status: "Active" }),
    rack("r2", { name: "A02", row: "Row A", rowPosition: "2", heightU: "42", numbering: "Top to bottom", status: "Active" }),
  ];
  doc.pdus = [
    pdu("p1", { rack: "A01", name: "A01-PDU-A", feed: "A", mounting: "0U left", voltage: "208", amps: "30", outlets: "24" }),
    pdu("p2", { rack: "A01", name: "A01-PDU-B", feed: "B", mounting: "0U right", voltage: "208", amps: "30", outlets: "24" }),
  ];
  doc.devices = [
    device("d1", { rack: "A01", position: "40", heightU: "1", face: "Front", name: "lab-sw-01", role: "Switch", status: "Active", weight: "8", powerTypical: "100", psu1Pdu: "A01-PDU-A", psu1Outlet: "1", psu2Pdu: "A01-PDU-B", psu2Outlet: "1" }),
    device("d2", { rack: "A01", position: "10", heightU: "2", face: "Front", fullDepth: "Yes", name: "lab-srv-01", role: "Server", status: "Active", weight: "25", powerTypical: "400", psu1Pdu: "A01-PDU-A", psu1Outlet: "2", psu2Pdu: "A01-PDU-B", psu2Outlet: "2" }),
    device("d3", { rack: "A02", position: "1", heightU: "2", face: "Front", name: "lab-srv-02", role: "Server", status: "Planned" }),
  ];
  return doc;
}

describe("rack elevation model", () => {
  it("recognizes the extension and names files", () => {
    expect(isRacksPath("Sites/Lab.racks.json")).toBe(true);
    expect(isRacksPath("Sites/Lab.RACKS.JSON")).toBe(true);
    expect(isRacksPath("Sites/Lab.runbook.json")).toBe(false);
    expect(isRacksPath("Sites/Lab.json")).toBe(false);
    expect(racksFileName("Lab row")).toBe("Lab row.racks.json");
    expect(racksFileName("Lab row.racks.json")).toBe("Lab row.racks.json");
  });

  it("starts empty with site defaults", () => {
    const doc = emptyRackElevation("Lab");
    expect(doc.kind).toBe(RACKS_KIND);
    expect(doc.racks).toEqual([]);
    expect(doc.devices).toEqual([]);
    expect(doc.pdus).toEqual([]);
    expect(doc.fields.weightUnit).toBe("kg");
    expect(doc.fields.defaultRackHeight).toBe("42");
    expect(doc.fields.defaultVoltage).toBe("208");
  });

  it("refuses other documents and cleans what it keeps", () => {
    expect(normalizeRackElevation(null)).toBeNull();
    expect(normalizeRackElevation({ kind: "nerdgram.runbook" })).toBeNull();
    const cleaned = normalizeRackElevation({
      ...sample(),
      extra: "dropped",
      tags: ["lab", "lab", " ", 7],
      racks: [{ id: "r1", name: "A01", heightU: 42, unknown: "x" }, "not a row", { id: "r1", name: "A02" }],
    });
    expect(cleaned).not.toBeNull();
    expect(cleaned).not.toHaveProperty("extra");
    expect(cleaned!.tags).toEqual(["lab", "7"]);
    expect(cleaned!.racks.map((item) => item.name)).toEqual(["A01", "A02"]);
    expect(cleaned!.racks[0]!.heightU).toBe("42");
    expect(cleaned!.racks[0]).not.toHaveProperty("unknown");
    expect(new Set(cleaned!.racks.map((item) => item.id)).size).toBe(2);
  });

  it("draws a card preview that escapes text", () => {
    const svg = racksPreviewSvg({ ...sample("<b>Row</b>"), racks: sample().racks });
    expect(svg).toContain("<svg");
    expect(svg).toContain("&lt;b&gt;");
    expect(svg).not.toContain("<b>");
  });
});

describe("rack elevation grid helpers", () => {
  it("adds racks with the next free name and devices in the first rack", () => {
    let doc = addRow(emptyRackElevation("Lab"), "racks");
    doc = addRow(doc, "racks");
    expect(doc.racks).toHaveLength(2);
    expect(doc.racks[0]!.name).not.toBe(doc.racks[1]!.name);
    doc = addRow(doc, "devices");
    expect(doc.devices).toHaveLength(1);
  });

  it("updates, duplicates, moves, bulk edits, and deletes rows", () => {
    let doc = sample();
    doc = updateRow(doc, "devices", "d3", "name", "lab-srv-02b");
    expect(doc.devices[2]!.name).toBe("lab-srv-02b");
    doc = duplicateRow(doc, "devices", "d1");
    expect(doc.devices).toHaveLength(4);
    const copy = doc.devices[1]!;
    expect(copy.id).not.toBe("d1");
    doc = moveRows(doc, "devices", ["d3"], "up");
    expect(doc.devices.map((item) => item.id).indexOf("d3")).toBe(2);
    doc = bulkEditRows(doc, "devices", ["d1", "d2"], { status: "Failed" });
    expect(doc.devices.filter((item) => item.status === "Failed").map((item) => item.id)).toEqual(["d1", "d2"]);
    doc = deleteRows(doc, "devices", [copy.id]);
    expect(doc.devices).toHaveLength(3);
  });

  it("renames a rack's devices and PDUs along with the rack", () => {
    const doc = updateRow(sample(), "racks", "r1", "name", "B01");
    expect(doc.devices.filter((item) => item.rack === "B01")).toHaveLength(2);
    expect(doc.pdus.every((item) => item.rack === "B01")).toBe(true);
  });

  it("filters and groups", () => {
    const doc = sample();
    expect(filterRows("devices", doc.devices, "srv").map((item) => item.id)).toEqual(["d2", "d3"]);
    const groups = groupRows(doc.devices, "rack");
    expect(groups.map((group) => [group.key, group.rows.length])).toEqual([
      ["A01", 2],
      ["A02", 1],
    ]);
  });

  it("totals the document", () => {
    const summary = rackElevationSummary(sample());
    expect(summary).toMatchObject({ racks: 2, rows: 1, devices: 3, pdus: 2, units: 84, usedUnits: 5, power: 500, weight: 33 });
  });
});

describe("rack layout and power", () => {
  it("places units bottom up by default and top down when the rack says so", () => {
    const doc = sample();
    expect(deviceUnits(doc, "d2")).toBe("U10–U11");
    expect(deviceRailLabels(doc, doc.racks[0]!, doc.devices[1]!)).toEqual([10, 11]);
    // A02 numbers from the top, so U1 and U2 are the top two units.
    const span = itemSpan(doc.racks[1]!, 42, "1", "2");
    expect(span).toMatchObject({ topSlot: 42, bottomSlot: 41 });
    expect(deviceRailLabels(doc, doc.racks[1]!, doc.devices[2]!)).toEqual([1, 2]);
  });

  it("totals units, weight, and power, and splits draw across connected feeds", () => {
    const doc = sample();
    const totals = rackTotals(doc, doc.racks[0]!);
    expect(totals).toMatchObject({ units: 42, usedUnits: 3, freeUnits: 39, devices: 2, power: 500, budget: 2000, weight: 33, maxWeight: 500, unconnected: 0 });
    const feedA = totals.feeds.find((feed) => feed.feed === "A")!;
    const feedB = totals.feeds.find((feed) => feed.feed === "B")!;
    expect(feedA.normal).toBe(250);
    expect(feedB.normal).toBe(250);
    // When feed B is lost, feed A carries every dual-fed device alone.
    expect(feedA.failover).toBe(500);
    // 208 V at 30 A, planned to 80%.
    expect(feedA.usable).toBe(4992);
  });

  it("groups racks into rows in row order", () => {
    const doc = sample();
    doc.racks.push(rack("r3", { name: "Z01" }));
    expect(rackRows(doc).map((row) => [row.name, row.racks.map((item) => item.name)])).toEqual([
      ["Row A", ["A01", "A02"]],
      ["No row", ["Z01"]],
    ]);
  });

  it("has no warnings for a clean document", () => {
    expect(validateRackElevation(sample())).toEqual([]);
  });

  it("warns about overlaps, racks, positions, outlets, and limits", () => {
    let doc = sample();
    doc = updateRow(doc, "devices", "d3", "rack", "Nope");
    doc = addRow(doc, "devices");
    const extra = doc.devices.at(-1)!.id;
    doc = updateRow(doc, "devices", extra, "rack", "A01");
    doc = updateRow(doc, "devices", extra, "name", "lab-fw-01");
    doc = updateRow(doc, "devices", extra, "position", "11");
    doc = updateRow(doc, "devices", extra, "heightU", "1");
    doc = updateRow(doc, "devices", extra, "powerTypical", "3000");
    doc = updateRow(doc, "devices", extra, "weight", "600");
    doc = updateRow(doc, "devices", extra, "psu1Pdu", "A01-PDU-A");
    doc = updateRow(doc, "devices", extra, "psu1Outlet", "2");
    doc = updateRow(doc, "devices", "d1", "position", "42");
    doc = updateRow(doc, "devices", "d1", "heightU", "2");
    const messages = validateRackElevation(doc).map((warning) => warning.message);
    expect(messages).toContain("lab-srv-02: rack Nope is not in the Racks grid.");
    expect(messages).toContain("lab-sw-01 runs to U43, past the top of A01 (42U).");
    expect(messages.some((message) => message.startsWith("A01 U11 (front): lab-srv-01 and lab-fw-01 share a unit."))).toBe(true);
    expect(messages).toContain("lab-fw-01: outlet 2 on A01-PDU-A is already used by lab-srv-01.");
    expect(messages.some((message) => message.startsWith("A01 draws 3.5 kW, over its 2 kW power budget."))).toBe(true);
    expect(messages.some((message) => message.startsWith("A01 holds 633 kg, over its 500 kg max weight."))).toBe(true);
  });
});

describe("rack elevation picture", () => {
  it("draws every rack with its units and the devices at their units", () => {
    const doc = sample();
    const svg = rackElevationSvg(doc, { face: "front" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('data-rack-id="r1"');
    expect(svg).toContain('data-rack-id="r2"');
    expect(svg).toContain("lab-srv-01");
    expect(svg).toContain("U10–U11");
    expect(elevationRackCount(doc, { face: "front" })).toBe(2);
    expect(elevationRows(doc)).toEqual(["Row A"]);
  });

  it("mirrors the row from the rear and filters to one row or rack", () => {
    const doc = sample();
    const front = rackElevationSvg(doc, { face: "front" });
    const rear = rackElevationSvg(doc, { face: "rear" });
    expect(front.indexOf('data-rack-id="r1"')).toBeLessThan(front.indexOf('data-rack-id="r2"'));
    expect(rear.indexOf('data-rack-id="r2"')).toBeLessThan(rear.indexOf('data-rack-id="r1"'));
    // A full-depth device shows from the rear as well.
    expect(rear).toContain("lab-srv-01");
    const one = rackElevationSvg(doc, { face: "front", rackId: "r2" });
    expect(one).toContain('data-rack-id="r2"');
    expect(one).not.toContain('data-rack-id="r1"');
    expect(rackElevationSvg(doc, { face: "front", row: "Row B" })).not.toContain("data-rack-id=");
  });

  it("escapes text and lists only the roles drawn on the face shown", () => {
    const doc = updateRow(sample(), "devices", "d1", "name", '<script>"x"</script>');
    const svg = rackElevationSvg(doc, { face: "front" });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(rolesInUse(doc)).toEqual(expect.arrayContaining(["Switch", "Server"]));
    const rearOnly = rackElevationSvg(updateRow(sample(), "devices", "d1", "face", "Rear"), { face: "front", rackId: "r1" });
    expect(rearOnly).not.toContain(">Switch<");
  });
});

describe("rack elevation CSV and diff", () => {
  it("exports the site and each table, and imports it back", async () => {
    const { toCsv } = await import("../src/cableMap/csv.js");
    const doc = withSiteField(sample(), "notes", "=HYPERLINK(1)\nsecond line");
    const rows = rackElevationCsvRows(doc);
    expect(rows[0]).toEqual(["Site"]);
    const text = toCsv(rows);
    expect(text).toContain("'=HYPERLINK(1)");
    const back = importRackTable(text, "Again");
    expect(back.ignored).toEqual([]);
    expect(back.addedRacks).toBe(0);
    expect(back.document.fields).toEqual(doc.fields);
    expect(back.document.racks.map((item) => item.name)).toEqual(["A01", "A02"]);
    expect(back.document.devices.map((item) => [item.name, item.position, item.heightU])).toEqual(
      doc.devices.map((item) => [item.name, item.position, item.heightU]),
    );
    expect(back.document.pdus.map((item) => item.name)).toEqual(["A01-PDU-A", "A01-PDU-B"]);
    expect(rackImportSummary(back)).toContain("2 racks");
  });

  it("imports a plain device table, adds the racks it names, and lists unknown columns", () => {
    const back = importRackTable("Rack,U,Height,Hostname,Colour\nB01,10,2,lab-srv-09,blue\nB02,1,1,lab-sw-09,red\n", "Plain");
    expect(back.document.devices.map((item) => [item.rack, item.position, item.heightU, item.name])).toEqual([
      ["B01", "10", "2", "lab-srv-09"],
      ["B02", "1", "1", "lab-sw-09"],
    ]);
    expect(back.addedRacks).toBe(2);
    expect(back.document.racks.map((item) => item.name)).toEqual(["B01", "B02"]);
    expect(back.ignored).toEqual(["Colour"]);
  });

  it("writes every column of a table with a header row", () => {
    const rows = tableCsvRows(sample(), "pdus");
    expect(rows[0]).toContain("Feed");
    expect(rows).toHaveLength(3);
  });

  it("counts changed rows and names changed site fields", () => {
    const before = sample();
    const after = withSiteField(updateRow(before, "devices", "d2", "position", "12"), "room", "Room 3");
    const diff = diffRackElevationText(JSON.stringify(before), JSON.stringify(after));
    expect(diff.diagramType).toBe("rack elevation");
    expect(diff.counts.nodesChanged).toBe(1);
    expect(diff.summary.join(" ")).toContain("Room 2");
  });
});

describe("rack elevation templates", () => {
  it("lists five templates in their own category, each a valid document with no warnings", () => {
    expect(RACKS_TEMPLATES).toHaveLength(5);
    expect(RACKS_TEMPLATE_CATEGORY).toBe("Rack elevations");
    expect(new Set(RACKS_TEMPLATES.map((template) => template.id)).size).toBe(5);
    for (const template of RACKS_TEMPLATES) {
      expect(isRacksTemplateId(template.id)).toBe(true);
      const doc = racksTemplateById(template.id)!;
      expect(normalizeRackElevation(doc)).toEqual(doc);
      expect(validateRackElevation(doc)).toEqual([]);
      expect(racksTemplateSummary(doc)[0]).toMatch(/^\d+ racks?$/);
      // A fresh copy each time, so an edit never changes the gallery.
      expect(racksTemplateById(template.id)).not.toBe(doc);
    }
    expect(isRacksTemplateId("runbook-firmware")).toBe(false);
  });
});

describe("rack elevation files", () => {
  let dir = "";
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("is not treated as diagram data", () => {
    expect(dataFileExtension("Lab.racks.json")).toBe("");
    expect(isDataFile("Sites/Lab.racks.json")).toBe(false);
    expect(syncFilter(false)("Sites/Lab.racks.json")).toBe(false);
    expect(syncFilter(true)("Sites/Lab.racks.json")).toBe(true);
  });

  it("creates, lists, reads, and refuses to overwrite by accident", async () => {
    const created = await request(api)
      .put("/api/racks/file")
      .set(json)
      .send({ path: "Sites/Lab", document: { ...sample(), tags: ["lab"] } });
    expect(created.status).toBe(200);
    expect(created.body.path).toBe("Sites/Lab.racks.json");

    const listed = await request(api).get("/api/racks").set("Host", HOST);
    expect(listed.status).toBe(200);
    expect(listed.body.elevations).toHaveLength(1);
    const summary = listed.body.elevations[0];
    expect(summary).toMatchObject({ path: "Sites/Lab.racks.json", name: "Lab row", racks: 2, devices: 3, pdus: 2, site: "LAB1", room: "Room 2", tags: ["lab"] });
    expect(summary.rackNames).toContain("A01");
    expect(summary.deviceNames).toContain("lab-srv-01");
    expect(summary.preview).toContain("<svg");

    const read = await request(api).get("/api/racks/file").query({ path: "Sites/Lab.racks.json" }).set("Host", HOST);
    expect(read.status).toBe(200);
    expect(read.body.hash).toBe(created.body.hash);
    expect(read.body.document.devices).toHaveLength(3);

    const again = await request(api).put("/api/racks/file").set(json).send({ path: "Sites/Lab.racks.json", document: sample() });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("exists");
    expect(again.body.suggestedPath).toBe("Sites/Lab 2.racks.json");

    const stale = await request(api)
      .put("/api/racks/file")
      .set(json)
      .send({ path: "Sites/Lab.racks.json", document: sample("Changed"), expectedHash: "0".repeat(64) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("conflict");
  });

  it("refuses bad paths and documents", async () => {
    for (const bad of ["Lab.mmd", "Lab.cablemap.json", "Lab.circuits.json", "Lab.runbook.json", "../outside"]) {
      const response = await request(api).put("/api/racks/file").set(json).send({ path: bad, document: sample() });
      expect(response.status).toBe(400);
    }
    const intoRunbook = await request(api).put("/api/runbooks/file").set(json).send({ path: "Lab.racks.json", document: { kind: "nerdgram.runbook" } });
    expect(intoRunbook.status).toBe(400);
    const notRacks = await request(api).put("/api/racks/file").set(json).send({ path: "Lab", document: { kind: "other" } });
    expect(notRacks.status).toBe(400);
    expect(notRacks.body.code).toBe("invalid");
    const missing = await request(api).get("/api/racks/file").query({ path: "Nope.racks.json" }).set("Host", HOST);
    expect(missing.status).toBe(404);
    await fs.writeFile(path.join(dir, "Broken.racks.json"), "{not json");
    const broken = await request(api).get("/api/racks/file").query({ path: "Broken.racks.json" }).set("Host", HOST);
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toContain(dir);
  });

  it("refuses a cross-site write", async () => {
    const response = await request(api)
      .put("/api/racks/file")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ path: "Lab.racks.json", document: sample() });
    expect(response.status).toBe(403);
  });

  it("renames, moves, and copies only to the same extension", async () => {
    await request(api).put("/api/racks/file").set(json).send({ path: "Lab.racks.json", document: sample() });
    const badRename = await request(api).patch("/api/rename").set(json).send({ from: "Lab.racks.json", to: "Lab.runbook.json" });
    expect(badRename.status).toBe(400);
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Lab.racks.json", to: "Hall.racks.json" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.path).toBe("Hall.racks.json");
    await fs.mkdir(path.join(dir, "Sites"));
    const moved = await request(api).post("/api/move").set(json).send({ from: "Hall.racks.json", toFolder: "Sites" });
    expect(moved.status).toBe(200);
    expect(moved.body.path).toBe("Sites/Hall.racks.json");
    const copied = await request(api).post("/api/duplicate").set(json).send({ path: "Sites/Hall.racks.json" });
    expect(copied.status).toBe(201);
    expect(copied.body.path).toMatch(/\.racks\.json$/);
    const listed = await request(api).get("/api/racks").set("Host", HOST);
    expect(listed.body.elevations).toHaveLength(2);
  });

  it("moves to the trash and restores as a rack elevation", async () => {
    await request(api).put("/api/racks/file").set(json).send({ path: "Lab.racks.json", document: sample() });
    const trashed = await request(api).delete("/api/racks/file").query({ path: "Lab.racks.json" }).set(json).send({});
    expect(trashed.status).toBe(200);
    expect(trashed.body.kind).toBe("racks");
    const items = await request(api).get("/api/trash").set("Host", HOST);
    const item = items.body.items.find((entry: { originalPath: string }) => entry.originalPath === "Lab.racks.json");
    expect(item.kind).toBe("racks");
    const badRestore = await request(api).post("/api/trash/restore").set(json).send({ id: item.id, path: "Lab.mmd" });
    expect(badRestore.status).toBe(400);
    const restored = await request(api).post("/api/trash/restore").set(json).send({ id: item.id });
    expect(restored.status).toBe(200);
    expect(restored.body.path).toBe("Lab.racks.json");
  });

  it("keeps history, diffs, and restores through the lock", async () => {
    const file = "Lab.racks.json";
    const created = await request(api).put("/api/racks/file").set(json).send({ path: file, document: sample() });
    const locked = await request(api).post("/api/lock").set(json).send({ path: file, sessionId: "tab-racks" });
    expect(locked.status).toBe(200);
    const next = updateRow(sample("Lab next"), "devices", "d2", "position", "20");
    const unlocked = await request(api).put("/api/racks/file").set(json).send({ path: file, document: next, expectedHash: created.body.hash });
    expect(unlocked.status).toBe(423);
    const saved = await request(api)
      .put("/api/racks/file")
      .set(json)
      .send({ path: file, document: next, expectedHash: created.body.hash, lockToken: locked.body.token });
    expect(saved.status).toBe(200);
    const history = await request(api).get("/api/history").query({ path: file }).set("Host", HOST);
    expect(history.body.revisions).toHaveLength(1);
    const id = history.body.revisions[0].id as string;
    const diff = await request(api).get("/api/history/diff").query({ path: file, from: id }).set("Host", HOST);
    expect(diff.status).toBe(200);
    expect(diff.body.diagramType).toBe("rack elevation");
    expect(diff.body.counts.nodesChanged).toBe(1);
    const restored = await request(api).post("/api/history/restore").set(json).send({ path: file, id, lockToken: locked.body.token });
    expect(restored.status).toBe(200);
    const read = await request(api).get("/api/racks/file").query({ path: file }).set("Host", HOST);
    expect(read.body.document.name).toBe("Lab row");
  });

  it("counts rack elevation tags with the other documents", async () => {
    await request(api).put("/api/racks/file").set(json).send({ path: "Lab.racks.json", document: { ...sample(), tags: ["lab"] } });
    const listed = await listWorkspaceTags();
    expect(listed.tags.find((item) => item.tag === "lab")).toEqual({
      tag: "lab",
      count: 1,
      diagrams: 0,
      cableMaps: 0,
      circuitInventories: 0,
      runbooks: 0,
      rackElevations: 1,
      ipPlans: 0,
      sites: 0,
    });
  });

  it("creates, lists, opens, renames, and deletes a user template", async () => {
    const created = await request(api).post("/api/racks-templates").set(json).send({
      name: "Lab hall",
      description: "Our lab hall",
      tags: ["lab", "lab"],
      document: sample("Old name"),
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: "lab-hall", title: "Lab hall", tags: ["lab"], category: "User created" });
    expect(created.body.document.name).toBe("Lab hall");
    expect(created.body.summary[0]).toBe("2 racks");
    const stored = path.join(dir, ".templates", "racks", "lab-hall.json");
    expect(JSON.parse(await fs.readFile(stored, "utf8")).title).toBe("Lab hall");
    const clash = await request(api).post("/api/racks-templates").set(json).send({ name: "Lab hall", document: sample() });
    expect(clash.status).toBe(409);
    const listed = await request(api).get("/api/racks-templates").set({ Host: HOST });
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["lab-hall"]);
    const opened = await request(api).get("/api/racks-templates/lab-hall").set({ Host: HOST });
    expect(opened.body.document.kind).toBe(RACKS_KIND);
    const renamed = await request(api).post("/api/racks-templates/lab-hall/rename").set(json).send({ name: "Lab hall two" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.id).toBe("lab-hall-two");
    const traversal = await request(api).get(`/api/racks-templates/${encodeURIComponent("../secret")}`).set({ Host: HOST });
    expect(traversal.status).toBe(400);
    const notRacks = await request(api).post("/api/racks-templates").set(json).send({ name: "Cable", document: { kind: "nerdgram.cablemap" } });
    expect(notRacks.status).toBe(400);
    const removed = await request(api).delete("/api/racks-templates/lab-hall-two").set(json);
    expect(removed.status).toBe(204);
    const crossSite = await request(api)
      .post("/api/racks-templates")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ name: "X", document: sample() });
    expect(crossSite.status).toBe(403);
  });
});
