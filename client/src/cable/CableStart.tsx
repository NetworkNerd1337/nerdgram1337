import { Link } from "react-router-dom";
import { templateMdfTwoIdfs, templateSingleIdf } from "../../../server/src/cableMap/grid.ts";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import type { CableMapIndex } from "../hooks/useWorkspace";

export function CableStart({
  maps,
  query,
  onQuery,
  onDraft,
}: {
  maps: CableMapIndex[];
  query: string;
  onQuery: (value: string) => void;
  onDraft: (doc: CableMapDocument) => void;
}) {
  const needle = query.trim().toLowerCase();
  const shown = maps.filter((map) => {
    if (!needle) return true;
    return [map.name, map.path, ...map.labels].join(" ").toLowerCase().includes(needle);
  });
  return (
    <div className="cable-start">
      <h1>Cable map</h1>
      <p className="reference-meta">A cable map is its own file. It is not a Mermaid diagram, and it does not change your .mmd files.</p>
      <div className="cable-choices">
        <Link className="btn btn-primary" to="/tools/cables/from-data">Generate from data</Link>
        <button type="button" className="btn" onClick={() => onDraft(emptyCableMap("Cable map"))}>Start a cable schedule</button>
      </div>
      <h2>Starter templates</h2>
      <div className="cable-choices">
        <button type="button" className="btn" onClick={() => onDraft(templateSingleIdf())}>Single IDF</button>
        <button type="button" className="btn" onClick={() => onDraft(templateMdfTwoIdfs())}>MDF with two IDFs</button>
      </div>
      <h2>Open a cable map</h2>
      <label className="cable-field">
        Search cable maps
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Name, path, or cable ID" />
      </label>
      {maps.length === 0 ? <p className="empty-state">No cable maps in this library yet.</p> : null}
      {maps.length > 0 && shown.length === 0 ? <p className="empty-state">No cable maps match that search.</p> : null}
      <ul className="cable-library">
        {shown.map((map) => (
          <li key={map.path}>
            <Link to={`/tools/cables/edit/${map.path}`}>{map.name}</Link>
            <span>{map.runs} {map.runs === 1 ? "run" : "runs"}</span>
            <span className="cable-path">{map.path}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
