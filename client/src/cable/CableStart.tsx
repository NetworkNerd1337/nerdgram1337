import { useState } from "react";
import { Link } from "react-router-dom";
import { emptyCableMap, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { CableMapCards } from "../pages/DashboardPage";
import { useCableMapActions } from "./CableMapActions";
import { cableMapsMatching, sortCableMaps } from "../lib/cableLibrary";
import type { CableMapIndex } from "../hooks/useWorkspace";
import { cableTemplatesHref } from "../lib/templateGallery";
import type { TreeNode } from "../types";

export function CableStart({
  maps,
  query,
  onQuery,
  onDraft,
  tree,
  favorites = [],
  onChanged,
}: {
  maps: CableMapIndex[];
  query: string;
  onQuery: (value: string) => void;
  onDraft: (doc: CableMapDocument) => void;
  tree: TreeNode[];
  favorites?: readonly string[];
  onChanged: () => void;
}) {
  const [view, setView] = useState<"grid" | "list">("grid");
  const actions = useCableMapActions(tree, favorites, onChanged);
  const shown = sortCableMaps(cableMapsMatching(maps, query));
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
        <Link className="btn" to={cableTemplatesHref()}>Browse cable map templates</Link>
      </div>
      <h2>Open a cable map</h2>
      <label className="cable-field">
        Search cable maps
        <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Name, path, cable ID, or tag" />
      </label>
      <div className="view-toggle" role="group" aria-label="View mode">
        <button type="button" className={view === "grid" ? "active" : ""} onClick={() => setView("grid")}>Grid</button>
        <button type="button" className={view === "list" ? "active" : ""} onClick={() => setView("list")}>List</button>
      </div>
      {maps.length > 0 && shown.length === 0 ? <p className="empty-state">No cable maps match that search.</p> : (
        <CableMapCards
          maps={shown}
          view={view}
          favorited={actions.favorited}
          dragPath={actions.dragPath}
          onDragStart={actions.onDragStart}
          onDragEnd={actions.onDragEnd}
          onDragOver={actions.onDragOver}
          onDrop={actions.onDrop}
          onFavorite={actions.onFavorite}
          onPresent={actions.onPresent}
          onRename={actions.onRename}
          onMove={actions.onMove}
          onDuplicate={actions.onDuplicate}
          onDelete={actions.onDelete}
          onTag={() => undefined}
        />
      )}
      {actions.dialogs}
    </div>
  );
}
