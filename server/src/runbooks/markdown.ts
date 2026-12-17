import { formatMinutes, runbookSummary } from "./grid.js";
import {
  PHASE_CHOICES,
  RECORD_GROUPS,
  STEP_COLUMNS,
  stepNumbers,
  type RunbookDocument,
  type RunbookStep,
  type StepField,
} from "./model.js";

/** A table cell: pipes escaped, line breaks as <br>, so a multi-line command stays in its cell. */
function cell(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return " ";
  return trimmed.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\n/g, "<br>");
}

/** Text in a paragraph. Line breaks are kept as Markdown hard breaks. */
function paragraph(value: string): string {
  return value
    .trim()
    .split("\n")
    .map((line) => line.trimEnd())
    .join("  \n");
}

/** Phases in runbook order: the usual phases first, then any custom phase as it first appears. */
export function phaseOrder(steps: readonly RunbookStep[]): string[] {
  const seen: string[] = [];
  for (const step of steps) {
    const phase = step.phase.trim() || "No phase";
    if (!seen.includes(phase)) seen.push(phase);
  }
  const known = PHASE_CHOICES.filter((phase) => seen.some((item) => item.toLowerCase() === phase.toLowerCase()));
  const knownLower = new Set(known.map((phase) => phase.toLowerCase()));
  const rest = seen.filter((item) => !knownLower.has(item.toLowerCase()));
  return [...known.map((phase) => seen.find((item) => item.toLowerCase() === phase.toLowerCase())!), ...rest];
}

/** Step columns the document prints: the visible ones, without Phase, which is the section heading. */
function printedColumns(doc: RunbookDocument): { id: StepField; label: string }[] {
  const hidden = new Set(doc.hiddenColumns);
  return STEP_COLUMNS.filter((column) => column.id !== "phase" && !hidden.has(column.id));
}

/**
 * The runbook as a method of procedure document in Markdown. It is written to
 * attach to an ITSM change record. Blank fields are left out, and the steps
 * print one table per phase with the visible columns.
 */
export function runbookMarkdown(doc: RunbookDocument): string {
  const lines: string[] = [];
  const title = doc.name.trim() || "Change runbook";
  const number = doc.fields.changeNumber.trim();
  lines.push(`# ${number ? `${number}: ${title}` : title}`, "");
  lines.push("Method of procedure", "");
  if (doc.tags && doc.tags.length > 0) lines.push(`Tags: ${doc.tags.join(", ")}`, "");

  for (const group of RECORD_GROUPS) {
    const short = group.fields.filter((spec) => !spec.multiline && doc.fields[spec.id].trim());
    const long = group.fields.filter((spec) => spec.multiline && doc.fields[spec.id].trim());
    if (short.length === 0 && long.length === 0) continue;
    lines.push(`## ${group.label}`, "");
    if (short.length > 0) {
      lines.push("| Field | Value |", "| --- | --- |");
      for (const spec of short) lines.push(`| ${spec.label} | ${cell(doc.fields[spec.id])} |`);
      lines.push("");
    }
    for (const spec of long) {
      lines.push(`### ${spec.label}`, "", paragraph(doc.fields[spec.id]), "");
    }
  }

  const summary = runbookSummary(doc);
  lines.push("## Steps", "");
  if (doc.steps.length === 0) {
    lines.push("No steps yet.", "");
  } else {
    const parts = [`${summary.steps} ${summary.steps === 1 ? "step" : "steps"}`];
    if (summary.minutes !== null) parts.push(`about ${formatMinutes(summary.minutes)} before rollback`);
    if (summary.rollbackSteps > 0) parts.push(`${summary.rollbackSteps} rollback ${summary.rollbackSteps === 1 ? "step" : "steps"}`);
    lines.push(`${parts.join(", ")}.`, "");
    const numbers = stepNumbers(doc.steps);
    const columns = printedColumns(doc);
    for (const phase of phaseOrder(doc.steps)) {
      const steps = doc.steps.filter((step) => (step.phase.trim() || "No phase").toLowerCase() === phase.toLowerCase());
      lines.push(`### ${phase}`, "");
      lines.push(`| # | ${columns.map((column) => column.label).join(" | ")} |`);
      lines.push(`| --- | ${columns.map(() => "---").join(" | ")} |`);
      for (const step of steps) {
        lines.push(`| ${numbers.get(step.id) ?? ""} | ${columns.map((column) => cell(step[column.id])).join(" | ")} |`);
      }
      lines.push("");
    }
  }
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
