import { useEffect, useSyncExternalStore } from "react";
import { loadStorage, readStorage, readStorageFailure, subscribeStorage } from "../lib/storageReport";
import type { StorageReport } from "../types";

export function useStorageReport(): { report: StorageReport | null; failure: string | null } {
  const report = useSyncExternalStore(subscribeStorage, readStorage, () => null);
  const failure = useSyncExternalStore(subscribeStorage, readStorageFailure, () => null);
  return { report, failure };
}

/** Loads the numbers, and again when `reloadKey` changes, such as when the library tree reloads. There is no timer. */
export function useStorageLoad(reloadKey: unknown): void {
  useEffect(() => {
    void loadStorage();
  }, [reloadKey]);
}
