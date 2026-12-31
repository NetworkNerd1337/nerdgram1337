import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useSyncSummary } from "../hooks/useSyncSummary";
import { announceLibraryChange } from "../lib/libraryChange";
import { clearSyncNetworkDismissal } from "../lib/syncNetwork";
import { publishSyncStatus, SYNC_FINISH_PATH, syncPanelState } from "../lib/syncSummary";
import type { SyncStatus } from "../types";
import { SyncNetworkBrief, useSyncNetworkNotice } from "./SyncNetworkNotice";
import { ToggleSwitch } from "./ToggleSwitch";

/** Signed in, but nothing is copied yet. It has no close button: it goes away when the setup is finished or disconnected. */
function SyncUnfinished({ place }: { place: string }) {
  const github = place === "GitHub";
  return (
    <section className="sync-panel" aria-labelledby="sync-panel-heading" data-testid="sync-unfinished">
      <h2 id="sync-panel-heading" className="sidebar-section-title">
        Git sync
      </h2>
      <div className="sync-panel-body">
        <div role="status">
          <p className="sync-panel-state" data-tone="warn">
            <span className="sync-panel-dot" aria-hidden="true" />
            <strong>Setup is not finished</strong>
          </p>
          <p className="sync-panel-note">
            You are signed in to {place}, but your library is not syncing yet.{" "}
            {github ? "Create a repository or choose one to finish." : "Start syncing to finish."}
          </p>
        </div>
        <Link className="btn btn-ghost sync-panel-pull" to={SYNC_FINISH_PATH}>
          {github ? "Choose a repository" : "Finish setup"}
        </Link>
      </div>
    </section>
  );
}

/**
 * Git sync under the folder tree: the state, a pull, and the automatic pull switch.
 * Until sync is connected it is absent, or says that the setup is not finished.
 */
export function SyncPanel() {
  const summary = useSyncSummary();
  const [busy, setBusy] = useState<"pull" | "auto" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const network = useSyncNetworkNotice(summary?.network ?? null);
  const closed = summary !== null && !summary.network;
  useEffect(() => {
    if (closed) clearSyncNetworkDismissal();
  }, [closed]);
  if (summary && !summary.enabled && summary.unfinished) return <SyncUnfinished place={summary.place} />;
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
    <section className="sync-panel" aria-labelledby="sync-panel-heading" data-testid="sync-panel" data-network={network.show || undefined}>
      <h2 id="sync-panel-heading" className="sidebar-section-title">
        Git sync
      </h2>
      <div className="sync-panel-body">
        {summary.network && network.show ? <SyncNetworkBrief access={summary.network} place={summary.place} onDismiss={network.dismiss} /> : null}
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
