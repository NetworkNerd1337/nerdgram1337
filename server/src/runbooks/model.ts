/**
 * Change runbook documents. A runbook is a `.runbook.json` file: a method of
 * procedure for one change, written to attach to an ITSM change record for CAB
 * review. It has change record fields and a list of steps. It is not a diagram,
 * a cable map, or a circuit inventory.
 */
import { readWarningsMuted } from "../documentMute.js";

export const RUNBOOK_EXT = ".runbook.json";
export const RUNBOOK_KIND = "nerdgram.runbook";
export const DEFAULT_RUNBOOK_NAME = "Change runbook";
/** Steps kept from one file. A longer list is cut, the same way circuit inventories cap rows. */
export const MAX_STEPS = 5000;
/** Longest text kept in one change record field. Plans and descriptions can be long. */
const FIELD_TEXT_CAP = 20000;
/** Longest text kept in one step cell. */
const STEP_TEXT_CAP = 4000;

export const PHASE_CHOICES = [
  "Pre-check",
  "Implementation",
  "Validation",
  "Rollback",
  "Communication",
  "Post-implementation",
] as const;

export const STEP_STATUS_CHOICES = ["Not started", "In progress", "Done", "Failed", "Skipped"] as const;

export const CHANGE_TYPE_CHOICES = ["Standard", "Normal", "Emergency"] as const;
export const CHANGE_STATE_CHOICES = [
  "Draft",
  "Assess",
  "Ready for CAB",
  "Approved",
  "Scheduled",
  "Implement",
  "Review",
  "Closed",
  "Cancelled",
] as const;
export const RISK_CHOICES = ["Low", "Moderate", "High"] as const;
export const IMPACT_CHOICES = ["Low", "Medium", "High"] as const;
export const PRIORITY_CHOICES = ["1 - Critical", "2 - High", "3 - Moderate", "4 - Low"] as const;
export const OUTCOME_CHOICES = ["Successful", "Successful with issues", "Unsuccessful", "Rolled back", "Cancelled"] as const;

/** Every step column, in grid order. Each one is plain text. */
export const STEP_FIELDS = [
  "phase",
  "task",
  "details",
  "target",
  "owner",
  "expectedResult",
  "duration",
  "plannedTime",
  "status",
  "started",
  "finished",
  "actualResult",
  "notes",
] as const;

export type StepField = (typeof STEP_FIELDS)[number];

export type RunbookStep = { id: string } & Record<StepField, string>;

export const STEP_COLUMNS: { id: StepField; label: string }[] = [
  { id: "phase", label: "Phase" },
  { id: "task", label: "Task" },
  { id: "details", label: "Details or commands" },
  { id: "target", label: "Target or CI" },
  { id: "owner", label: "Owner" },
  { id: "expectedResult", label: "Expected result" },
  { id: "duration", label: "Duration (min)" },
  { id: "plannedTime", label: "Planned time" },
  { id: "status", label: "Status" },
  { id: "started", label: "Started" },
  { id: "finished", label: "Finished" },
  { id: "actualResult", label: "Actual result" },
  { id: "notes", label: "Notes" },
];

/** Columns a new runbook starts with hidden. Columns can show them again. */
export const DEFAULT_HIDDEN_COLUMNS: StepField[] = ["plannedTime", "started", "finished", "actualResult"];

/** Every change record field, in form order. Each one is plain text. */
export const RECORD_FIELDS = [
  "changeNumber",
  "changeType",
  "category",
  "state",
  "priority",
  "risk",
  "impact",
  "riskAnalysis",
  "expectedOutage",
  "requestedBy",
  "changeOwner",
  "implementer",
  "assignmentGroup",
  "approvers",
  "peerReviewer",
  "cabDate",
  "plannedStart",
  "plannedEnd",
  "actualStart",
  "actualEnd",
  "maintenanceWindow",
  "timeZone",
  "affectedServices",
  "configurationItems",
  "locations",
  "shortDescription",
  "description",
  "justification",
  "inScope",
  "outOfScope",
  "prerequisites",
  "implementationPlan",
  "testPlan",
  "backoutPlan",
  "rollbackTrigger",
  "communicationPlan",
  "outcome",
  "closeNotes",
] as const;

export type RecordField = (typeof RECORD_FIELDS)[number];

export type RunbookFields = Record<RecordField, string>;

export type RecordFieldSpec = {
  id: RecordField;
  label: string;
  /** Long text gets a multi-line box. */
  multiline?: boolean;
  /** Suggested values. Any text is still allowed, so a runbook can follow any ITSM platform's wording. */
  choices?: readonly string[];
  /** A date or a date and time, checked when it is not blank. */
  date?: "date" | "datetime";
  placeholder?: string;
};

export type RecordGroup = { id: string; label: string; fields: RecordFieldSpec[] };

