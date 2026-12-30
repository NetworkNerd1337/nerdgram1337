/**
 * Running a change: what each press on the Run tab writes. Every function
 * takes the runbook and the time on its clock, and returns the runbook with
 * ordinary fields filled in, so a run is only text that anyone can correct.
 */
import { durationMinutes, runbookSummary } from "./grid.js";
import type { RunbookDocument, RunbookStep, StepField } from "./model.js";
import { minutesBetween } from "./runClock.js";

/** Columns a run fills. They are shown once a change starts. */
const RUN_COLUMNS: readonly StepField[] = ["started", "finished"];

export type StepOutcome = "Done" | "Failed" | "Skipped";

function key(value: string): string {
  return value.trim().toLowerCase();
}

export function isRollbackStep(step: RunbookStep): boolean {
  return key(step.phase) === "rollback";
}

/** A step with a result. Any status a person typed that is not a waiting one counts. */
export function stepFinished(step: RunbookStep): boolean {
  return ["done", "failed", "skipped"].includes(key(step.status));
}

export function stepRunning(step: RunbookStep): boolean {
  return key(step.status) === "in progress";
}

/** Rollback has started when any rollback step has. */
export function rollbackStarted(doc: RunbookDocument): boolean {
  return doc.steps.some((step) => isRollbackStep(step) && (stepFinished(step) || stepRunning(step) || step.started.trim() !== ""));
}

/** Minutes a step took, or null when it has no start and finish that make sense. */
export function stepMinutes(step: RunbookStep, timeZone: string): number | null {
  if (!step.started.trim() || !step.finished.trim()) return null;
  const minutes = minutesBetween(step.started, step.finished, timeZone);
  return minutes === null || minutes < 0 ? null : minutes;
}

/** Minutes the change took, or null when it has not finished. */
export function changeMinutes(doc: RunbookDocument): number | null {
  const { actualStart, actualEnd, timeZone } = doc.fields;
  if (!actualStart.trim() || !actualEnd.trim()) return null;
  const minutes = minutesBetween(actualStart, actualEnd, timeZone);
  return minutes === null || minutes < 0 ? null : minutes;
}

export type RunProgress = {
  started: boolean;
  ended: boolean;
  /** Steps with a result, out of the ones that count. Rollback steps count once rollback starts. */
  finished: number;
  total: number;
  failed: number;
  /** Planned minutes of every step before rollback, or null. */
  planned: number | null;
  /** For finished steps with both a duration and times: what they took, and what was planned. */
  took: { actual: number; planned: number } | null;
};

export function runProgress(doc: RunbookDocument): RunProgress {
  const rolling = rollbackStarted(doc);
  const counted = doc.steps.filter((step) => rolling || !isRollbackStep(step));
  let actual = 0;
  let planned = 0;
  let timed = 0;
  for (const step of doc.steps) {
    const minutes = stepMinutes(step, doc.fields.timeZone);
    const plan = durationMinutes(step.duration);
    if (minutes === null || plan === null) continue;
    actual += minutes;
    planned += plan;
    timed += 1;
  }
  return {
    started: doc.fields.actualStart.trim() !== "",
    ended: doc.fields.actualEnd.trim() !== "",
    finished: counted.filter(stepFinished).length,
    total: counted.length,
    failed: counted.filter((step) => key(step.status) === "failed").length,
    planned: runbookSummary(doc).minutes,
    took: timed > 0 ? { actual, planned } : null,
  };
}

/** Steps that a finished change leaves without a result. Unused rollback steps are not among them. */
export function unfinishedSteps(doc: RunbookDocument): RunbookStep[] {
  const rolling = rollbackStarted(doc);
  return doc.steps.filter((step) => !stepFinished(step) && (rolling || !isRollbackStep(step)));
}

/** The next step without a result, after `afterId`, then from the top. Rollback steps and the others are separate lists. */
export function nextStep(doc: RunbookDocument, afterId: string): RunbookStep | null {
  const from = doc.steps.findIndex((step) => step.id === afterId);
  const current = doc.steps[from];
  const rolling = current ? isRollbackStep(current) : rollbackStarted(doc);
  const open = (step: RunbookStep) => isRollbackStep(step) === rolling && !stepFinished(step);
  return doc.steps.slice(from + 1).find(open) ?? doc.steps.slice(0, Math.max(0, from)).find(open) ?? null;
}

