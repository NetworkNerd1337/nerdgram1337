import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { displayName } from "../lib/paths";

type LinkNodeDialogProps = {
  nodeId: string;
  paths: readonly string[];
  currentPath: string;
  /** Folder this NerdGram is using. Shown so the list is clearly one library. */
  libraryPath?: string | null;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (nodeId: string, diagramPath: string) => void;
};

/** Inserts a Mermaid `click` line that points at another diagram. */
export function LinkNodeDialog({
  nodeId: initialNodeId,
  paths,
  currentPath,
  libraryPath = null,
  busy = false,
  onClose,
  onConfirm,
}: LinkNodeDialogProps) {
  const [nodeId, setNodeId] = useState(initialNodeId);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [library, setLibrary] = useState<string | null>(libraryPath);
  useEffect(() => {
    if (libraryPath) {
      setLibrary(libraryPath);
      return;
    }
    let cancelled = false;
    void api
      .dataDir()
      .then((status) => {
        if (!cancelled) setLibrary(status.running || status.saved || null);
      })
      .catch(() => {
        if (!cancelled) setLibrary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryPath]);
  const choices = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return paths
      .filter((path) => path !== currentPath)
      .filter((path) => !needle || path.toLowerCase().includes(needle) || displayName(path).toLowerCase().includes(needle))
      .slice(0, 80);
  }, [paths, currentPath, query]);
  const nodeOk = /^[A-Za-z_][\w-]*$/.test(nodeId.trim());

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-node-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && nodeOk && chosen) onConfirm(nodeId.trim(), chosen);
        }}
      >
        <h3 id="link-node-title">Link to diagram…</h3>
        <div className="modal-scroll">
        <p className="dialog-note" data-testid="link-library">
          Diagrams in this library{library ? <> · <code>{library}</code></> : null}
        </p>
        <p className="dialog-note">Links work between diagrams in the same library.</p>
        <label>
          Node id
          <input
            value={nodeId}
            aria-label="Node id"
            autoFocus
            onChange={(event) => setNodeId(event.target.value)}
          />
        </label>
        {!nodeOk ? <p className="dialog-note">Use the id from the diagram, such as Atlanta.</p> : null}
        <label>
          Find a diagram
          <input
            value={query}
            aria-label="Find a diagram"
            placeholder="Name or path"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <ul className="link-node-list" aria-label="Diagrams">
          {choices.length === 0 ? <li className="dialog-note">No other diagrams match.</li> : null}
          {choices.map((path) => (
            <li key={path}>
              <label>
                <input
                  type="radio"
                  name="link-target"
                  value={path}
                  checked={chosen === path}
                  onChange={() => setChosen(path)}
                />
                <span>
                  {displayName(path)} <code>{path}</code>
                </span>
              </label>
            </li>
          ))}
        </ul>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !nodeOk || !chosen}>
            Insert link
          </button>
        </div>
      </form>
    </div>
  );
}
