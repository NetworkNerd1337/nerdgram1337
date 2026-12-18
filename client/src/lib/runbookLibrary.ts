import type { RunbookIndex } from "../hooks/useWorkspace";
import { cableFolder, sortCableMaps } from "./cableLibrary";
import { displayName } from "./paths";

export type RunbookMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "change" | "task" | "target";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why a change runbook matched. Names only stays on the file name and path. */
export function runbookMatchReason(
  runbook: Pick<RunbookIndex, "name" | "path" | "changeNumber" | "tasks" | "targets" | "tags">,
  query: string,
  namesOnly = false,
): RunbookMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(runbook.path);
  const fields: { field: RunbookMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: runbook.path },
  ];
  if (!namesOnly) {
    if (runbook.name.trim() && runbook.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: runbook.name });
    for (const tag of runbook.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    if (runbook.changeNumber?.trim()) fields.push({ field: "change", label: "Change number", text: runbook.changeNumber });
    for (const task of runbook.tasks ?? []) fields.push({ field: "task", label: "Step", text: task });
    for (const target of runbook.targets ?? []) fields.push({ field: "target", label: "Target", text: target });
  }
  for (const field of fields) {
    const start = field.text.toLowerCase().indexOf(needle);
    if (start >= 0) {
      return { field: field.field, label: field.label, snippet: field.text, matchStart: start, matchLength: needle.length };
    }
  }
  return null;
}

/** Same name order the dashboard uses for diagrams, cable maps, and circuit inventories. */
export const sortRunbooks = sortCableMaps;

export function runbooksInFolder<T extends { path: string }>(runbooks: readonly T[], folder: string): T[] {
  return runbooks.filter((runbook) => cableFolder(runbook.path) === folder);
}

/** Direct change runbooks in each folder, for the sidebar count on every page. */
export function runbookCountsByFolder(runbooks: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const runbook of runbooks) {
    const parent = cableFolder(runbook.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function runbooksMatching(runbooks: readonly RunbookIndex[], query: string, namesOnly = false): RunbookIndex[] {
  if (!query.trim()) return [...runbooks];
  return runbooks.filter((runbook) => runbookMatchReason(runbook, query, namesOnly) !== null);
}

export const RUNBOOK_UNTAGGED = "Untagged";

export type RunbookTagSection = {
  title: string;
  untagged: boolean;
  runbooks: RunbookIndex[];
};

function runbookTags(runbook: RunbookIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of runbook.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last. A runbook with
 * several tags is in each of those sections. A tag filter keeps only those sections.
 */
export function runbookTagSections(runbooks: readonly RunbookIndex[], tagFilter: readonly string[] = []): RunbookTagSection[] {
  const buckets = new Map<string, RunbookIndex[]>();
  const untagged: RunbookIndex[] = [];
  for (const runbook of runbooks) {
    const tags = runbookTags(runbook);
    if (tags.length === 0) {
      untagged.push(runbook);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(runbook);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: RunbookTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    runbooks: sortRunbooks(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: RUNBOOK_UNTAGGED, untagged: true, runbooks: sortRunbooks(untagged) });
  }
  return sections;
}

/** Open or closed choice for one tag section on the change runbook screen. */
export function runbookSectionStorageKey(section: Pick<RunbookTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.runbookStart.untagged";
  return `nerdgram.runbookStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd`, cable map, or circuit inventory name is refused. The message is what the rename dialog shows. */
export function runbookRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.runbook\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "Change runbooks are not .mmd files.";
  if (/\.cablemap\.json$/i.test(stem)) return "Change runbooks are not cable maps.";
  if (/\.circuits\.json$/i.test(stem)) return "Change runbooks are not circuit inventories.";
  if (/\.racks\.json$/i.test(stem)) return "Change runbooks are not rack elevations.";
  if (/\.ipplan\.json$/i.test(stem)) return "Change runbooks are not IP and VLAN plans.";
  if (/[\\/]/.test(stem)) return "Type a file name, not a folder path.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function runbookRenameTarget(name: string): string {
  if (runbookRenameMessage(name)) return "";
  return `${name.trim().replace(/\.runbook\.json$/i, "")}.runbook.json`;
}

export function isRunbookFile(path: string): boolean {
  return path.toLowerCase().endsWith(".runbook.json");
}
