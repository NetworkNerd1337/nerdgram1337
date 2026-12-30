import { stepMinutes } from "./run.js";
import { STEP_COLUMNS, type RunbookDocument, type RunbookStep } from "./model.js";

/** Heading of the worked-out column. It is not a field, so an import leaves it out. */
export const ACTUAL_MINUTES_LABEL = "Actual (min)";

export type ExportStepColumn = { label: string; value: (step: RunbookStep) => string };

/**
 * The step columns an export prints, in grid order. After Finished comes how
 * long each step took, to compare with its planned duration, once any step
 * has both times. `all` includes the hidden columns.
 */
export function exportStepColumns(doc: RunbookDocument, options: { phase: boolean; all?: boolean }): ExportStepColumn[] {
  const hidden = new Set<string>(options.all ? [] : doc.hiddenColumns);
  const { timeZone } = doc.fields;
  const timed = doc.steps.some((step) => stepMinutes(step, timeZone) !== null);
  return STEP_COLUMNS.filter((column) => !hidden.has(column.id) && (options.phase || column.id !== "phase")).flatMap((column): ExportStepColumn[] => {
    const own: ExportStepColumn = { label: column.label, value: (step) => step[column.id] };
    if (column.id !== "finished" || !timed) return [own];
    return [own, { label: ACTUAL_MINUTES_LABEL, value: (step) => String(stepMinutes(step, timeZone) ?? "") }];
  });
}