export const RECORD_GROUPS: RecordGroup[] = [
  {
    id: "identity",
    label: "Change record",
    fields: [
      { id: "changeNumber", label: "Change number", placeholder: "CHG0000000" },
      { id: "changeType", label: "Change type", choices: CHANGE_TYPE_CHOICES },
      { id: "category", label: "Category", placeholder: "Network" },
      { id: "state", label: "State", choices: CHANGE_STATE_CHOICES },
      { id: "priority", label: "Priority", choices: PRIORITY_CHOICES },
    ],
  },
  {
    id: "risk",
    label: "Risk and impact",
    fields: [
      { id: "risk", label: "Risk", choices: RISK_CHOICES },
      { id: "impact", label: "Impact", choices: IMPACT_CHOICES },
      { id: "expectedOutage", label: "Expected outage or service impact" },
      { id: "riskAnalysis", label: "Risk and impact analysis", multiline: true },
    ],
  },
  {
    id: "people",
    label: "People",
    fields: [
      { id: "requestedBy", label: "Requested by" },
      { id: "changeOwner", label: "Change owner" },
      { id: "implementer", label: "Implementer" },
      { id: "assignmentGroup", label: "Assignment group" },
      { id: "approvers", label: "Approvers or CAB" },
      { id: "peerReviewer", label: "Peer reviewer" },
    ],
  },
  {
    id: "schedule",
    label: "Schedule",
    fields: [
      { id: "cabDate", label: "CAB date", date: "date", placeholder: "YYYY-MM-DD" },
      { id: "plannedStart", label: "Planned start", date: "datetime", placeholder: "YYYY-MM-DD HH:MM" },
      { id: "plannedEnd", label: "Planned end", date: "datetime", placeholder: "YYYY-MM-DD HH:MM" },
      { id: "actualStart", label: "Actual start", date: "datetime", placeholder: "YYYY-MM-DD HH:MM" },
      { id: "actualEnd", label: "Actual end", date: "datetime", placeholder: "YYYY-MM-DD HH:MM" },
      { id: "maintenanceWindow", label: "Maintenance window" },
      { id: "timeZone", label: "Time zone", placeholder: "UTC" },
    ],
  },
  {
    id: "scope",
    label: "Scope",
    fields: [
      { id: "shortDescription", label: "Short description" },
      { id: "affectedServices", label: "Affected services" },
      { id: "configurationItems", label: "Configuration items" },
      { id: "locations", label: "Locations" },
      { id: "description", label: "Description", multiline: true },
      { id: "justification", label: "Justification", multiline: true },
      { id: "inScope", label: "In scope", multiline: true },
      { id: "outOfScope", label: "Out of scope", multiline: true },
      { id: "prerequisites", label: "Prerequisites and dependencies", multiline: true },
    ],
  },
  {
    id: "plans",
    label: "Plans",
    fields: [
      { id: "implementationPlan", label: "Implementation plan summary", multiline: true },
      { id: "testPlan", label: "Test plan", multiline: true },
      { id: "backoutPlan", label: "Backout or rollback plan", multiline: true },
      { id: "rollbackTrigger", label: "Rollback trigger and decision point", multiline: true },
      { id: "communicationPlan", label: "Communication plan", multiline: true },
    ],
  },
  {
    id: "closure",
    label: "Closure",
    fields: [
      { id: "outcome", label: "Outcome", choices: OUTCOME_CHOICES },
      { id: "closeNotes", label: "Close notes", multiline: true },
    ],
  },
];

export const RECORD_FIELD_SPECS: RecordFieldSpec[] = RECORD_GROUPS.flatMap((group) => group.fields);

/**
 * The change record groups with text, in record order, as Field and Value rows.
 * Blank fields and empty groups are left out, the same as the Markdown and Share exports.
 */
export function filledRecordGroups(doc: Pick<RunbookDocument, "fields">): { label: string; rows: [string, string][] }[] {
  return RECORD_GROUPS.map((group) => ({
    label: group.label,
    rows: group.fields
      .filter((spec) => doc.fields[spec.id].trim())
      .map((spec) => [spec.label, doc.fields[spec.id].trim()] as [string, string]),
  })).filter((group) => group.rows.length > 0);
}

export function recordFieldLabel(id: string): string {
  return RECORD_FIELD_SPECS.find((spec) => spec.id === id)?.label ?? id;
}

export type RunbookDocument = {
  kind: typeof RUNBOOK_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  hiddenColumns: string[];
  fields: RunbookFields;
  steps: RunbookStep[];
  /** Omitted when the file has no tags. */
  tags?: string[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export type RunbookWarning = {
  /** The step the warning is about, or null for a change record field. */
  stepId: string | null;
  /** The change record field the warning is about, when there is one. */
  field?: RecordField;
  message: string;
};

export function isRunbookPath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(RUNBOOK_EXT);
}

export function stepRowId(index: number): string {
  return `s${index + 1}`;
}

export function blankStep(id: string, phase = ""): RunbookStep {
  const step = { id } as RunbookStep;
  for (const key of STEP_FIELDS) step[key] = "";
  step.phase = phase;
  return step;
}

export function blankFields(): RunbookFields {
  const fields = {} as RunbookFields;
  for (const key of RECORD_FIELDS) fields[key] = "";
  return fields;
}

export function emptyRunbook(name = DEFAULT_RUNBOOK_NAME): RunbookDocument {
  const fields = blankFields();
  fields.changeType = "Normal";
  fields.state = "Draft";
  return {
    kind: RUNBOOK_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || DEFAULT_RUNBOOK_NAME,
    hiddenColumns: [...DEFAULT_HIDDEN_COLUMNS],
    fields,
    steps: [],
  };
}

function text(value: unknown, cap: number): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, cap);
}

