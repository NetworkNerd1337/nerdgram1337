export { isRunbookPath, runbookFileName } from "../../../server/src/runbooks/model.ts";
import { joinPath, displayName, presentHref } from "./paths.ts";
import type { RunbookIndex } from "../hooks/useWorkspace";

/** Stable empty list so a missing index does not change every render. */
export const NO_RUNBOOKS: RunbookIndex[] = [];

export const RUNBOOKS_HOME = "/tools/runbooks";
export const RUNBOOK_NEW_HREF = "/tools/runbooks/new";

export function runbookEditHref(filePath: string): string {
  return `/tools/runbooks/edit/${filePath}`;
}

export function runbookPresentHref(filePath: string): string {
  // The read-only Present page, the same one diagrams use: full screen, no edit lock, and Exit goes back.
  return presentHref(filePath);
}

/** Suggest the next free change runbook path for `desired` among `taken` full paths in `folder`. */
export function nextFreeRunbookPath(folder: string, desired: string, taken: readonly string[]): string {
  const stem = desired.replace(/\.runbook\.json$/i, "").trim() || "Change runbook";
  const takenStems = new Set(taken.map((path) => displayName(path).toLowerCase()));
  const build = (name: string) => joinPath(folder, `${name}.runbook.json`);
  if (!takenStems.has(stem.toLowerCase())) return build(stem);
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${stem} ${n}`;
    if (!takenStems.has(candidate.toLowerCase())) return build(candidate);
  }
  return build(`${stem} 2`);
}
