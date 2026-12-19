import { stepTargetPath } from "../../../server/src/runbooks/targets.ts";
import { libraryEditHref } from "./circuitPaths";

/**
 * The library document a step target names, spelled as the library has it,
 * or null for free text such as a hostname or a CI number. A target is a
 * document only when it matches a path the library lists, with case ignored.
 */
export function stepTargetDocument(target: string, targets: readonly string[]): string | null {
  const path = stepTargetPath(target);
  if (!path) return null;
  const wanted = path.toLowerCase();
  return targets.find((item) => item.toLowerCase() === wanted) ?? null;
}

/** The editor link for a step target that names a library document, or null. */
export function stepTargetHref(target: string, targets: readonly string[]): string | null {
  const path = stepTargetDocument(target, targets);
  return path ? libraryEditHref(path) : null;
}

/** Target suggestions: the values the runbook already uses, then library paths not yet among them. */
export function stepTargetSuggestions(used: readonly string[], targets: readonly string[]): string[] {
  const seen = new Set(used.map((value) => value.toLowerCase()));
  const out = [...used];
  for (const path of targets) {
    if (seen.has(path.toLowerCase())) continue;
    seen.add(path.toLowerCase());
    out.push(path);
  }
  return out;
}
