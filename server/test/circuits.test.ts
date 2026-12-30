import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { dataFileExtension } from "../src/dataFiles.js";
import { listWorkspaceTags } from "../src/tags.js";
import { circuitCsvRows, circuitRowsForColumns, importCircuitTable, visibleCircuitRows } from "../src/circuits/csv.js";
import { diffCircuitText } from "../src/circuits/diff.js";
import { isDataFile, syncFilter } from "../src/sync/layout.js";
import {
  addCircuit,
  bulkEditCircuits,
  deleteCircuits,
  duplicateCircuit,
  fillDownVisibleCircuits,
  filterCircuits,
  groupCircuits,
  inventorySummary,
  isoDay,
  pasteVisibleCircuits,
  sortCircuits,
  updateCircuit,
  validateInventory,
} from "../src/circuits/grid.js";
import {
  CIRCUIT_COLUMNS,
  CIRCUIT_EXPORT_SUGGESTED,
  CIRCUITS_KIND,
  DEFAULT_HIDDEN_COLUMNS,
  blankCircuit,
  circuitInventoryFileName,
  emptyCircuitInventory,
  isCircuitInventoryPath,
  normalizeCircuitInventory,
  visibleCircuitColumns,
  type CircuitInventoryDocument,
} from "../src/circuits/model.js";
import { circuitPreviewSvg } from "../src/circuits/preview.js";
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

/** Two synthetic circuits. Carriers, sites, and addresses are made up. */
function sample(name = "WAN circuits"): CircuitInventoryDocument {
  const doc = emptyCircuitInventory(name);
  const first = blankCircuit("c1");
  first.circuitId = "EXA-100-200";
  first.carrier = "Example Carrier";
  first.serviceType = "DIA";
  first.bandwidth = "1 Gbps";
  first.status = "active";
  first.aSite = "HQ";
  first.contractStart = "2025-01-01";
  first.contractEnd = "2028-01-01";
  first.mrc = "$1,200.50";
  const second = blankCircuit("c2");
  second.circuitId = "SMP-9";
  second.carrier = "Sample Fiber";
  second.serviceType = "MPLS";
  second.bandwidth = "100 Mbps";
  second.status = "planned";
  second.aSite = "Branch 1";
  second.mrc = "300";
  doc.circuits = [first, second];
  return doc;
}

describe("circuit inventory model", () => {
  it("recognizes the extension and names files", () => {
    expect(isCircuitInventoryPath("Sites/WAN.circuits.json")).toBe(true);
    expect(isCircuitInventoryPath("Sites/WAN.CIRCUITS.JSON")).toBe(true);
    expect(isCircuitInventoryPath("Sites/WAN.cablemap.json")).toBe(false);
    expect(circuitInventoryFileName("WAN: east/west")).toBe("WAN- east-west.circuits.json");
    expect(circuitInventoryFileName("  ")).toBe("Circuit inventory.circuits.json");
    expect(circuitInventoryFileName("Lab.circuits.json")).toBe("Lab.circuits.json");
  });

  it("starts with the default hidden columns and no tags", () => {
    const doc = emptyCircuitInventory("Lab");
    expect(doc.kind).toBe(CIRCUITS_KIND);
    expect(doc.hiddenColumns).toEqual(DEFAULT_HIDDEN_COLUMNS);
    expect(doc.tags).toBeUndefined();
    expect(visibleCircuitColumns(doc).map((column) => column.id)).not.toContain("aAddress");
    expect(visibleCircuitColumns({ hiddenColumns: [] })).toHaveLength(CIRCUIT_COLUMNS.length);
  });

  it("refuses other documents and cleans what it keeps", () => {
    expect(normalizeCircuitInventory(null)).toBeNull();
    expect(normalizeCircuitInventory([])).toBeNull();
    expect(normalizeCircuitInventory({ kind: "nerdgram.cablemap", version: 1 })).toBeNull();
    expect(normalizeCircuitInventory({ kind: CIRCUITS_KIND, version: 2 })).toBeNull();
    expect(normalizeCircuitInventory({ kind: CIRCUITS_KIND, version: 1, schemaVersion: 2 })).toBeNull();
    const doc = normalizeCircuitInventory({
      kind: CIRCUITS_KIND,
      version: 1,
      name: "",
      hiddenColumns: ["notes", "notes", "bogus", 4],
      tags: ["wan", "wan", " ", 7],
      circuits: [
        { id: "x", circuitId: "A1", carrier: 5, extra: "dropped" },
        { id: "x", circuitId: "A2\u0000" },
        "not a row",
      ],
    });
    expect(doc).not.toBeNull();
    expect(doc!.name).toBe("Circuit inventory");
    expect(doc!.hiddenColumns).toEqual(["notes"]);
    expect(doc!.tags).toEqual(["wan", "7"]);
    expect(doc!.circuits.map((circuit) => circuit.id)).toEqual(["x", "x-2"]);
    expect(doc!.circuits[0]!.carrier).toBe("5");
    expect(doc!.circuits[1]!.circuitId).toBe("A2");
    expect(doc!.circuits[0]).not.toHaveProperty("extra");
  });

  it("draws a card preview that escapes text", () => {
    const doc = sample("<WAN>");
    const svg = circuitPreviewSvg(doc);
    expect(svg).toContain("&lt;WAN&gt;");
    expect(svg).toContain("2 circuits");
    expect(svg).toContain("Example Carrier · EXA-100-200 · 1 Gbps");
    expect(circuitPreviewSvg(emptyCircuitInventory("Empty"))).toContain("No circuits yet");
  });
});

