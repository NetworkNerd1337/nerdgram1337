import { useCallback, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

/**
 * Where a link opens a tool document: the tab, the row, and the field. A
 * library value match links with `?view=devices&row=<id>&field=serial`, so the
 * link still works when it is copied.
 */
export type OpenAt = {
  /** Blank for a document with one table. */
  view: string;
  /** Blank for a field of the change record, site, or plan form. */
  row: string;
  /** A column id, or a form field id. */
  field: string;
};

/** The place a link names. Null when it names no row and no field. */
export function readOpenAt(params: URLSearchParams): OpenAt | null {
  const row = params.get("row") ?? "";
  const field = params.get("field") ?? "";
  if (!row && !field) return null;
  return { view: params.get("view") ?? "", row, field };
}

/**
 * The place the current link names, once. `linkKey` changes with each link that
 * names a place, so a table keyed by it opens without an old filter. `onLink`
 * runs when such a link is followed while the document is already open.
 */
export function useOpenAt(onLink?: (place: OpenAt) => void): { openAt: OpenAt | null; linkKey: number; clearOpenAt: () => void; goTo: (place: OpenAt) => void } {
  const { key } = useLocation();
  const [params] = useSearchParams();
  const [openAt, setOpenAt] = useState(() => readOpenAt(params));
  const [seen, setSeen] = useState(key);
  const [linkKey, setLinkKey] = useState(0);
  if (seen !== key) {
    setSeen(key);
    const next = readOpenAt(params);
    if (next) {
      setOpenAt(next);
      setLinkKey(linkKey + 1);
      onLink?.(next);
    }
  }
  const clearOpenAt = useCallback(() => setOpenAt(null), []);
  /** Go to a place in the open document, as a link to it does. */
  const goTo = (place: OpenAt) => {
    setOpenAt(place);
    setLinkKey(linkKey + 1);
    onLink?.(place);
  };
  return { openAt, linkKey, clearOpenAt, goTo };
}

/**
 * The selector for a row's cell in `field`, or its first cell when that column
 * is hidden or unknown. `prefix` is the cell marker up to the column id.
 */
export function rowCellSelector(attribute: string, prefix: string, columns: readonly { id: string }[], field: string): string {
  return columns.some((column) => column.id === field) ? `[${attribute}="${prefix}${field}"]` : `[${attribute}^="${prefix}"]`;
}

/** Scroll to a form field and put the cursor in it. Fields carry `data-record-field`. */
export function focusRecordField(field: string): void {
  const input = [...document.querySelectorAll<HTMLElement>("[data-record-field]")].find((item) => item.dataset.recordField === field);
  input?.scrollIntoView?.({ block: "center" });
  input?.focus({ preventScroll: true });
}
