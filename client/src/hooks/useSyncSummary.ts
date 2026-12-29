import { useSyncExternalStore } from "react";
import { readSyncSummary, subscribeSyncSummary } from "../lib/syncSummary";
import type { SyncSummary } from "../types";

/** The Git sync state for the sidebar and the dashboard. Null until the first answer. */
export function useSyncSummary(): SyncSummary | null {
  return useSyncExternalStore(subscribeSyncSummary, readSyncSummary, () => null);
}