describe("circuit schedule helpers", () => {
  it("adds, duplicates, updates, and deletes rows", () => {
    let doc = addCircuit(emptyCircuitInventory());
    expect(doc.circuits.map((circuit) => circuit.id)).toEqual(["c1"]);
    doc = updateCircuit(doc, "c1", "carrier", "Example Carrier");
    doc = updateCircuit(doc, "c1", "notAField", "ignored");
    doc = duplicateCircuit(doc, "c1");
    expect(doc.circuits).toHaveLength(2);
    expect(doc.circuits[1]!.carrier).toBe("Example Carrier");
    expect(doc.circuits[1]!.id).not.toBe("c1");
    doc = deleteCircuits(doc, ["c1"]);
    expect(doc.circuits).toHaveLength(1);
    expect(duplicateCircuit(doc, "missing")).toBe(doc);
  });

  it("bulk edits only filled values and fills down visible rows", () => {
    let doc = sample();
    doc = bulkEditCircuits(doc, ["c1", "c2"], { status: "ordered", carrier: " " });
    expect(doc.circuits.map((circuit) => circuit.status)).toEqual(["ordered", "ordered"]);
    expect(doc.circuits[1]!.carrier).toBe("Sample Fiber");
    doc = fillDownVisibleCircuits(doc, "aSite", ["c1", "c2"], "c1", "HQ", []);
    expect(doc.circuits.map((circuit) => circuit.aSite)).toEqual(["HQ", "HQ"]);
  });

  it("pastes a spreadsheet block and adds rows past the end", () => {
    const doc = pasteVisibleCircuits(sample(), ["circuitId", "carrier"], ["c1", "c2"], "c2", 0, "N-1\tNew A\nN-2\tNew B\n");
    expect(doc.circuits).toHaveLength(3);
    expect(doc.circuits[1]!.circuitId).toBe("N-1");
    expect(doc.circuits[2]!.carrier).toBe("New B");
    expect(new Set(doc.circuits.map((circuit) => circuit.id)).size).toBe(3);
  });

  it("sorts, filters, and groups", () => {
    const doc = sample();
    expect(sortCircuits(doc, "carrier", "desc").circuits.map((circuit) => circuit.id)).toEqual(["c2", "c1"]);
    expect(filterCircuits(doc.circuits, "branch").map((circuit) => circuit.id)).toEqual(["c2"]);
    expect(filterCircuits(doc.circuits, "")).toHaveLength(2);
    const groups = groupCircuits([...doc.circuits, blankCircuit("c3")], "carrier");
    expect(groups.map((group) => group.key)).toEqual(["Example Carrier", "Sample Fiber", "No carrier"]);
    expect(groupCircuits(doc.circuits, "none")).toEqual([{ key: "", circuits: doc.circuits }]);
  });

  it("warns about missing IDs, duplicates, bad dates, and contracts that end soon", () => {
    const doc = sample();
    const today = isoDay("2027-11-15")!;
    const third = blankCircuit("c3");
    third.circuitId = "exa-100-200";
    third.contractStart = "2026-05-01";
    third.contractEnd = "2026-01-01";
    const fourth = blankCircuit("c4");
    fourth.carrier = "Example Carrier";
    fourth.installDate = "next week";
    doc.circuits.push(third, fourth);
    const messages = validateInventory(doc, today).map((warning) => warning.message);
    expect(messages).toContain("Circuit ID exa-100-200 is on rows 1 and 3.");
    expect(messages).toContain("Contract end for exa-100-200 is before its contract start.");
    expect(messages).toContain("The contract for exa-100-200 ended on 2026-01-01.");
    expect(messages).toContain("Row 4 has no circuit ID.");
    expect(messages).toContain("Install date for Row 4 is not a date. Use YYYY-MM-DD.");
    expect(messages).toContain("The contract for EXA-100-200 ends in 47 days (2028-01-01).");
    third.status = "disconnected";
    expect(validateInventory(doc, today).map((warning) => warning.message)).not.toContain(
      "The contract for exa-100-200 ended on 2026-01-01.",
    );
    expect(validateInventory(sample(), isoDay("2025-06-01")!)).toEqual([]);
  });

  it("checks real calendar dates", () => {
    expect(isoDay("2024-02-29")).not.toBeNull();
    expect(isoDay("2023-02-29")).toBeNull();
    expect(isoDay("2024-13-01")).toBeNull();
    expect(isoDay("1/2/2024")).toBeNull();
  });

  it("totals circuits, carriers, and monthly cost", () => {
    expect(inventorySummary(sample())).toEqual({ circuits: 2, active: 1, carriers: 2, monthlyCost: 1500.5 });
    expect(inventorySummary(emptyCircuitInventory()).monthlyCost).toBeNull();
  });
});

