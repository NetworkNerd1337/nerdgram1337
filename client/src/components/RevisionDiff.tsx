import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { exportDiagram, type ExportFormat } from "../lib/exportDiagram";
import { renderMermaid } from "../lib/mermaidRender";
import { changeSummaryText } from "../lib/changeSummary";
import { diffPreviewLines, formatHistoryPreview, type PreviewLine } from "../lib/historyPreview";
import { prepareSideSvg } from "../lib/sideDiff";
import type { HistoryDiff, RevisionSummary } from "../types";
import { CableMergedDiff } from "./CableMergedDiff";
import { PresentationView } from "./PresentationView";
import { useDateTimeFormat } from "../hooks/useDateTimeFormat";
import { formatDateTime } from "../lib/formatTime";
import { diagramDiffRunbook, diffHasChanges } from "../lib/diffRunbook";
import { isToolSubject, toolDiffHasChanges, toolDiffRunbook } from "../lib/toolDiffRunbook";
import type { RunbookDocument } from "../../../server/src/runbooks/model.ts";

type RevisionDiffProps = {
  path: string;
  revisions: RevisionSummary[];
  initialFrom: string;
  initialTo: string;
  subject?: "diagram" | "cable map" | "circuit inventory" | "change runbook" | "rack elevation" | "IP and VLAN plan" | "site package";
  onClose: () => void;
  /** Closes the whole dialog. Shown as Close beside Back to history, in the same footer row. */
  onDismiss?: () => void;
  /**
   * Diagram and tool history. Turns the difference on screen into a new change runbook.
   * The caller chooses where to save it. The document is not changed.
   */
  onEscalate?: (runbook: RunbookDocument) => void;
};

type View = "merged" | "side" | "text";

function optionLabel(revision: RevisionSummary): string {
  const stamp = formatStamp(revision.createdAt);
  return revision.name ? `${revision.name} · ${stamp}` : stamp;
}

function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDateTime(date);
}

/** Unnamed revisions publish their label as `Revision <ISO>`. Show the history-list clock instead. */
function captionLabel(label: string, createdAt: string | null | undefined): string {
  if (!createdAt) return label;
  if (label === createdAt || label === `Revision ${createdAt}`) return `Revision ${formatStamp(createdAt)}`;
  return label;
}

/** An endpoint as a runbook names it: its label, with the time when the label does not show it. */
function endpointText(endpoint: HistoryDiff["from"]): string {
  const label = captionLabel(endpoint.label, endpoint.createdAt);
  if (!endpoint.createdAt) return label;
  const stamp = formatStamp(endpoint.createdAt);
  return label.includes(stamp) ? label : `${label}, ${stamp}`;
}

function fileStem(path: string, subject: string): string {
  const name = path.split("/").pop() || subject;
  return name.replace(/\.cablemap\.json$/i, "").replace(/\.circuits\.json$/i, "").replace(/\.runbook\.json$/i, "").replace(/\.racks\.json$/i, "").replace(/\.ipplan\.json$/i, "").replace(/\.site\.json$/i, "").replace(/\.mmd$/i, "") || subject;
}

function ColumnHeading({
  role,
  age,
  endpoint,
}: {
  role: "From" | "To";
  age: "Older" | "Newer";
  endpoint: HistoryDiff["from"];
}) {
  return (
    <th colSpan={2} scope="col">
      <span className="diff-col-role">{role}</span>
      <span className="diff-col-age">{age}</span>
      <span className="diff-col-name">{captionLabel(endpoint.label, endpoint.createdAt)}</span>
      {endpoint.createdAt ? <time dateTime={endpoint.createdAt}>{formatStamp(endpoint.createdAt)}</time> : null}
    </th>
  );
}

