import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { importIpPlanTable, ipPlanImportSummary } from "../../../server/src/ipplans/csv.ts";
import { approveOverlaps, overlapSentence } from "../../../server/src/ipplans/grid.ts";
import { DEFAULT_IPPLAN_NAME, SUBNET_COLUMNS, type IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { IPPLAN_HOME } from "../lib/ipPlanPaths";
import { uploadFileChoice } from "../lib/uploadTypes";

const PREVIEW_ROWS = 8;
const HEADER_HINT = SUBNET_COLUMNS.slice(0, 5)
  .map((column) => column.label)
  .join(", ");

/**
 * Paste or upload a CSV or TSV with a header row, review it, then name and
 * save it. Overlapping subnets need an explicit approval before Continue.
 */
export function IpPlanImport({ onDraft }: { onDraft: (doc: IpPlanDocument) => void }) {
  const [step, setStep] = useState<"input" | "review">("input");
  const [text, setText] = useState("");
  const [name, setName] = useState(DEFAULT_IPPLAN_NAME);
  const [showNotice, setShowNotice] = useState(true);
  const [allowOverlaps, setAllowOverlaps] = useState(false);
  const [overlapNote, setOverlapNote] = useState("");
  const upload = uploadFileChoice([".csv", ".tsv", ".txt"]);
  const parsed = useMemo(() => (step === "review" ? importIpPlanTable(text, name) : null), [name, step, text]);
  const nothing = parsed ? parsed.document.subnets.length === 0 && parsed.document.vlans.length === 0 && parsed.planFields === 0 : true;
  const overlaps = parsed?.overlaps ?? [];
  const blocked = nothing || (overlaps.length > 0 && !allowOverlaps);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
    const stem = file.name.replace(/\.(csv|tsv|txt)$/i, "").trim();
    if (stem) setName(stem);
  };

  const finish = () => {
    if (!parsed || blocked) return;
    let doc: IpPlanDocument = { ...parsed.document, name: name.trim() || DEFAULT_IPPLAN_NAME };
    if (overlaps.length > 0) doc = approveOverlaps(doc, overlaps, overlapNote.trim() || "Approved on import");
    onDraft(doc);
  };

  return (
    <div className="generate-wizard cable-from-data">
      {showNotice ? (
        <DashboardBanner
          tone="info"
          text="Nothing is saved until you create the IP and VLAN plan on the next screen. Cells that start with = + - or @ are kept as text."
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
            <h2>Subnet or VLAN table</h2>
            <p className="generate-hint">
              Paste a spreadsheet export with a header row, comma or tab separated. Headers such as {HEADER_HINT} are
              matched by name, and a VLAN a subnet names is added if it is not listed. A table with a VLAN ID column and
              no prefix column fills the VLANs. Other columns are listed and skipped. A CSV exported from an IP and VLAN
              plan also fills the plan fields and both tables.
            </p>
            <label className="cable-field">
              Data
              <textarea className="config-paste" value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
            </label>
            <label className="generate-file" htmlFor="ipplan-upload">
              <span id="ipplan-upload-types">{upload.label}</span>
              <input
                id="ipplan-upload"
                type="file"
                accept={upload.accept}
                aria-label="Upload data file"
                aria-describedby="ipplan-upload-types"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
            </label>
            <div className="generate-actions">
              <Link className="btn" to={IPPLAN_HOME}>Back</Link>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!text.trim()}
                onClick={() => {
                  setAllowOverlaps(false);
                  setStep("review");
                }}
              >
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
              <p className="empty-state">No subnets or VLANs were found. The first row must be a header row. Fix the paste and review again.</p>
            ) : (
              <p className="generate-hint">{ipPlanImportSummary(parsed)}</p>
            )}
            {parsed.document.subnets.length > 0 ? (
              <table className="cable-table">
                <thead>
                  <tr>
                    <th>Prefix</th>
                    <th>Name</th>
                    <th>VLAN</th>
                    <th>VRF</th>
                    <th>Gateway</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.document.subnets.slice(0, PREVIEW_ROWS).map((item) => (
                    <tr key={item.id}>
                      <td>{item.prefix}</td>
                      <td>{item.name}</td>
                      <td>{item.vlan}</td>
                      <td>{item.vrf}</td>
                      <td>{item.gateway}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {overlaps.length > 0 ? (
              <section className="ipplan-overlap-review" aria-labelledby="ipplan-import-overlaps">
                <h3 id="ipplan-import-overlaps">
                  {overlaps.length === 1 ? "1 overlap needs approval" : `${overlaps.length} overlaps need approval`}
                </h3>
                <ul className="ipplan-overlap-list">
                  {overlaps.map((item) => (
                    <li key={`${item.vrf}|${item.prefixes.join("|")}`}>{overlapSentence(item)}</li>
                  ))}
                </ul>
                <label className="cable-field">
                  Approval note
                  <input
                    value={overlapNote}
                    placeholder="Why these overlaps are allowed"
                    onChange={(event) => setOverlapNote(event.target.value)}
                  />
                </label>
                <label className="generate-check">
                  <input type="checkbox" checked={allowOverlaps} onChange={(event) => setAllowOverlaps(event.target.checked)} />
                  Allow these overlaps
                </label>
              </section>
            ) : null}
            <label className="cable-field">
              Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="generate-actions">
              <button type="button" className="btn" onClick={() => setStep("input")}>Back</button>
              <button type="button" className="btn btn-primary" disabled={blocked} onClick={finish}>
                Continue
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