describe("circuit CSV", () => {
  it("exports every column and only visible columns for print", () => {
    const rows = circuitCsvRows(sample());
    expect(rows[0]).toEqual(CIRCUIT_COLUMNS.map((column) => column.label));
    expect(rows[1]![0]).toBe("EXA-100-200");
    const visible = visibleCircuitRows(sample());
    expect(visible[0]).not.toContain("A address");
    expect(visible[0]).toContain("Circuit ID");
  });

  it("imports headers by label, id, or common alias and shows the filled columns", () => {
    const csv = [
      "Circuit ID,Provider,Speed,Status,Site,Expiration,Install Date,Mystery",
      "EXA-1,Example Carrier,500 Mbps,active,HQ,2027-03-31,2024-04-01,x",
      ",,,,,,,",
      "\"SMP-2\",\"Sample, Fiber\",'=1+1,planned,Branch,,,",
    ].join("\n");
    const result = importCircuitTable(csv, "Imported");
    expect(result.ignored).toEqual(["Mystery"]);
    expect(result.document.name).toBe("Imported");
    expect(result.document.circuits).toHaveLength(2);
    const [first, second] = result.document.circuits;
    expect(first).toMatchObject({ circuitId: "EXA-1", carrier: "Example Carrier", bandwidth: "500 Mbps", aSite: "HQ", contractEnd: "2027-03-31", installDate: "2024-04-01" });
    expect(second).toMatchObject({ circuitId: "SMP-2", carrier: "Sample, Fiber", bandwidth: "=1+1" });
    expect(result.document.hiddenColumns).not.toContain("installDate");
    expect(result.document.hiddenColumns).toContain("aAddress");
  });

  it("reads a tab-separated paste", () => {
    const result = importCircuitTable("circuitId\tcarrier\nT-1\tExample Carrier\n", "Paste");
    expect(result.document.circuits[0]).toMatchObject({ circuitId: "T-1", carrier: "Example Carrier" });
  });
});

describe("circuit export columns", () => {
  it("suggests known columns for the export dialog", () => {
    const ids = new Set(CIRCUIT_COLUMNS.map((column) => column.id));
    expect(CIRCUIT_EXPORT_SUGGESTED.every((id) => ids.has(id))).toBe(true);
    expect(CIRCUIT_EXPORT_SUGGESTED[0]).toBe("circuitId");
  });

  it("builds rows for the chosen columns in the chosen order and skips unknown ids", () => {
    const rows = circuitRowsForColumns(sample(), ["mrc", "circuitId", "nope", "carrier"]);
    expect(rows).toEqual([
      ["Monthly cost", "Circuit ID", "Carrier"],
      ["$1,200.50", "EXA-100-200", "Example Carrier"],
      ["300", "SMP-9", "Sample Fiber"],
    ]);
    expect(circuitRowsForColumns(sample(), [])).toEqual([[], [], []]);
  });

  it("imports a CSV of some columns back by header name", async () => {
    const { toCsv } = await import("../src/cableMap/csv.js");
    const back = importCircuitTable(toCsv(circuitRowsForColumns(sample(), ["carrier", "circuitId", "mrc"])), "Subset");
    expect(back.document.circuits.map((circuit) => [circuit.circuitId, circuit.carrier, circuit.mrc])).toEqual([
      ["EXA-100-200", "Example Carrier", "$1,200.50"],
      ["SMP-9", "Sample Fiber", "300"],
    ]);
  });
});

