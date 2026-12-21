import type { FindDocument, FindKind, FindResult } from "../../../server/src/valueFind.ts";

/** The tool document kinds the dashboard search adds value matches to. Diagrams keep their own text search. */
export const DASHBOARD_FIND_KINDS: readonly FindKind[] = ["cablemap", "circuits", "runbook", "racks", "ipplan"];

/** The fewest characters before the dashboard asks for value matches, the same floor the server keeps. */
export const MIN_VALUE_FIND_LENGTH = 2;

/** Value matches by document path, one map per tool kind. */
export type ValueFindIndex = Map<FindKind, Map<string, FindDocument>>;

export function indexValueFind(result: FindResult | null): ValueFindIndex {
  const index: ValueFindIndex = new Map();
  for (const doc of result?.documents ?? []) {
    let byPath = index.get(doc.kind);
    if (!byPath) {
      byPath = new Map();
      index.set(doc.kind, byPath);
    }
    byPath.set(doc.path, doc);
  }
  return index;
}

/** True when the dashboard should ask the server for value matches. */
export function wantsValueFind(query: string, namesOnly: boolean): boolean {
  return !namesOnly && query.trim().length >= MIN_VALUE_FIND_LENGTH;
}

/** The local hits, plus any document of the same list that only a value match found. Order follows `all`. */
export function withValueHits<T extends { path: string }>(
  local: readonly T[],
  all: readonly T[],
  found: ReadonlyMap<string, FindDocument> | undefined,
): T[] {
  if (!found || found.size === 0) return [...local];
  const keep = new Set(local.map((item) => item.path));
  return all.filter((item) => keep.has(item.path) || found.has(item.path));
}

export type ValueMatchReason = {
  field: "value";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** The card's match line for a value match: where it is and which field, then the value with the query marked when it shows. */
export function valueMatchReason(doc: FindDocument | undefined, query: string): ValueMatchReason | null {
  const first = doc?.matches[0];
  if (!doc || !first) return null;
  const extra = doc.matches.length - 1 + doc.more;
  const place = first.field ? `${first.where} · ${first.field}` : first.where;
  const label = extra > 0 ? `${place} (+${extra} more)` : place;
  const needle = query.trim().toLowerCase();
  const start = needle ? first.value.toLowerCase().indexOf(needle) : -1;
  return {
    field: "value",
    label,
    snippet: first.value,
    matchStart: start >= 0 ? start : 0,
    matchLength: start >= 0 ? needle.length : 0,
  };
}

const NAME_FIELDS = new Set(["filename", "path", "name", "tag"]);

/**
 * The match line a card shows. A file name, path, name, or tag match keeps its own line. Otherwise the value
 * match wins when there is one, because it says which row and field hold the value.
 */
export function pickMatchReason<T extends { field: string }>(local: T | null, value: ValueMatchReason | null): T | ValueMatchReason | null {
  if (local && (NAME_FIELDS.has(local.field) || !value)) return local;
  return value ?? local;
}

/** A cable map link that opens on the first matched run or fiber cable. */
export function cableValueSearch(doc: FindDocument | undefined): string {
  const target = doc?.matches.find((match) => match.target?.cable || match.target?.fiberCable)?.target;
  if (target?.cable) return `?cable=${encodeURIComponent(target.cable)}`;
  if (target?.fiberCable) return `?fiber=${encodeURIComponent(target.fiberCable)}`;
  return "";
}
