import type { LibraryMenuItem } from "./libraryMenu";

/** The actions a tool table offers for some of its rows. A missing one is left out of the menu. */
export type RowActions = {
  /** How many rows the menu acts on. */
  count: number;
  duplicate?: () => void;
  /** The column that was right-clicked, by its label, and what fills it. */
  fillDown?: { column: string | undefined; run: () => void };
  move?: (direction: "up" | "down") => void;
  bulkEdit?: () => void;
  /** Actions that change nothing, such as Impact and links to other documents. */
  open?: readonly (LibraryMenuItem | null | false | undefined)[];
  remove?: () => void;
};

/** The menu for a table row: edits, then places to go, then Delete. */
export function rowActionItems({ count, duplicate, fillDown, move, bulkEdit, open = [], remove }: RowActions): LibraryMenuItem[] {
  const many = count > 1 ? ` ${count} rows` : "";
  const edits: LibraryMenuItem[] = [];
  if (duplicate) edits.push({ label: `Duplicate${many}`, onSelect: duplicate });
  if (fillDown?.column) edits.push({ label: `Fill down ${fillDown.column}`, onSelect: fillDown.run });
  if (move) edits.push({ label: "Move up", onSelect: () => move("up") }, { label: "Move down", onSelect: () => move("down") });
  if (bulkEdit && count > 1) edits.push({ label: `Bulk edit${many}`, onSelect: bulkEdit });
  const places = open.filter((item): item is LibraryMenuItem => Boolean(item));
  const last: LibraryMenuItem[] = remove ? [{ label: `Delete${many}`, danger: true, onSelect: remove }] : [];
  return [edits, places, last]
    .filter((part) => part.length > 0)
    .flatMap((part, index) => part.map((item, at) => (index > 0 && at === 0 ? { ...item, separated: true } : item)));
}
