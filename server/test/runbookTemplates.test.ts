import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { validateRunbook } from "../src/runbooks/grid.js";
import { RUNBOOK_KIND, blankStep, emptyRunbook, normalizeRunbook, visibleStepColumns } from "../src/runbooks/model.js";
import {
  RUNBOOK_TEMPLATE_CATEGORY,
  RUNBOOK_TEMPLATES,
  isRunbookTemplateId,
  runbookTemplateById,
  runbookTemplateSummary,
} from "../src/runbooks/templates.js";
import { CABLE_TEMPLATES } from "../src/cableMap/templates.js";
import { CIRCUIT_TEMPLATES } from "../src/circuits/templates.js";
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

function sampleRunbook(name: string) {
  const doc = emptyRunbook(name);
  return {
    ...doc,
    tags: ["lab"],
    steps: [{ ...blankStep("s1", "Pre-check"), task: "Save the running config", target: "lab-rtr-01" }],
  };
}

describe("shipped change runbook templates", () => {
  it("lists five templates in their own category with ids no other template uses", () => {
    expect(RUNBOOK_TEMPLATE_CATEGORY).toBe("Change runbooks");
    expect(RUNBOOK_TEMPLATES).toHaveLength(5);
    const ids = RUNBOOK_TEMPLATES.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.startsWith("runbook-")).toBe(true);
      expect(isRunbookTemplateId(id)).toBe(true);
    }
    const others = new Set([...CABLE_TEMPLATES, ...CIRCUIT_TEMPLATES].map((item) => item.id));
    expect(ids.some((id) => others.has(id))).toBe(false);
    expect(isRunbookTemplateId("nope")).toBe(false);
    expect(runbookTemplateById("nope")).toBeNull();
  });

  it("builds valid runbooks with a fresh copy each time", () => {
    for (const template of RUNBOOK_TEMPLATES) {
      const doc = template.build();
      expect(doc.kind).toBe(RUNBOOK_KIND);
      expect(normalizeRunbook(doc)).toEqual(doc);
      expect(doc.steps.length).toBeGreaterThan(0);
      expect(doc.name).toBe(template.title);
      expect(template.summary).toEqual(runbookTemplateSummary(doc));
      expect(template.summary[0]).toBe(`${doc.steps.length} steps`);
      const first = runbookTemplateById(template.id);
      first!.steps[0]!.task = "Changed";
      expect(runbookTemplateById(template.id)!.steps[0]!.task).not.toBe("Changed");
    }
  });

  it("has every plan and the pre-check, validation, and rollback phases", () => {
    for (const template of RUNBOOK_TEMPLATES) {
      const doc = template.build();
      for (const field of ["implementationPlan", "testPlan", "backoutPlan", "rollbackTrigger", "communicationPlan"] as const) {
        expect(doc.fields[field].trim()).not.toBe("");
      }
      const phases = new Set(doc.steps.map((step) => step.phase));
      for (const phase of ["Pre-check", "Implementation", "Validation", "Rollback"]) expect(phases.has(phase)).toBe(true);
    }
  });

  it("only warns that the change number is blank, and shows every column a template fills", () => {
    for (const template of RUNBOOK_TEMPLATES) {
      const doc = template.build();
      expect(validateRunbook(doc).map((warning) => warning.field)).toEqual(["changeNumber"]);
      const shown = new Set(visibleStepColumns(doc).map((column) => column.id));
      for (const step of doc.steps) {
        for (const [key, value] of Object.entries(step)) {
          if (key !== "id" && value.trim()) expect(shown.has(key as never)).toBe(true);
        }
      }
    }
  });

  it("leaves the change number, dates, and people blank and uses documentation addresses", () => {
    for (const template of RUNBOOK_TEMPLATES) {
      const doc = template.build();
      for (const field of ["changeNumber", "cabDate", "plannedStart", "plannedEnd", "requestedBy", "changeOwner", "implementer", "approvers", "peerReviewer"] as const) {
        expect(doc.fields[field]).toBe("");
      }
      const text = JSON.stringify(doc);
      for (const match of text.matchAll(/\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}\b/g)) {
        const block = `${match[1]}.${match[2]}.${match[3]}`;
        const privateBlock = match[1] === "10" || block.startsWith("192.168") || /^172\.(1[6-9]|2\d|3[01])\./.test(`${block}.`);
        expect(["192.0.2", "198.51.100", "203.0.113"].includes(block) || privateBlock || match[0].startsWith("0.0.0")).toBe(true);
      }
    }
  });
});

