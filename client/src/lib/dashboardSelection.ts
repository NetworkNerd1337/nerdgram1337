import { basename } from "./paths";
import { destinationPath, moveBlockReason, nextAvailablePath } from "./organize";

/** One dashboard row that can be selected. Cable maps are files, not folders. */
export type SelectKind = "folder" | "diagram" | "cable" | "circuits" | "runbooks" | "racks" | "ipplans" | "sites";

export type SelectableItem = {
  path: string;
  kind: SelectKind;
};

/**
 * What one bulk step did, so a later undo can reverse it.
 * `from` / `to` are paths. Tag steps keep the tags before and after the change.
 */
export type BulkItemOutcome = {
  path: string;
  kind: SelectKind;
  action: "move" | "tag" | "trash";
  ok: boolean;
  reason?: string;
  from?: string;
  to?: string;
  previousTags?: string[];
  nextTags?: string[];
  /** Hash after a tag write, so Undo can tell the file was edited later. */
  hash?: string;
};

export function toggleItem(selected: readonly SelectableItem[], item: SelectableItem): SelectableItem[] {
  if (selected.some((entry) => entry.path === item.path)) return selected.filter((entry) => entry.path !== item.path);
  return [...selected, item];
}

/** Select every item from the anchor through the target, in section order. Items outside the range stay. */
export function rangeSelect(
  order: readonly SelectableItem[],
  anchorPath: string,
  targetPath: string,
  selected: readonly SelectableItem[],
): SelectableItem[] {
  const start = order.findIndex((item) => item.path === anchorPath);
  const end = order.findIndex((item) => item.path === targetPath);
  if (start < 0 || end < 0) {
    const target = order.find((item) => item.path === targetPath);
    return target ? toggleItem(selected, target) : [...selected];
  }
  const [from, to] = start < end ? [start, end] : [end, start];
  const map = new Map(selected.map((item) => [item.path, item]));
  for (const item of order.slice(from, to + 1)) map.set(item.path, item);
  return [...map.values()];
}

export function selectAll(
  selected: readonly SelectableItem[],
  items: readonly SelectableItem[],
  on: boolean,
): SelectableItem[] {
  const paths = new Set(items.map((item) => item.path));
  if (!on) return selected.filter((item) => !paths.has(item.path));
  const map = new Map(selected.map((item) => [item.path, item]));
  for (const item of items) map.set(item.path, item);
  return [...map.values()];
}

export function sectionAllSelected(selected: readonly SelectableItem[], items: readonly SelectableItem[]): boolean {
  if (items.length === 0) return false;
  const paths = new Set(selected.map((item) => item.path));
  return items.every((item) => paths.has(item.path));
}

/** Drop selections that the current folder, filter, or search no longer shows. */
export function keepVisible(selected: readonly SelectableItem[], visible: ReadonlySet<string>): SelectableItem[] {
  return selected.filter((item) => visible.has(item.path));
}

export function selectionCounts(selected: readonly SelectableItem[]) {
  let folders = 0;
  let diagrams = 0;
  let cables = 0;
  let circuits = 0;
  let runbooks = 0;
  let racks = 0;
  let ipplans = 0;
  let sites = 0;
  for (const item of selected) {
    if (item.kind === "folder") folders += 1;
    else if (item.kind === "cable") cables += 1;
    else if (item.kind === "circuits") circuits += 1;
    else if (item.kind === "runbooks") runbooks += 1;
    else if (item.kind === "racks") racks += 1;
    else if (item.kind === "ipplans") ipplans += 1;
    else if (item.kind === "sites") sites += 1;
    else diagrams += 1;
  }
  return { total: selected.length, folders, diagrams, cables, circuits, runbooks, racks, ipplans, sites };
}

