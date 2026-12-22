import { useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { MoreButton } from "../components/MoreButton";
import { browserMenuInRow, notePress, openMenuAt } from "../lib/itemMenu";
import type { LibraryMenuItem } from "../lib/libraryMenu";

type RowMenuOptions = {
  /** Every row in the table, so a tick left on a deleted row is not counted. */
  rows: readonly { id: string }[];
  selected: readonly string[];
  /** What the rows are called, such as `cable runs`. */
  plural: string;
  /** The attribute on each cell's text box. Its value ends in `:<column id>`. */
  cell?: string;
  /**
   * The actions for these rows. `column` is the cell that was right-clicked,
   * and is blank for the ⋮ button and for a column that is not a text box.
   */
  build: (ids: string[], id: string, column: string) => LibraryMenuItem[];
};

export type RowMenu = {
  /** Handlers for the `<tr>`. */
  row: (id: string, name: string) => {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onMouseDown: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
    onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  };
  /** The row's checkbox with the ⋮ button beside it. */
  tools: (id: string, name: string, checkbox: ReactNode) => ReactNode;
};

/**
 * Right-click and ⋮ for the rows of a tool table. The cell being typed in,
 * selected text, and links keep the browser's menu. A right-click on one of
 * several ticked rows acts on all of them.
 */
export function useRowMenu(options: RowMenuOptions): RowMenu {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const itemsFrom = (from: RowMenuOptions, id: string, column: string): LibraryMenuItem[] => from.build(targets(from, id), id, column);

  /**
   * Opening the menu takes the focus, so a cell that was being typed in saves
   * its text after the menu was built. An action is looked up again when it is
   * chosen, so it runs on the document with that text in it.
   */
  const fresh = (id: string, column: string): LibraryMenuItem[] =>
    itemsFrom(latest.current, id, column).map((item) => ({
      ...item,
      onSelect: () => itemsFrom(latest.current, id, column).find((next) => next.label === item.label)?.onSelect(),
    }));

  const title = (id: string, name: string): string => {
    const count = targets(latest.current, id).length;
    return count > 1 ? `${count} ${latest.current.plural}` : name;
  };

  const columnAt = (target: EventTarget): string => {
    const attribute = latest.current.cell;
    if (!attribute || !(target instanceof Element)) return "";
    const value = target.closest("td")?.querySelector(`[${attribute}]`)?.getAttribute(attribute) ?? "";
    return value.slice(value.lastIndexOf(":") + 1);
  };

  return {
    row: (id, name) => ({
      onPointerDown: notePress,
      onKeyDown: () => notePress(null),
      onMouseDown: (event) => {
        // A right-click moves the cursor into the cell first. It should only open the menu.
        if (event.button !== 2 || event.shiftKey || browserMenuInRow(event)) return;
        if (fresh(id, "").length > 0) event.preventDefault();
      },
      onContextMenu: (event) => {
        if (event.defaultPrevented || (event.shiftKey && event.button === 2)) return;
        const keep = browserMenuInRow(event);
        notePress(null);
        if (keep) return;
        openMenuAt(event, title(id, name), fresh(id, columnAt(event.target)));
      },
    }),
    tools: (id, name, checkbox) => (
      <span className="row-tools">
        {checkbox}
        {itemsFrom(options, id, "").length > 0 ? <MoreButton label={name} title={() => title(id, name)} items={() => fresh(id, "")} /> : null}
      </span>
    ),
  };
}

/** The ticked rows when this row is one of them. Otherwise this row alone. */
function targets({ rows, selected }: RowMenuOptions, id: string): string[] {
  if (!selected.includes(id)) return [id];
  const ticked = new Set(selected);
  return rows.filter((row) => ticked.has(row.id)).map((row) => row.id);
}
