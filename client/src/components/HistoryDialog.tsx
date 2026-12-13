import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { api, ApiError } from "../api";
import type { FileWriteResult, RevisionSummary } from "../types";
import { useCloseOnEscape } from "./useCloseOnEscape";
import { formatHistoryPreview } from "../lib/historyPreview";
import { RevisionDiff } from "./RevisionDiff";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { formatDateTime } from "../lib/formatTime";

type HistoryDialogProps = {
  path: string;
  lockToken: string | null;
  canRestore: boolean;
  /** Cable history uses cable map wording. Diagram history is the default. */
  subject?: "diagram" | "cable map";
  onClose: () => void;
  onRestored: (file: FileWriteResult & { content: string }) => void;
};

function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDateTime(date);
}

/** The name stored on the revision. Older revisions and a blank setting both say Unknown instance. */
function instanceLabel(name: string | null | undefined): string {
  const trimmed = name?.trim() ?? "";
  return trimmed || "Unknown instance";
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((item) => !item.hasAttribute("disabled"));
}

export function HistoryDialog({ path, lockToken, canRestore, subject = "diagram", onClose, onRestored }: HistoryDialogProps) {
  useCloseOnEscape(onClose);
  useDateTimeFormat();
  const [revisions, setRevisions] = useState<RevisionSummary[]>([]);
  const [retention, setRetention] = useState<number | null>(null);
  const [baselineCap, setBaselineCap] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState<string | "current" | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [baselinePick, setBaselinePick] = useState("");
  const [compare, setCompare] = useState<{ from: string; to: string } | null>(null);
  const [pageSize, setPageSize] = useState<5 | 10 | 20 | "all">(5);
  const [page, setPage] = useState(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const pendingPagerFocus = useRef<string | null>(null);
  const [returnFocus] = useState<HTMLElement | null>(() =>
    typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  const load = async () => {
    const data = await api.history(path);
    setRevisions(data.revisions);
    setRetention(data.retention);
    setBaselineCap(data.baselineCap);
    const named = data.revisions.find((revision) => revision.name);
    setBaselinePick((current) => current || named?.id || "");
    return data.revisions;
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await api.history(path);
        if (cancelled) return;
        setRevisions(data.revisions);
        setRetention(data.retention);
        setBaselineCap(data.baselineCap);
        const named = data.revisions.find((revision) => revision.name);
        setBaselinePick(named?.id ?? "");
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load history");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path]);

  useEffect(() => {
    const root = dialogRef.current;
    if (root) focusableIn(root)[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !root) return;
      const items = focusableIn(root);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const index = items.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      const next =
        index < 0
          ? event.shiftKey
            ? items[items.length - 1]
            : items[0]
          : items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      next?.focus();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (returnFocus?.isConnected) {
        returnFocus.focus();
        return;
      }
      window.setTimeout(() => {
        document.querySelector<HTMLButtonElement>("button[aria-haspopup='menu']")?.focus();
      }, 0);
    };
  }, [returnFocus]);

  const viewRevision = async (id: string) => {
    setSelected(id);
    setCompare(null);
    setError(null);
    try {
      const revision = await api.historyRevision(path, id);
      setPreview(formatHistoryPreview(path, revision.content));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that revision");
    }
  };

  const restore = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const file = await api.restoreRevision(path, id, lockToken);
      onRestored(file);
      onClose();
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not restore that revision";
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const startName = (revision: RevisionSummary | "current") => {
    if (revision === "current") {
      setNaming("current");
      setName("");
      setNote("");
      return;
    }
    setNaming(revision.id);
    setName(revision.name ?? "");
    setNote(revision.note ?? "");
  };

  const saveName = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("A baseline needs a name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (naming === "current") {
        await api.saveBaseline({ path, name: trimmed, note });
      } else if (naming) {
        const existing = revisions.find((revision) => revision.id === naming);
        if (existing?.name) await api.updateBaseline({ path, id: naming, name: trimmed, note });
        else await api.saveBaseline({ path, id: naming, name: trimmed, note });
      }
      setNaming(null);
      const next = await load();
      const named = next.find((revision) => revision.name === trimmed);
      if (named) setBaselinePick(named.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save that baseline");
    } finally {
      setBusy(false);
    }
  };

  const removeName = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.removeBaseline(path, id);
      if (result.pruned) {
        setError(
          `The name was removed. That revision was also dropped because only the last ${retention ?? 100} unnamed revisions are kept.`,
        );
      }
      await load();
      if (selected === id) {
        setSelected(null);
        setPreview("");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not remove that baseline");
    } finally {
      setBusy(false);
    }
  };

  const named = revisions.filter((revision) => revision.name);
  const perPage = pageSize === "all" ? Math.max(revisions.length, 1) : pageSize;
  const pageCount = pageSize === "all" ? 1 : Math.max(1, Math.ceil(revisions.length / perPage));
  const safePage = Math.min(page, pageCount - 1);
  const start = pageSize === "all" ? 0 : safePage * perPage;
  const visible = pageSize === "all" ? revisions : revisions.slice(start, start + perPage);
  const showNav = pageSize !== "all" && revisions.length > pageSize;
  const rangeEnd = pageSize === "all" ? revisions.length : Math.min(start + perPage, revisions.length);

  const choosePageSize = (next: 5 | 10 | 20 | "all") => {
    const firstIndex = pageSize === "all" ? 0 : safePage * pageSize;
    setPageSize(next);
    setPage(next === "all" ? 0 : Math.floor(firstIndex / next));
  };

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = 0;
    const label = pendingPagerFocus.current;
    if (!label) return;
    pendingPagerFocus.current = null;
    dialogRef.current?.querySelector<HTMLButtonElement>(`.history-page-nav [aria-label="${label}"]:not([disabled])`)?.focus();
  }, [safePage, pageSize]);

  const goToPage = (nextPage: number, event: ReactMouseEvent<HTMLButtonElement>) => {
    setPage(nextPage);
    const label = event.currentTarget.getAttribute("aria-label");
    const atStart = nextPage <= 0;
    const atEnd = nextPage >= pageCount - 1;
    const losesFocus =
      (atStart && (label === "First page" || label === "Previous page")) ||
      (atEnd && (label === "Next page" || label === "Last page"));
    if (losesFocus) pendingPagerFocus.current = atStart ? "Next page" : "Previous page";
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        ref={dialogRef}
        className={`modal wide${compare ? " diff-open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="history-title">Version history</h3>
        <div className="modal-scroll">
        <p>
          Each save keeps the previous contents. The last {retention ?? 100} unnamed revisions are kept.
          Named baselines are kept as well, up to {baselineCap ?? 100} per {subject}, and are not dropped by that
          limit. Restoring saves the current {subject === "cable map" ? "map" : "text"} as a revision first.
        </p>
        {error && <div className="error-banner">{error}</div>}
        {compare ? (
          <RevisionDiff
            path={path}
            revisions={revisions}
            initialFrom={compare.from}
            initialTo={compare.to}
            subject={subject}
            onClose={() => setCompare(null)}
          />
        ) : (
          <>
            <div className="history-baseline">
              <button type="button" className="btn btn-ghost" onClick={() => startName("current")}>
                Save baseline
              </button>
              {named.length > 0 && (
                <>
                  <label>
                    Compare with baseline
                    <select value={baselinePick} onChange={(event) => setBaselinePick(event.target.value)}>
                      {named.map((revision) => (
                        <option key={revision.id} value={revision.id}>
                          {revision.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={!baselinePick}
                    onClick={() => setCompare({ from: baselinePick, to: "current" })}
                  >
                    Compare
                  </button>
                </>
              )}
            </div>
            {naming && (
              <form
                className="baseline-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void saveName();
                }}
              >
                <label>
                  Name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={120}
                    required
                    placeholder="Baseline name"
                  />
                </label>
                <label>
                  Note
                  <input
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={500}
                    placeholder="Optional note"
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Save baseline
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setNaming(null)}>
                  Cancel
                </button>
              </form>
            )}
            {revisions.length === 0 ? (
              <div className="empty-state">
                No earlier versions yet. Save baseline keeps the current {subject === "cable map" ? "map" : "diagram"}.
              </div>
            ) : (
              <ul ref={listRef} className={pageSize === 5 ? "history-list" : "history-list is-scrollable"}>
                {visible.map((revision) => (
                  <li key={revision.id} className="history-item">
                    <div>
                      <strong>{revision.name || formatStamp(revision.createdAt)}</strong>
                      <div className="history-meta">
                        {revision.name ? `${formatStamp(revision.createdAt)} · ` : ""}
                        <span className="history-instance" title={instanceLabel(revision.instanceName)}>
                          {instanceLabel(revision.instanceName)}
                        </span>
                        {` · ${revision.size} bytes`}
                        {revision.note ? ` · ${revision.note}` : ""}
                      </div>
                    </div>
                    <div className="history-actions">
                      <button type="button" className="btn btn-ghost" onClick={() => void viewRevision(revision.id)}>
                        View
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setCompare({ from: revision.id, to: "current" })}
                      >
                        Compare
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => startName(revision)}>
                        {revision.name ? "Rename" : "Name"}
                      </button>
                      {revision.name ? (
                        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void removeName(revision.id)}>
                          Remove name
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={!canRestore || busy}
                        onClick={() => void restore(revision.id)}
                      >
                        Restore
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {selected && (
              <pre className="history-preview" aria-label="Revision preview">
                {preview}
              </pre>
            )}
            {!canRestore && revisions.length > 0 && (
              <p>This {subject} is read-only in this window, so restore is unavailable.</p>
            )}
          </>
        )}
        </div>
        {compare || revisions.length === 0 ? null : (
          <nav className="history-pager" aria-label="History pages">
            <label>
              <span className="history-pager-caption">Per page</span>
              <select
                aria-label="Revisions per page"
                value={String(pageSize)}
                onChange={(event) => {
                  const value = event.target.value;
                  choosePageSize(value === "all" ? "all" : (Number(value) as 5 | 10 | 20));
                }}
              >
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="all">All</option>
              </select>
            </label>
            <p className="history-page-status" aria-live="polite">
              <span className="history-page-status-full">
                {`Showing ${start + 1}–${rangeEnd} of ${revisions.length}`}
                {showNav ? `. Page ${safePage + 1} of ${pageCount}` : ""}
              </span>
              <span className="history-page-status-short">{`${start + 1}–${rangeEnd} of ${revisions.length}`}</span>
            </p>
            {showNav && (
              <div className="history-page-nav">
                <button type="button" className="btn btn-ghost" aria-label="First page" disabled={safePage === 0} onClick={(event) => goToPage(0, event)}>
                  <span className="history-nav-word">First</span>
                  <span className="history-nav-icon" aria-hidden="true">«</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Previous page"
                  disabled={safePage === 0}
                  onClick={(event) => goToPage(safePage - 1, event)}
                >
                  <span className="history-nav-word">Previous</span>
                  <span className="history-nav-icon" aria-hidden="true">‹</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Next page"
                  disabled={safePage >= pageCount - 1}
                  onClick={(event) => goToPage(safePage + 1, event)}
                >
                  <span className="history-nav-word">Next</span>
                  <span className="history-nav-icon" aria-hidden="true">›</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Last page"
                  disabled={safePage >= pageCount - 1}
                  onClick={(event) => goToPage(pageCount - 1, event)}
                >
                  <span className="history-nav-word">Last</span>
                  <span className="history-nav-icon" aria-hidden="true">»</span>
                </button>
              </div>
            )}
          </nav>
        )}
        {compare ? null : (
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
