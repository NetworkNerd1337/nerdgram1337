import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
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
import { DialogHeader } from "./DialogHeader";
import { DocsLink } from "./DocsLink";
import { useCloseOnEscape } from "./useCloseOnEscape";

const LINK_DOCS = "/docs/docs/features.md#linked-diagrams";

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
  const nodeIdRef = useRef<HTMLInputElement>(null);
  useCloseOnEscape(onClose);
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
        className="modal wide link-node-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-node-title"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && nodeOk && chosen) onConfirm(nodeId.trim(), chosen);
        }}
      >
        <DialogHeader title="Link to diagram" titleId="link-node-title" onClose={onClose} />
        <div className="modal-scroll">
          <p className="dialog-note" data-testid="link-library">
            Diagrams in this library{library ? <> · <code>{library}</code></> : null}
          </p>
          <p className="dialog-note">
            Links work between diagrams in the same library.{" "}
            <DocsLink href={LINK_DOCS}>Learn about linked diagrams</DocsLink>
          </p>
          <label>
            Node id
            <input
              ref={nodeIdRef}
              value={nodeId}
              aria-label="Node id"
              autoFocus
              onChange={(event) => setNodeId(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !chosen || !nodeOk) return;
                event.preventDefault();
                onConfirm(nodeId.trim(), chosen);
              }}
            />
          </label>
          {!nodeOk ? <p className="dialog-note">Use the id from the diagram, such as Atlanta.</p> : null}
          <LinkLibraryTree
            nodes={source}
            currentPath={currentPath}
            query={query}
            onQuery={setQuery}
            chosen={chosen}
            nodeReady={nodeOk}
            onChoose={setChosen}
            onInsert={() => {
              if (!busy && nodeOk && chosen) onConfirm(nodeId.trim(), chosen);
            }}
            onNeedNodeId={() => nodeIdRef.current?.focus()}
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
  nodeReady,
  onChoose,
  onInsert,
  onNeedNodeId,
}: {
  nodes: TreeNode[];
  currentPath: string;
  query: string;
  onQuery: (value: string) => void;
  chosen: string | null;
  nodeReady: boolean;
  onChoose: (path: string) => void;
  onInsert: () => void;
  onNeedNodeId: () => void;
}) {
  const treeId = useId();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [matches, setMatches] = useState<Set<string> | null>(null);
  const [active, setActive] = useState(0);
  const saved = useRef<Set<string> | null>(null);
  const searching = useRef(false);
  const collapsedRef = useRef(collapsed);
  useEffect(() => {
    collapsedRef.current = collapsed;
  }, [collapsed]);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | null>(null);

  useEffect(() => {
    const needle = query.trim();
    if (!needle) {
      if (searching.current && saved.current) setCollapsed(saved.current);
      searching.current = false;
      setMatches(null);
      return;
    }
    if (!searching.current) {
      saved.current = new Set(collapsedRef.current);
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

  useLayoutEffect(() => {
    const key = pendingFocus.current;
    if (!key) return;
    pendingFocus.current = null;
    buttons.current.get(key)?.focus();
  });

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Enter") {
      const row = rows[safeActive];
      if (!row || row.kind !== "file" || row.current) return;
      if (chosen !== row.path) {
        onChoose(row.path);
        return;
      }
      if (nodeReady) onInsert();
      else onNeedNodeId();
      return;
    }
    const moved = moveLinkTree(rows, safeActive, event.key, collapsed);
    setCollapsed(moved.collapsed);
    setActive(moved.index);
    const row = rows[moved.index];
    if (row) pendingFocus.current = `${row.kind}:${row.path}`;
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
        className="folder-picker link-library-tree"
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
            buttonRef={(element) => {
              const key = `${row.kind}:${row.path}`;
              if (element) buttons.current.set(key, element);
              else buttons.current.delete(key);
            }}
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
  buttonRef,
  onFocus,
  onToggle,
  onChoose,
}: {
  row: LinkTreeRow;
  active: boolean;
  chosen: boolean;
  buttonRef: (element: HTMLButtonElement | null) => void;
  onFocus: () => void;
  onToggle: () => void;
  onChoose: () => void;
}) {
  const folder = row.kind === "folder";
  return (
    <div role="presentation">
      <button
        ref={buttonRef}
        type="button"
        role="treeitem"
        aria-expanded={folder ? row.expanded : undefined}
        aria-current={row.current ? "true" : undefined}
        aria-selected={chosen}
        aria-disabled={row.current || undefined}
        tabIndex={active ? 0 : -1}
        className={`picker-item link-tree-item${chosen ? " selected" : ""}${row.current ? " is-disabled" : ""}`}
        style={{ paddingLeft: `${0.55 + row.depth * 0.85}rem` }}
        title={row.current ? "A diagram cannot link to itself" : undefined}
        onFocus={onFocus}
        onClick={() => {
          onFocus();
          if (folder) onToggle();
          else onChoose();
        }}
      >
        <span
          className={folder ? "link-tree-chevron" : "link-tree-chevron-spacer"}
          data-open={folder ? String(row.expanded) : undefined}
          aria-hidden="true"
        />
        {folder ? <span className="folder-glyph" aria-hidden="true" /> : null}
        <span className="link-tree-label">{row.kind === "file" ? displayName(row.path) : row.name}</span>
        {row.current ? <span className="picker-reason">This diagram</span> : null}
      </button>
    </div>
  );
}
