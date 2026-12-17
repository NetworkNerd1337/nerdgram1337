import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { circuitCsvRows, visibleCircuitRows } from "../../../server/src/circuits/csv.ts";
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

/** Every column, so a CSV round-trips through Import CSV. */
export function downloadCircuitCsv(doc: CircuitInventoryDocument, stem = doc.name): void {
  downloadText(circuitExportName(stem, "csv"), toCsv(circuitCsvRows(doc)), "text/csv");
}

export function downloadCircuitJson(doc: CircuitInventoryDocument, stem = doc.name): void {
  downloadText(circuitExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

/** The columns the schedule shows, on landscape pages. */
export async function downloadCircuitPdf(doc: CircuitInventoryDocument, stem = doc.name): Promise<void> {
  await downloadRowsPdf(visibleCircuitRows(doc), {
    title: doc.name || DEFAULT_INVENTORY_NAME,
    fileName: circuitExportName(stem, "pdf"),
    emptyText: "No circuits yet.",
  });
}