describe("circuit revision diff", () => {
  it("counts changed rows, name, and tags", () => {
    const before = sample();
    const after = sample("WAN renamed");
    after.circuits[0]!.bandwidth = "10 Gbps";
    after.circuits.pop();
    after.tags = ["wan"];
    const diff = diffCircuitText(JSON.stringify(before), JSON.stringify(after));
    expect(diff.diagramType).toBe("circuit inventory");
    expect(diff.counts.nodesChanged).toBe(1);
    expect(diff.counts.nodesRemoved).toBe(1);
    expect(diff.summary).toContain("Changed name from `WAN circuits` to `WAN renamed`.");
    expect(diff.summary).toContain("Added tag `wan`.");
  });

  it("names hidden columns by their labels", () => {
    const before = emptyCircuitInventory("WAN");
    const after = { ...before, hiddenColumns: [...before.hiddenColumns, "notes"] };
    const diff = diffCircuitText(JSON.stringify(before), JSON.stringify(after));
    const line = diff.summary.find((entry) => entry.startsWith("Changed hidden columns"));
    expect(line).toContain("A address");
    expect(line).toContain("Notes");
    expect(line).not.toContain("aAddress");
  });
});

describe("circuit inventory files", () => {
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
    expect(dataFileExtension("WAN.circuits.json")).toBe("");
    expect(dataFileExtension("WAN.json")).toBe(".json");
    expect(isDataFile("Sites/WAN.circuits.json")).toBe(false);
    expect(syncFilter(false)("Sites/WAN.circuits.json")).toBe(false);
    expect(syncFilter(true)("Sites/WAN.circuits.json")).toBe(true);
  });

  it("creates, lists, reads, and refuses to overwrite by accident", async () => {
    const created = await request(api)
      .put("/api/circuits/file")
      .set(json)
      .send({ path: "WAN/Carriers", document: { ...sample(), tags: ["wan"] } });
    expect(created.status).toBe(200);
    expect(created.body.path).toBe("WAN/Carriers.circuits.json");

    const listed = await request(api).get("/api/circuits").set("Host", HOST);
    expect(listed.status).toBe(200);
    expect(listed.body.inventories).toHaveLength(1);
    const summary = listed.body.inventories[0];
    expect(summary).toMatchObject({
      path: "WAN/Carriers.circuits.json",
      name: "WAN circuits",
      circuits: 2,
      circuitIds: ["EXA-100-200", "SMP-9"],
      carriers: ["Example Carrier", "Sample Fiber"],
      tags: ["wan"],
    });
    expect(summary.preview).toContain("<svg");
    expect(summary.preview).toContain("Carriers");

    const read = await request(api).get("/api/circuits/file").query({ path: "WAN/Carriers.circuits.json" }).set("Host", HOST);
    expect(read.status).toBe(200);
    expect(read.body.hash).toBe(created.body.hash);
    expect(read.body.document.circuits).toHaveLength(2);

    const again = await request(api).put("/api/circuits/file").set(json).send({ path: "WAN/Carriers.circuits.json", document: sample() });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("exists");
    expect(again.body.suggestedPath).toBe("WAN/Carriers 2.circuits.json");

    const stale = await request(api)
      .put("/api/circuits/file")
      .set(json)
      .send({ path: "WAN/Carriers.circuits.json", document: sample("Changed"), expectedHash: "0".repeat(64) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("conflict");
  });

  it("refuses bad paths and documents", async () => {
    const mmd = await request(api).put("/api/circuits/file").set(json).send({ path: "WAN.mmd", document: sample() });
    expect(mmd.status).toBe(400);
    const cable = await request(api).put("/api/circuits/file").set(json).send({ path: "WAN.cablemap.json", document: sample() });
    expect(cable.status).toBe(400);
    const escape = await request(api).put("/api/circuits/file").set(json).send({ path: "../outside", document: sample() });
    expect(escape.status).toBe(400);
    const notInventory = await request(api).put("/api/circuits/file").set(json).send({ path: "WAN", document: { kind: "other" } });
    expect(notInventory.status).toBe(400);
    expect(notInventory.body.code).toBe("invalid");
    const missing = await request(api).get("/api/circuits/file").query({ path: "Nope.circuits.json" }).set("Host", HOST);
    expect(missing.status).toBe(404);
    await fs.writeFile(path.join(dir, "Broken.circuits.json"), "{not json");
    const broken = await request(api).get("/api/circuits/file").query({ path: "Broken.circuits.json" }).set("Host", HOST);
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toContain(dir);
    const listed = await request(api).get("/api/circuits").set("Host", HOST);
    expect(listed.body.inventories.map((item: { path: string }) => item.path)).toEqual(["Broken.circuits.json"]);
  });

  it("renames, moves, and copies only to the same extension", async () => {
    await request(api).put("/api/circuits/file").set(json).send({ path: "WAN.circuits.json", document: sample() });
    const badRename = await request(api).patch("/api/rename").set(json).send({ from: "WAN.circuits.json", to: "WAN.mmd" });
    expect(badRename.status).toBe(400);
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "WAN.circuits.json", to: "Core.circuits.json" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.path).toBe("Core.circuits.json");
    await fs.mkdir(path.join(dir, "Sites"));
    const moved = await request(api).post("/api/move").set(json).send({ from: "Core.circuits.json", toFolder: "Sites" });
    expect(moved.status).toBe(200);
    expect(moved.body.path).toBe("Sites/Core.circuits.json");
    const copied = await request(api).post("/api/duplicate").set(json).send({ path: "Sites/Core.circuits.json" });
    expect(copied.status).toBe(201);
    expect(copied.body.path).toMatch(/\.circuits\.json$/);
    expect(copied.body.path).not.toBe("Sites/Core.circuits.json");
    const listed = await request(api).get("/api/circuits").set("Host", HOST);
    expect(listed.body.inventories).toHaveLength(2);
  });

  it("moves to the trash and restores as a circuit inventory", async () => {
    await request(api).put("/api/circuits/file").set(json).send({ path: "WAN.circuits.json", document: sample() });
    const trashed = await request(api).delete("/api/circuits/file").query({ path: "WAN.circuits.json" }).set(json).send({});
    expect(trashed.status).toBe(200);
    expect(trashed.body.kind).toBe("circuits");
    const items = await request(api).get("/api/trash").set("Host", HOST);
    const item = items.body.items.find((entry: { originalPath: string }) => entry.originalPath === "WAN.circuits.json");
    expect(item.kind).toBe("circuits");
    const badRestore = await request(api).post("/api/trash/restore").set(json).send({ id: item.id, path: "WAN.mmd" });
    expect(badRestore.status).toBe(400);
    const restored = await request(api).post("/api/trash/restore").set(json).send({ id: item.id });
    expect(restored.status).toBe(200);
    expect(restored.body.path).toBe("WAN.circuits.json");
    const read = await request(api).get("/api/circuits/file").query({ path: "WAN.circuits.json" }).set("Host", HOST);
    expect(read.body.document.circuits).toHaveLength(2);
  });

  it("keeps history, diffs, and restores through the lock", async () => {
    const file = "WAN.circuits.json";
    const created = await request(api).put("/api/circuits/file").set(json).send({ path: file, document: sample() });
    const locked = await request(api).post("/api/lock").set(json).send({ path: file, sessionId: "tab-circuits" });
    expect(locked.status).toBe(200);
    const next = sample("WAN next");
    next.circuits[0]!.bandwidth = "10 Gbps";
    const unlocked = await request(api).put("/api/circuits/file").set(json).send({ path: file, document: next, expectedHash: created.body.hash });
    expect(unlocked.status).toBe(423);
    const saved = await request(api)
      .put("/api/circuits/file")
      .set(json)
      .send({ path: file, document: next, expectedHash: created.body.hash, lockToken: locked.body.token });
    expect(saved.status).toBe(200);
    const history = await request(api).get("/api/history").query({ path: file }).set("Host", HOST);
    expect(history.body.revisions).toHaveLength(1);
    const id = history.body.revisions[0].id as string;
    const diff = await request(api).get("/api/history/diff").query({ path: file, from: id }).set("Host", HOST);
    expect(diff.status).toBe(200);
    expect(diff.body.diagramType).toBe("circuit inventory");
    expect(diff.body.counts.nodesChanged).toBe(1);
    const restored = await request(api).post("/api/history/restore").set(json).send({ path: file, id, lockToken: locked.body.token });
    expect(restored.status).toBe(200);
    const read = await request(api).get("/api/circuits/file").query({ path: file }).set("Host", HOST);
    expect(read.body.document.name).toBe("WAN circuits");
  });

  it("counts inventory tags with diagram and cable map tags", async () => {
    await request(api).put("/api/circuits/file").set(json).send({ path: "WAN.circuits.json", document: { ...sample(), tags: ["wan"] } });
    const listed = await listWorkspaceTags();
    expect(listed.tags.find((item) => item.tag === "wan")).toEqual({
      tag: "wan",
      count: 1,
      diagrams: 0,
      cableMaps: 0,
      circuitInventories: 1,
      runbooks: 0,
      rackElevations: 0,
      ipPlans: 0,
      sites: 0,
    });
  });
});
