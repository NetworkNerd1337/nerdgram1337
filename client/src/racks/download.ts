import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { rackElevationCsvRows, visibleTableRows } from "../../../server/src/racks/csv.ts";
import { elevationRows, rackElevationSvg, type ElevationFace, type ElevationOptions } from "../../../server/src/racks/elevation.ts";
import {
  DEFAULT_RACKS_NAME,
  exportTables,
  RACK_TABLE_SPECS,
  filledSiteGroups,
  sitePlace,
  type RackElevationDocument,
  type RackTable,
} from "../../../server/src/racks/model.ts";
import {
  downloadBlob,
  downloadText,
  inlineExportColors,
  omitPageBackground,
  paintRowsPdf,
  rasterFileName,
  svgToPngPages,
  type PdfRecordSection,
} from "../cable/download";
import { sanitizeSvg } from "../cable/sanitizeSvg";
import { svgWithPixelSize } from "../cable/svgSize";
import { plainFontWeights } from "../lib/pdfFontWeight";
import type { jsPDF as JsPdf } from "jspdf";
import type { PrintSheetSection } from "../components/PrintSheet";

/** What the Elevation tab shows: the face, and an optional row or rack. Exports draw the same picture. */
export type ElevationView = { face: ElevationFace; row: string; rackId: string };

export const DEFAULT_ELEVATION_VIEW: ElevationView = { face: "front", row: "", rackId: "" };

