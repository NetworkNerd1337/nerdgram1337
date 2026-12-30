import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { runbookCsvRows } from "../../../server/src/runbooks/csv.ts";
import { runbookMarkdown } from "../../../server/src/runbooks/markdown.ts";
import {
  DEFAULT_RUNBOOK_NAME,
  STEP_COLUMNS,
  filledRecordGroups,
  stepLabel,
  stepNumbers,
  type RunbookDocument,
} from "../../../server/src/runbooks/model.ts";
import type { jsPDF as JsPdf } from "jspdf";
import { downloadText, rowsPdf, type PdfRecordSection } from "../cable/download";
import type { PrintSheetSection } from "../components/PrintSheet";

function safeName(stem: string): string {
  return stem.trim().replace(/[<>:"/\\|?*]+/g, "-").replace(/\s+/g, " ") || "change-runbook";
}

export function runbookExportName(stem: string, kind: "csv" | "json" | "pdf" | "markdown"): string {
  const base = safeName(stem);
  if (kind === "csv") return `${base}-runbook.csv`;
  if (kind === "json") return `${base}.runbook.json`;
  if (kind === "markdown") return `${base}-mop.md`;
  return `${base}-mop.pdf`;
}

/** The PDF title: the change number and the runbook name, as a change record names it. */
export function runbookTitle(doc: RunbookDocument): string {
  const name = doc.name.trim() || DEFAULT_RUNBOOK_NAME;
  const number = doc.fields.changeNumber.trim();
  return number ? `${number}: ${name}` : name;
}

/**
 * Visible step columns with a Step column that names the phase and number,
 * such as "Rollback 2", so every page of a wide PDF says which step a row is.
 */
export function runbookPdfRows(doc: RunbookDocument): string[][] {
  const hidden = new Set(doc.hiddenColumns);
  const columns = STEP_COLUMNS.filter((column) => column.id !== "phase" && !hidden.has(column.id));
  const numbers = stepNumbers(doc.steps);
  return [
    ["Step", ...columns.map((column) => column.label)],
    ...doc.steps.map((step) => [stepLabel(step, numbers), ...columns.map((column) => step[column.id])]),
  ];
}

/** The change record section, then every step column, so a CSV round-trips through Import CSV. */
export function downloadRunbookCsv(doc: RunbookDocument, stem = doc.name): void {
  downloadText(runbookExportName(stem, "csv"), toCsv(runbookCsvRows(doc)), "text/csv");
}

/** The change record groups that have text, as PDF Field and Value sections. */
export function runbookPdfRecord(doc: RunbookDocument): PdfRecordSection[] {
  return filledRecordGroups(doc).map((group) => ({ heading: group.label, rows: group.rows }));
}

/** The whole runbook, change record included. */
export function downloadRunbookJson(doc: RunbookDocument, stem = doc.name): void {
  downloadText(runbookExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

/** The method of procedure document: the change record, then the steps by phase. */
export function downloadRunbookMarkdown(doc: RunbookDocument, stem = doc.name): void {
  downloadText(runbookExportName(stem, "markdown"), runbookMarkdown(doc), "text/markdown");
}

/** The change record on the first pages, then the steps the grid shows, on landscape pages. */
export async function downloadRunbookPdf(doc: RunbookDocument, stem = doc.name): Promise<void> {
  (await runbookPdf(doc)).save(runbookExportName(stem, "pdf"));
}

export function runbookPdf(doc: RunbookDocument): Promise<JsPdf> {
  return rowsPdf(runbookPdfRows(doc), {
    title: runbookTitle(doc),
    emptyText: "No steps yet.",
    record: runbookPdfRecord(doc),
    recordEmptyText: "No change record fields are filled in.",
    tableHeading: "Steps",
  });
}

/**
 * What Print sends to the printer, whichever tab is open: each change record
 * group with text as a Field and Value table, then the steps the grid shows,
 * starting on a new page.
 */
export function runbookPrintSections(doc: RunbookDocument): PrintSheetSection[] {
  const groups = filledRecordGroups(doc);
  const record: PrintSheetSection[] =
    groups.length > 0
      ? groups.map((group) => ({ heading: group.label, layout: "fields", table: [["Field", "Value"], ...group.rows] }))
      : [{ heading: "Change record", layout: "fields", table: [["Field", "Value"]], emptyText: "No change record fields are filled in." }];
  return [...record, { heading: "Steps", table: runbookPdfRows(doc), pageStart: true, emptyText: "No steps yet." }];
}
