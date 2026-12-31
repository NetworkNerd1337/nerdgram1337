import { api } from "../api";
import type { StorageReport } from "../types";

let current: StorageReport | null = null;
let failure: string | null = null;
let request = 0;
const listeners = new Set<() => void>();

export function subscribeStorage(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function readStorage(): StorageReport | null {
  return current;
}

/** Why the last measurement failed, or null. */
export function readStorageFailure(): string | null {
  return failure;
}

/**
 * Ask the server for the numbers. The sidebar and the Storage page share the
 * answer. `fresh` measures again instead of taking the server's last answer.
 */
export async function loadStorage(fresh = false): Promise<void> {
  if (typeof api.storage !== "function") return;
  const mine = ++request;
  try {
    const next = await api.storage(fresh);
    if (mine !== request) return;
    // An answer that is not a report, such as from an older server, is no answer.
    if (!next?.library) return;
    current = next;
    failure = null;
  } catch (err) {
    if (mine !== request) return;
    failure = err instanceof Error ? err.message : "The library could not be measured.";
  }
  for (const listener of listeners) listener();
}

export function resetStorageForTests(): void {
  current = null;
  failure = null;
  request += 1;
}
