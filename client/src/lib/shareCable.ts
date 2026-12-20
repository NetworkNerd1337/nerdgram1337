import { api } from "../api";
import { documentCsvRows } from "../../../server/src/cableMap/parse.ts";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { rackLayout } from "../../../server/src/cableMap/views.ts";
import { spliceDiagramSvg, spliceReportRows, splicesInClosure, strandReportRows, strandsSvg } from "../../../server/src/cableMap/fiber.ts";
import { gridSvg, inlineExportColors, rackSvg } from "../cable/download";
import { buildShareHtml, shareForeground, sharePageBackground, type ShareSection } from "../../../server/src/shareHtml.ts";
import { saveShareFile, shareDownloadName } from "./shareDiagram";

function shareColors(): { background: string; foreground: string } {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const background = sharePageBackground(dark ? "classic-dark" : undefined);
  return { background, foreground: shareForeground(background) };
}

/** Offline HTML for a cable map: grid and rack pictures, then the schedule table. */
export function cableShareHtml(
  doc: CableMapDocument,
  options?: { description?: string; background?: string; foreground?: string },
): { html: string; filename: string } {
  const title = doc.name.trim() || "Cable map";
  const colors = options?.background
    ? { background: options.background, foreground: options.foreground ?? shareForeground(options.background) }
    : shareColors();
  const panels = rackLayout(doc).map((panel) => ({
    room: [panel.building, panel.room].filter(Boolean).join(" "),
    rack: panel.rack,
    panel: panel.panel,
    ports: panel.ports.map((port) => ({ port: port.port, status: port.status, label: port.label })),
  }));
  const sections: ShareSection[] = [
    { heading: "Grid", svg: inlineExportColors(gridSvg(doc)) },
    { heading: "Rack", svg: inlineExportColors(rackSvg(doc, panels)) },
    { heading: "Schedule", table: documentCsvRows(doc) },
    ...fiberSections(doc, colors.foreground),
  ];
  const html = buildShareHtml({
    title,
    description: options?.description,
    svg: "",
    background: colors.background,
    foreground: colors.foreground,
    sections,
  });
  return { html, filename: shareDownloadName(title, "cable-map") };
}

/**
 * Fiber strands and splices, when the map has them: a picture per fiber cable
 * and per splice point with splices, then the strand and splice reports.
 */
function fiberSections(doc: CableMapDocument, foreground: string): ShareSection[] {
  // Draw in the share page's own text color, so the lines read on its background.
  const ink = { background: null, ink: foreground, inkSoft: foreground };
  const sections: ShareSection[] = [];
  for (const trunk of doc.trunks) {
    sections.push({ heading: `Fiber cable ${trunk.label || trunk.id}`, svg: inlineExportColors(strandsSvg(doc, trunk.id, ink)) });
  }
  if (doc.trunks.length > 0) sections.push({ heading: "Strand report", table: strandReportRows(doc) });
  const closures = (doc.closures ?? []).filter((closure) => splicesInClosure(doc, closure.id).length > 0);
  for (const closure of closures) {
    sections.push({ heading: `Splices in ${closure.label || closure.id}`, svg: inlineExportColors(spliceDiagramSvg(doc, closure.id, ink)) });
  }
  if ((doc.splices ?? []).length > 0) sections.push({ heading: "Splice report", table: spliceReportRows(doc) });
  return sections;
}

/** Read a saved cable map and download one offline HTML file. */
export async function downloadCableShareHtml(path: string): Promise<void> {
  const file = await api.readCableMap(path);
  const shared = cableShareHtml(file.document);
  saveShareFile(shared.html, shared.filename);
}

/** Download the open cable map. The editor already has the document. */
export function downloadCableShareDocument(doc: CableMapDocument): void {
  const shared = cableShareHtml(doc);
  saveShareFile(shared.html, shared.filename);
}
