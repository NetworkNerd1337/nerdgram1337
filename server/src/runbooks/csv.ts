import { parseTableReport, restoreFormula } from "../cableMap/csv.js";
import { ACTUAL_MINUTES_LABEL, exportStepColumns } from "./exportColumns.js";
import {
  MAX_STEPS,
  RECORD_FIELD_SPECS,
  RECORD_GROUPS,
  STEP_COLUMNS,
  blankStep,
  emptyRunbook,
  stepNumbers,
  stepRowId,
  withStepField,
  withRecordField,
  type RecordField,
  type RunbookDocument,
  type StepField,
} from "./model.js";

/** Title cells of the two sections of a whole-runbook CSV. */
export const CSV_RECORD_TITLE = "Change record";
export const CSV_STEPS_TITLE = "Steps";

/** Header row, then one row per step, every column in grid order, with the step number first. */
export function stepCsvRows(doc: RunbookDocument): string[][] {
  const numbers = stepNumbers(doc.steps);
  const columns = exportStepColumns(doc, { phase: true, all: true });
  const header = ["Step", ...columns.map((column) => column.label)];
  const body = doc.steps.map((step) => [String(numbers.get(step.id) ?? ""), ...columns.map((column) => column.value(step))]);
  return [header, ...body];
}

/**
 * The whole runbook as one CSV: a Change record section with a Group, Field,
 * and Value row for every record field, a blank row, then a Steps section with
 * the step table. Every field is listed, blank or not, so the file is a full
 * record and imports back with Import CSV.
 */
export function runbookCsvRows(doc: RunbookDocument): string[][] {
  const record: string[][] = [[CSV_RECORD_TITLE], ["Group", "Field", "Value"]];
  for (const group of RECORD_GROUPS) {
    for (const spec of group.fields) record.push([group.label, spec.label, doc.fields[spec.id]]);
  }
  return [...record, [], [CSV_STEPS_TITLE], ...stepCsvRows(doc)];
}

