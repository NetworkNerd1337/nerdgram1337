import type { DataIssue } from "../dataHealth.js";

/** The last scheduled or manual backup that failed, or null. Kept apart so dataHealth can read it without a cycle. */
let failure: string | null = null;

export function setBackupFailure(message: string | null): void {
  failure = message;
}

/** A schedule that fails in silence is worse than none, so data folder checks show it. */
export function backupIssues(): DataIssue[] {
  if (!failure) return [];
  return [{ code: "backup-failed", severity: "warn", message: `The last backup did not finish. ${failure}` }];
}
