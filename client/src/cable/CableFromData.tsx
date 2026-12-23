import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DashboardBanner } from "../components/DashboardBanner";
import { emptyCableMap, SCHEDULE_COLUMNS, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { parseCableLabels, parseNeighborDraft, parseNetbox, parseScheduleCsv, suggestColumnMap } from "../../../server/src/cableMap/parse.ts";
import { parseCsv } from "../../../server/src/cableMap/csv.ts";
import { cableUploadExtensions, uploadFileChoice } from "../lib/uploadTypes";

const SOURCES = [
  { id: "labels", title: "Cable labels", hint: "Paste TIA-606 labels, or a house pattern such as B1-F2-IDF3-R02-PP1-14." },
  { id: "neighbors", title: "CDP or LLDP plus descriptions", hint: "Paste show cdp neighbors detail or show lldp neighbors detail, and optional interface descriptions." },
  { id: "netbox", title: "NetBox cable export", hint: "Paste a NetBox cables JSON export or CSV, including front and rear ports." },
  { id: "csv", title: "Cable schedule CSV", hint: "Paste a spreadsheet or upload a CSV, then map the columns." },
] as const;

type SourceId = (typeof SOURCES)[number]["id"];

export function CableFromData({ onDraft }: { onDraft: (doc: CableMapDocument) => void }) {
  const [step, setStep] = useState<"source" | "input" | "review">("source");
  const [source, setSource] = useState<SourceId>("labels");
  const [text, setText] = useState("");
  const [descriptions, setDescriptions] = useState("");
  const [pattern, setPattern] = useState("{building}-{floor}-{room}-{rack}-{panel}-{port}");
  const [localDevice, setLocalDevice] = useState("");
  const [map, setMap] = useState<Record<string, string>>({});
  const [name, setName] = useState("Cable map");
  const [showNotice, setShowNotice] = useState(true);
  const headers = useMemo(() => (source === "csv" ? parseCsv(text)[0] ?? [] : []), [source, text]);
  const upload = uploadFileChoice(cableUploadExtensions(source));

  const parsed = useMemo(() => {
    // Only the review shows the result. Reading a large paste on each key would hold up typing.
    if (step !== "review") return null;
    if (source === "labels") return parseCableLabels(text, pattern);
    if (source === "neighbors") return parseNeighborDraft(text, descriptions, localDevice);
    if (source === "netbox") return parseNetbox(text);
    return parseScheduleCsv(text, Object.keys(map).length > 0 ? map : undefined);
  }, [descriptions, localDevice, map, pattern, source, step, text]);

  const readFile = async (file: File | undefined) => {
    if (!file) return;
    setText(await file.text());
  };

  const review = () => {
    if (source === "csv" && Object.keys(map).length === 0) setMap(suggestColumnMap(headers));
    setStep("review");
  };

  const openGrid = () => {
    if (!parsed || parsed.runs.length === 0) return;
    const doc = emptyCableMap(name);
    onDraft({ ...doc, labelPattern: pattern, runs: parsed.runs, trunks: parsed.trunks });
  };

  return (
    <div className="generate-wizard cable-from-data">
      <p className="generate-hint">This list is only for cabling. Diagram From data is unchanged.</p>
      {showNotice ? (
        <DashboardBanner
          tone="info"
          text="This schedule reflects the data you paste. Nothing is saved until you save it in the editor."
          onDismiss={() => setShowNotice(false)}
        />
      ) : null}
      <div className="generate-steps" role="list" aria-label="Steps">
        <span className="generate-steps-mark" aria-hidden="true">[</span>
        {(["source", "input", "review"] as const).map((id, index) => (
          <span key={id} className="generate-steps-item" role="listitem">
            {index > 0 ? <span className="generate-steps-sep" aria-hidden="true">&gt;&gt;</span> : null}
            <span className={step === id ? "generate-step is-current" : "generate-step"}>{id === "source" ? "Source" : id === "input" ? "Paste" : "Review"}</span>
          </span>
        ))}
        <span className="generate-steps-mark" aria-hidden="true">]</span>
      </div>
      <div className="generate-panel">
        {step === "source" ? (
          <>
            <div className="cable-source-list" role="listbox" aria-label="Cable data source">
              {SOURCES.map((item) => (
                <button key={item.id} type="button" className={source === item.id ? "cable-source is-selected" : "cable-source"} aria-pressed={source === item.id} onClick={() => setSource(item.id)}>
                  <strong>{item.title}</strong>
                  <span>{item.hint}</span>
                </button>
              ))}
            </div>
            <div className="generate-actions">
              <Link className="btn" to="/tools/cables">Back</Link>
              <button type="button" className="btn btn-primary" onClick={() => setStep("input")}>Continue</button>
            </div>
          </>
        ) : null}
        {step === "input" ? (
          <>
            <h2>{SOURCES.find((item) => item.id === source)?.title}</h2>
            <p className="generate-hint">{SOURCES.find((item) => item.id === source)?.hint}</p>
            {source === "labels" ? (
              <label className="cable-field">Label pattern
                <input value={pattern} onChange={(event) => setPattern(event.target.value)} />
              </label>
            ) : null}
            {source === "neighbors" ? (
              <label className="cable-field">Local device, if the paste has no prompt
                <input value={localDevice} onChange={(event) => setLocalDevice(event.target.value)} placeholder="leaf-a.example.net" />
              </label>
            ) : null}
            <label className="cable-field">
              {source === "neighbors" ? "Neighbor output" : "Data"}
              <textarea className="config-paste" value={text} onChange={(event) => setText(event.target.value)} spellCheck={false} />
            </label>
            {source === "neighbors" ? (
              <label className="cable-field">Interface descriptions
                <textarea className="config-paste" value={descriptions} onChange={(event) => setDescriptions(event.target.value)} spellCheck={false} placeholder="Gi1/0/1    up    up    PP2-14 to IDF3" />
              </label>
            ) : null}
            <label className="generate-file" htmlFor="cable-upload">
              <span id="cable-upload-types">{upload.label}</span>
              <input
                id="cable-upload"
                type="file"
                accept={upload.accept}
                aria-label="Upload data file"
                aria-describedby="cable-upload-types"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
            </label>
            <div className="generate-actions">
              <button type="button" className="btn" onClick={() => setStep("source")}>Back</button>
              <button type="button" className="btn btn-primary" onClick={review}>Review</button>
            </div>
          </>
        ) : null}
        {step === "review" && parsed ? (
          <>
            <h2>Review</h2>
            {parsed.errors.length > 0 ? <div className="error-banner" role="alert">{parsed.errors.join(" ")}</div> : null}
            {parsed.warnings.length > 0 ? <div className="cable-note" role="status">{parsed.warnings.slice(0, 8).join(" ")}</div> : null}
            {parsed.runs.length === 0 ? <p className="empty-state">Nothing was added to the schedule. Fix the paste and review again.</p> : <p className="generate-hint">{parsed.runs.length} cable {parsed.runs.length === 1 ? "run" : "runs"} will open in the schedule. Nothing is saved until you save there.</p>}
            {source === "csv" && headers.length > 0 ? (
              <div className="cable-map-columns">
                {headers.map((header, index) => (
                  <label key={`${header}-${index}`}>
                    {header || `Column ${index + 1}`}
                    <select
                      value={map[String(index)] ?? ""}
                      aria-label={`Map ${header || `column ${index + 1}`}`}
                      onChange={(event) => setMap({ ...map, [String(index)]: event.target.value })}
                    >
                      <option value="">Ignore</option>
                      {SCHEDULE_COLUMNS.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            ) : null}
            {parsed.runs.length > 0 ? (
              <table className="cable-table">
                <thead><tr><th>Cable ID</th><th>Source</th><th>Destination</th></tr></thead>
                <tbody>
                  {parsed.runs.slice(0, 8).map((run) => (
                    <tr key={run.id}><td>{run.label}</td><td>{run.source.panel} {run.source.port}</td><td>{run.destination.panel} {run.destination.port} {run.destination.outlet}</td></tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <label className="cable-field">Name
              <input value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <div className="generate-actions">
              <button type="button" className="btn" onClick={() => setStep("input")}>Back</button>
              <button type="button" className="btn btn-primary" disabled={parsed.runs.length === 0} onClick={openGrid}>Open in the schedule</button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