/** Only the columns the grid shows, for print and PDF. */
export function visibleStepRows(doc: RunbookDocument): string[][] {
  const columns = exportStepColumns(doc, { phase: true });
  const numbers = stepNumbers(doc.steps);
  return [
    ["Step", ...columns.map((column) => column.label)],
    ...doc.steps.map((step) => [String(numbers.get(step.id) ?? ""), ...columns.map((column) => column.value(step))]),
  ];
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/** Other names a spreadsheet or ITSM export often uses for a column. Keys are compared without spaces or punctuation. */
const ALIASES: Record<string, StepField> = {
  stage: "phase",
  section: "phase",
  steptype: "phase",
  action: "task",
  activity: "task",
  title: "task",
  summary: "task",
  shortdescription: "task",
  description: "details",
  procedure: "details",
  command: "details",
  commands: "details",
  instructions: "details",
  device: "target",
  host: "target",
  ci: "target",
  configurationitem: "target",
  system: "target",
  assignee: "owner",
  assignedto: "owner",
  responsible: "owner",
  engineer: "owner",
  expected: "expectedResult",
  expectedoutcome: "expectedResult",
  successcriteria: "expectedResult",
  verification: "expectedResult",
  minutes: "duration",
  durationmin: "duration",
  durationminutes: "duration",
  estimate: "duration",
  time: "plannedTime",
  start: "plannedTime",
  actualstart: "started",
  startedat: "started",
  actualend: "finished",
  finishedat: "finished",
  completed: "finished",
  starttime: "plannedTime",
  state: "status",
  result: "actualResult",
  outcome: "actualResult",
  actual: "actualResult",
  comments: "notes",
  comment: "notes",
};

const BY_HEADER = new Map<string, StepField>();
for (const column of STEP_COLUMNS) {
  BY_HEADER.set(headerKey(column.label), column.id);
  BY_HEADER.set(headerKey(column.id), column.id);
}
for (const [alias, field] of Object.entries(ALIASES)) {
  if (!BY_HEADER.has(alias)) BY_HEADER.set(alias, field);
}

export type StepImport = {
  document: RunbookDocument;
  /** Header cells that matched no step column. Their values are not imported. A Step number column is expected and not listed. */
  ignored: string[];
  unterminated: boolean;
  /** Change record fields with a value, when the file was a whole-runbook CSV. 0 for a plain step table. */
  recordFields: number;
};

/** A row whose only text is a section title, such as "Change record" or "Steps". */
function isTitleRow(row: readonly string[] | undefined, title: string): boolean {
  if (!row) return false;
  const cells = row.map((cell) => cell.trim()).filter(Boolean);
  return cells.length === 1 && headerKey(cells[0]!) === headerKey(title);
}

/** Record field ids by label and by id, compared without spaces or punctuation. */
const RECORD_BY_LABEL = new Map<string, RecordField>();
for (const spec of RECORD_FIELD_SPECS) {
  RECORD_BY_LABEL.set(headerKey(spec.label), spec.id as RecordField);
  RECORD_BY_LABEL.set(headerKey(spec.id), spec.id as RecordField);
}

/**
 * Read a CSV or tab-separated table of steps with a header row into a runbook.
 * The header names the columns. A row with no value in any known column is skipped.
 */
export function importStepTable(text: string, name: string): StepImport {
  const report = parseTableReport(text);
  const allRows = report.rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  let document = emptyRunbook(name);
  const recordIgnored: string[] = [];
  let recordFieldsFilled = 0;
  let rows = allRows;
  // A whole-runbook CSV starts with a Change record section, then a Steps title row.
  if (isTitleRow(allRows[0], CSV_RECORD_TITLE)) {
    const stepsAt = allRows.findIndex((row, index) => index > 0 && isTitleRow(row, CSV_STEPS_TITLE));
    const recordRows = allRows.slice(1, stepsAt < 0 ? allRows.length : stepsAt);
    let filled = 0;
    for (const row of recordRows) {
      const [group = "", label = "", ...rest] = row;
      if (headerKey(group) === "group" && headerKey(label) === "field") continue;
      const id = RECORD_BY_LABEL.get(headerKey(label));
      const value = restoreFormula(rest.join(",").trim());
      if (!id) {
        if (label.trim() && value) recordIgnored.push(`Change record: ${label.trim()}`);
        continue;
      }
      document = withRecordField(document, id, value);
      if (value) filled += 1;
    }
    recordFieldsFilled = filled;
    rows = stepsAt < 0 ? [] : allRows.slice(stepsAt + 1);
  }
  const header = rows[0] ?? [];
  const fields: (StepField | null)[] = header.map((cell) => BY_HEADER.get(headerKey(cell)) ?? null);
  // The step number and the actual minutes are worked out again, so they are expected and not listed.
  const workedOut = (cell: string) => ["step", headerKey(ACTUAL_MINUTES_LABEL), "stepnumber", "stepno", "number", "no", "seq", "sequence", "order"].includes(headerKey(cell));
  const ignored = [
    ...recordIgnored,
    ...header.filter((cell, index) => cell.trim() && fields[index] === null && !workedOut(cell)).map((cell) => cell.trim()),
  ];
  const used = new Set<StepField>();
  const columnFields = fields.map((field) => {
    if (!field || used.has(field)) return null;
    used.add(field);
    return field;
  });
  for (const row of rows.slice(1)) {
    if (document.steps.length >= MAX_STEPS) break;
    let step = blankStep(stepRowId(document.steps.length));
    let any = false;
    row.forEach((cell, index) => {
      const field = columnFields[index];
      if (!field) return;
      const value = restoreFormula(cell.trim());
      if (value) any = true;
      step = withStepField(step, field, value);
    });
    if (any) document.steps.push(step);
  }
  // Columns the file fills stay visible, even when a new runbook would hide them.
  document.hiddenColumns = document.hiddenColumns.filter((id) => !used.has(id as StepField));
  return { document, ignored, unterminated: report.unterminated, recordFields: recordFieldsFilled };
}

/** What the import creates, in one sentence. */
export function stepImportSummary(steps: number, recordFields: number): string {
  const stepText = `${steps} ${steps === 1 ? "step" : "steps"}`;
  if (recordFields === 0) return `${stepText} will be in the new runbook.`;
  const fieldText = `${recordFields} change record ${recordFields === 1 ? "field" : "fields"}`;
  return `${stepText} and ${fieldText} will be in the new runbook.`;
}
