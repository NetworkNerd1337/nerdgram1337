import {
  RECORD_FIELD_SPECS,
  STEP_COLUMNS,
  blankStep,
  stepFieldValue,
  stepLabel,
  stepNumbers,
  stepRowId,
  withStepField,
  type RunbookDocument,
  type RunbookStep,
  type RunbookWarning,
} from "./model.js";

export type StepGroupBy = "none" | "phase" | "owner" | "status" | "target";

export const STEP_GROUP_CHOICES: { id: StepGroupBy; label: string }[] = [
  { id: "none", label: "None" },
  { id: "phase", label: "Phase" },
  { id: "owner", label: "Owner" },
  { id: "status", label: "Status" },
  { id: "target", label: "Target or CI" },
];

export function nextStepId(doc: RunbookDocument): string {
  const used = new Set(doc.steps.map((step) => step.id));
  let index = doc.steps.length;
  let id = stepRowId(index);
  while (used.has(id)) {
    index += 1;
    id = stepRowId(index);
  }
  return id;
}

/** A new step goes at the end and keeps the phase of the last step, so a phase is written in one run. */
export function addStep(doc: RunbookDocument, phase?: string): RunbookDocument {
  const last = doc.steps[doc.steps.length - 1];
  const step = blankStep(nextStepId(doc), phase ?? last?.phase ?? "Pre-check");
  if (!step.status) step.status = "Not started";
  return { ...doc, steps: [...doc.steps, step] };
}

/** A copy goes right below the source step. The copy keeps every field. */
export function duplicateStep(doc: RunbookDocument, id: string): RunbookDocument {
  const index = doc.steps.findIndex((step) => step.id === id);
  const source = doc.steps[index];
  if (index < 0 || !source) return doc;
  const steps = [...doc.steps];
  steps.splice(index + 1, 0, { ...source, id: nextStepId(doc) });
  return { ...doc, steps };
}

export function deleteSteps(doc: RunbookDocument, ids: readonly string[]): RunbookDocument {
  const drop = new Set(ids);
  return { ...doc, steps: doc.steps.filter((step) => !drop.has(step.id)) };
}

export function updateStep(doc: RunbookDocument, id: string, column: string, value: string): RunbookDocument {
  return {
    ...doc,
    steps: doc.steps.map((step) => (step.id === id ? withStepField(step, column, value) : step)),
  };
}

/**
 * Move the chosen steps one place up or down, as a block that keeps its own
 * order. A step already at the edge stays there.
 */
export function moveSteps(doc: RunbookDocument, ids: readonly string[], direction: "up" | "down"): RunbookDocument {
  const chosen = new Set(ids);
  const steps = [...doc.steps];
  if (direction === "up") {
    for (let index = 1; index < steps.length; index += 1) {
      if (chosen.has(steps[index]!.id) && !chosen.has(steps[index - 1]!.id)) {
        [steps[index - 1], steps[index]] = [steps[index]!, steps[index - 1]!];
      }
    }
  } else {
    for (let index = steps.length - 2; index >= 0; index -= 1) {
      if (chosen.has(steps[index]!.id) && !chosen.has(steps[index + 1]!.id)) {
        [steps[index], steps[index + 1]] = [steps[index + 1]!, steps[index]!];
      }
    }
  }
  return { ...doc, steps };
}

/** A blank patch value keeps what the step has. */
export function bulkEditSteps(doc: RunbookDocument, ids: readonly string[], patch: Record<string, string>): RunbookDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    steps: doc.steps.map((step) => {
      if (!chosen.has(step.id)) return step;
      let next = step;
      for (const [column, value] of Object.entries(patch)) {
        if (value.trim()) next = withStepField(next, column, value.trim());
      }
      return next;
    }),
  };
}

export function fillDownSteps(doc: RunbookDocument, column: string, ids: readonly string[], value: string): RunbookDocument {
  const chosen = new Set(ids);
  return {
    ...doc,
    steps: doc.steps.map((step) => (chosen.has(step.id) ? withStepField(step, column, value) : step)),
  };
}

