/**
 * Runbook step targets that name a library document: a diagram, cable map,
 * circuit inventory, rack elevation, or IP and VLAN plan. Any other target,
 * such as a hostname or a CI number, stays free text.
 */
import { stepLabel, stepNumbers, type RunbookDocument } from "./model.js";

/** The documents a step can target, by extension. Runbooks are not targets. */
export const STEP_TARGET_EXTS = [".mmd", ".cablemap.json", ".circuits.json", ".racks.json", ".ipplan.json"] as const;

/**
 * The library path a step target names, or null for free text. The target
 * must end in a document extension and stay inside the library: no absolute
 * path, drive letter, `..`, or `.` segment. Back slashes read as `/`.
 */
export function stepTargetPath(target: string): string | null {
  const text = target.trim().replace(/\\/g, "/");
  if (!text || text.startsWith("/") || /^[a-z]:/i.test(text) || text.includes("//")) return null;
  const lower = text.toLowerCase();
  if (!STEP_TARGET_EXTS.some((ext) => lower.endsWith(ext) && lower.length > ext.length)) return null;
  if (text.split("/").some((part) => part === ".." || part === "." || part.trim() === "")) return null;
  return text;
}

function moved(path: string, fromRel: string, toRel: string, isDir: boolean): string | null {
  if (path === fromRel) return toRel;
  if (isDir && path.startsWith(`${fromRel}/`)) return `${toRel}${path.slice(fromRel.length)}`;
  return null;
}

/** The runbook with its step targets moved, or null when no target names the renamed file or folder. */
export function rewriteStepTargets(doc: RunbookDocument, fromRel: string, toRel: string, isDir: boolean): RunbookDocument | null {
  let changed = false;
  const steps = doc.steps.map((step) => {
    const path = stepTargetPath(step.target);
    const next = path ? moved(path, fromRel, toRel, isDir) : null;
    if (next == null) return step;
    changed = true;
    return { ...step, target: next };
  });
  return changed ? { ...doc, steps } : null;
}

/** One step that targets a document. `label` is how the steps table numbers it, such as `Rollback 2`. */
export type RunbookTargetStep = { stepId: string; number: number; label: string; task: string };

/** A runbook with steps that target a document. */
export type RunbookTargetUse = { path: string; name: string; steps: RunbookTargetStep[] };

/** The steps in a runbook whose target names `targetPath`. Paths compare with case ignored. */
export function stepsTargeting(doc: RunbookDocument, targetPath: string): RunbookTargetStep[] {
  const wanted = targetPath.trim().replace(/\\/g, "/").toLowerCase();
  const numbers = stepNumbers(doc.steps);
  const out: RunbookTargetStep[] = [];
  for (const step of doc.steps) {
    const path = stepTargetPath(step.target);
    if (path && path.toLowerCase() === wanted) out.push({ stepId: step.id, number: numbers.get(step.id) ?? 0, label: stepLabel(step, numbers), task: step.task.trim() });
  }
  return out;
}
