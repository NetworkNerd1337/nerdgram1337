import { api } from "../api";
import { circuitRowsForColumns, visibleCircuitRows } from "../../../server/src/circuits/csv.ts";
import { DEFAULT_INVENTORY_NAME, type CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { buildShareHtml, shareForeground, sharePageBackground } from "../../../server/src/shareHtml.ts";
import { saveShareFile, shareDownloadName } from "./shareDiagram";

function shareColors(): { background: string; foreground: string } {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const background = sharePageBackground(dark ? "classic-dark" : undefined);
  return { background, foreground: shareForeground(background) };
}

/** Offline HTML for a circuit inventory: one table with the columns the schedule shows. */
export function circuitShareHtml(
  doc: CircuitInventoryDocument,
  options?: { description?: string; background?: string; foreground?: string; columns?: readonly string[] },
): { html: string; filename: string } {
  const title = doc.name.trim() || DEFAULT_INVENTORY_NAME;
  const colors = options?.background
    ? { background: options.background, foreground: options.foreground ?? shareForeground(options.background) }
    : shareColors();
  const html = buildShareHtml({
    title,
    description: options?.description,
    svg: "",
    background: colors.background,
    foreground: colors.foreground,
    sections: [
      { heading: "Circuits", table: options?.columns ? circuitRowsForColumns(doc, options.columns) : visibleCircuitRows(doc) },
    ],
  });
  return { html, filename: shareDownloadName(title, "circuit-inventory") };
}

/** Read a saved inventory and download one offline HTML file. */
export async function downloadCircuitShareHtml(path: string): Promise<void> {
  const file = await api.readCircuitInventory(path);
  const shared = circuitShareHtml(file.document);
  saveShareFile(shared.html, shared.filename);
}

/** Download the open inventory. The editor already has the document. Columns default to the visible ones. */
export function downloadCircuitShareDocument(doc: CircuitInventoryDocument, columns?: readonly string[]): void {
  const shared = circuitShareHtml(doc, columns ? { columns } : undefined);
  saveShareFile(shared.html, shared.filename);
}
