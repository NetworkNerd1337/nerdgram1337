import { createContext } from "react";
import type { api } from "../api";

export type FileHealth = { errors: number; warnings: number; parse: boolean; muted: boolean };

type LintSummary = Awaited<ReturnType<typeof api.diagramLintSummary>>;

/** Check counts by library path, for diagrams and tool documents. */
export function healthByPath(summary: LintSummary | null): Map<string, FileHealth> {
  const map = new Map<string, FileHealth>();
  for (const row of summary?.diagrams ?? []) {
    map.set(row.path, { errors: row.errors, warnings: row.warnings, parse: row.parse === true, muted: row.muted === true });
  }
  for (const row of summary?.documents?.items ?? []) {
    map.set(row.path, { errors: row.errors, warnings: row.warnings, parse: false, muted: row.muted });
  }
  return map;
}

/** The same counts for tool document cards, which are drawn a few components below the page that reads them. */
export const LibraryHealthContext = createContext<ReadonlyMap<string, FileHealth> | null>(null);