export function selectionBreakdown(counts: { folders: number; diagrams: number; cables: number; circuits?: number; runbooks?: number; racks?: number; ipplans?: number; sites?: number }): string {
  const parts: string[] = [];
  if (counts.folders) parts.push(`${counts.folders} folder${counts.folders === 1 ? "" : "s"}`);
  if (counts.diagrams) parts.push(`${counts.diagrams} diagram${counts.diagrams === 1 ? "" : "s"}`);
  if (counts.cables) parts.push(`${counts.cables} cable map${counts.cables === 1 ? "" : "s"}`);
  if (counts.circuits) parts.push(`${counts.circuits} circuit ${counts.circuits === 1 ? "inventory" : "inventories"}`);
  if (counts.runbooks) parts.push(`${counts.runbooks} change ${counts.runbooks === 1 ? "runbook" : "runbooks"}`);
  if (counts.racks) parts.push(`${counts.racks} rack ${counts.racks === 1 ? "elevation" : "elevations"}`);
  if (counts.ipplans) parts.push(`${counts.ipplans} IP ${counts.ipplans === 1 ? "plan" : "plans"}`);
  if (counts.sites) parts.push(`${counts.sites} site ${counts.sites === 1 ? "package" : "packages"}`);
  return parts.join(", ");
}

export type MovePlan = {
  path: string;
  kind: SelectKind;
  ok: boolean;
  reason?: string;
  /** Destination path, including a copy name when the original name is taken. */
  to?: string;
  copy?: boolean;
  /** This item moves because a selected parent folder moves. */
  withFolder?: boolean;
};

/** Plan a bulk move. A name that is taken uses the same copy name as Move to folder. */
export function planBulkMove(
  items: readonly SelectableItem[],
  toFolder: string,
  taken: ReadonlySet<string>,
): MovePlan[] {
  const reserved = new Set(taken);
  const selectedFolders = items.filter((item) => item.kind === "folder").map((item) => item.path);
  return items.map((item) => {
    if (selectedFolders.some((folder) => item.path !== folder && item.path.startsWith(`${folder}/`))) {
      return { path: item.path, kind: item.kind, ok: true, withFolder: true, reason: "Moves with its folder." };
    }
    const blocked = moveBlockReason(item.path, item.kind === "folder", toFolder);
    if (blocked) return { path: item.path, kind: item.kind, ok: false, reason: blocked };
    let dest = destinationPath(item.path, toFolder);
    let copy = false;
    if (reserved.has(dest)) {
      const next = nextAvailablePath(dest, (candidate) => reserved.has(candidate), "copy");
      if (!next) {
        return {
          path: item.path,
          kind: item.kind,
          ok: false,
          reason: `${basename(item.path)} is already in that folder.`,
        };
      }
      dest = next;
      copy = true;
    }
    reserved.add(dest);
    return { path: item.path, kind: item.kind, ok: true, to: dest, copy };
  });
}

/** Run every item. One failure does not stop the rest. */
export async function settleEach(
  items: readonly SelectableItem[],
  action: BulkItemOutcome["action"],
  run: (item: SelectableItem) => Promise<Partial<BulkItemOutcome>>,
): Promise<BulkItemOutcome[]> {
  const outcomes: BulkItemOutcome[] = [];
  for (const item of items) {
    try {
      const result = await run(item);
      outcomes.push({ path: item.path, kind: item.kind, action, ok: result.ok !== false, ...result });
    } catch (err) {
      const reason = err instanceof Error && err.message ? err.message : "failed";
      outcomes.push({ path: item.path, kind: item.kind, action, ok: false, reason });
    }
  }
  return outcomes;
}

export function bulkSummary(action: string, outcomes: readonly BulkItemOutcome[]): string {
  const ok = outcomes.filter((item) => item.ok);
  const failed = outcomes.filter((item) => !item.ok);
  const head = `${action} ${ok.length} of ${outcomes.length}.`;
  if (failed.length === 0) return head;
  const why = failed.map((item) => `${basename(item.path)}: ${item.reason || "failed"}`).join(" ");
  return `${head} ${failed.length} failed. ${why}`;
}