/** Fill the active cell through the rest of the visible rows, or through the selected rows when more than one is selected. */
export function fillDownVisibleSteps(
  doc: RunbookDocument,
  column: string,
  visibleIds: readonly string[],
  startId: string,
  value: string,
  selected: readonly string[],
): RunbookDocument {
  const start = visibleIds.indexOf(startId);
  const ids = selected.length > 1 ? selected : visibleIds.slice(Math.max(0, start));
  return fillDownSteps(doc, column, ids.length > 0 ? ids : [startId], value);
}

/** A spreadsheet paste fills visible rows from the active cell, then adds steps for the rest. */
export function pasteVisibleSteps(
  doc: RunbookDocument,
  columns: readonly string[],
  visibleIds: readonly string[],
  startId: string,
  columnIndex: number,
  text: string,
): RunbookDocument {
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  if (lines.length === 0) return doc;
  const start = Math.max(0, visibleIds.indexOf(startId));
  const steps = [...doc.steps];
  const indexById = new Map(steps.map((step, index) => [step.id, index]));
  let working: RunbookDocument = { ...doc, steps };
  lines.forEach((line, rowOffset) => {
    const cells = line.split("\t");
    const id = visibleIds[start + rowOffset];
    let index = id ? indexById.get(id) : undefined;
    if (index === undefined) {
      const added = blankStep(nextStepId(working));
      steps.push(added);
      index = steps.length - 1;
      indexById.set(added.id, index);
      working = { ...doc, steps };
    }
    let step = steps[index]!;
    cells.forEach((cell, cellOffset) => {
      const column = columns[columnIndex + cellOffset];
      if (column) step = withStepField(step, column, cell.trim());
    });
    steps[index] = step;
  });
  return { ...doc, steps };
}

/** Steps with any field that contains the text, case ignored. */
export function filterSteps(steps: readonly RunbookStep[], query: string): RunbookStep[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...steps];
  return steps.filter((step) => STEP_COLUMNS.some((column) => step[column.id].toLowerCase().includes(needle)));
}

export type StepGroup = { key: string; steps: RunbookStep[] };

const GROUP_EMPTY: Record<Exclude<StepGroupBy, "none">, string> = {
  phase: "No phase",
  owner: "No owner",
  status: "No status",
  target: "No target",
};

/** Groups keep first-seen order, so steps stay in runbook order inside each group. */
export function groupSteps(steps: readonly RunbookStep[], by: StepGroupBy): StepGroup[] {
  if (by === "none") return [{ key: "", steps: [...steps] }];
  const groups = new Map<string, RunbookStep[]>();
  for (const step of steps) {
    const key = step[by].trim() || GROUP_EMPTY[by];
    const list = groups.get(key);
    if (list) list.push(step);
    else groups.set(key, [step]);
  }
  return [...groups.entries()].map(([key, grouped]) => ({ key, steps: grouped }));
}

/** Values already used in a column, for the cell suggestions list. */
export function stepSuggestions(doc: RunbookDocument, column: string, extra: readonly string[] = []): string[] {
  const values = new Set<string>(extra);
  for (const step of doc.steps) {
    const value = stepFieldValue(step, column).trim();
    if (value) values.add(value);
  }
  return [...values].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).slice(0, 80);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

/** Minutes since 1970-01-01 for `YYYY-MM-DD` or `YYYY-MM-DD HH:MM`, or null when it is not a real date and time. */
export function isoMinutes(value: string, allowTime = true): number | null {
  const trimmed = value.trim();
  const match = (allowTime ? ISO_DATE_TIME : ISO_DATE).exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] === undefined ? 0 : Number(match[4]);
  const minute = match[5] === undefined ? 0 : Number(match[5]);
  const second = match[6] === undefined ? 0 : Number(match[6]);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const time = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return Math.floor(time / 60_000);
}

/** Minutes in a duration cell: a plain number, with an optional "min" or "m". Null when it is not one. */
export function durationMinutes(value: string): number | null {
  const cleaned = value.trim().toLowerCase().replace(/\s*(minutes?|mins?|m)$/, "");
  if (!cleaned) return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  return Number(cleaned);
}

