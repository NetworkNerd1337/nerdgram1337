import { api } from "../api";
import type { DiagramSearchResponse } from "../types";

/**
 * Shared diagram search. The dashboard field, the command palette, and
 * Link to diagram all call this. Full scope is the default: file name, path,
 * title, tags, description, notes, and text in the diagram. `namesOnly`
 * is only the dashboard's Names only switch. The link picker never sets it.
 */
export function searchDiagrams(
  query: string,
  options: { namesOnly?: boolean; signal?: AbortSignal } = {},
): Promise<DiagramSearchResponse> {
  return api.search(query, options);
}

/** Editor URL for a hit. `line` scrolls to the match; `find` opens the find panel. */
export function editorHref(path: string, line: number | null | undefined, find: string): string {
  const params = new URLSearchParams();
  if (line != null && line > 0) params.set("line", String(line));
  const needle = find.trim();
  if (needle) params.set("find", needle);
  const qs = params.toString();
  return qs ? `/edit/${path}?${qs}` : `/edit/${path}`;
}
