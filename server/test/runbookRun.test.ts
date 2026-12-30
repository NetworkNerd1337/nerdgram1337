import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importStepTable, runbookCsvRows } from "../src/runbooks/csv.js";
import { toCsv } from "../src/cableMap/csv.js";
import { validateRunbook } from "../src/runbooks/grid.js";
import { runbookMarkdown } from "../src/runbooks/markdown.js";
import { blankStep, emptyRunbook, normalizeRunbook, type RunbookDocument } from "../src/runbooks/model.js";
import {
  changeMinutes,
  clearRunRecord,
  currentStep,
  finishChange,
  finishStep,
  firstRollbackStep,
  hasRunRecord,
  nextStep,
  reopenChange,
  reopenStep,
  rollbackStarted,
  runProgress,
  startChange,
  startStep,
  stepMinutes,
  unfinishedSteps,
} from "../src/runbooks/run.js";
import { clockText, knownTimeZone, minutesBetween } from "../src/runbooks/runClock.js";
import { createUserRunbookTemplate } from "../src/runbooks/userTemplates.js";
import { duplicateItem } from "../src/fsStore.js";
import { makeTempDataDir } from "./helpers.js";

function plan(): RunbookDocument {
  const doc = emptyRunbook("Swap");
  const step = (id: string, phase: string, duration = "10") => ({ ...blankStep(id, phase), task: `Task ${id}`, status: "Not started", duration });
  doc.steps = [step("a", "Pre-check"), step("b", "Implementation"), step("c", "Validation"), step("r1", "Rollback"), step("r2", "Rollback")];
  doc.fields.state = "Approved";
  doc.fields.timeZone = "UTC";
  return doc;
}

describe("the runbook clock", () => {
  const moment = new Date("2026-07-01T03:05:00Z");

  it("uses UTC, a named zone, or this computer's time", () => {
    expect(clockText(moment, "UTC")).toBe("2026-07-01 03:05");
    expect(clockText(moment, "America/New_York")).toBe("2026-06-30 23:05");
    expect(clockText(new Date("2026-01-01T05:00:00Z"), "America/New_York")).toBe("2026-01-01 00:00");
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(clockText(moment)).toBe(clockText(moment, own));
    expect(clockText(moment, "Eastern")).toBe(clockText(moment));
  });

  it("knows a zone name, and treats anything else as unknown", () => {
    expect(knownTimeZone(" America/New_York ")).toBe("America/New_York");
    expect(knownTimeZone("UTC")).toBe("UTC");
    for (const value of ["", "  ", "Eastern", "Local time", "UTC-5 (Dallas)"]) expect(knownTimeZone(value)).toBe("");
  });

  it("counts real minutes across a daylight saving change", () => {
    const between = (start: string, end: string, zone: string) => minutesBetween(start, end, zone);
    // 2026-03-08 02:00 skips to 03:00, and 2026-11-01 02:00 goes back to 01:00.
    expect(between("2026-03-08 01:50", "2026-03-08 03:10", "America/New_York")).toBe(20);
    expect(between("2026-11-01 00:30", "2026-11-01 02:30", "America/New_York")).toBe(180);
    expect(between("2026-11-01 01:50", "2026-11-01 01:10", "America/New_York")).toBe(20);
    expect(between("2026-03-08 01:50", "2026-03-08 03:10", "UTC")).toBe(80);
    expect(between("2026-03-08 01:50", "2026-03-08 03:10", "Eastern")).toBe(80);
    expect(between("2026-03-08 01:50", "2026-03-08 03:10", "")).toBe(80);
    expect(between("2026-07-01 23:50", "2026-07-02 00:10", "America/New_York")).toBe(20);
    expect(between("2026-07-01 10:00", "2026-07-01 09:00", "America/New_York")).toBe(-60);
    expect(between("soon", "2026-07-01 09:00", "UTC")).toBeNull();
  });
});