export function RevisionDiff({ path, revisions, initialFrom, initialTo, subject = "diagram", onClose, onDismiss, onEscalate }: RevisionDiffProps) {
  useDateTimeFormat();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [diff, setDiff] = useState<HistoryDiff | null>(null);
  const [view, setView] = useState<View>("merged");
  const [mergedSvg, setMergedSvg] = useState("");
  const [leftSvg, setLeftSvg] = useState("");
  const [rightSvg, setRightSvg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(0);
  const query = `${path}\0${from}\0${to}`;
  const [loadedQuery, setLoadedQuery] = useState("");
  if (query !== loadedQuery) {
    setLoadedQuery(query);
    setBusy(true);
    setError(null);
    setCopied(false);
  }

  useEffect(() => {
    let cancelled = false;
    api
      .historyDiff(path, from, to)
      .then((next) => {
        if (cancelled) return;
        setDiff(next);
        const cable = subject === "cable map" || next.diagramType === "cable map";
        setView(next.visualSource || cable ? "merged" : "text");
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setDiff(null);
        setError(err instanceof ApiError ? err.message : "Could not compare those revisions");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, from, to, subject]);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const cableMap = subject === "cable map" || diff?.diagramType === "cable map";
  const differs =
    diff === null
      ? false
      : subject === "diagram" && !cableMap
        ? diffHasChanges(diff)
        : isToolSubject(subject)
          ? toolDiffHasChanges(subject, diff)
          : false;
  const canEscalate = Boolean(onEscalate) && !busy && differs;

  const escalate = () => {
    if (!diff || !onEscalate) return;
    onEscalate(isToolSubject(subject) ? toolDiffRunbook(subject, diff, endpointText) : diagramDiffRunbook(diff, endpointText));
  };

  const copySummary = async () => {
    if (!diff) return;
    try {
      await navigator.clipboard.writeText(changeSummaryText(diff.summary));
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const drawKey = `${diff?.visualSource ?? ""}\0${view}`;
  const [drawnKey, setDrawnKey] = useState("");
  if (diff && drawKey !== drawnKey) {
    setDrawnKey(drawKey);
    setRenderError(null);
    setMergedSvg("");
    setLeftSvg("");
    setRightSvg("");
  }

  useEffect(() => {
    if (!diff) return;
    let cancelled = false;
    const jobs: Promise<void>[] = [];
    if (diff.visualSource) {
      jobs.push(
        renderMermaid(diff.visualSource).then(
          (result) => {
            if (!cancelled) setMergedSvg(result.svg);
          },
          (err: unknown) => {
            if (!cancelled) setRenderError(err instanceof Error ? err.message : "Could not draw the diff");
          },
        ),
      );
    }
    if (view === "side" && diff.visualSource) {
      jobs.push(
        renderMermaid(diff.fromSource).then(
          (result) => {
            if (!cancelled) setLeftSvg(prepareSideSvg(result.svg, "from", diff));
          },
          () => undefined,
        ),
      );
      jobs.push(
        renderMermaid(diff.toSource).then(
          (result) => {
            if (!cancelled) setRightSvg(prepareSideSvg(result.svg, "to", diff));
          },
          () => undefined,
        ),
      );
    }
    void Promise.all(jobs);
    return () => {
      cancelled = true;
    };
  }, [diff, view]);

  const exportImage = async (format: ExportFormat) => {
    if (!diff?.visualSource) return;
    setError(null);
    setExportNote(null);
    let svgText = mergedSvg;
    if (!svgText) {
      try {
        svgText = (await renderMermaid(diff.visualSource)).svg;
        setMergedSvg(svgText);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not draw the diff");
        return;
      }
    }
    const host = document.createElement("div");
    host.innerHTML = svgText;
    const svg = host.querySelector("svg");
    if (!svg) {
      setError("The diff did not draw a diagram.");
      return;
    }
    try {
      const exported = await exportDiagram(svg, `${fileStem(path, subject)}-diff`, format);
      setExportNote(exported.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export the diff");
    }
  };

  const exportMarkdown = () => {
    if (!diff) return;
    const blob = new Blob([diff.markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${fileStem(path, subject)}-diff.md`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="revision-diff" aria-label="Revision diff">
      <div className="diff-toolbar">
        <label>
          From
          <select value={from} onChange={(event) => setFrom(event.target.value)}>
            <option value="current">Current</option>
            {revisions.map((revision) => (
              <option key={revision.id} value={revision.id}>
                {optionLabel(revision)}
              </option>
            ))}
          </select>
        </label>
        <label>
          To
          <select value={to} onChange={(event) => setTo(event.target.value)}>
            <option value="current">Current</option>
            {revisions.map((revision) => (
              <option key={revision.id} value={revision.id}>
                {optionLabel(revision)}
              </option>
            ))}
          </select>
        </label>
        <div className="diff-views" role="group" aria-label="Diff view">
          {diff?.visualSource || cableMap ? (
            <button type="button" className={view === "merged" ? "btn btn-primary" : "btn btn-ghost"} onClick={() => setView("merged")}>
              Merged
            </button>
          ) : null}
          <button type="button" className={view === "side" ? "btn btn-primary" : "btn btn-ghost"} onClick={() => setView("side")}>
            Side by side
          </button>
          <button type="button" className={view === "text" ? "btn btn-primary" : "btn btn-ghost"} onClick={() => setView("text")}>
            Text
          </button>
        </div>
      </div>
      <p className="diff-readonly">This comparison is read-only. It does not change the {subject}.</p>
      {error && <div className="error-banner">{error}</div>}
      {exportNote && (
        <div className="editor-banner" role="status">
          {exportNote}
        </div>
      )}
      <div className="diff-scroll">
        {busy && <p>Comparing…</p>}
        {diff && (
          <>
            {diff.note && <p className="diff-note">{diff.note}</p>}
            <DiffLegend />
            <div className="diff-summary" aria-label="Change summary">
              <div className="diff-summary-head">
                <h4>Change summary</h4>
                <button
                  type="button"
                  className={`btn btn-ghost diff-copy${copied ? " is-copied" : ""}`}
                  aria-label={copied ? "Copied" : "Copy change summary"}
                  onClick={() => void copySummary()}
                >
                  <CopyMark />
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <ul>
                {diff.summary.map((line, index) => (
                  <li key={`${index}-${line}`}>{line}</li>
                ))}
              </ul>
            </div>
            {view === "merged" && diff.visualSource ? (
              <div className="diff-canvas" aria-label="Merged diagram">
                {renderError ? <div className="preview-error">{renderError}</div> : null}
                {mergedSvg ? <div dangerouslySetInnerHTML={{ __html: mergedSvg }} /> : <p>Drawing the diff…</p>}
              </div>
            ) : null}
            {view === "merged" && !diff.visualSource && cableMap ? (
              <CableMergedDiff fromSource={diff.fromSource} toSource={diff.toSource} />
            ) : null}
            {view === "side" && diff.visualSource ? (
              <div className="diff-side">
                <figure>
                  <figcaption>
                    From, older · {captionLabel(diff.from.label, diff.from.createdAt)}
                    {diff.from.createdAt ? (
                      <>
                        {" · "}
                        <time dateTime={diff.from.createdAt}>{formatStamp(diff.from.createdAt)}</time>
                      </>
                    ) : null}
                  </figcaption>
                  <div className="diff-canvas diff-fit" dangerouslySetInnerHTML={{ __html: leftSvg }} />
                </figure>
                <figure>
                  <figcaption>
                    To, newer · {captionLabel(diff.to.label, diff.to.createdAt)}
                    {diff.to.createdAt ? (
                      <>
                        {" · "}
                        <time dateTime={diff.to.createdAt}>{formatStamp(diff.to.createdAt)}</time>
                      </>
                    ) : null}
                  </figcaption>
                  <div className="diff-canvas diff-fit" dangerouslySetInnerHTML={{ __html: rightSvg }} />
                </figure>
              </div>
            ) : null}
            {view === "side" && !diff.visualSource ? (
              <JsonSides path={path} fromSource={diff.fromSource} toSource={diff.toSource} from={diff.from} to={diff.to} />
            ) : null}
            {view === "text" && (
              <div className="diff-text" aria-label="Text diff">
                <table>
                  <thead>
                    <tr>
                      <ColumnHeading role="From" age="Older" endpoint={diff.from} />
                      <ColumnHeading role="To" age="Newer" endpoint={diff.to} />
                    </tr>
                  </thead>
                  <tbody>
                    {diff.text.rows.map((row, index) => (
                      <tr key={index} className={`diff-row is-${row.kind}`}>
                        <td>{row.leftLine ?? ""}</td>
                        <td>{row.left ?? ""}</td>
                        <td>{row.rightLine ?? ""}</td>
                        <td>{row.right ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
      <div className="diff-footer">
        {diff ? (
          <div className="diff-export">
            {diff.visualSource ? (
              <>
                <button type="button" className="btn btn-ghost" onClick={() => void exportImage("svg")}>
                  Export SVG
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportImage("png")}>
                  Export PNG
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportImage("jpg")}>
                  Export JPG
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void exportImage("pdf")}>
                  Export PDF
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setPresenting(true)}>
                  Present
                </button>
              </>
            ) : null}
            <button type="button" className="btn btn-ghost" onClick={exportMarkdown}>
              Export Markdown
            </button>
          </div>
        ) : null}
        <div className="modal-actions">
          {canEscalate ? (
            <button type="button" className="btn btn-primary" onClick={escalate}>
              Escalate to change runbook
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Back to history
          </button>
          {onDismiss ? (
            <button type="button" className="btn btn-ghost" onClick={onDismiss}>
              Close
            </button>
          ) : null}
        </div>
      </div>
      {presenting && diff?.visualSource ? (
        <PresentationView
          source={diff.visualSource}
          path={path}
          diffLegend
          onExit={() => setPresenting(false)}
        />
      ) : null}
    </section>
  );
}

function JsonSides({
  path,
  fromSource,
  toSource,
  from,
  to,
}: {
  path: string;
  fromSource: string;
  toSource: string;
  from: { label: string; createdAt?: string | null };
  to: { label: string; createdAt?: string | null };
}) {
  const sides = diffPreviewLines(formatHistoryPreview(path, fromSource), formatHistoryPreview(path, toSource));
  return (
    <div className="diff-side">
      <figure>
        <figcaption>
          From, older · {captionLabel(from.label, from.createdAt)}
          {from.createdAt ? (
            <>
              {" · "}
              <time dateTime={from.createdAt}>{formatStamp(from.createdAt)}</time>
            </>
          ) : null}
        </figcaption>
        <PreviewLines lines={sides.left} />
      </figure>
      <figure>
        <figcaption>
          To, newer · {captionLabel(to.label, to.createdAt)}
          {to.createdAt ? (
            <>
              {" · "}
              <time dateTime={to.createdAt}>{formatStamp(to.createdAt)}</time>
            </>
          ) : null}
        </figcaption>
        <PreviewLines lines={sides.right} />
      </figure>
    </div>
  );
}

function PreviewLines({ lines }: { lines: PreviewLine[] }) {
  return (
    <pre className="history-preview diff-json">
      {lines.map((line, index) => (
        <span key={index} className={`diff-json-line is-${line.kind}`}>
          {line.text.length > 0 ? line.text : " "}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}

function CopyMark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4.5 10.5H3.2A1.2 1.2 0 0 1 2 9.3V3.2A1.2 1.2 0 0 1 3.2 2h6.1a1.2 1.2 0 0 1 1.2 1.2V4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function DiffLegend() {
  return (
    <ul className="diff-legend" aria-label="Diff legend">
      <li>
        <i className="diff-swatch added" /> Added
      </li>
      <li>
        <i className="diff-swatch removed" /> Removed
      </li>
      <li>
        <i className="diff-swatch changed" /> Changed
      </li>
      <li>
        <i className="diff-swatch same" /> Unchanged
      </li>
    </ul>
  );
}