/** Where to carry on: the step in progress, else the next one without a result, else the last step. */
export function currentStep(doc: RunbookDocument): RunbookStep | null {
  const rolling = rollbackStarted(doc);
  const running = doc.steps.filter(stepRunning);
  const inList = (step: RunbookStep) => isRollbackStep(step) === rolling;
  return running.find(inList) ?? running[0] ?? nextStep(doc, "") ?? doc.steps.filter(inList).at(-1) ?? doc.steps.at(-1) ?? null;
}

export function firstRollbackStep(doc: RunbookDocument): RunbookStep | null {
  return doc.steps.find((step) => isRollbackStep(step) && !stepFinished(step)) ?? null;
}

function withStep(doc: RunbookDocument, id: string, patch: Partial<Record<StepField, string>>): RunbookDocument {
  return { ...doc, steps: doc.steps.map((step) => (step.id === id ? { ...step, ...patch } : step)) };
}

/** Start the change. The columns a run fills are shown from here on. */
export function startChange(doc: RunbookDocument, now: string): RunbookDocument {
  return {
    ...doc,
    hiddenColumns: doc.hiddenColumns.filter((id) => !(RUN_COLUMNS as readonly string[]).includes(id)),
    fields: { ...doc.fields, actualStart: now, actualEnd: "", state: "Implement" },
  };
}

/** Start a step, or start it over. */
export function startStep(doc: RunbookDocument, id: string, now: string): RunbookDocument {
  return withStep(doc, id, { status: "In progress", started: now, finished: "" });
}

export function finishStep(doc: RunbookDocument, id: string, outcome: StepOutcome, now: string): RunbookDocument {
  return withStep(doc, id, { status: outcome, finished: now });
}

/** Undo a press: a finished step is in progress again, and a step in progress is not started. */
export function reopenStep(doc: RunbookDocument, id: string): RunbookDocument {
  const step = doc.steps.find((item) => item.id === id);
  if (!step) return doc;
  if (stepFinished(step) && step.started.trim()) return withStep(doc, id, { status: "In progress", finished: "" });
  return withStep(doc, id, { status: "Not started", started: "", finished: "" });
}

export function finishChange(doc: RunbookDocument, result: { outcome: string; closeNotes: string }, now: string): RunbookDocument {
  return { ...doc, fields: { ...doc.fields, ...result, actualEnd: now, state: "Review" } };
}

/** Undo Finish change. The outcome and close notes stay for next time. */
export function reopenChange(doc: RunbookDocument): RunbookDocument {
  return { ...doc, fields: { ...doc.fields, actualEnd: "", state: "Implement" } };
}

/** The runbook holds something a run wrote. */
export function hasRunRecord(doc: RunbookDocument): boolean {
  const { actualStart, actualEnd, outcome, closeNotes } = doc.fields;
  if ([actualStart, actualEnd, outcome, closeNotes].some((value) => value.trim())) return true;
  return doc.steps.some((step) => step.started.trim() || step.finished.trim() || step.actualResult.trim() || stepRunning(step) || stepFinished(step));
}

/**
 * The runbook ready to plan again: no actual times, step results, outcome, or
 * close notes. The plan and the notes stay. A state that a run or its close
 * set goes back to Draft. A runbook with nothing to clear is returned as is.
 */
export function clearRunRecord(doc: RunbookDocument): RunbookDocument {
  if (!hasRunRecord(doc)) return doc;
  const ran = ["implement", "review", "closed", "cancelled"].includes(key(doc.fields.state));
  return {
    ...doc,
    hiddenColumns: [...new Set([...doc.hiddenColumns, ...RUN_COLUMNS])],
    fields: { ...doc.fields, actualStart: "", actualEnd: "", outcome: "", closeNotes: "", ...(ran ? { state: "Draft" } : {}) },
    steps: doc.steps.map((step) => ({ ...step, status: step.status.trim() ? "Not started" : "", started: "", finished: "", actualResult: "" })),
  };
}
