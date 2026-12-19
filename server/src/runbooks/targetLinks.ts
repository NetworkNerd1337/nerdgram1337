/**
 * Runbook step targets in the library: the paths a step can target, the
 * runbooks whose steps target a document, and the rewrites a rename makes.
 */
import { buildTree } from "../fsStore.js";
import { listCableMaps } from "../cableMap/store.js";
import { listCircuitInventories } from "../circuits/store.js";
import { listIpPlans } from "../ipplans/store.js";
import { listRackElevations } from "../racks/store.js";
import type { RunbookDocument } from "./model.js";
import { listRunbooks, readRunbook, writeRunbook } from "./store.js";
import { rewriteStepTargets, stepsTargeting, stepTargetPath, type RunbookTargetUse } from "./targets.js";

/** One runbook whose step targets change. `nextPath` is where the runbook is after the rename. */
export type RunbookTargetRewrite = {
  path: string;
  nextPath: string;
  document: RunbookDocument;
  move: { fromRel: string; toRel: string; isDir: boolean };
};

type TreeItem = { path: string; type: "file" | "folder"; children?: TreeItem[] };

function treeFiles(nodes: readonly TreeItem[], out: string[]): void {
  for (const node of nodes) {
    if (node.type === "file") out.push(node.path);
    else if (node.children) treeFiles(node.children, out);
  }
}

/** Every library document a step can target, sorted: diagrams, cable maps, circuit inventories, rack elevations, and plans. */
export async function listStepTargets(): Promise<string[]> {
  const paths: string[] = [];
  treeFiles(await buildTree(), paths);
  for (const list of await Promise.all([listCableMaps(), listCircuitInventories(), listRackElevations(), listIpPlans()])) {
    for (const item of list) paths.push(item.path);
  }
  return [...new Set(paths.filter((path) => stepTargetPath(path) === path))].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
  );
}

function movedPath(path: string, fromRel: string, toRel: string, isDir: boolean): string | null {
  if (path === fromRel) return toRel;
  if (isDir && path.startsWith(`${fromRel}/`)) return `${toRel}${path.slice(fromRel.length)}`;
  return null;
}

/**
 * Runbooks with a step that targets the renamed document or a document in
 * the renamed folder. A rename of anything a step cannot target reads
 * nothing. A runbook that cannot be read is skipped.
 */
export async function runbookTargetRewrites(fromRel: string, toRel: string, isDir: boolean): Promise<RunbookTargetRewrite[]> {
  if (!isDir && stepTargetPath(fromRel) !== fromRel) return [];
  const out: RunbookTargetRewrite[] = [];
  for (const summary of await listRunbooks()) {
    let document: RunbookDocument;
    try {
      document = (await readRunbook(summary.path)).document;
    } catch {
      continue;
    }
    const next = rewriteStepTargets(document, fromRel, toRel, isDir);
    if (!next) continue;
    out.push({ path: summary.path, nextPath: movedPath(summary.path, fromRel, toRel, isDir) ?? summary.path, document: next, move: { fromRel, toRel, isDir } });
  }
  return out;
}

/** Write each rewrite at its new path, with a revision of the old text. Returns the paths written; a runbook that fails to save is skipped. */
export async function applyRunbookTargetRewrites(rewrites: readonly RunbookTargetRewrite[]): Promise<string[]> {
  const written: string[] = [];
  for (const rewrite of rewrites) {
    try {
      // Rewrite the text on disk now, so an edit saved since the confirmation is kept.
      const current = await readRunbook(rewrite.nextPath);
      const { fromRel, toRel, isDir } = rewrite.move;
      const next = rewriteStepTargets(current.document, fromRel, toRel, isDir);
      if (!next) continue;
      await writeRunbook(rewrite.nextPath, next, { expectedHash: current.hash });
      written.push(rewrite.nextPath);
    } catch {
      // Skipped: the runbook changed, is locked, or no longer saves. Its old target stays as text.
    }
  }
  return written;
}

/** The runbooks with a step that targets `targetPath`, sorted by path. A runbook that cannot be read is skipped. */
export async function readRunbooksTargeting(targetPath: string): Promise<RunbookTargetUse[]> {
  const out: RunbookTargetUse[] = [];
  for (const summary of await listRunbooks()) {
    try {
      const { document } = await readRunbook(summary.path);
      const steps = stepsTargeting(document, targetPath);
      if (steps.length > 0) out.push({ path: summary.path, name: document.name.trim() || summary.path, steps });
    } catch {
      // An unreadable runbook is reported where it is listed.
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
