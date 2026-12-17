import { api } from "../api";
import { phaseOrder } from "../../../server/src/runbooks/markdown.ts";
import {
  RECORD_GROUPS,
  STEP_COLUMNS,
  stepNumbers,
  type RunbookDocument,
} from "../../../server/src/runbooks/model.ts";
import { buildShareHtml, shareForeground, sharePageBackground, type ShareSection } from "../../../server/src/shareHtml.ts";
import { saveShareFile, shareDownloadName } from "../lib/shareDiagram";
import { runbookTitle } from "./download";

function shareColors(): { background: string; foreground: string } {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const background = sharePageBackground(dark ? "dark" : undefined);
  return { background, foreground: shareForeground(background) };
}

/**
 * The sections of a shared runbook: one Field and Value table per change
 * record group that has text, then one table of steps per phase.
 */
export function runbookShareSections(doc: RunbookDocument): ShareSection[] {
  const sections: ShareSection[] = [];
  for (const group of RECORD_GROUPS) {
    const rows = group.fields
      .filter((spec) => doc.fields[spec.id].trim())
      .map((spec) => [spec.label, doc.fields[spec.id].trim()]);
    if (rows.length > 0) sections.push({ heading: group.label, table: [["Field", "Value"], ...rows] });
  }
  const hidden = new Set(doc.hiddenColumns);
  const columns = STEP_COLUMNS.filter((column) => column.id !== "phase" && !hidden.has(column.id));
  const numbers = stepNumbers(doc.steps);
  for (const phase of phaseOrder(doc.steps)) {
    const steps = doc.steps.filter((step) => (step.phase.trim() || "No phase").toLowerCase() === phase.toLowerCase());
    sections.push({
      heading: `Steps: ${phase}`,
      table: [
        ["Step", ...columns.map((column) => column.label)],
        ...steps.map((step) => [String(numbers.get(step.id) ?? ""), ...columns.map((column) => step[column.id])]),
      ],
    });
  }
  if (sections.length === 0) sections.push({ heading: "Steps", table: [["Step"]] });
  return sections;
}

/** Offline HTML for a change runbook: the change record, then the steps by phase. */
export function runbookShareHtml(
  doc: RunbookDocument,
  options?: { description?: string; background?: string; foreground?: string },
): { html: string; filename: string } {
  const title = runbookTitle(doc);
  const colors = options?.background
    ? { background: options.background, foreground: options.foreground ?? shareForeground(options.background) }
    : shareColors();
  const html = buildShareHtml({
    title,
    description: options?.description ?? "Method of procedure",
    svg: "",
    background: colors.background,
    foreground: colors.foreground,
    sections: runbookShareSections(doc),
  });
  return { html, filename: shareDownloadName(title, "change-runbook") };
}

/** Read a saved runbook and download one offline HTML file. */
export async function downloadRunbookShareHtml(path: string): Promise<void> {
  const file = await api.readRunbook(path);
  const shared = runbookShareHtml(file.document);
  saveShareFile(shared.html, shared.filename);
}

/** Download the open runbook. The editor already has the document. */
export function downloadRunbookShareDocument(doc: RunbookDocument): void {
  const shared = runbookShareHtml(doc);
  saveShareFile(shared.html, shared.filename);
}
