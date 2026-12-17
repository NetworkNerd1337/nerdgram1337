import { parseTableReport, restoreFormula } from "../cableMap/csv.js";
import {
  MAX_STEPS,
  STEP_COLUMNS,
  blankStep,
  emptyRunbook,
  stepNumbers,
  stepRowId,
  withStepField,
  type RunbookDocument,
  type StepField,
} from "./model.js";

/** Header row, then one row per step, every column in grid order, with the step number first. */
export function stepCsvRows(doc: RunbookDocument): string[][] {
  const numbers = stepNumbers(doc.steps);
  const header = ["Step", ...STEP_COLUMNS.map((column) => column.label)];
  const body = doc.steps.map((step) => [String(numbers.get(step.id) ?? ""), ...STEP_COLUMNS.map((column) => step[column.id])]);
  return [header, ...body];
}

/** Only the columns the grid shows, for print and PDF. */
export function visibleStepRows(doc: RunbookDocument): string[][] {
  const hidden = new Set(doc.hiddenColumns);
  const columns = STEP_COLUMNS.filter((column) => !hidden.has(column.id));
  const numbers = stepNumbers(doc.steps);
  return [
    ["Step", ...columns.map((column) => column.label)],
    ...doc.steps.map((step) => [String(numbers.get(step.id) ?? ""), ...columns.map((column) => step[column.id])]),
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
};

/**
 * Read a CSV or tab-separated table of steps with a header row into a runbook.
 * The header names the columns. A row with no value in any known column is skipped.
 */
export function importStepTable(text: string, name: string): StepImport {
  const report = parseTableReport(text);
  const rows = report.rows.filter((row) => row.some((cell) => cell.trim() !== ""));
  const document = emptyRunbook(name);
  const header = rows[0] ?? [];
  const fields: (StepField | null)[] = header.map((cell) => BY_HEADER.get(headerKey(cell)) ?? null);
  const numberColumn = (cell: string) => ["step", "stepnumber", "stepno", "number", "no", "seq", "sequence", "order"].includes(headerKey(cell));
  const ignored = header
    .filter((cell, index) => cell.trim() && fields[index] === null && !numberColumn(cell))
    .map((cell) => cell.trim());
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
  return { document, ignored, unterminated: report.unterminated };
}