function tagText(item: unknown): string | null {
  if (typeof item === "string") return item;
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  return null;
}

/** Absent, non-array, or empty tags stay absent. Numbers and booleans are kept as text. */
function readTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: string[] = [];
  for (const item of value) {
    const tag = tagText(item)?.trim();
    if (!tag || tags.includes(tag)) continue;
    tags.push(tag);
  }
  return tags.length > 0 ? tags : undefined;
}

/** A valid runbook, or null when the value is not one. Unknown fields are dropped. */
export function normalizeRunbook(value: unknown): RunbookDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== RUNBOOK_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const stepsIn = Array.isArray(record.steps) ? record.steps : [];
  const steps: RunbookStep[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < stepsIn.length && steps.length < MAX_STEPS; index += 1) {
    const item = stepsIn[index];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const row = item as Record<string, unknown>;
    let id = text(row.id, 64) || stepRowId(steps.length);
    if (seen.has(id)) id = `${id}-${steps.length + 1}`;
    seen.add(id);
    const step = blankStep(id);
    for (const key of STEP_FIELDS) step[key] = text(row[key], STEP_TEXT_CAP);
    steps.push(step);
  }
  const fieldsIn =
    record.fields && typeof record.fields === "object" && !Array.isArray(record.fields)
      ? (record.fields as Record<string, unknown>)
      : {};
  const fields = blankFields();
  for (const key of RECORD_FIELDS) fields[key] = text(fieldsIn[key], FIELD_TEXT_CAP);
  const known = new Set<string>(STEP_FIELDS);
  const hidden = Array.isArray(record.hiddenColumns)
    ? [...new Set(record.hiddenColumns.filter((item): item is string => typeof item === "string" && known.has(item)))]
    : [...DEFAULT_HIDDEN_COLUMNS];
  // A file from before a change could be run says nothing about these two columns. They start hidden.
  if (!("actualStart" in fieldsIn)) {
    for (const id of ["started", "finished"] as const) if (!hidden.includes(id) && steps.every((step) => !step[id])) hidden.push(id);
  }
  const tags = readTags(record.tags);
  return {
    kind: RUNBOOK_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name, 200) || DEFAULT_RUNBOOK_NAME,
    hiddenColumns: hidden,
    fields,
    steps,
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
  };
}

export function isStepField(id: string): id is StepField {
  return (STEP_FIELDS as readonly string[]).includes(id);
}

export function isRecordField(id: string): id is RecordField {
  return (RECORD_FIELDS as readonly string[]).includes(id);
}

export function visibleStepColumns(doc: Pick<RunbookDocument, "hiddenColumns">): { id: StepField; label: string }[] {
  const hidden = new Set(doc.hiddenColumns);
  return STEP_COLUMNS.filter((column) => !hidden.has(column.id));
}

export function stepFieldValue(step: RunbookStep, id: string): string {
  return isStepField(id) ? step[id] : "";
}

export function withStepField(step: RunbookStep, id: string, value: string): RunbookStep {
  if (!isStepField(id)) return step;
  return { ...step, [id]: text(value, STEP_TEXT_CAP) };
}

export function withRecordField(doc: RunbookDocument, id: string, value: string): RunbookDocument {
  if (!isRecordField(id)) return doc;
  return { ...doc, fields: { ...doc.fields, [id]: text(value, FIELD_TEXT_CAP) } };
}

/** File name for a runbook name. Characters a file system refuses become "-". */
export function runbookFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || DEFAULT_RUNBOOK_NAME;
  return base.toLowerCase().endsWith(RUNBOOK_EXT) ? base : `${base}${RUNBOOK_EXT}`;
}

/** The file name without the folder or `.runbook.json`. */
export function runbookStem(fileName: string): string {
  const base = fileName.split("/").pop() ?? fileName;
  return base.replace(/\.runbook\.json$/i, "") || DEFAULT_RUNBOOK_NAME;
}

/**
 * Step numbers within each phase, as `Implementation 3` is the third
 * Implementation step. A step with no phase is numbered among the others with
 * no phase. Keys are step ids.
 */
export function stepNumbers(steps: readonly RunbookStep[]): Map<string, number> {
  const counts = new Map<string, number>();
  const numbers = new Map<string, number>();
  for (const step of steps) {
    const key = step.phase.trim().toLowerCase();
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    numbers.set(step.id, next);
  }
  return numbers;
}

/** A short label for a step: its phase and number, such as "Rollback 2". */
export function stepLabel(step: RunbookStep, numbers: Map<string, number>): string {
  const number = numbers.get(step.id) ?? 0;
  const phase = step.phase.trim();
  return phase ? `${phase} ${number}` : `Step ${number}`;
}
