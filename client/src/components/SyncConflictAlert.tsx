import { Link } from "react-router-dom";
import { useSyncSummary } from "../hooks/useSyncSummary";
import { SYNC_CONFLICTS_PATH } from "../lib/syncSummary";

/**
 * Shown on the dashboard while a Git conflict is open. It has no close button:
 * sync stays stopped until someone chooses, and the alert goes away then.
 */
export function SyncConflictAlert() {
  const summary = useSyncSummary();
  if (!summary?.enabled || summary.conflicts === 0) return null;
  const files = summary.conflicts === 1 ? "1 file needs" : `${summary.conflicts} files need`;
  return (
    <Link className="sync-alert" to={SYNC_CONFLICTS_PATH} data-testid="sync-conflict-alert">
      <svg className="sync-alert-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M8 2.2 14.2 13H1.8zM8 6.4v3.2M8 11.4v.1" />
      </svg>
      <span className="sync-alert-text">
        <strong>Git sync is paused.</strong> {files} your choice.
      </span>
      <span className="sync-alert-action">Resolve</span>
    </Link>
  );
}