describe("running a change", () => {
  it("records a change from start to finish, and carries on from what is saved", () => {
    let doc = startChange(plan(), "2026-07-01 22:00");
    expect(doc.fields).toMatchObject({ actualStart: "2026-07-01 22:00", state: "Implement" });
    expect(doc.hiddenColumns).toEqual(["plannedTime", "actualResult"]);
    expect(currentStep(doc)?.id).toBe("a");
    doc = finishStep(startStep(doc, "a", "2026-07-01 22:01"), "a", "Done", "2026-07-01 22:06");
    doc = startStep(doc, nextStep(doc, "a")!.id, "2026-07-01 22:07");
    // Saved and read again, as a reload does.
    doc = normalizeRunbook(JSON.parse(JSON.stringify(doc)))!;
    expect(currentStep(doc)?.id).toBe("b");
    expect(runProgress(doc)).toMatchObject({ started: true, ended: false, finished: 1, total: 3, planned: 30, took: { actual: 5, planned: 10 } });
    doc = finishStep(doc, "b", "Skipped", "2026-07-01 22:08");
    expect(unfinishedSteps(doc).map((step) => step.id)).toEqual(["c"]);
    doc = finishStep(startStep(doc, "c", "2026-07-01 22:09"), "c", "Done", "2026-07-01 22:30");
    expect(nextStep(doc, "c")).toBeNull();
    doc = finishChange(doc, { outcome: "Successful", closeNotes: "Fine." }, "2026-07-01 22:31");
    expect(doc.fields).toMatchObject({ actualEnd: "2026-07-01 22:31", state: "Review", outcome: "Successful", closeNotes: "Fine." });
    expect(changeMinutes(doc)).toBe(31);
    expect(reopenChange(doc).fields).toMatchObject({ actualEnd: "", state: "Implement", outcome: "Successful" });
  });

  it("keeps rollback apart until it starts", () => {
    let doc = startChange(plan(), "2026-07-01 22:00");
    doc = finishStep(startStep(doc, "b", "2026-07-01 22:01"), "b", "Failed", "2026-07-01 22:05");
    expect(runProgress(doc)).toMatchObject({ total: 3, failed: 1 });
    expect(rollbackStarted(doc)).toBe(false);
    expect(firstRollbackStep(doc)?.id).toBe("r1");
    doc = startStep(doc, "r1", "2026-07-01 22:06");
    expect(runProgress(doc).total).toBe(5);
    expect(currentStep(doc)?.id).toBe("r1");
    doc = finishStep(doc, "r1", "Done", "2026-07-01 22:10");
    expect(nextStep(doc, "r1")?.id).toBe("r2");
    expect(stepMinutes(doc.steps[3]!, "UTC")).toBe(4);
    expect(unfinishedSteps(doc).map((step) => step.id)).toEqual(["a", "c", "r2"]);
  });

  it("undoes a press", () => {
    let doc = startStep(plan(), "a", "2026-07-01 22:01");
    expect(reopenStep(doc, "a").steps[0]).toMatchObject({ status: "Not started", started: "" });
    doc = reopenStep(finishStep(doc, "a", "Failed", "2026-07-01 22:02"), "a");
    expect(doc.steps[0]).toMatchObject({ status: "In progress", started: "2026-07-01 22:01", finished: "" });
    doc = reopenStep(finishStep(plan(), "a", "Skipped", "2026-07-01 22:02"), "a");
    expect(doc.steps[0]).toMatchObject({ status: "Not started", started: "", finished: "" });
  });

  it("warns about times that cannot be right, and saves them", () => {
    const doc = startStep(plan(), "a", "2026-07-01 22:01");
    doc.steps[0]!.finished = "2026-07-01 21:00";
    doc.steps[1]!.started = "about ten";
    doc.fields.actualStart = "2026-07-01 22:00";
    doc.fields.actualEnd = "2026-07-01 21:00";
    const messages = validateRunbook(doc).map((item) => item.message);
    expect(messages).toContain("Pre-check 1 finished before it started.");
    expect(messages).toContain("The started time for Implementation 1 is not a valid date. Use YYYY-MM-DD HH:MM.");
    expect(messages).toContain("Actual end is before actual start.");
    expect(normalizeRunbook(doc)?.steps[1]?.started).toBe("about ten");
  });
});

