import { applyDiagramPatch } from "./frontMatter";
import type { BulkItemOutcome } from "./dashboardSelection";
import { displayName, parentPath } from "./paths";

export const TOAST_MS = 8000;
export const TOAST_LIMIT = 3;

/** One reversible dashboard step. Nothing here is written to disk. */
export type UndoStep =
  | { op: "restore"; trashId: string; name: string }
  | { op: "move"; path: string; folder: string; name: string }
  | { op: "rename"; path: string; to: string; name: string }
  | { op: "tags"; path: string; cable: boolean; circuits?: boolean; runbooks?: boolean; racks?: boolean; ipplans?: boolean; sites?: boolean; tags: string[]; name: string; hash?: string };

export type UndoResult = { name: string; ok: boolean; reason?: string };

export type UndoApi = {
  restoreTrash: (id: string) => Promise<unknown>;
  move: (path: string, folder: string, updateLinks?: boolean) => Promise<unknown>;
  rename: (from: string, to: string, updateLinks?: boolean) => Promise<unknown>;
  readFile: (path: string) => Promise<{ content: string; hash: string }>;
  writeFile: (path: string, content: string, options: { expectedHash: string }) => Promise<unknown>;
  readCableMap: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeCableMap: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
  /** Needed only when a step puts back the tags of a circuit inventory. */
  readCircuitInventory?: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeCircuitInventory?: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
  /** Needed only when a step puts back the tags of an IP and VLAN plan. */
  readIpPlan?: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeIpPlan?: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
  readSite?: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeSite?: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
  /** Needed only when a step puts back the tags of a rack elevation. */
  readRackElevation?: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeRackElevation?: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
  /** Needed only when a step puts back the tags of a change runbook. */
  readRunbook?: (path: string) => Promise<{ hash: string; document: { tags?: string[] } }>;
  writeRunbook?: (
    path: string,
    document: { tags?: string[] },
    options: { expectedHash: string },
  ) => Promise<unknown>;
};

type TrashHit = { id: string; originalPath: string; deletedAt: string };

export function pushToastList<T>(current: readonly T[], next: T, limit = TOAST_LIMIT): T[] {
  return [next, ...current].slice(0, limit);
}

export function folderLabel(folder: string): string {
  return folder ? displayName(folder) : "the workspace root";
}

export function trashToast(name: string): string {
  return `Moved "${name}" to trash.`;
}

export function moveToast(name: string, folder: string): string {
  return `Moved "${name}" to ${folderLabel(folder)}.`;
}

export function renameToast(name: string): string {
  return `Renamed to "${name}".`;
}

export function bulkTrashToast(count: number): string {
  return `Moved ${count} item${count === 1 ? "" : "s"} to trash.`;
}

export function bulkMoveToast(count: number, folder: string): string {
  return `Moved ${count} item${count === 1 ? "" : "s"} to ${folderLabel(folder)}.`;
}

export function bulkTagToast(count: number): string {
  return `Tagged ${count} item${count === 1 ? "" : "s"}.`;
}

export function newestTrashId(items: readonly TrashHit[], path: string): string | null {
  const matches = items.filter((item) => item.originalPath === path);
  matches.sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : a.deletedAt > b.deletedAt ? -1 : 0));
  return matches[0]?.id ?? null;
}

export function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("textarea, select, [contenteditable='true']")) return true;
  const input = target.closest("input");
  if (!(input instanceof HTMLInputElement)) return false;
  const type = (input.getAttribute("type") || "text").toLowerCase();
  return type !== "checkbox" && type !== "radio" && type !== "button" && type !== "submit" && type !== "file" && type !== "range";
}

/** Steps that put the successful items back. A child that moved with its folder is not a second step. */
export function bulkUndoSteps(
  action: "move" | "tag" | "trash",
  outcomes: readonly BulkItemOutcome[],
  trashItems: readonly TrashHit[] = [],
): UndoStep[] {
  const steps: UndoStep[] = [];
  for (const item of outcomes) {
    if (!item.ok || item.reason === "Moves with its folder." || item.reason === "Folders are not tagged.") continue;
    if (action === "trash" && item.from) {
      const trashId = newestTrashId(trashItems, item.from);
      if (trashId) steps.push({ op: "restore", trashId, name: displayName(item.from) });
    } else if (action === "move" && item.from && item.to) {
      steps.push({
        op: "move",
        path: item.to,
        folder: parentPath(item.from),
        name: displayName(item.from),
      });
    } else if (action === "tag" && item.kind !== "folder" && item.previousTags) {
      steps.push({
        op: "tags",
        path: item.path,
        cable: item.kind === "cable",
        ...(item.kind === "circuits" ? { circuits: true } : {}),
        ...(item.kind === "runbooks" ? { runbooks: true } : {}),
        ...(item.kind === "racks" ? { racks: true } : {}),
        ...(item.kind === "ipplans" ? { ipplans: true } : {}),
        ...(item.kind === "sites" ? { sites: true } : {}),
        tags: item.previousTags,
        name: displayName(item.path),
        hash: item.hash,
      });
    }
  }
  return steps;
}

