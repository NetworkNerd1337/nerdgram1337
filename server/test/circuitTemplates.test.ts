import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { validateInventory } from "../src/circuits/grid.js";
import { CIRCUITS_KIND, emptyCircuitInventory, normalizeCircuitInventory, visibleCircuitColumns } from "../src/circuits/model.js";
import {
  CIRCUIT_TEMPLATE_CATEGORY,
  CIRCUIT_TEMPLATES,
  circuitTemplateById,
  circuitTemplateSummary,
  isCircuitTemplateId,
} from "../src/circuits/templates.js";
import { CABLE_TEMPLATES } from "../src/cableMap/templates.js";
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

function sampleInventory(name: string) {
  const doc = emptyCircuitInventory(name);
  return {
    ...doc,
    tags: ["lab"],
    circuits: [{ ...doc.circuits[0], id: "c1", circuitId: "LAB-0001", carrier: "Example Telecom", serviceType: "DIA" }],
  };
}

describe("shipped circuit inventory templates", () => {
  it("lists five templates in their own category with ids no other template uses", () => {
    expect(CIRCUIT_TEMPLATE_CATEGORY).toBe("Circuit inventories");
    expect(CIRCUIT_TEMPLATES).toHaveLength(5);
    const ids = CIRCUIT_TEMPLATES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.startsWith("circuit-")).toBe(true);
      expect(isCircuitTemplateId(id)).toBe(true);
    }
    const cableIds = new Set(CABLE_TEMPLATES.map((item) => item.id));
    expect(ids.some((id) => cableIds.has(id))).toBe(false);
    expect(isCircuitTemplateId("nope")).toBe(false);
    expect(circuitTemplateById("nope")).toBeNull();
  });

  it("builds valid inventories with a fresh copy each time", () => {
    for (const template of CIRCUIT_TEMPLATES) {
      const doc = template.build();
      expect(doc.kind).toBe(CIRCUITS_KIND);
      expect(normalizeCircuitInventory(doc)).toEqual(doc);
      expect(doc.circuits.length).toBeGreaterThan(0);
      expect(doc.name).toBe(template.title);
      expect(template.summary).toEqual(circuitTemplateSummary(doc));
      expect(template.summary[0]).toBe(`${doc.circuits.length} circuits`);
      const carriers = new Set(doc.circuits.map((circuit) => circuit.carrier));
      expect(template.summary[2]).toBe(carriers.size === 1 ? [...carriers][0] : `${carriers.size} carriers`);
      const first = circuitTemplateById(template.id);
      first!.circuits[0].carrier = "Changed";
      expect(circuitTemplateById(template.id)!.circuits[0].carrier).not.toBe("Changed");
    }
  });

  it("opens with no warnings, and shows every column a template fills", () => {
    for (const template of CIRCUIT_TEMPLATES) {
      const doc = template.build();
      expect(validateInventory(doc, "2026-12-17")).toEqual([]);
      const shown = new Set(visibleCircuitColumns(doc).map((column) => column.id));
      for (const circuit of doc.circuits) {
        for (const [key, value] of Object.entries(circuit)) {
          if (key !== "id" && value.trim()) expect(shown.has(key as never)).toBe(true);
        }
      }
    }
  });

  it("uses only synthetic contact details and documentation address blocks", () => {
    for (const template of CIRCUIT_TEMPLATES) {
      for (const circuit of template.build().circuits) {
        if (circuit.supportEmail) expect(circuit.supportEmail).toMatch(/@example\.(com|net|org)$/);
        if (circuit.supportPhone) expect(circuit.supportPhone).toMatch(/555-01\d\d$/);
        const block = circuit.ipAddressing.match(/^(\d+\.\d+\.\d+)\./);
        if (block) expect(["192.0.2", "198.51.100", "203.0.113"]).toContain(block[1]);
        expect(circuit.contractStart).toBe("");
        expect(circuit.contractEnd).toBe("");
      }
    }
  });
});

