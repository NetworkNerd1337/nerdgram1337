import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { circuitCsvRows, circuitRowsForColumns, visibleCircuitRows } from "../../../server/src/circuits/csv.ts";
import { DEFAULT_INVENTORY_NAME, type CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { downloadRowsPdf, downloadText } from "../cable/download";

function safeName(stem: string): string {
  return stem.trim().replace(/[<>:"/\\|?*]+/g, "-").replace(/\s+/g, " ") || "circuit-inventory";
}

export function circuitExportName(stem: string, kind: "csv" | "json" | "pdf"): string {
  const base = safeName(stem);
  if (kind === "csv") return `${base}.csv`;
  if (kind === "json") return `${base}.circuits.json`;
  return `${base}-circuits.pdf`;
}

/**
 * The chosen columns in the chosen order, or every column when none are given.
 * Headers are column names, so any subset imports back with Import CSV.
 */
export function downloadCircuitCsv(doc: CircuitInventoryDocument, stem = doc.name, columns?: readonly string[]): void {
  const rows = columns ? circuitRowsForColumns(doc, columns) : circuitCsvRows(doc);
  downloadText(circuitExportName(stem, "csv"), toCsv(rows), "text/csv");
}

export function downloadCircuitJson(doc: CircuitInventoryDocument, stem = doc.name): void {
  downloadText(circuitExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

/**
 * The chosen columns on landscape pages, or the columns the schedule shows when
 * none are given. The first chosen column repeats when columns continue on another page.
 */
export async function downloadCircuitPdf(
  doc: CircuitInventoryDocument,
  stem = doc.name,
  columns?: readonly string[],
): Promise<void> {
  await downloadRowsPdf(columns ? circuitRowsForColumns(doc, columns) : visibleCircuitRows(doc), {
    title: doc.name || DEFAULT_INVENTORY_NAME,
    fileName: circuitExportName(stem, "pdf"),
    emptyText: "No circuits yet.",
    ...(columns ? { repeatColumn: 0 } : {}),
  });
}
