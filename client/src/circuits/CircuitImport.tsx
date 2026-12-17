import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { importCircuitTable } from "../../../server/src/circuits/csv.ts";
import { CIRCUIT_COLUMNS, DEFAULT_INVENTORY_NAME, type CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { CIRCUITS_HOME } from "../lib/circuitPaths";
import { uploadFileChoice } from "../lib/uploadTypes";

const PREVIEW_ROWS = 8;
const HEADER_HINT = CIRCUIT_COLUMNS.slice(0, 6)
  .map((column) => column.label)
  .join(", ");

/** Paste or upload a CSV or TSV with a header row, review it, then name and save it. */
export function CircuitImport({ onDraft }: { onDraft: (doc: CircuitInventoryDocument) => void }) {
  const [step, setStep] = useState<"input" | "review">("input");
  const [text, setText] = useState("");
  const [name, setName] = useState(DEFAULT_INVENTORY_NAME);
  const [showNotice, setShowNotice] = useState(true);
  const upload = uploadFileChoice([".csv", ".tsv", ".txt"]);
  const parsed = useMemo(() => (step === "review" ? importCircuitTable(text, name) : null), [name, step, text]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
    const stem = file.name.replace(/\.(csv|tsv|txt)$/i, "").trim();
    if (stem) setName(stem);
  };

  return (
    <div className="generate-wizard cable-from-data">
      {showNotice ? (
        <DashboardBanner
          tone="info"
          text="Nothing is saved until you create the inventory on the next screen. Cells that start with = + - or @ are kept as text."
          onDismiss={() => setShowNotice(false)}
        />
      ) : null}
      <div className="generate-steps" role="list" aria-label="Steps">
        <span className="generate-steps-mark" aria-hidden="true">[</span>
        {(["input", "review"] as const).map((id, index) => (
          <span key={id} className="generate-steps-item" role="listitem">
            {index > 0 ? <span className="generate-steps-sep" aria-hidden="true">&gt;&gt;</span> : null}
            <span className={step === id ? "generate-step is-current" : "generate-step"}>{id === "input" ? "Paste" : "Review"}</span>
          </span>
        ))}
        <span className="generate-steps-mark" aria-hidden="true">]</span>
      </div>
      <div className="generate-panel">
        {step === "input" ? (
          <>
            <h2>Circuit table</h2>
            <p className="generate-hint">
              Paste a spreadsheet export with a header row, comma or tab separated. Headers such as {HEADER_HINT} are
              matched by name. Other columns are listed and skipped.
            </p>
            <label className="cable-field">
              Data
              <textarea className="config-paste" value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
            </label>
            <label className="generate-file" htmlFor="circuit-upload">
              <span id="circuit-upload-types">{upload.label}</span>
              <input
                id="circuit-upload"
                type="file"
                accept={upload.accept}
                aria-label="Upload data file"
                aria-describedby="circuit-upload-types"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
            </label>
            <div className="generate-actions">
              <Link className="btn" to={CIRCUITS_HOME}>Back</Link>
              <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => setStep("review")}>
                Review
              </button>
            </div>
          </>
        ) : null}
        {step === "review" && parsed ? (
          <>
            <h2>Review</h2>
            {parsed.unterminated ? (
              <div className="error-banner" role="alert">A quoted cell is not closed. Check the last rows of the paste.</div>
            ) : null}
            {parsed.ignored.length > 0 ? (
              <div className="cable-note" role="status">Skipped columns: {parsed.ignored.join(", ")}.</div>
            ) : null}
            {parsed.document.circuits.length === 0 ? (
              <p className="empty-state">No circuits were found. The first row must be a header row. Fix the paste and review again.</p>
            ) : (
              <p className="generate-hint">
                {parsed.document.circuits.length} {parsed.document.circuits.length === 1 ? "circuit" : "circuits"} will be in the
                new inventory.
              </p>
            )}
            {parsed.document.circuits.length > 0 ? (
              <table className="cable-table">
                <thead>
                  <tr>
                    <th>Circuit ID</th>
                    <th>Carrier</th>
                    <th>Service type</th>
                    <th>Bandwidth</th>
                    <th>A site</th>
                    <th>Z site</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.document.circuits.slice(0, PREVIEW_ROWS).map((circuit) => (
                    <tr key={circuit.id}>
                      <td>{circuit.circuitId}</td>
                      <td>{circuit.carrier}</td>
                      <td>{circuit.serviceType}</td>
                      <td>{circuit.bandwidth}</td>
                      <td>{circuit.aSite}</td>
                      <td>{circuit.zSite}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <label className="cable-field">
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="generate-actions">
              <button type="button" className="btn" onClick={() => setStep("input")}>Back</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={parsed.document.circuits.length === 0}
                onClick={() => onDraft({ ...parsed.document, name: name.trim() || DEFAULT_INVENTORY_NAME })}
              >
                Continue
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
