import type { BulkItemOutcome } from "../lib/dashboardSelection";
import { selectionBreakdown, selectionCounts, type SelectableItem } from "../lib/dashboardSelection";

export function SelectionBar({
  selected,
  onMove,
  onTag,
  onAddToSite,
  onTrash,
  onClear,
}: {
  selected: readonly SelectableItem[];
  onMove: () => void;
  onTag: () => void;
  /** Left out when nothing selected can go in a site package. */
  onAddToSite?: () => void;
  onTrash: () => void;
  onClear: () => void;
}) {
  if (selected.length === 0) return null;
  const counts = selectionCounts(selected);
  const breakdown = selectionBreakdown(counts);
  const announced = `${counts.total} selected. ${breakdown}`;
  return (
    <div className="selection-bar" role="region" aria-label="Selection">
      <p className="selection-count">
        <span>{counts.total} selected</span>
        {breakdown ? <span className="selection-breakdown">{breakdown}</span> : null}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {announced}
      </p>
      <div className="selection-actions">
        <button type="button" className="btn btn-ghost" onClick={onMove}>
          Move to folder
        </button>
        <button type="button" className="btn btn-ghost" onClick={onTag}>
          Tag
        </button>
        {onAddToSite ? (
          <button type="button" className="btn btn-ghost" onClick={onAddToSite}>
            Add to site package
          </button>
        ) : null}
        <button type="button" className="btn btn-danger" onClick={onTrash}>
          Move to trash
        </button>
        <button type="button" className="btn btn-ghost" onClick={onClear}>
          Clear
        </button>
        <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={onClear}>
          ×
        </button>
      </div>
    </div>
  );
}

export function SelectAllButton({
  count,
  checked,
  onClick,
}: {
  count: number;
  checked: boolean;
  onClick: () => void;
}) {
  if (count === 0) return null;
  return (
    <button type="button" className="btn btn-ghost section-select-all" aria-pressed={checked} onClick={onClick}>
      {checked ? `Clear ${count}` : `Select all ${count}`}
    </button>
  );
}

export function ItemCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label className="card-select" onClick={(event) => event.stopPropagation()}>
      <input
        type="checkbox"
        checked={checked}
        aria-label={label}
        onChange={onChange}
        onClick={(event) => event.stopPropagation()}
      />
    </label>
  );
}

export type { BulkItemOutcome };
