import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { SelectableItem } from "../lib/dashboardSelection";
import { selectionCounts } from "../lib/dashboardSelection";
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
    const first = root?.querySelector<HTMLElement>('[role="radio"]:not([aria-disabled="true"])');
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
  onClose,
  onApply,
}: {
  items: readonly SelectableItem[];
  onClose: () => void;
  onApply: (mode: "add" | "remove", tag: string) => void;
}) {
  const counts = selectionCounts(items);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [tag, setTag] = useState("");
  const [catalog, setCatalog] = useState<{ tag: string; count: number }[]>([]);
  const pickerRef = useRef<HTMLDivElement>(null);
  useCloseOnEscape(onClose);
  useEffect(() => {
    void api.tags().then(
      (result) => setCatalog(result.tags),
      () => setCatalog([]),
    );
  }, []);
  const skipped = useMemo(() => (counts.folders ? ` ${counts.folders} folder${counts.folders === 1 ? "" : "s"} will be skipped.` : ""), [counts.folders]);
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-tag-title"
        onClick={(event) => event.stopPropagation()}
        ref={pickerRef}
      >
        <h3 id="bulk-tag-title">Tag selected diagrams and cable maps</h3>
        <p>
          Folders are not tagged. Tags apply to diagrams and cable maps.{skipped}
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
          catalog={catalog}
          label={mode === "add" ? "Add a tag" : "Remove a tag"}
          placeholder={mode === "add" ? "Add a tag" : "Remove a tag"}
          onAdd={(value) => setTag(value)}
        />
        {tag ? <p>Tag: {tag}</p> : null}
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
  );
}
