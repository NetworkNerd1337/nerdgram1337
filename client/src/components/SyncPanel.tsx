import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useSyncSummary } from "../hooks/useSyncSummary";
import { announceLibraryChange } from "../lib/libraryChange";
import { publishSyncStatus, syncPanelState } from "../lib/syncSummary";
import type { SyncStatus } from "../types";
import { ToggleSwitch } from "./ToggleSwitch";

/** Git sync under the folder tree: the state, a pull, and the automatic pull switch. Absent until sync is connected. */
export function SyncPanel() {
  const summary = useSyncSummary();
  const [busy, setBusy] = useState<"pull" | "auto" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  if (!summary?.enabled) return null;

  const run = async (kind: "pull" | "auto", action: () => Promise<SyncStatus>) => {
    const before = summary.lastPullAt;
    setBusy(kind);
    setFailure(null);
    try {
      const next = await action();
      publishSyncStatus(next);
      if ((next.lastPullAt ?? null) !== before) announceLibraryChange();
    } catch (err) {
      setFailure(err instanceof Error ? err.message : "Git sync failed");
    } finally {
      setBusy(null);
    }
  };

  const state = syncPanelState(summary);
  const text = busy ? `Checking ${summary.place}…` : (failure ?? state.text);
  const tone = busy ? "wait" : failure ? "warn" : state.tone;
  return (
    <section className="sync-panel" aria-labelledby="sync-panel-heading" data-testid="sync-panel">
      <h2 id="sync-panel-heading" className="sidebar-section-title">
        Git sync
      </h2>
      <div className="sync-panel-body">
        <p className="sync-panel-state" data-tone={tone} role="status">
          <span className="sync-panel-dot" aria-hidden="true" />
          {state.to && !busy && !failure ? <Link to={state.to}>{text}</Link> : <span>{text}</span>}
        </p>
        <button type="button" className="btn btn-ghost sync-panel-pull" disabled={busy !== null} onClick={() => void run("pull", () => api.pullGithub())}>
          <svg className="nav-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <path d="M8 2.5v7.2M4.9 6.8 8 9.9l3.1-3.1M3 13h10" />
          </svg>
          Pull now
        </button>
        <ToggleSwitch
          checked={summary.autoPull}
          disabled={busy !== null}
          testId="sync-panel-auto-pull"
          onChange={(next) => void run("auto", () => api.setAutoPull(next))}
        >
          Pull automatically
        </ToggleSwitch>
      </div>
    </section>
  );
}
