import { httpFail } from "./storage.js";

/** Optional list page. Absent means the caller wants the full list. */
export type ListPage = {
  limit: number;
  /** Decoded item key. Null starts at the first item. */
  cursor: string | null;
};

const LIMIT_MAX = 500;

export function readListPage(query: Record<string, unknown>): ListPage | null {
  return readListPageValues(query.limit, query.cursor);
}

export function readListPageValues(limitValue: unknown, cursorValue: unknown): ListPage | null {
  const limitRaw = singleValue(limitValue, "limit");
  const cursorRaw = singleValue(cursorValue, "cursor");
  if (limitRaw == null && cursorRaw == null) return null;
  if (limitRaw == null) throw httpFail(400, "limit is required when cursor is set", "invalid");
  if (!/^[1-9]\d*$/.test(limitRaw)) throw httpFail(400, "limit must be a whole number from 1 to 500", "invalid");
  const limit = Number(limitRaw);
  if (limit > LIMIT_MAX) throw httpFail(400, "limit must be a whole number from 1 to 500", "invalid");
  if (cursorRaw == null) return { limit, cursor: null };
  return { limit, cursor: decodeCursor(cursorRaw) };
}

export function slicePage<T>(
  items: readonly T[],
  page: ListPage,
  keyOf: (item: T) => string,
): { items: T[]; nextCursor: string | null; total: number } {
  const total = items.length;
  let start = 0;
  if (page.cursor != null) {
    const index = items.findIndex((item) => keyOf(item) === page.cursor);
    if (index < 0) throw httpFail(400, "cursor is not valid", "invalid");
    start = index + 1;
  }
  const slice = items.slice(start, start + page.limit);
  const last = slice.at(-1);
  const nextCursor = start + page.limit < total && last ? encodeCursor(keyOf(last)) : null;
  return { items: slice, nextCursor, total };
}

export function encodeCursor(key: string): string {
  return Buffer.from(key, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw httpFail(400, "cursor is not valid", "invalid");
  const key = Buffer.from(cursor, "base64url").toString("utf8");
  if (!key || encodeCursor(key) !== cursor) throw httpFail(400, "cursor is not valid", "invalid");
  return key;
}

function singleValue(value: unknown, name: string): string | null {
  if (value == null || value === "") return null;
  if (Array.isArray(value)) throw httpFail(400, `${name} must be a single value`, "invalid");
  if (typeof value !== "string" && typeof value !== "number") {
    throw httpFail(400, `${name} must be a single value`, "invalid");
  }
  return String(value);
}
