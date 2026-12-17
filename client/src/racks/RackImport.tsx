import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { importRackTable, rackImportSummary } from "../../../server/src/racks/csv.ts";
import { DEVICE_COLUMNS, DEFAULT_RACKS_NAME, type RackElevationDocument } from "../../../server/src/racks/model.ts";
import { deviceUnits } from "../../../server/src/racks/grid.ts";
import { RACKS_HOME } from "../lib/rackPaths";
import { uploadFileChoice } from "../lib/uploadTypes";

const PREVIEW_ROWS = 8;
const HEADER_HINT = DEVICE_COLUMNS.slice(0, 6)
  .map((column) => column.label)
  .join(", ");

/** Paste or upload a CSV or TSV with a header row, review it, then name and save it. */
export function RackImport({ onDraft }: { onDraft: (doc: RackElevationDocument) => void }) {
  const [step, setStep] = useState<"input" | "review">("input");
  const [text, setText] = useState("");
  const [name, setName] = useState(DEFAULT_RACKS_NAME);
  const [showNotice, setShowNotice] = useState(true);
  const upload = uploadFileChoice([".csv", ".tsv", ".txt"]);
  const parsed = useMemo(() => (step === "review" ? importRackTable(text, name) : null), [name, step, text]);
  const nothing = parsed ? parsed.document.racks.length === 0 && parsed.document.devices.length === 0 && parsed.siteFields === 0 : true;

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
          text="Nothing is saved until you create the rack elevation on the next screen. Cells that start with = + - or @ are kept as text."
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
            <h2>Device table</h2>
            <p className="generate-hint">
              Paste a spreadsheet export with a header row, comma or tab separated. Headers such as {HEADER_HINT} are
              matched by name, and a rack a device names is added if it is not listed. Other columns are listed and
              skipped. A CSV exported from a rack elevation also fills the site, racks, and PDUs.
            </p>
            <label className="cable-field">
              Data
              <textarea className="config-paste" value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
            </label>
            <label className="generate-file" htmlFor="racks-upload">
              <span id="racks-upload-types">{upload.label}</span>
              <input
                id="racks-upload"
                type="file"
                accept={upload.accept}
                aria-label="Upload data file"
                aria-describedby="racks-upload-types"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
            </label>
            <div className="generate-actions">
              <Link className="btn" to={RACKS_HOME}>Back</Link>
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
            {nothing ? (
              <p className="empty-state">No racks or devices were found. The first row must be a header row. Fix the paste and review again.</p>
            ) : (
              <p className="generate-hint">{rackImportSummary(parsed)}</p>
            )}
            {parsed.document.devices.length > 0 ? (
              <table className="cable-table">
                <thead>
                  <tr>
                    <th>Rack</th>
                    <th>Units</th>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Model</th>
                    <th>Face</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.document.devices.slice(0, PREVIEW_ROWS).map((item) => (
                    <tr key={item.id}>
                      <td>{item.rack}</td>
                      <td>{deviceUnits(parsed.document, item.id)}</td>
                      <td>{item.name}</td>
                      <td>{item.role}</td>
                      <td>{[item.manufacturer, item.model].filter((part) => part.trim()).join(" ")}</td>
                      <td>{item.face}</td>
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
                disabled={nothing}
                onClick={() => onDraft({ ...parsed.document, name: name.trim() || DEFAULT_RACKS_NAME })}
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