describe("a run in the exports", () => {
  const ran = () => {
    const doc = finishStep(startStep(startChange(plan(), "2026-07-01 22:00"), "a", "2026-07-01 22:01"), "a", "Done", "2026-07-01 22:06");
    doc.steps[0]!.actualResult = "All up";
    return finishChange(doc, { outcome: "Successful", closeNotes: "" }, "2026-07-01 23:05");
  };

  it("prints planned against actual, and CSV brings the times back", () => {
    const doc = ran();
    const markdown = runbookMarkdown(doc);
    expect(markdown).toContain("| Actual start | 2026-07-01 22:00 |");
    expect(markdown).toContain("| Status | Started | Finished | Actual (min) |");
    expect(markdown).toContain("| Done | 2026-07-01 22:01 | 2026-07-01 22:06 | 5 |");
    expect(markdown).toContain("The change took 1 h 5 min.");
    const back = importStepTable(toCsv(runbookCsvRows(doc)), "Swap");
    expect(back.ignored).toEqual([]);
    expect(back.document.fields).toEqual(doc.fields);
    expect(back.document.steps.map(({ id: _id, ...rest }) => rest)).toEqual(doc.steps.map(({ id: _id, ...rest }) => rest));
    expect(runbookMarkdown(plan())).not.toContain("Actual (min)");
  });

  it("clears only what the run recorded", () => {
    const doc = ran();
    doc.steps[0]!.notes = "Ask Lee";
    const cleared = clearRunRecord(doc);
    expect(cleared).toEqual({ ...plan(), fields: { ...plan().fields, state: "Draft" }, hiddenColumns: cleared.hiddenColumns, steps: plan().steps.map((step) => (step.id === "a" ? { ...step, notes: "Ask Lee" } : step)) });
    expect([...cleared.hiddenColumns].sort()).toEqual(["actualResult", "finished", "plannedTime", "started"]);
    expect(hasRunRecord(cleared)).toBe(false);
    const untouched = plan();
    expect(clearRunRecord(untouched)).toBe(untouched);
  });

  it("opens an older file unchanged but for the hidden columns", () => {
    const old = JSON.parse(JSON.stringify(plan())) as { fields: Record<string, string>; steps: Record<string, string>[]; hiddenColumns: string[] };
    delete old.fields.actualStart;
    delete old.fields.actualEnd;
    for (const step of old.steps) {
      delete step.started;
      delete step.finished;
    }
    old.hiddenColumns = [];
    const read = normalizeRunbook(old)!;
    expect(read.hiddenColumns).toEqual(["started", "finished"]);
    expect(normalizeRunbook(read)).toEqual(read);
    // Once saved by this release, showing the columns is kept.
    expect(normalizeRunbook({ ...read, hiddenColumns: [] })?.hiddenColumns).toEqual([]);
  });

  describe("copies", () => {
    let data: { dir: string; cleanup: () => Promise<void> };
    beforeEach(async () => (data = await makeTempDataDir()));
    afterEach(() => data.cleanup());

    it("duplicate and template leave the run out, and a runbook that never ran is copied as it is", async () => {
      await fs.writeFile(path.join(data.dir, "Swap.runbook.json"), JSON.stringify(ran()));
      const copy = await duplicateItem("Swap.runbook.json");
      const read = normalizeRunbook(JSON.parse(await fs.readFile(path.join(data.dir, copy.path), "utf8")))!;
      expect(hasRunRecord(read)).toBe(false);
      expect(read.steps.map((step) => step.task)).toEqual(plan().steps.map((step) => step.task));
      const template = await createUserRunbookTemplate({ name: "Swap", document: ran() });
      expect(hasRunRecord(template.document)).toBe(false);
      const bytes = `${JSON.stringify(plan(), null, 2)}\n`;
      await fs.writeFile(path.join(data.dir, "Plan.runbook.json"), bytes);
      const same = await duplicateItem("Plan.runbook.json");
      expect(await fs.readFile(path.join(data.dir, same.path), "utf8")).toBe(bytes);
    });
  });
});
