import { forwardRef, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { folderAncestors, moveFolderTree, visibleFolderRows, type FolderRow } from "../lib/folderPickerTree";
import type { TreeNode } from "../types";

type FolderPickerProps = {
  tree: TreeNode[];
  value: string;
  onChange: (path: string) => void;
  disabledReason?: (path: string) => string | null;
};

const TREE_KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"]);

/**
 * The destination folder chooser: a collapsible tree like Link to diagram.
 * Workspace root is first. Top-level folders show, plus the path down to the chosen folder.
 */
export const FolderPicker = forwardRef<HTMLDivElement, FolderPickerProps>(function FolderPicker(
  { tree, value, onChange, disabledReason },
  ref,
) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(folderAncestors(value)));
  const [revealed, setRevealed] = useState(value);
  // A new choice from outside, such as a folder picked on the page, opens the path down to it.
  if (revealed !== value) {
    setRevealed(value);
    const missing = folderAncestors(value).filter((path) => !expanded.has(path));
    if (missing.length > 0) setExpanded(new Set([...expanded, ...missing]));
  }
  const rows = useMemo(() => visibleFolderRows(tree, expanded), [tree, expanded]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const activeIndex = (() => {
    const focused = activePath === null ? -1 : rows.findIndex((row) => row.path === activePath);
    if (focused >= 0) return focused;
    const chosen = rows.findIndex((row) => row.path === value);
    return chosen >= 0 ? chosen : 0;
  })();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | null>(null);

  useLayoutEffect(() => {
    const path = pendingFocus.current;
    if (path === null) return;
    pendingFocus.current = null;
    buttons.current.get(path)?.focus();
  });

  const toggle = (path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!TREE_KEYS.has(event.key)) return;
    event.preventDefault();
    const moved = moveFolderTree(rows, activeIndex, event.key, expanded);
    setExpanded(moved.expanded);
    const target = rows[moved.index];
    if (!target) return;
    setActivePath(target.path);
    pendingFocus.current = target.path;
    // Moving to another folder chooses it, as the radio list did. A refused folder takes focus only.
    if (moved.index !== activeIndex && !disabledReason?.(target.path)) onChange(target.path);
  };

  return (
    <div ref={ref} className="folder-picker folder-tree" role="tree" aria-label="Destination folder" onKeyDown={onKeyDown}>
      {rows.map((row, index) => (
        <FolderTreeItem
          key={row.path || "/"}
          row={row}
          active={index === activeIndex}
          selected={row.path === value}
          reason={disabledReason?.(row.path) ?? null}
          buttonRef={(element) => {
            if (element) buttons.current.set(row.path, element);
            else buttons.current.delete(row.path);
          }}
          onFocus={() => setActivePath(row.path)}
          onToggle={() => toggle(row.path)}
          onChoose={() => onChange(row.path)}
        />
      ))}
    </div>
  );
});

function FolderTreeItem({
  row,
  active,
  selected,
  reason,
  buttonRef,
  onFocus,
  onToggle,
  onChoose,
}: {
  row: FolderRow;
  active: boolean;
  selected: boolean;
  reason: string | null;
  buttonRef: (element: HTMLButtonElement | null) => void;
  onFocus: () => void;
  onToggle: () => void;
  onChoose: () => void;
}) {
  const onClick = (event: MouseEvent<HTMLButtonElement>) => {
    onFocus();
    // The chevron opens and closes. The rest of the row chooses the folder.
    if (row.hasChildren && (event.target as HTMLElement).closest(".link-tree-chevron")) {
      onToggle();
      return;
    }
    if (!reason) onChoose();
  };
  return (
    <div role="presentation">
      <button
        ref={buttonRef}
        type="button"
        role="treeitem"
        aria-level={row.depth + 1}
        aria-expanded={row.hasChildren ? row.expanded : undefined}
        aria-selected={selected}
        aria-disabled={reason ? true : undefined}
        tabIndex={active ? 0 : -1}
        data-path={row.path}
        className={`picker-item link-tree-item${selected ? " selected" : ""}${reason ? " is-disabled" : ""}`}
        style={{ paddingLeft: `${0.55 + row.depth * 0.85}rem` }}
        title={reason ?? undefined}
        onFocus={onFocus}
        onClick={onClick}
      >
        <span
          className={row.hasChildren ? "link-tree-chevron" : "link-tree-chevron-spacer"}
          data-open={row.hasChildren ? String(row.expanded) : undefined}
          aria-hidden="true"
          title={row.hasChildren ? (row.expanded ? "Close folder" : "Open folder") : undefined}
        />
        <span className="folder-glyph" aria-hidden="true" />
        <span className="link-tree-label">{row.name}</span>
        {reason ? <span className="picker-reason">{reason}</span> : null}
      </button>
    </div>
  );
}
