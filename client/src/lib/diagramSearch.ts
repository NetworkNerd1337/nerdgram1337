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
  options: { namesOnly?: boolean; signal?: AbortSignal; limit?: number; cursor?: string | null } = {},
): Promise<DiagramSearchResponse> {
  return api.search(query, options);
}

export type SearchPage = {
  hits: DiagramSearchResponse["hits"];
  nextCursor: string | null;
  total: number;
};

/** One page of every match. `total` is the full count, not the page length. */
export async function fetchSearchPage(
  query: string,
  options: { namesOnly?: boolean; signal?: AbortSignal; limit: number; cursor?: string | null },
): Promise<SearchPage> {
  const result = await searchDiagrams(query, options);
  return {
    hits: result.hits,
    nextCursor: result.nextCursor ?? null,
    total: result.total ?? result.hits.length,
  };
}

/** Follow cursors until every match is loaded. Used for All and for client-side filters. */
export async function fetchAllSearchHits(
  query: string,
  options: { namesOnly?: boolean; signal?: AbortSignal; limit?: number } = {},
): Promise<SearchPage> {
  const limit = options.limit ?? 100;
  const hits: SearchPage["hits"] = [];
  let cursor: string | null = null;
  let total = 0;
  do {
    const page = await fetchSearchPage(query, { ...options, limit, cursor });
    hits.push(...page.hits);
    total = page.total;
    cursor = page.nextCursor;
  } while (cursor);
  return { hits, nextCursor: null, total: total || hits.length };
}

/**
 * Load page `page` (0-based), walking cursors from the start and reusing `cache`.
 * A request past the last page returns the last page that exists.
 */
export async function fetchSearchPageIndex(
  query: string,
  options: {
    namesOnly?: boolean;
    signal?: AbortSignal;
    limit: number;
    page: number;
    cache: Map<number, SearchPage>;
  },
): Promise<SearchPage> {
  let cursor: string | null = null;
  for (let index = 0; index <= options.page; index += 1) {
    const existing = options.cache.get(index);
    if (existing) {
      cursor = existing.nextCursor;
      if (index === options.page || !cursor) return existing;
      continue;
    }
    const page = await fetchSearchPage(query, {
      namesOnly: options.namesOnly,
      signal: options.signal,
      limit: options.limit,
      cursor,
    });
    options.cache.set(index, page);
    cursor = page.nextCursor;
    if (index === options.page || !cursor) return page;
  }
  const last = options.cache.get(options.page);
  if (!last) return { hits: [], nextCursor: null, total: 0 };
  return last;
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