function safeName(stem: string): string {
  return stem.trim().replace(/[<>:"/\\|?*]+/g, "-").replace(/\s+/g, " ") || "rack-elevation";
}

export function racksExportName(stem: string, kind: "csv" | "json" | "pdf" | "svg"): string {
  const base = safeName(stem);
  if (kind === "csv") return `${base}-racks.csv`;
  if (kind === "json") return `${base}.racks.json`;
  if (kind === "svg") return `${base}-elevation.svg`;
  return `${base}-elevation.pdf`;
}

/** The stem raster files use, so PNG and JPG pages sit next to the SVG. */
export function racksRasterStem(stem: string): string {
  return `${safeName(stem)}-elevation`;
}

/** The title on the PDF, Print, and Share: the document name. */
export function racksTitle(doc: RackElevationDocument): string {
  return doc.name.trim() || DEFAULT_RACKS_NAME;
}

/** The site, room, and tenant line under the title. */
export function racksSubtitle(doc: RackElevationDocument): string {
  return sitePlace(doc);
}

function viewOptions(view: ElevationView): ElevationOptions {
  return { face: view.face, row: view.row || undefined, rackId: view.rackId || undefined };
}

/**
 * The elevation as a saved picture, in the colours of the open theme. A
 * transparent picture leaves the page fill off and keeps the racks.
 */
export function elevationExportSvg(doc: RackElevationDocument, view: ElevationView, transparent = false): string {
  const svg = rackElevationSvg(doc, {
    ...viewOptions(view),
    background: transparent ? null : "var(--bg)",
    ink: "var(--ink)",
    inkSoft: "var(--ink-soft)",
  });
  const sized = svgWithPixelSize(inlineExportColors(sanitizeSvg(svg))).svg;
  return transparent ? omitPageBackground(sized) : sized;
}

/** The elevation on paper: white page, dark text, whatever theme is open. */
export function elevationPaperSvg(doc: RackElevationDocument, options: ElevationOptions): string {
  return rackElevationSvg(doc, { ...options, background: "#ffffff", ink: "#1c2420", inkSoft: "#4a5650" });
}

export function downloadElevationSvg(doc: RackElevationDocument, view: ElevationView, stem = doc.name): void {
  downloadText(racksExportName(stem, "svg"), elevationExportSvg(doc, view), "image/svg+xml");
}

/** PNG, transparent PNG, or JPG. A very tall picture is saved as pages so it stays readable. Returns the page count. */
export async function downloadElevationRaster(
  doc: RackElevationDocument,
  view: ElevationView,
  kind: "png" | "png-transparent" | "jpg",
  stem = doc.name,
): Promise<number> {
  const pages = await svgToPngPages(elevationExportSvg(doc, view, kind === "png-transparent"), {
    mime: kind === "jpg" ? "image/jpeg" : "image/png",
    transparent: kind === "png-transparent",
  });
  pages.forEach((blob, index) => {
    downloadBlob(blob, rasterFileName(racksRasterStem(stem), kind, index, pages.length));
  });
  return pages.length;
}

/** The site, then each table, so a CSV round-trips through Import CSV. */
export function downloadRacksCsv(doc: RackElevationDocument, stem = doc.name): void {
  downloadText(racksExportName(stem, "csv"), toCsv(rackElevationCsvRows(doc)), "text/csv");
}

/** The whole document, site fields included. */
export function downloadRacksJson(doc: RackElevationDocument, stem = doc.name): void {
  downloadText(racksExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

/** The site groups that have text, as PDF Field and Value sections. */
export function racksPdfRecord(doc: RackElevationDocument): PdfRecordSection[] {
  return filledSiteGroups(doc).map((group) => ({ heading: group.label, rows: group.rows }));
}

/**
 * The pictures the PDF and Print use: one per row, front and or rear as the
 * Elevation tab shows, so a long hall prints one row per page.
 */
export function elevationPages(doc: RackElevationDocument, view: ElevationView): { heading: string; svg: string }[] {
  const rows = view.row ? [view.row] : elevationRows(doc);
  const pages: { heading: string; svg: string }[] = [];
  for (const row of rows) {
    const options = { ...viewOptions(view), row };
    const svg = elevationPaperSvg(doc, options);
    // A row filtered to one rack in another row draws nothing.
    if (!/data-rack-id=/.test(svg)) continue;
    pages.push({ heading: row, svg });
  }
  return pages;
}

const TABLE_EMPTY: Record<RackTable, string> = {
  racks: "No racks yet.",
  devices: "No devices yet.",
  ports: "No ports yet.",
  pdus: "No PDUs yet.",
};

/** Where the column that names a row sits among the visible ones, for pages that continue a wide table. */
function nameColumnAt(doc: RackElevationDocument, table: RackTable): number {
  const { columns, nameColumn } = RACK_TABLE_SPECS[table];
  return columns.filter((column) => !doc.hiddenColumns[table].includes(column.id)).findIndex((column) => column.id === nameColumn);
}

/** The PDF: an elevation page per row, the site record, then the Racks, Devices, Ports, and Power tables. */
export async function downloadRacksPdf(doc: RackElevationDocument, view: ElevationView, stem = doc.name): Promise<void> {
  (await racksPdf(doc, view)).save(racksExportName(stem, "pdf"));
}

export async function racksPdf(doc: RackElevationDocument, view: ElevationView): Promise<JsPdf> {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import("jspdf"), import("svg2pdf.js")]);
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape", compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const pages = elevationPages(doc, view);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden;";
  document.body.appendChild(host);
  try {
    if (pages.length === 0) {
      pdf.setFontSize(14);
      pdf.text(racksTitle(doc), margin, margin + 10);
      pdf.setFontSize(9);
      pdf.text("No racks to draw yet.", margin, margin + 30);
    }
    for (const [index, page] of pages.entries()) {
      if (index > 0) pdf.addPage();
      const parsed = new DOMParser().parseFromString(page.svg, "image/svg+xml").documentElement;
      if (!(parsed instanceof SVGSVGElement)) continue;
      const element = document.importNode(parsed, true);
      host.replaceChildren(element);
      const width = Number(element.getAttribute("width")) || 800;
      const height = Number(element.getAttribute("height")) || 600;
      // Fit the row on the page and keep its shape.
      const scale = Math.min((pageWidth - margin * 2) / width, (pageHeight - margin * 2) / height, 1.2);
      plainFontWeights(element);
      await svg2pdf(element, pdf, { x: margin, y: margin, width: width * scale, height: height * scale });
    }
  } finally {
    host.remove();
  }
  const title = racksTitle(doc);
  const record = racksPdfRecord(doc);
  exportTables(doc).forEach((table, index) => {
    paintRowsPdf(pdf, visibleTableRows(doc, table), {
      title,
      emptyText: TABLE_EMPTY[table],
      tableHeading: RACK_TABLE_SPECS[table].label,
      continued: true,
      repeatColumn: nameColumnAt(doc, table),
      ...(index === 0 ? { record, recordEmptyText: "No site fields are filled in." } : {}),
    });
  });
  return pdf;
}

/**
 * What Print sends to the printer, whichever tab is open: each row's
 * elevation, then the site record, then the tables, each on a new page.
 */
export function racksPrintSections(doc: RackElevationDocument, view: ElevationView): PrintSheetSection[] {
  const pictures: PrintSheetSection[] = elevationPages(doc, view).map((page, index) => ({
    heading: page.heading,
    table: [],
    svg: page.svg,
    pageStart: index > 0,
  }));
  const groups = filledSiteGroups(doc);
  const record: PrintSheetSection[] =
    groups.length > 0
      ? groups.map((group, index) => ({
          heading: group.label,
          layout: "fields",
          table: [["Field", "Value"], ...group.rows],
          pageStart: index === 0 && pictures.length > 0,
        }))
      : [{ heading: "Site", layout: "fields", table: [["Field", "Value"]], emptyText: "No site fields are filled in.", pageStart: pictures.length > 0 }];
  const tables: PrintSheetSection[] = exportTables(doc).map((table) => ({
    heading: RACK_TABLE_SPECS[table].label,
    table: visibleTableRows(doc, table),
    pageStart: true,
    emptyText: TABLE_EMPTY[table],
  }));
  return [...pictures, ...record, ...tables];
}
