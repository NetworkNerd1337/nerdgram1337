import { api } from "../api";
import type { SyncStatus, SyncSummary } from "../types";
import { displayName } from "./paths";

/** How often an open page asks for the state. It is a local request that never contacts the Git server. */
export const SYNC_SUMMARY_MS = 15_000;
/** Slower while nobody has signed in to Git sync. Settings publishes a new connection at once. */
export const SYNC_SUMMARY_OFF_MS = 60_000;

/** Where the dashboard alert and the sidebar send someone with conflicts. */
export const SYNC_CONFLICTS_ID = "sync-conflicts";
export const SYNC_CONFLICTS_PATH = `/settings#${SYNC_CONFLICTS_ID}`;
/** The card in Settings that finishes a setup: choose a repository, or start syncing. */
export const SYNC_FINISH_ID = "sync-finish";
export const SYNC_FINISH_PATH = `/settings#${SYNC_FINISH_ID}`;

/** The notice in the Git sync card that says NerdGram is open to a network. */
export const SYNC_NETWORK_ID = "sync-network";
export const SYNC_NETWORK_PATH = `/settings#${SYNC_NETWORK_ID}`;

let current: SyncSummary | null = null;
let timer = 0;
let request = 0;
const listeners = new Set<() => void>();

export function readSyncSummary(): SyncSummary | null {
  return current;
}

function store(next: SyncSummary): void {
  request += 1;
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  for (const listener of listeners) listener();
}

/** Share an answer another call already has, so the sidebar and the dashboard change with it. */
export function publishSyncStatus(status: SyncStatus): void {
  store({
    enabled: status.enabled,
    unfinished: status.unfinished === true,
    place: status.place,
    autoPull: status.autoPull === true,
    syncing: status.syncing,
    behind: status.behind,
    conflicts: status.conflicts.length,
    waiting: status.waiting ?? [],
    openElsewhere: status.openElsewhere,
    network: status.network ?? null,
    error: status.error ? { code: status.error.code, message: status.error.message } : null,
    lastSyncAt: status.lastSyncAt,
    lastPullAt: status.lastPullAt ?? null,
  });
}

export async function refreshSyncSummary(): Promise<void> {
  if (typeof api.syncSummary !== "function") return;
  const mine = ++request;
  try {
    const next = await api.syncSummary();
    // An answer to a newer question is already shown.
    if (mine === request) store(next);
  } catch {
    // Keep the last state. The next check tries again.
  }
}

function schedule(): void {
  window.clearTimeout(timer);
  if (listeners.size === 0) return;
  timer = window.setTimeout(() => void check(), current?.enabled || current?.unfinished ? SYNC_SUMMARY_MS : SYNC_SUMMARY_OFF_MS);
}

async function check(): Promise<void> {
  if (!document.hidden) await refreshSyncSummary();
  schedule();
}

const onVisible = () => {
  if (!document.hidden) void check();
};

/** One timer serves every part of the page that shows the state. */
export function subscribeSyncSummary(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", onVisible);
    void check();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function resetSyncSummaryForTests(): void {
  current = null;
  request += 1;
}

/** What an automatic pull waits for, in one sentence. */
export function syncWaitingText(waiting: readonly string[], place: string): string {
  const what = waiting.length === 1 ? `${displayName(waiting[0])} is` : `${waiting.length} open files are`;
  return `Changes from ${place} come in after ${what} closed.`;
}

export type SyncPanelState = { tone: "ok" | "wait" | "warn"; text: string; to: string | null };

/** The one line of state in the sidebar. `to` is set when there is something to do in Settings. */
export function syncPanelState(summary: SyncSummary): SyncPanelState {
  if (summary.conflicts > 0) {
    return { tone: "warn", text: `Paused. ${summary.conflicts} ${summary.conflicts === 1 ? "conflict" : "conflicts"} to settle`, to: SYNC_CONFLICTS_PATH };
  }
  if (summary.waiting.length > 0) return { tone: "wait", text: syncWaitingText(summary.waiting, summary.place), to: null };
  if (summary.error?.code === "not_fast_forward") return { tone: "wait", text: `${summary.place} has changes to pull`, to: null };
  if (summary.error?.code === "offline") return { tone: "wait", text: `Cannot reach ${summary.place}. Trying again.`, to: null };
  if (summary.error) return { tone: "warn", text: "Needs attention", to: "/settings#github-sync" };
  return { tone: "ok", text: summary.lastSyncAt ? `In step with ${summary.place}` : `Connected to ${summary.place}`, to: null };
}
