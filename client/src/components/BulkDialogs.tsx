import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { SelectableItem } from "../lib/dashboardSelection";
import { selectionCounts } from "../lib/dashboardSelection";
import type { TagCount } from "../lib/tagSuggestions";
import type { TreeNode } from "../types";
import { FolderPicker } from "./FolderPicker";
import { TagCombobox } from "./TagCombobox";
import { useCloseOnEscape } from "./useCloseOnEscape";

export function BulkMoveDialog({
  items,
  tree,
  onClose,
  onConfirm,
}: {
  items: readonly SelectableItem[];
  tree: TreeNode[];
  onClose: () => void;
  onConfirm: (folder: string) => void;
}) {
  const [folder, setFolder] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);
  useCloseOnEscape(onClose);
  useEffect(() => {
    const root = pickerRef.current;
    const first = root?.querySelector<HTMLElement>('[role="treeitem"]:not([aria-disabled="true"])');
    first?.focus();
  }, []);
  const disabledReason = (path: string) => {
    for (const item of items) {
      if (item.kind === "folder" && (path === item.path || path.startsWith(`${item.path}/`))) {
        return "A folder cannot be moved into itself or one of its subfolders.";
      }
    }
    return null;
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="bulk-move-title" onClick={(event) => event.stopPropagation()}>
        <h3 id="bulk-move-title">Move {items.length} selected</h3>
        <FolderPicker ref={pickerRef} tree={tree} value={folder} onChange={setFolder} disabledReason={disabledReason} />
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => onConfirm(folder)}>
            Move
          </button>
        </div>
      </div>
    </div>
  );
}

export function BulkTagDialog({
  items,
  selectionTags = [],
  onClose,
  onApply,
}: {
  items: readonly SelectableItem[];
  /** Tags already on the selected diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages. Remove mode suggests these. */
  selectionTags?: readonly TagCount[];
  onClose: () => void;
  onApply: (mode: "add" | "remove", tag: string) => void;
}) {
  const counts = selectionCounts(items);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [tag, setTag] = useState("");
  const [catalog, setCatalog] = useState<TagCount[]>([]);
  const pickerRef = useRef<HTMLDivElement>(null);
  useCloseOnEscape(onClose);
  useEffect(() => {
    void api.tags().then(
      (result) => setCatalog(result.tags),
      () => setCatalog([]),
    );
  }, []);
  const skipped = useMemo(() => (counts.folders ? ` ${counts.folders} folder${counts.folders === 1 ? "" : "s"} will be skipped.` : ""), [counts.folders]);
  const stage = (value: string) => {
    const text = value.trim();
    if (text) setTag(text);
  };
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal bulk-tag-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-tag-title"
        onClick={(event) => event.stopPropagation()}
        ref={pickerRef}
      >
        <h3 id="bulk-tag-title">Tag selected items</h3>
        <div className="bulk-tag-body">
          <p>
            Folders are not tagged. Tags apply to diagrams, cable maps, circuit inventories, change runbooks, rack elevations, IP and VLAN plans, and site packages.{skipped}
          </p>
          <div className="selection-tag-mode" role="group" aria-label="Tag action">
            <button type="button" className="btn btn-ghost" aria-pressed={mode === "add"} onClick={() => setMode("add")}>
              Add
            </button>
            <button type="button" className="btn btn-ghost" aria-pressed={mode === "remove"} onClick={() => setMode("remove")}>
              Remove
            </button>
          </div>
          <TagCombobox
            layout="inline"
            catalog={mode === "remove" ? selectionTags : catalog}
            allowCreate={mode === "add"}
            label={mode === "add" ? "Add a tag" : "Remove a tag"}
            placeholder={mode === "add" ? "Add a tag" : "Remove a tag"}
            onAdd={stage}
          />
          <p className="bulk-tag-stage">
            <span>{mode === "add" ? "Will add:" : "Will remove:"}</span>
            {tag ? <span className="bulk-tag-chip">{tag}</span> : <span className="bulk-tag-stage-empty">None yet</span>}
          </p>
          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" disabled={!tag.trim()} onClick={() => onApply(mode, tag.trim())}>
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