describe("user circuit inventory templates", () => {
  let cleanup = async () => {};
  let dataDir = "";
  const api = app();

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    dataDir = temp.dir;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("creates, lists, opens, renames, replaces, and deletes a template", async () => {
    const created = await request(api).post("/api/circuit-templates").set(json).send({
      name: "Lab circuits",
      description: "Our lab carriers",
      tags: ["lab", "lab", " wan "],
      document: sampleInventory("Old name"),
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      id: "lab-circuits",
      title: "Lab circuits",
      description: "Our lab carriers",
      tags: ["lab", "wan"],
      category: "User created",
      summary: ["1 circuit", "DIA", "Example Telecom"],
    });
    expect(created.body.document.name).toBe("Lab circuits");
    expect(created.body.document.circuits[0].circuitId).toBe("LAB-0001");
    const stored = path.join(dataDir, ".templates", "circuits", "lab-circuits.json");
    expect(JSON.parse(await fs.readFile(stored, "utf8")).title).toBe("Lab circuits");

    const clash = await request(api).post("/api/circuit-templates").set(json).send({
      name: "Lab circuits",
      document: emptyCircuitInventory("Lab circuits"),
    });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("exists");

    const replaced = await request(api).post("/api/circuit-templates").set(json).send({
      name: "Lab circuits",
      document: emptyCircuitInventory("Lab circuits"),
      replace: true,
    });
    expect(replaced.status).toBe(201);
    expect(replaced.body.document.circuits).toHaveLength(0);

    const listed = await request(api).get("/api/circuit-templates").set({ Host: HOST });
    expect(listed.status).toBe(200);
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["lab-circuits"]);

    const opened = await request(api).get("/api/circuit-templates/lab-circuits").set({ Host: HOST });
    expect(opened.status).toBe(200);
    expect(opened.body.document.kind).toBe(CIRCUITS_KIND);

    const renamed = await request(api).post("/api/circuit-templates/lab-circuits/rename").set(json).send({ name: "Lab WAN" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.id).toBe("lab-wan");
    expect(renamed.body.document.name).toBe("Lab WAN");
    await expect(fs.stat(stored)).rejects.toThrow();

    const removed = await request(api).delete("/api/circuit-templates/lab-wan").set(json);
    expect(removed.status).toBe(204);
    const gone = await request(api).get("/api/circuit-templates/lab-wan").set({ Host: HOST });
    expect(gone.status).toBe(404);
  });

  it("refuses a rename onto another template and a bad name, id, or document", async () => {
    for (const name of ["First", "Second"]) {
      const made = await request(api).post("/api/circuit-templates").set(json).send({ name, document: emptyCircuitInventory(name) });
      expect(made.status).toBe(201);
    }
    const onto = await request(api).post("/api/circuit-templates/first/rename").set(json).send({ name: "Second" });
    expect(onto.status).toBe(409);
    const blank = await request(api).post("/api/circuit-templates/first/rename").set(json).send({ name: "!!!" });
    expect(blank.status).toBe(400);
    const traversal = await request(api).get(`/api/circuit-templates/${encodeURIComponent("../secret")}`).set({ Host: HOST });
    expect(traversal.status).toBe(400);
    const notInventory = await request(api).post("/api/circuit-templates").set(json).send({ name: "Cable", document: { kind: "nerdgram.cablemap" } });
    expect(notInventory.status).toBe(400);
    const notObject = await request(api).post("/api/circuit-templates").set(json).send([1, 2]);
    expect(notObject.status).toBe(400);
  });

  it("skips a damaged template file in the list and keeps cable templates apart", async () => {
    const root = path.join(dataDir, ".templates", "circuits");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "broken.json"), "{not json", "utf8");
    await fs.writeFile(path.join(root, "notes.txt"), "ignored", "utf8");
    const made = await request(api).post("/api/circuit-templates").set(json).send({ name: "Good", document: emptyCircuitInventory("Good") });
    expect(made.status).toBe(201);
    const listed = await request(api).get("/api/circuit-templates").set({ Host: HOST });
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["good"]);
    const broken = await request(api).get("/api/circuit-templates/broken").set({ Host: HOST });
    expect(broken.status).toBe(400);
    const cables = await request(api).get("/api/cable-templates").set({ Host: HOST });
    expect(cables.body.templates).toEqual([]);
  });

  it("refuses a cross-site write", async () => {
    const response = await request(api)
      .post("/api/circuit-templates")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ name: "X", document: emptyCircuitInventory("X") });
    expect(response.status).toBe(403);
  });
});
