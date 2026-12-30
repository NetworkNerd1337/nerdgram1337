import type { FindDocument, FindKind, FindMatch, FindResult, FindTarget } from "../../../server/src/valueFind.ts";
import { toolKindOfPath, type ToolKind } from "../../../server/src/toolKinds.ts";
import { libraryEditHref } from "./circuitPaths";
import { editorHref } from "./diagramSearch";
import { displayName } from "./paths";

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

/** The link search for one match's target. Blank when the match has none. */
export function targetSearch(target: FindTarget | undefined): string {
  if (!target) return "";
  const params = new URLSearchParams();
  if (target.line) params.set("line", String(target.line));
  if (target.cable) params.set("cable", target.cable);
  if (target.fiberCable) params.set("fiber", target.fiberCable);
  if (target.splicePoint) params.set("splice", target.splicePoint);
  if (target.view) params.set("view", target.view);
  if (target.row) params.set("row", target.row);
  if (target.field) params.set("field", target.field);
  const search = params.toString();
  return search ? `?${search}` : "";
}

/** The link search that opens a document on its first match with a target. */
export function valueSearch(doc: FindDocument | undefined): string {
  return targetSearch(doc?.matches.find((match) => match.target)?.target);
}

/** A card's link search: the match when the card shows a value match, or blank when it shows a name, path, or tag match. */
export function cardValueSearch(local: { field: string } | null, doc: FindDocument | undefined, query: string): string {
  if (!query.trim()) return "";
  return pickMatchReason(local, valueMatchReason(doc, query))?.field === "value" ? valueSearch(doc) : "";
}

/** Document kinds as the UI names them. */
export const KIND_LABELS: Record<FindKind, string> = {
  diagram: "Diagram",
  cablemap: "Cable map",
  circuits: "Circuit inventory",
  runbook: "Change runbook",
  racks: "Rack elevation",
  ipplan: "IP and VLAN plan",
  site: "Site package",
};

const KIND_OF_TOOL: Record<ToolKind, FindKind> = {
  cablemaps: "cablemap",
  circuits: "circuits",
  runbooks: "runbook",
  racks: "racks",
  ipplans: "ipplan",
  sites: "site",
};

/** The document kind a library path names. Anything that is not a tool document is a diagram. */
export function fileKind(path: string): FindKind {
  const tool = toolKindOfPath(path);
  return tool ? KIND_OF_TOOL[tool] : "diagram";
}

/** Most value rows the command palette lists. */
export const PALETTE_VALUE_ROWS = 12;
/** Most value rows it lists for one document. */
export const PALETTE_VALUE_ROWS_PER_DOCUMENT = 3;

/** One command palette row: a row or part of a document that holds the value. */
export type PaletteValueHit = {
  id: string;
  path: string;
  /** The link that opens the match. */
  href: string;
  title: string;
  /** The document kind, then where the value is, such as `Rack elevation · Device core-sw1 · Serial`. */
  section: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
  /** Lower is better, on the same scale as diagram search. */
  rank: number;
};

const RELATION_RANK = { equal: 0, contains: 2, inside: 3, text: 4 } as const;

/**
 * Value matches as command palette rows, best first. A row that matches in
 * several fields is listed once, on its best field. Diagrams are listed only
 * for an address, a prefix, or a VLAN: other text is what diagram search
 * already finds, without matching Mermaid keywords.
 */
export function paletteValueHits(result: FindResult | null): PaletteValueHit[] {
  if (!result) return [];
  const query = result.query;
  const needle = query.trim().toLowerCase();
  const hits: PaletteValueHit[] = [];
  for (const doc of result.documents) {
    if (doc.kind === "diagram" && result.as === "text") continue;
    const places = new Map<string, FindMatch>();
    for (const match of doc.matches) {
      const best = places.get(match.where);
      if (!best || RELATION_RANK[match.relation] < RELATION_RANK[best.relation]) places.set(match.where, match);
    }
    const best = [...places.values()].toSorted((a, b) => RELATION_RANK[a.relation] - RELATION_RANK[b.relation]);
    for (const match of best.slice(0, PALETTE_VALUE_ROWS_PER_DOCUMENT)) {
      const start = match.value.toLowerCase().indexOf(needle);
      const href =
        doc.kind === "diagram" ? editorHref(doc.path, match.target?.line, start >= 0 ? query : "") : libraryEditHref(doc.path) + targetSearch(match.target);
      hits.push({
        id: `value:${doc.path}:${match.where}`,
        path: doc.path,
        href,
        title: doc.name.trim() || displayName(doc.path),
        section: [KIND_LABELS[doc.kind], match.where, match.field].filter(Boolean).join(" · "),
        snippet: match.value,
        matchStart: Math.max(0, start),
        matchLength: start >= 0 ? needle.length : 0,
        rank: RELATION_RANK[match.relation],
      });
    }
  }
  return hits.toSorted((a, b) => a.rank - b.rank).slice(0, PALETTE_VALUE_ROWS);
}
