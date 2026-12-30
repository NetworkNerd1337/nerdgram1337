import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { dataFileExtension } from "../src/dataFiles.js";
import { listWorkspaceTags } from "../src/tags.js";
import { importStepTable, runbookCsvRows, stepCsvRows, stepImportSummary, visibleStepRows } from "../src/runbooks/csv.js";
import { diffRunbookText } from "../src/runbooks/diff.js";
import { phaseOrder, runbookMarkdown } from "../src/runbooks/markdown.js";
import { runbookPreviewSvg } from "../src/runbooks/preview.js";
import { isDataFile, syncFilter } from "../src/sync/layout.js";
import {
  addStep,
  bulkEditSteps,
  deleteSteps,
  duplicateStep,
  durationMinutes,
  fillDownVisibleSteps,
  filterSteps,
  formatMinutes,
  groupSteps,
  isoMinutes,
  moveSteps,
  pasteVisibleSteps,
  runbookSummary,
  updateStep,
  validateRunbook,
} from "../src/runbooks/grid.js";
import {
  DEFAULT_HIDDEN_COLUMNS,
  RECORD_FIELD_SPECS,
  RECORD_GROUPS,
  RUNBOOK_KIND,
  STEP_COLUMNS,
  blankStep,
  emptyRunbook,
  filledRecordGroups,
  isRunbookPath,
  normalizeRunbook,
  runbookFileName,
  runbookStem,
  stepLabel,
  stepNumbers,
  visibleStepColumns,
  withRecordField,
  type RunbookDocument,
} from "../src/runbooks/model.js";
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

/** A short synthetic runbook. Device names and addresses are made up. */
function sample(name = "Edge upgrade"): RunbookDocument {
  let doc = emptyRunbook(name);
  doc = withRecordField(doc, "changeNumber", "CHG0001234");
  doc = withRecordField(doc, "risk", "Moderate");
  doc = withRecordField(doc, "plannedStart", "2026-12-19 22:00");
  doc = withRecordField(doc, "plannedEnd", "2026-12-19 23:00");
  doc = withRecordField(doc, "backoutPlan", "Boot the previous image.\nReload.");
  const steps = [
    { phase: "Pre-check", task: "Save the running config", target: "lab-rtr-01", owner: "Network engineer", duration: "5" },
    { phase: "Implementation", task: "Set the boot image", target: "lab-rtr-01", owner: "Network engineer", duration: "10", details: "boot system flash:new.bin\nwrite memory" },
    { phase: "Validation", task: "Check routing", target: "lab-rtr-01", owner: "Network engineer", duration: "5" },
    { phase: "Rollback", task: "Boot the previous image", target: "lab-rtr-01", owner: "Network engineer", duration: "15" },
  ];
  doc.steps = steps.map((fields, index) => ({ ...blankStep(`s${index + 1}`), status: "Not started", ...fields }));
  return doc;
}

