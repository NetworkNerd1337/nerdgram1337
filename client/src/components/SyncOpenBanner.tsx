import { useState } from "react";
import { useSyncSummary } from "../hooks/useSyncSummary";
import { openElsewhereNotice } from "../lib/syncOpenElsewhere";

/**
 * Warns that a teammate has this file open in another NerdGram on the same
 * repository. It never locks anything. `hidden` is set while a local lock keeps
 * the file read-only, because that banner already says who has it.
 */
export function SyncOpenBanner({ path, hidden = false }: { path: string; hidden?: boolean }) {
  const notice = openElsewhereNotice(useSyncSummary(), path);
  const key = notice ? `${path}\n${notice.who}\n${notice.text}` : "";
  const [closed, setClosed] = useState("");
  // Once it no longer applies, a later warning is new and is shown again.
  if (!notice && closed) setClosed("");
  if (!notice || hidden || closed === key) return null;
  return (
    <div className="editor-banner banner-row" role="status" data-testid="sync-open-banner">
      <p>
        {notice.who ? <strong>{notice.who}</strong> : null}
        {notice.who ? " " : ""}
        {notice.text}
      </p>
      <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setClosed(key)}>
        ×
      </button>
    </div>
  );
}
