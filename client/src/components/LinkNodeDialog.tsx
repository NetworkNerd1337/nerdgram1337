import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../api";
import { searchDiagrams } from "../lib/diagramSearch";
import {
  filterLibraryTree,
  moveLinkTree,
  treeFromPaths,
  visibleLinkRows,
  type LinkTreeRow,
} from "../lib/linkLibraryTree";
import { displayName } from "../lib/paths";
import type { TreeNode } from "../types";

type LinkNodeDialogProps = {
  nodeId: string;
  paths: readonly string[];
  currentPath: string;
  /** Folder this NerdGram is using. Shown so the list is clearly one library. */
  libraryPath?: string | null;
  /** Library tree. When omitted, the dialog loads it. */
  tree?: TreeNode[];
  busy?: boolean;
  onClose: () => void;
  onConfirm: (nodeId: string, diagramPath: string) => void;
};

/** Inserts a Mermaid `click` line that points at another diagram in this library. */
export function LinkNodeDialog({
  nodeId: initialNodeId,
  paths,
  currentPath,
  libraryPath = null,
  tree,
  busy = false,
  onClose,
  onConfirm,
}: LinkNodeDialogProps) {
  const [nodeId, setNodeId] = useState(initialNodeId);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [library, setLibrary] = useState<string | null>(libraryPath);
  const [loadedTree, setLoadedTree] = useState<TreeNode[] | null>(tree ?? null);
  const nodeOk = /^[A-Za-z_][\w-]*$/.test(nodeId.trim());
  const source = loadedTree ?? treeFromPaths(paths);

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

  useEffect(() => {
    if (tree) {
      setLoadedTree(tree);
      return;
    }
    let cancelled = false;
    void api
      .tree()
      .then((result) => {
        if (!cancelled) setLoadedTree(result.tree);
      })
      .catch(() => {
        if (!cancelled) setLoadedTree(null);
      });
    return () => {
      cancelled = true;
    };
  }, [tree]);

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
          <LinkLibraryTree
            nodes={source}
            currentPath={currentPath}
            query={query}
            onQuery={setQuery}
            chosen={chosen}
            onChoose={setChosen}
          />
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

function LinkLibraryTree({
  nodes,
  currentPath,
  query,
  onQuery,
  chosen,
  onChoose,
}: {
  nodes: TreeNode[];
  currentPath: string;
  query: string;
  onQuery: (value: string) => void;
  chosen: string | null;
  onChoose: (path: string) => void;
}) {
  const treeId = useId();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [matches, setMatches] = useState<Set<string> | null>(null);
  const [active, setActive] = useState(0);
  const saved = useRef<Set<string> | null>(null);
  const searching = useRef(false);

  useEffect(() => {
    const needle = query.trim();
    if (!needle) {
      if (searching.current && saved.current) setCollapsed(saved.current);
      searching.current = false;
      setMatches(null);
      return;
    }
    if (!searching.current) {
      saved.current = new Set(collapsed);
      searching.current = true;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void searchDiagrams(needle, { signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted) return;
          setMatches(new Set(result.hits.map((hit) => hit.path)));
          setCollapsed(new Set());
          setActive(0);
        })
        .catch(() => {
          if (!controller.signal.aborted) setMatches(new Set());
        });
    }, 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const shown = useMemo(() => filterLibraryTree(nodes, matches), [nodes, matches]);
  const rows = useMemo(() => visibleLinkRows(shown, collapsed, currentPath), [shown, collapsed, currentPath]);
  const safeActive = rows.length === 0 ? 0 : Math.min(active, rows.length - 1);

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"].includes(event.key)) return;
    event.preventDefault();
    const moved = moveLinkTree(rows, safeActive, event.key, collapsed);
    setCollapsed(moved.collapsed);
    setActive(moved.index);
    if (moved.pick) onChoose(moved.pick);
  };

  return (
    <div className="link-library">
      <label>
        Find a diagram
        <input
          value={query}
          aria-label="Find a diagram"
          aria-controls={treeId}
          placeholder="Name, path, title, or text"
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <div
        id={treeId}
        className="link-library-tree"
        role="tree"
        aria-label="Diagrams in this library"
        onKeyDown={onKey}
      >
        {rows.length === 0 ? <p className="dialog-note">No diagrams in this library match.</p> : null}
        {rows.map((row, index) => (
          <TreeItem
            key={`${row.kind}:${row.path}`}
            row={row}
            active={index === safeActive}
            chosen={row.kind === "file" && chosen === row.path}
            onFocus={() => setActive(index)}
            onToggle={() => {
              setCollapsed((current) => {
                const next = new Set(current);
                if (next.has(row.path)) next.delete(row.path);
                else next.add(row.path);
                return next;
              });
            }}
            onChoose={() => {
              if (!row.current) onChoose(row.path);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function TreeItem({
  row,
  active,
  chosen,
  onFocus,
  onToggle,
  onChoose,
}: {
  row: LinkTreeRow;
  active: boolean;
  chosen: boolean;
  onFocus: () => void;
  onToggle: () => void;
  onChoose: () => void;
}) {
  return (
    <div role="presentation" style={{ paddingLeft: `${row.depth * 0.9}rem` }}>
      <button
        type="button"
        role="treeitem"
        aria-expanded={row.kind === "folder" ? row.expanded : undefined}
        aria-current={row.current ? "true" : undefined}
        aria-selected={chosen}
        aria-disabled={row.current || undefined}
        tabIndex={active ? 0 : -1}
        className={`link-tree-item${chosen ? " is-chosen" : ""}${row.current ? " is-current" : ""}`}
        onFocus={onFocus}
        onClick={() => {
          onFocus();
          if (row.kind === "folder") onToggle();
          else onChoose();
        }}
      >
        <span aria-hidden="true">{row.kind === "folder" ? (row.expanded ? "▾" : "▸") : " "}</span>
        <span>{row.kind === "file" ? displayName(row.path) : row.name}</span>
        {row.current ? <span className="dialog-note">This diagram</span> : null}
      </button>
    </div>
  );
}
