import { ApiError } from "../api";

export type RestoreChoice = "cancel" | "overwrite" | "copy";

export type RestoreCollision = {
  id: string;
  path: string;
  suggestedPath?: string;
};

export type RestoreSelectionResult = {
  restored: number;
  total: number;
  skipped: string[];
  failed: string[];
};

export function restoreSummary(result: RestoreSelectionResult): string {
  const parts = [`Restored ${result.restored} of ${result.total}.`];
  if (result.skipped.length > 0) parts.push(`${result.skipped.length} skipped.`);
  if (result.failed.length > 0) parts.push(`${result.failed.length} failed.`);
  return parts.join(" ");
}

/**
 * Restore each selected trash item. A collision asks the user, then the rest continue.
 * Cancel skips only that item.
 */
export async function restoreTrashSelection(
  ids: readonly string[],
  restore: (id: string, options?: { path?: string; overwrite?: boolean }) => Promise<void>,
  ask: (collision: RestoreCollision) => Promise<RestoreChoice>,
): Promise<RestoreSelectionResult> {
  const skipped: string[] = [];
  const failed: string[] = [];
  let restored = 0;
  for (const id of ids) {
    let options: { path?: string; overwrite?: boolean } | undefined;
    let settled = false;
    while (!settled) {
      try {
        await restore(id, options);
        restored += 1;
        settled = true;
      } catch (err) {
        if (err instanceof ApiError && err.code === "collision") {
          const choice = await ask({
            id,
            path: err.path || "that path",
            suggestedPath: err.suggestedPath,
          });
          if (choice === "cancel") {
            skipped.push(id);
            settled = true;
          } else if (choice === "overwrite") {
            options = { overwrite: true };
          } else {
            options = { path: err.suggestedPath };
          }
          continue;
        }
        failed.push(id);
        settled = true;
      }
    }
  }
  return { restored, total: ids.length, skipped, failed };
}
