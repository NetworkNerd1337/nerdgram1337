import type { LibraryMenuItem } from "../lib/libraryMenu";
import { MoreButton } from "./MoreButton";

type ItemActionsProps = {
  label: string;
  /** Everything the item can do, also shown by right-click. */
  items: () => readonly LibraryMenuItem[];
  favorited?: boolean;
  onFavorite?: () => void;
  onPresent?: () => void;
};

/** The buttons on a card or row: Bookmark and Present, then ⋮ for the rest. */
export function ItemActions({ label, items, favorited = false, onFavorite, onPresent }: ItemActionsProps) {
  return (
    <div className="card-actions">
      {onFavorite ? (
        <button type="button" className="btn btn-ghost" onClick={onFavorite}>
          {favorited ? "Remove bookmark" : "Bookmark"}
        </button>
      ) : null}
      {onPresent ? (
        <button type="button" className="btn btn-ghost" onClick={onPresent} aria-label={`Present ${label}`}>
          Present
        </button>
      ) : null}
      <MoreButton label={label} items={items} />
    </div>
  );
}