describe("user change runbook templates", () => {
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
    const created = await request(api).post("/api/runbook-templates").set(json).send({
      name: "Lab cutover",
      description: "Our lab cutover steps",
      tags: ["lab", "lab", " wan "],
      document: sampleRunbook("Old name"),
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      id: "lab-cutover",
      title: "Lab cutover",
      description: "Our lab cutover steps",
      tags: ["lab", "wan"],
      category: "User created",
      summary: ["1 step", "1 phase", "Normal change"],
    });
    expect(created.body.document.name).toBe("Lab cutover");
    expect(created.body.document.steps[0].task).toBe("Save the running config");
    const stored = path.join(dataDir, ".templates", "runbooks", "lab-cutover.json");
    expect(JSON.parse(await fs.readFile(stored, "utf8")).title).toBe("Lab cutover");

    const clash = await request(api).post("/api/runbook-templates").set(json).send({
      name: "Lab cutover",
      document: emptyRunbook("Lab cutover"),
    });
    expect(clash.status).toBe(409);
    expect(clash.body.code).toBe("exists");

    const replaced = await request(api).post("/api/runbook-templates").set(json).send({
      name: "Lab cutover",
      document: emptyRunbook("Lab cutover"),
      replace: true,
    });
    expect(replaced.status).toBe(201);
    expect(replaced.body.document.steps).toHaveLength(0);

    const listed = await request(api).get("/api/runbook-templates").set({ Host: HOST });
    expect(listed.status).toBe(200);
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["lab-cutover"]);

    const opened = await request(api).get("/api/runbook-templates/lab-cutover").set({ Host: HOST });
    expect(opened.status).toBe(200);
    expect(opened.body.document.kind).toBe(RUNBOOK_KIND);

    const renamed = await request(api).post("/api/runbook-templates/lab-cutover/rename").set(json).send({ name: "Lab WAN cutover" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.id).toBe("lab-wan-cutover");
    expect(renamed.body.document.name).toBe("Lab WAN cutover");
    await expect(fs.stat(stored)).rejects.toThrow();

    const removed = await request(api).delete("/api/runbook-templates/lab-wan-cutover").set(json);
    expect(removed.status).toBe(204);
    const gone = await request(api).get("/api/runbook-templates/lab-wan-cutover").set({ Host: HOST });
    expect(gone.status).toBe(404);
  });

  it("refuses a rename onto another template and a bad name, id, or document", async () => {
    for (const name of ["First", "Second"]) {
      const made = await request(api).post("/api/runbook-templates").set(json).send({ name, document: emptyRunbook(name) });
      expect(made.status).toBe(201);
    }
    const onto = await request(api).post("/api/runbook-templates/first/rename").set(json).send({ name: "Second" });
    expect(onto.status).toBe(409);
    const blank = await request(api).post("/api/runbook-templates/first/rename").set(json).send({ name: "!!!" });
    expect(blank.status).toBe(400);
    const traversal = await request(api).get(`/api/runbook-templates/${encodeURIComponent("../secret")}`).set({ Host: HOST });
    expect(traversal.status).toBe(400);
    const notRunbook = await request(api).post("/api/runbook-templates").set(json).send({ name: "Cable", document: { kind: "nerdgram.cablemap" } });
    expect(notRunbook.status).toBe(400);
    const notObject = await request(api).post("/api/runbook-templates").set(json).send([1, 2]);
    expect(notObject.status).toBe(400);
  });

  it("skips a damaged template file in the list and keeps cable templates apart", async () => {
    const root = path.join(dataDir, ".templates", "runbooks");
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(path.join(root, "broken.json"), "{not json", "utf8");
    await fs.writeFile(path.join(root, "notes.txt"), "ignored", "utf8");
    const made = await request(api).post("/api/runbook-templates").set(json).send({ name: "Good", document: emptyRunbook("Good") });
    expect(made.status).toBe(201);
    const listed = await request(api).get("/api/runbook-templates").set({ Host: HOST });
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["good"]);
    const broken = await request(api).get("/api/runbook-templates/broken").set({ Host: HOST });
    expect(broken.status).toBe(400);
    const cables = await request(api).get("/api/cable-templates").set({ Host: HOST });
    expect(cables.body.templates).toEqual([]);
  });

  it("refuses a cross-site write", async () => {
    const response = await request(api)
      .post("/api/runbook-templates")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ name: "X", document: emptyRunbook("X") });
    expect(response.status).toBe(403);
  });
});