describe("change runbook model", () => {
  it("recognizes the extension and names files", () => {
    expect(isRunbookPath("Changes/Edge.runbook.json")).toBe(true);
    expect(isRunbookPath("Edge.circuits.json")).toBe(false);
    expect(runbookFileName("Edge: upgrade")).toBe("Edge- upgrade.runbook.json");
    expect(runbookFileName("")).toBe("Change runbook.runbook.json");
    expect(runbookStem("Changes/Edge.runbook.json")).toBe("Edge");
  });

  it("starts as a Normal change in Draft with no steps and the default hidden columns", () => {
    const doc = emptyRunbook("New");
    expect(doc.kind).toBe(RUNBOOK_KIND);
    expect(doc.fields.changeType).toBe("Normal");
    expect(doc.fields.state).toBe("Draft");
    expect(doc.steps).toEqual([]);
    expect(doc.hiddenColumns).toEqual(DEFAULT_HIDDEN_COLUMNS);
    expect(doc.tags).toBeUndefined();
    expect(visibleStepColumns(doc).map((column) => column.id)).not.toContain("plannedTime");
  });

  it("has a change record with the usual ITSM fields in groups", () => {
    const ids = RECORD_FIELD_SPECS.map((spec) => spec.id);
    for (const id of ["changeNumber", "changeType", "risk", "impact", "implementationPlan", "testPlan", "backoutPlan", "communicationPlan", "closeNotes"]) {
      expect(ids).toContain(id);
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(RECORD_GROUPS.map((group) => group.label)).toEqual([
      "Change record",
      "Risk and impact",
      "People",
      "Schedule",
      "Scope",
      "Plans",
      "Closure",
    ]);
  });

  it("refuses other documents and cleans what it keeps", () => {
    expect(normalizeRunbook(null)).toBeNull();
    expect(normalizeRunbook({ kind: "nerdgram.circuits", version: 1 })).toBeNull();
    expect(normalizeRunbook({ kind: RUNBOOK_KIND, schemaVersion: 2 })).toBeNull();
    const cleaned = normalizeRunbook({
      kind: RUNBOOK_KIND,
      version: 1,
      name: "",
      hiddenColumns: ["notes", "notes", "bogus"],
      fields: { changeNumber: 42, risk: "High", unknown: "dropped" },
      steps: [{ id: "a", task: "One", extra: "dropped" }, "not a step", { id: "a", task: "Two\r\nlines" }],
      tags: ["lab", "lab", 7, ""],
    });
    expect(cleaned).not.toBeNull();
    expect(cleaned!.name).toBe("Change runbook");
    // Its file says nothing about a run, so those two columns start hidden.
    expect(cleaned!.hiddenColumns).toEqual(["notes", "started", "finished"]);
    expect(cleaned!.fields.changeNumber).toBe("42");
    expect("unknown" in cleaned!.fields).toBe(false);
    expect(cleaned!.steps.map((step) => step.id)).toEqual(["a", "a-2"]);
    expect(cleaned!.steps[1]!.task).toBe("Two\nlines");
    expect("extra" in cleaned!.steps[0]!).toBe(false);
    expect(cleaned!.tags).toEqual(["lab", "7"]);
  });

  it("numbers steps within each phase", () => {
    const doc = addStep(sample(), "Implementation");
    const numbers = stepNumbers(doc.steps);
    expect(doc.steps.map((step) => stepLabel(step, numbers))).toEqual([
      "Pre-check 1",
      "Implementation 1",
      "Validation 1",
      "Rollback 1",
      "Implementation 2",
    ]);
  });

  it("draws a card preview that escapes text", () => {
    const doc = sample("<script>");
    const svg = runbookPreviewSvg(doc);
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("<script>");
  });
});

describe("change runbook step helpers", () => {
  it("adds, duplicates, updates, and deletes steps", () => {
    let doc = addStep(emptyRunbook());
    expect(doc.steps[0]).toMatchObject({ id: "s1", phase: "Pre-check", status: "Not started" });
    doc = updateStep(doc, "s1", "task", "Save the config");
    doc = updateStep(doc, "s1", "notAField", "ignored");
    doc = duplicateStep(doc, "s1");
    expect(doc.steps.map((step) => step.task)).toEqual(["Save the config", "Save the config"]);
    expect(doc.steps[1]!.id).not.toBe("s1");
    doc = addStep(doc);
    expect(doc.steps[2]!.phase).toBe("Pre-check");
    doc = deleteSteps(doc, ["s1"]);
    expect(doc.steps).toHaveLength(2);
    expect(duplicateStep(doc, "missing")).toBe(doc);
  });

  it("moves steps up and down and keeps a selected block together", () => {
    const doc = sample();
    expect(moveSteps(doc, ["s3"], "up").steps.map((step) => step.id)).toEqual(["s1", "s3", "s2", "s4"]);
    expect(moveSteps(doc, ["s1"], "up").steps.map((step) => step.id)).toEqual(["s1", "s2", "s3", "s4"]);
    expect(moveSteps(doc, ["s1", "s2"], "down").steps.map((step) => step.id)).toEqual(["s3", "s1", "s2", "s4"]);
    expect(moveSteps(doc, ["s4"], "down").steps.map((step) => step.id)).toEqual(["s1", "s2", "s3", "s4"]);
  });

  it("bulk edits only filled values and fills down visible steps", () => {
    let doc = bulkEditSteps(sample(), ["s1", "s2"], { status: "Done", owner: "", phase: " " });
    expect(doc.steps.map((step) => step.status)).toEqual(["Done", "Done", "Not started", "Not started"]);
    expect(doc.steps[0]!.owner).toBe("Network engineer");
    doc = fillDownVisibleSteps(doc, "target", ["s2", "s3", "s4"], "s3", "lab-rtr-02", []);
    expect(doc.steps.map((step) => step.target)).toEqual(["lab-rtr-01", "lab-rtr-01", "lab-rtr-02", "lab-rtr-02"]);
  });

  it("pastes a spreadsheet block and adds steps past the end", () => {
    const columns = visibleStepColumns(sample()).map((column) => column.id);
    const taskIndex = columns.indexOf("task");
    const doc = pasteVisibleSteps(sample(), columns, ["s1", "s2", "s3", "s4"], "s4", taskIndex, "Reload\treload\nConfirm\tshow version\n");
    expect(doc.steps).toHaveLength(5);
    expect(doc.steps[3]!.task).toBe("Reload");
    expect(doc.steps[4]).toMatchObject({ task: "Confirm", details: "show version" });
  });

  it("filters and groups", () => {
    const doc = sample();
    expect(filterSteps(doc.steps, "ROUTING").map((step) => step.id)).toEqual(["s3"]);
    expect(filterSteps(doc.steps, "  ")).toHaveLength(4);
    const groups = groupSteps(doc.steps, "phase");
    expect(groups.map((group) => group.key)).toEqual(["Pre-check", "Implementation", "Validation", "Rollback"]);
    expect(groupSteps(doc.steps, "none")).toEqual([{ key: "", steps: doc.steps }]);
  });

  it("reads dates and durations", () => {
    expect(isoMinutes("2026-12-19 22:00")).not.toBeNull();
    expect(isoMinutes("2026-12-19T22:00")).not.toBeNull();
    expect(isoMinutes("2026-02-30")).toBeNull();
    expect(isoMinutes("2026-12-19 22:00", false)).toBeNull();
    expect(durationMinutes("15")).toBe(15);
    expect(durationMinutes("15 min")).toBe(15);
    expect(durationMinutes("soon")).toBeNull();
    expect(formatMinutes(45)).toBe("45 min");
    expect(formatMinutes(90)).toBe("1 h 30 min");
    expect(formatMinutes(120)).toBe("2 h");
  });

  it("totals steps and leaves rollback time out of the estimate", () => {
    const doc = updateStep(updateStep(sample(), "s1", "status", "Done"), "s2", "status", "Failed");
    expect(runbookSummary(doc)).toEqual({ steps: 4, done: 1, failed: 1, rollbackSteps: 1, minutes: 20 });
    expect(runbookSummary(emptyRunbook()).minutes).toBeNull();
  });

  it("warns about the change record and the steps", () => {
    expect(validateRunbook(sample())).toEqual([]);
    let doc = withRecordField(sample(), "changeNumber", "");
    doc = withRecordField(doc, "plannedEnd", "2026-12-19 21:00");
    doc = withRecordField(doc, "cabDate", "next week");
    doc = withRecordField(doc, "changeType", "Emergency");
    doc = withRecordField(doc, "risk", "High");
    doc = withRecordField(doc, "backoutPlan", "");
    doc = deleteSteps(doc, ["s3", "s4"]);
    doc = updateStep(doc, "s2", "task", "");
    doc = updateStep(doc, "s2", "duration", "a while");
    const messages = validateRunbook(doc).map((warning) => warning.message);
    expect(messages).toEqual([
      "The change number is blank.",
      "CAB date is not a valid date. Use YYYY-MM-DD.",
      "Planned end is before planned start.",
      "An emergency change has no justification.",
      "A high risk change has no backout plan.",
      "The runbook has no Rollback steps.",
      "The runbook has no Validation steps.",
      "Implementation 1 has no task.",
      "The duration for Implementation 1 is not a number of minutes.",
    ]);
  });
});

describe("change runbook CSV and Markdown", () => {
  it("exports every column with a step number, and only visible columns for print", () => {
    const rows = stepCsvRows(sample());
    expect(rows[0]).toEqual(["Step", ...STEP_COLUMNS.map((column) => column.label)]);
    expect(rows[2]![0]).toBe("1");
    expect(rows).toHaveLength(5);
    const visible = visibleStepRows(sample());
    expect(visible[0]).not.toContain("Planned time");
  });

  it("imports headers by label, id, or alias, skips a step number, and lists unknown columns", () => {
    const text = "Step,Phase,Task,Device,Commands,Expected,Mystery\n1,Pre-check,Save config,lab-rtr-01,show run,Saved,x\n,,,,,,\n2,Rollback,=Revert,lab-rtr-01,,,\n";
    const result = importStepTable(text, "Imported");
    expect(result.document.name).toBe("Imported");
    expect(result.ignored).toEqual(["Mystery"]);
    expect(result.unterminated).toBe(false);
    expect(result.document.steps).toHaveLength(2);
    expect(result.document.steps[0]).toMatchObject({ phase: "Pre-check", task: "Save config", target: "lab-rtr-01", details: "show run", expectedResult: "Saved" });
    expect(result.document.steps[1]!.task).toBe("=Revert");
  });

  it("round-trips its own CSV export", async () => {
    const { toCsv } = await import("../src/cableMap/csv.js");
    const back = importStepTable(toCsv(stepCsvRows(sample())), "Again");
    expect(back.ignored).toEqual([]);
    expect(back.document.steps.map((step) => step.task)).toEqual(sample().steps.map((step) => step.task));
    expect(back.document.steps[1]!.details).toBe("boot system flash:new.bin\nwrite memory");
  });

  it("exports the whole runbook as one CSV: the change record, a blank row, then the steps", () => {
    const rows = runbookCsvRows(sample());
    expect(rows[0]).toEqual(["Change record"]);
    expect(rows[1]).toEqual(["Group", "Field", "Value"]);
    expect(rows[2]).toEqual(["Change record", "Change number", "CHG0001234"]);
    // Every record field is listed, blank or not, in group order.
    expect(rows.slice(2, 2 + RECORD_FIELD_SPECS.length).map((row) => row[1])).toEqual(RECORD_FIELD_SPECS.map((spec) => spec.label));
    expect(rows.find((row) => row[1] === "Category")).toEqual(["Change record", "Category", ""]);
    const blank = 2 + RECORD_FIELD_SPECS.length;
    expect(rows[blank]).toEqual([]);
    expect(rows[blank + 1]).toEqual(["Steps"]);
    expect(rows.slice(blank + 2)).toEqual(stepCsvRows(sample()));
  });

  it("guards formulas and keeps line breaks in the whole-runbook CSV", async () => {
    const { toCsv } = await import("../src/cableMap/csv.js");
    const doc = withRecordField(sample(), "justification", "=HYPERLINK(1)");
    const text = toCsv(runbookCsvRows(doc));
    expect(text).toContain("Scope,Justification,'=HYPERLINK(1)");
    expect(text).toContain('"Boot the previous image.\nReload."');
    expect(text).toContain("\n\nSteps\n");
  });

  it("imports the whole-runbook CSV back with the record and the steps", async () => {
    const { toCsv } = await import("../src/cableMap/csv.js");
    const doc = withRecordField(sample(), "justification", "=HYPERLINK(1)");
    const back = importStepTable(toCsv(runbookCsvRows(doc)), "Again");
    expect(back.ignored).toEqual([]);
    // Change number, type, state, risk, planned start and end, backout plan, and justification.
    expect(back.recordFields).toBe(8);
    expect(back.document.fields).toEqual(doc.fields);
    expect(back.document.steps.map((step) => step.task)).toEqual(doc.steps.map((step) => step.task));
    expect(back.document.steps[1]!.details).toBe("boot system flash:new.bin\nwrite memory");
    expect(stepImportSummary(back.document.steps.length, back.recordFields)).toBe("4 steps and 8 change record fields will be in the new runbook.");
  });

  it("imports a record-only CSV, lists unknown record fields, and still reads a plain step table", () => {
    const text = "Change record\nGroup,Field,Value\nChange record,Change number,CHG9\nExtra,Mystery field,x\n";
    const recordOnly = importStepTable(text, "Record");
    expect(recordOnly.recordFields).toBe(1);
    expect(recordOnly.document.fields.changeNumber).toBe("CHG9");
    expect(recordOnly.document.steps).toEqual([]);
    expect(recordOnly.ignored).toEqual(["Change record: Mystery field"]);
    const plain = importStepTable("Phase,Task\nPre-check,Save config\n", "Plain");
    expect(plain.recordFields).toBe(0);
    expect(plain.document.steps).toHaveLength(1);
    expect(stepImportSummary(1, 0)).toBe("1 step will be in the new runbook.");
  });

  it("lists the record groups that have text, without blank fields", () => {
    const groups = filledRecordGroups(sample());
    expect(groups.map((group) => group.label)).toEqual(["Change record", "Risk and impact", "Schedule", "Plans"]);
    expect(groups[0]!.rows).toEqual([
      ["Change number", "CHG0001234"],
      ["Change type", "Normal"],
      ["State", "Draft"],
    ]);
    expect(filledRecordGroups(emptyRunbook()).map((group) => group.label)).toEqual(["Change record"]);
  });

  it("writes a method of procedure with the record first and one table per phase", () => {
    const doc = { ...sample(), tags: ["lab"] };
    doc.steps.push({ ...blankStep("s9", "Custom"), task: "Tell the | team" });
    const markdown = runbookMarkdown(doc);
    expect(markdown.startsWith("# CHG0001234: Edge upgrade\n")).toBe(true);
    expect(markdown).toContain("| Change number | CHG0001234 |");
    expect(markdown).toContain("### Backout or rollback plan\n\nBoot the previous image.  \nReload.");
    expect(markdown).not.toContain("| Category |");
    expect(markdown.indexOf("### Pre-check")).toBeLessThan(markdown.indexOf("### Rollback"));
    expect(markdown).toContain("boot system flash:new.bin<br>write memory");
    expect(markdown).toContain("Tell the \\| team");
    expect(phaseOrder(doc.steps)).toEqual(["Pre-check", "Implementation", "Validation", "Rollback", "Custom"]);
  });
});

describe("change runbook revision diff", () => {
  it("counts changed steps and names changed record fields", () => {
    const before = sample();
    const after = withRecordField(updateStep(sample(), "s2", "task", "Set the new boot image"), "state", "Scheduled");
    const diff = diffRunbookText(JSON.stringify(before), JSON.stringify({ ...after, tags: ["lab"] }));
    expect(diff.diagramType).toBe("change runbook");
    expect(diff.counts.nodesChanged).toBe(1);
    expect(diff.summary).toContain("Changed State from `Draft` to `Scheduled`.");
    expect(diff.summary).toContain("Added tag `lab`.");
  });
});

describe("change runbook files", () => {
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
    expect(dataFileExtension("Edge.runbook.json")).toBe("");
    expect(isDataFile("Changes/Edge.runbook.json")).toBe(false);
    expect(syncFilter(false)("Changes/Edge.runbook.json")).toBe(false);
    expect(syncFilter(true)("Changes/Edge.runbook.json")).toBe(true);
  });

  it("creates, lists, reads, and refuses to overwrite by accident", async () => {
    const created = await request(api)
      .put("/api/runbooks/file")
      .set(json)
      .send({ path: "Changes/Edge", document: { ...sample(), tags: ["lab"] } });
    expect(created.status).toBe(200);
    expect(created.body.path).toBe("Changes/Edge.runbook.json");

    const listed = await request(api).get("/api/runbooks").set("Host", HOST);
    expect(listed.status).toBe(200);
    expect(listed.body.runbooks).toHaveLength(1);
    const summary = listed.body.runbooks[0];
    expect(summary).toMatchObject({
      path: "Changes/Edge.runbook.json",
      name: "Edge upgrade",
      steps: 4,
      changeNumber: "CHG0001234",
      changeType: "Normal",
      state: "Draft",
      plannedStart: "2026-12-19 22:00",
      tags: ["lab"],
    });
    expect(summary.tasks).toContain("Check routing");
    expect(summary.targets).toContain("lab-rtr-01");
    expect(summary.preview).toContain("<svg");

    const read = await request(api).get("/api/runbooks/file").query({ path: "Changes/Edge.runbook.json" }).set("Host", HOST);
    expect(read.status).toBe(200);
    expect(read.body.hash).toBe(created.body.hash);
    expect(read.body.document.steps).toHaveLength(4);

    const again = await request(api).put("/api/runbooks/file").set(json).send({ path: "Changes/Edge.runbook.json", document: sample() });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("exists");
    expect(again.body.suggestedPath).toBe("Changes/Edge 2.runbook.json");

    const stale = await request(api)
      .put("/api/runbooks/file")
      .set(json)
      .send({ path: "Changes/Edge.runbook.json", document: sample("Changed"), expectedHash: "0".repeat(64) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("conflict");
  });

  it("refuses bad paths and documents", async () => {
    for (const bad of ["Edge.mmd", "Edge.cablemap.json", "Edge.circuits.json", "../outside"]) {
      const response = await request(api).put("/api/runbooks/file").set(json).send({ path: bad, document: sample() });
      expect(response.status).toBe(400);
    }
    const notRunbook = await request(api).put("/api/runbooks/file").set(json).send({ path: "Edge", document: { kind: "other" } });
    expect(notRunbook.status).toBe(400);
    expect(notRunbook.body.code).toBe("invalid");
    const missing = await request(api).get("/api/runbooks/file").query({ path: "Nope.runbook.json" }).set("Host", HOST);
    expect(missing.status).toBe(404);
    await fs.writeFile(path.join(dir, "Broken.runbook.json"), "{not json");
    const broken = await request(api).get("/api/runbooks/file").query({ path: "Broken.runbook.json" }).set("Host", HOST);
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toContain(dir);
    const listed = await request(api).get("/api/runbooks").set("Host", HOST);
    expect(listed.body.runbooks.map((item: { path: string }) => item.path)).toEqual(["Broken.runbook.json"]);
  });

  it("refuses a cross-site write", async () => {
    const response = await request(api)
      .put("/api/runbooks/file")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ path: "Edge.runbook.json", document: sample() });
    expect(response.status).toBe(403);
  });

  it("renames, moves, and copies only to the same extension", async () => {
    await request(api).put("/api/runbooks/file").set(json).send({ path: "Edge.runbook.json", document: sample() });
    const badRename = await request(api).patch("/api/rename").set(json).send({ from: "Edge.runbook.json", to: "Edge.circuits.json" });
    expect(badRename.status).toBe(400);
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Edge.runbook.json", to: "Core.runbook.json" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.path).toBe("Core.runbook.json");
    await fs.mkdir(path.join(dir, "Changes"));
    const moved = await request(api).post("/api/move").set(json).send({ from: "Core.runbook.json", toFolder: "Changes" });
    expect(moved.status).toBe(200);
    expect(moved.body.path).toBe("Changes/Core.runbook.json");
    const copied = await request(api).post("/api/duplicate").set(json).send({ path: "Changes/Core.runbook.json" });
    expect(copied.status).toBe(201);
    expect(copied.body.path).toMatch(/\.runbook\.json$/);
    expect(copied.body.path).not.toBe("Changes/Core.runbook.json");
    const listed = await request(api).get("/api/runbooks").set("Host", HOST);
    expect(listed.body.runbooks).toHaveLength(2);
  });

  it("moves to the trash and restores as a change runbook", async () => {
    await request(api).put("/api/runbooks/file").set(json).send({ path: "Edge.runbook.json", document: sample() });
    const trashed = await request(api).delete("/api/runbooks/file").query({ path: "Edge.runbook.json" }).set(json).send({});
    expect(trashed.status).toBe(200);
    expect(trashed.body.kind).toBe("runbook");
    const items = await request(api).get("/api/trash").set("Host", HOST);
    const item = items.body.items.find((entry: { originalPath: string }) => entry.originalPath === "Edge.runbook.json");
    expect(item.kind).toBe("runbook");
    const badRestore = await request(api).post("/api/trash/restore").set(json).send({ id: item.id, path: "Edge.mmd" });
    expect(badRestore.status).toBe(400);
    const restored = await request(api).post("/api/trash/restore").set(json).send({ id: item.id });
    expect(restored.status).toBe(200);
    expect(restored.body.path).toBe("Edge.runbook.json");
    const read = await request(api).get("/api/runbooks/file").query({ path: "Edge.runbook.json" }).set("Host", HOST);
    expect(read.body.document.steps).toHaveLength(4);
  });

  it("keeps history, diffs, and restores through the lock", async () => {
    const file = "Edge.runbook.json";
    const created = await request(api).put("/api/runbooks/file").set(json).send({ path: file, document: sample() });
    const locked = await request(api).post("/api/lock").set(json).send({ path: file, sessionId: "tab-runbooks" });
    expect(locked.status).toBe(200);
    const next = updateStep(sample("Edge next"), "s2", "duration", "20");
    const unlocked = await request(api).put("/api/runbooks/file").set(json).send({ path: file, document: next, expectedHash: created.body.hash });
    expect(unlocked.status).toBe(423);
    const saved = await request(api)
      .put("/api/runbooks/file")
      .set(json)
      .send({ path: file, document: next, expectedHash: created.body.hash, lockToken: locked.body.token });
    expect(saved.status).toBe(200);
    const history = await request(api).get("/api/history").query({ path: file }).set("Host", HOST);
    expect(history.body.revisions).toHaveLength(1);
    const id = history.body.revisions[0].id as string;
    const diff = await request(api).get("/api/history/diff").query({ path: file, from: id }).set("Host", HOST);
    expect(diff.status).toBe(200);
    expect(diff.body.diagramType).toBe("change runbook");
    expect(diff.body.counts.nodesChanged).toBe(1);
    const restored = await request(api).post("/api/history/restore").set(json).send({ path: file, id, lockToken: locked.body.token });
    expect(restored.status).toBe(200);
    const read = await request(api).get("/api/runbooks/file").query({ path: file }).set("Host", HOST);
    expect(read.body.document.name).toBe("Edge upgrade");
  });

  it("counts runbook tags with the other documents", async () => {
    await request(api).put("/api/runbooks/file").set(json).send({ path: "Edge.runbook.json", document: { ...sample(), tags: ["lab"] } });
    const listed = await listWorkspaceTags();
    expect(listed.tags.find((item) => item.tag === "lab")).toEqual({
      tag: "lab",
      count: 1,
      diagrams: 0,
      cableMaps: 0,
      circuitInventories: 0,
      runbooks: 1,
      rackElevations: 0,
      ipPlans: 0,
      sites: 0,
    });
  });
});