function codeOf(err: unknown): string | undefined {
  if (err && typeof err === "object" && "code" in err && typeof (err as { code?: unknown }).code === "string") {
    return (err as { code: string }).code;
  }
  return undefined;
}

export function undoReason(err: unknown): string {
  const code = codeOf(err);
  if (code === "collision") return "That name is already taken.";
  if (code === "not_found") return "It is no longer in the trash.";
  if (code === "locked") return "This item is open in an editor. Close that editor, then try again.";
  if (err instanceof Error && err.message) return err.message;
  return "Something went wrong.";
}

export function undoSummary(results: readonly UndoResult[]): string | null {
  const failed = results.filter((item) => !item.ok);
  if (failed.length === 0) return null;
  const ok = results.length - failed.length;
  const why = failed.map((item) => `${item.name}: ${item.reason || "failed"}`).join(" ");
  return `Undid ${ok} of ${results.length}. ${failed.length} failed. ${why}`;
}

async function moveBack(api: UndoApi, step: Extract<UndoStep, { op: "move" }>): Promise<void> {
  try {
    await api.move(step.path, step.folder);
  } catch (err) {
    if (codeOf(err) === "links") {
      await api.move(step.path, step.folder, true);
      return;
    }
    throw err;
  }
}

async function renameBack(api: UndoApi, step: Extract<UndoStep, { op: "rename" }>): Promise<void> {
  try {
    await api.rename(step.path, step.to);
  } catch (err) {
    if (codeOf(err) === "links") {
      await api.rename(step.path, step.to, true);
      return;
    }
    throw err;
  }
}

async function tagsBack(api: UndoApi, step: Extract<UndoStep, { op: "tags" }>): Promise<void> {
  if (step.ipplans) {
    if (!api.readIpPlan || !api.writeIpPlan) throw new Error("IP and VLAN plans cannot be undone here.");
    const file = await api.readIpPlan(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeIpPlan(step.path, document, { expectedHash: file.hash });
    return;
  }
  if (step.sites) {
    if (!api.readSite || !api.writeSite) throw new Error("Site packages cannot be undone here.");
    const file = await api.readSite(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeSite(step.path, document, { expectedHash: file.hash });
    return;
  }
  if (step.racks) {
    if (!api.readRackElevation || !api.writeRackElevation) throw new Error("Rack elevations cannot be undone here.");
    const file = await api.readRackElevation(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeRackElevation(step.path, document, { expectedHash: file.hash });
    return;
  }
  if (step.runbooks) {
    if (!api.readRunbook || !api.writeRunbook) throw new Error("Change runbooks cannot be undone here.");
    const file = await api.readRunbook(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeRunbook(step.path, document, { expectedHash: file.hash });
    return;
  }
  if (step.circuits) {
    if (!api.readCircuitInventory || !api.writeCircuitInventory) throw new Error("Circuit inventories cannot be undone here.");
    const file = await api.readCircuitInventory(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeCircuitInventory(step.path, document, { expectedHash: file.hash });
    return;
  }
  if (step.cable) {
    const file = await api.readCableMap(step.path);
    if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
    const document = { ...file.document };
    if (step.tags.length === 0) delete document.tags;
    else document.tags = [...step.tags];
    await api.writeCableMap(step.path, document, { expectedHash: file.hash });
    return;
  }
  const file = await api.readFile(step.path);
  if (step.hash && file.hash !== step.hash) throw new Error("It was edited since.");
  const patched = applyDiagramPatch(file.content, { tags: step.tags });
  if (!patched.ok) throw new Error(patched.error);
  await api.writeFile(step.path, patched.source, { expectedHash: file.hash });
}

/** Reverse every step. One failure does not stop the rest, and nothing is overwritten. */
export async function runUndo(steps: readonly UndoStep[], api: UndoApi): Promise<UndoResult[]> {
  const results: UndoResult[] = [];
  for (const step of [...steps].reverse()) {
    try {
      if (step.op === "restore") await api.restoreTrash(step.trashId);
      else if (step.op === "move") await moveBack(api, step);
      else if (step.op === "rename") await renameBack(api, step);
      else await tagsBack(api, step);
      results.push({ name: step.name, ok: true });
    } catch (err) {
      results.push({ name: step.name, ok: false, reason: undoReason(err) });
    }
  }
  return results;
}
