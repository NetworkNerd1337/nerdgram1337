import { toCsv } from "../../../server/src/cableMap/csv.ts";
import {
  spliceDiagramSvg,
  spliceReportRows,
  splicesInClosure,
  strandReportRows,
  strandsSvg,
  type FiberSvgOptions,
} from "../../../server/src/cableMap/fiber.ts";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { plainFontWeights } from "../lib/pdfFontWeight";
import type { jsPDF as JsPdf } from "jspdf";
import type { PrintSheetSection } from "../components/PrintSheet";
import {
  cableExportName,
  downloadBlob,
  downloadText,
  inlineExportColors,
  omitPageBackground,
  paintRowsPdf,
  rasterFileName,
  svgToPngPages,
} from "./download";
import { sanitizeSvg } from "./sanitizeSvg";
import { svgWithPixelSize } from "./svgSize";

/** Which fiber tab is exporting. */
export type FiberKind = "strands" | "splices";

/** A file name from the map stem, such as "Campus-splices.csv". */
export function fiberExportName(stem: string, kind: FiberKind, ext: "csv" | "pdf" | "svg"): string {
  const base = cableExportName(stem, "csv").replace(/\.csv$/, "");
  return `${base}-${kind}.${ext}`;
}

/** Every strand of every fiber cable, or every splice in every splice point. */
export function fiberReportRows(doc: CableMapDocument, kind: FiberKind): string[][] {
  return kind === "strands" ? strandReportRows(doc) : spliceReportRows(doc);
}

export function downloadFiberCsv(doc: CableMapDocument, kind: FiberKind, stem = doc.name): void {
  downloadText(fiberExportName(stem, kind, "csv"), toCsv(fiberReportRows(doc, kind)), "text/csv");
}

function draw(doc: CableMapDocument, kind: FiberKind, id: string, options: FiberSvgOptions): string {
  return kind === "strands" ? strandsSvg(doc, id, options) : spliceDiagramSvg(doc, id, options);
}

/**
 * The open tab's picture, in the open theme's colors: the chosen cable's tubes
 * and strands, or the chosen splice point's splice diagram. A transparent
 * picture leaves the page fill off.
 */
export function fiberExportSvg(doc: CableMapDocument, kind: FiberKind, id: string, transparent = false): string {
  const svg = draw(doc, kind, id, { background: transparent ? null : "var(--bg)", ink: "var(--ink)", inkSoft: "var(--ink-soft)" });
  const sized = svgWithPixelSize(inlineExportColors(sanitizeSvg(svg))).svg;
  return transparent ? omitPageBackground(sized) : sized;
}

/** On paper: white page and dark text whatever theme is open. Fiber colors stay TIA-598. */
export function fiberPaperSvg(doc: CableMapDocument, kind: FiberKind, id: string): string {
  return draw(doc, kind, id, { background: "#ffffff", ink: "#1c2420", inkSoft: "#4a5650" });
}

export function downloadFiberSvg(doc: CableMapDocument, kind: FiberKind, id: string, stem = doc.name): void {
  downloadText(fiberExportName(stem, kind, "svg"), fiberExportSvg(doc, kind, id), "image/svg+xml");
}

/** PNG, transparent PNG, or JPG of the open tab's picture. Returns the page count. */
export async function downloadFiberRaster(
  doc: CableMapDocument,
  kind: FiberKind,
  id: string,
  raster: "png" | "png-transparent" | "jpg",
  stem = doc.name,
): Promise<number> {
  const pages = await svgToPngPages(fiberExportSvg(doc, kind, id, raster === "png-transparent"), {
    mime: raster === "jpg" ? "image/jpeg" : "image/png",
    transparent: raster === "png-transparent",
  });
  pages.forEach((blob, index) => downloadBlob(blob, rasterFileName(`${stem}-${kind}`, raster, index, pages.length)));
  return pages.length;
}

/** One picture per fiber cable, or one splice diagram per splice point that has splices. */
export function fiberPages(doc: CableMapDocument, kind: FiberKind): { heading: string; svg: string }[] {
  if (kind === "strands") {
    return doc.trunks.map((trunk) => ({ heading: trunk.label || trunk.id, svg: fiberPaperSvg(doc, kind, trunk.id) }));
  }
  return (doc.closures ?? [])
    .filter((closure) => splicesInClosure(doc, closure.id).length > 0)
    .map((closure) => ({ heading: closure.label || closure.id, svg: fiberPaperSvg(doc, kind, closure.id) }));
}

const REPORT: Record<FiberKind, { heading: string; empty: string; pictureEmpty: string }> = {
  strands: { heading: "Strand report", empty: "No fiber cables yet.", pictureEmpty: "No fiber cables to draw yet." },
  splices: { heading: "Splice report", empty: "No splices yet.", pictureEmpty: "No splices to draw yet." },
};

/** The PDF: a page per fiber cable or splice point, then the report table. */
export async function downloadFiberPdf(doc: CableMapDocument, kind: FiberKind, stem = doc.name): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape", compress: true });
  await paintFiberPdf(pdf, doc, kind);
  pdf.save(fiberExportName(stem, kind, "pdf"));
}

/** Paint the pictures and the report into an open landscape letter PDF. With `continued`, start on a new page. */
export async function paintFiberPdf(pdf: JsPdf, doc: CableMapDocument, kind: FiberKind, continued = false): Promise<void> {
  const { svg2pdf } = await import("svg2pdf.js");
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const title = doc.name.trim() || "Cable map";
  const pages = fiberPages(doc, kind);
  if (continued) pdf.addPage();
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:0;height:0;overflow:hidden;";
  document.body.appendChild(host);
  try {
    if (pages.length === 0) {
      pdf.setFontSize(14);
      pdf.text(title, margin, margin + 10);
      pdf.setFontSize(9);
      pdf.text(REPORT[kind].pictureEmpty, margin, margin + 30);
    }
    for (const [index, page] of pages.entries()) {
      if (index > 0) pdf.addPage();
      const parsed = new DOMParser().parseFromString(page.svg, "image/svg+xml").documentElement;
      if (!(parsed instanceof SVGSVGElement)) continue;
      const element = document.importNode(parsed, true);
      host.replaceChildren(element);
      const width = Number(element.getAttribute("width")) || 800;
      const height = Number(element.getAttribute("height")) || 600;
      const scale = Math.min((pageWidth - margin * 2) / width, (pageHeight - margin * 2) / height, 1.2);
      plainFontWeights(element);
      await svg2pdf(element, pdf, { x: margin, y: margin, width: width * scale, height: height * scale });
    }
  } finally {
    host.remove();
  }
  paintRowsPdf(pdf, fiberReportRows(doc, kind), {
    title,
    emptyText: REPORT[kind].empty,
    tableHeading: REPORT[kind].heading,
    continued: true,
    repeatColumn: kind === "strands" ? 1 : 0,
  });
}

/** What Print sends on a fiber tab: the same pictures as the PDF, then the report. */
export function fiberPrintSections(doc: CableMapDocument, kind: FiberKind): PrintSheetSection[] {
  const pictures: PrintSheetSection[] = fiberPages(doc, kind).map((page, index) => ({
    heading: page.heading,
    table: [],
    svg: page.svg,
    pageStart: index > 0,
  }));
  const rows = fiberReportRows(doc, kind);
  return [
    ...pictures,
    { heading: REPORT[kind].heading, table: rows.length > 1 ? rows : [rows[0] ?? []], emptyText: REPORT[kind].empty, pageStart: pictures.length > 0 },
  ];
}