function stepHasData(step: RunbookStep): boolean {
  return STEP_COLUMNS.some((column) => column.id !== "status" && column.id !== "phase" && step[column.id].trim() !== "");
}

function lower(value: string): string {
  return value.trim().toLowerCase();
}

/** Problems worth a look before CAB. Nothing here blocks a save. */
export function validateRunbook(doc: RunbookDocument): RunbookWarning[] {
  const warnings: RunbookWarning[] = [];
  const fields = doc.fields;
  if (!fields.changeNumber.trim()) {
    warnings.push({ stepId: null, field: "changeNumber", message: "The change number is blank." });
  }
  for (const spec of RECORD_FIELD_SPECS) {
    if (!spec.date) continue;
    const value = fields[spec.id].trim();
    if (value && isoMinutes(value, spec.date === "datetime") === null) {
      const hint = spec.date === "datetime" ? "YYYY-MM-DD HH:MM" : "YYYY-MM-DD";
      warnings.push({ stepId: null, field: spec.id, message: `${spec.label} is not a valid date. Use ${hint}.` });
    }
  }
  const start = isoMinutes(fields.plannedStart);
  const end = isoMinutes(fields.plannedEnd);
  if (start !== null && end !== null && end < start) {
    warnings.push({ stepId: null, field: "plannedEnd", message: "Planned end is before planned start." });
  }
  if (lower(fields.changeType) === "emergency" && !fields.justification.trim()) {
    warnings.push({ stepId: null, field: "justification", message: "An emergency change has no justification." });
  }
  if (lower(fields.risk) === "high" && !fields.backoutPlan.trim()) {
    warnings.push({ stepId: null, field: "backoutPlan", message: "A high risk change has no backout plan." });
  }
  const phases = new Set(doc.steps.map((step) => lower(step.phase)));
  if (doc.steps.length > 0 && !phases.has("rollback")) {
    warnings.push({ stepId: null, message: "The runbook has no Rollback steps." });
  }
  if (doc.steps.length > 0 && !phases.has("validation")) {
    warnings.push({ stepId: null, message: "The runbook has no Validation steps." });
  }
  const numbers = stepNumbers(doc.steps);
  doc.steps.forEach((step) => {
    const label = stepLabel(step, numbers);
    if (!step.task.trim() && stepHasData(step)) {
      warnings.push({ stepId: step.id, message: `${label} has no task.` });
    }
    const duration = step.duration.trim();
    if (duration && durationMinutes(duration) === null) {
      warnings.push({ stepId: step.id, message: `The duration for ${label} is not a number of minutes.` });
    }
  });
  const planned = runbookSummary(doc).minutes;
  if (planned !== null && start !== null && end !== null && end > start && planned > end - start) {
    warnings.push({
      stepId: null,
      field: "plannedEnd",
      message: `The steps take ${formatMinutes(planned)}, longer than the planned window of ${formatMinutes(end - start)}.`,
    });
  }
  return warnings;
}

/** Totals for the summary line. Duration adds only cells that read as minutes. */
export function runbookSummary(doc: RunbookDocument): {
  steps: number;
  done: number;
  failed: number;
  rollbackSteps: number;
  minutes: number | null;
} {
  let done = 0;
  let failed = 0;
  let rollbackSteps = 0;
  let minutes = 0;
  let counted = 0;
  for (const step of doc.steps) {
    const status = lower(step.status);
    if (status === "done") done += 1;
    if (status === "failed") failed += 1;
    if (lower(step.phase) === "rollback") {
      rollbackSteps += 1;
      continue;
    }
    const value = durationMinutes(step.duration);
    if (value !== null) {
      minutes += value;
      counted += 1;
    }
  }
  return { steps: doc.steps.length, done, failed, rollbackSteps, minutes: counted > 0 ? minutes : null };
}

/** "1 h 30 min" for 90, "45 min" for 45. */
export function formatMinutes(total: number): string {
  const rounded = Math.round(total);
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}
