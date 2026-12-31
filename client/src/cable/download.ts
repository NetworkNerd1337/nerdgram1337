import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { documentCsvRows, labelRows } from "../../../server/src/cableMap/parse.ts";
import { fieldValue, visibleColumns, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { escapeXml } from "../../../server/src/cableMap/svg.ts";
import { sanitizeSvg } from "./sanitizeSvg";
import { svgPages, svgRasterSize, svgWithPixelSize } from "./svgSize";
import { exportFileStem } from "../lib/exportName";
import type { jsPDF as JsPdf } from "jspdf";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadText(filename: string, text: string, type: string): void {
  downloadBlob(new Blob([text], { type }), filename);
}

export function cableExportName(stem: string, kind: "csv" | "json" | "labels" | "pdf"): string {
  const base = safeName(stem);
  if (kind === "csv") return `${base}.csv`;
  if (kind === "json") return `${base}.cablemap.json`;
  if (kind === "labels") return `${base}-labels.csv`;
  return `${base}-schedule.pdf`;
}

export function downloadScheduleCsv(doc: CableMapDocument, stem = doc.name): void {
  downloadText(cableExportName(stem, "csv"), toCsv(documentCsvRows(doc)), "text/csv");
}

export function downloadLabelCsv(doc: CableMapDocument, stem = doc.name): void {
  downloadText(cableExportName(stem, "labels"), toCsv(labelRows(doc)), "text/csv");
}

export function downloadCableJson(doc: CableMapDocument, stem = doc.name): void {
  downloadText(cableExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

const PDF_MIN_COLUMN = 48;

/** Header labels of the columns that name a row, best first. A page of further columns repeats that column. */
const PDF_ID_COLUMNS = ["Cable ID", "Circuit ID", "Step"];

/**
 * Columns that have a value, split so each page stays wide enough to read.
 * Every page after the first starts with the column that names the row.
 */
export function pdfColumnGroups(
  rows: readonly (readonly string[])[],
  usable = 736,
  repeatColumn?: number,
  minColumn = PDF_MIN_COLUMN,
): number[][] {
  const header = rows[0] ?? [];
  const body = rows.slice(1);
  const used = header.map((_, index) => index).filter((index) => body.some((row) => (row[index] ?? "").trim()));
  const columns = used.length > 0 ? used : header.map((_, index) => index);
  const perPage = Math.max(4, Math.floor(usable / minColumn));
  const named = header.findIndex((label) => PDF_ID_COLUMNS.includes(label.trim()));
  const idAt = repeatColumn !== undefined && repeatColumn >= 0 && repeatColumn < header.length ? repeatColumn : named;
  const first = columns.slice(0, perPage);
  const groups: number[][] = [first];
  // The repeated column takes one place on each later page.
  const rest = columns.slice(perPage).filter((index) => index !== idAt);
  const step = idAt < 0 ? perPage : perPage - 1;
  for (let start = 0; start < rest.length; start += step) {
    const group = rest.slice(start, start + step);
    groups.push(idAt < 0 ? group : [idAt, ...group]);
  }
  return groups;
}

export function scheduleNeedsPrint(doc: CableMapDocument): boolean {
  const rows = documentCsvRows(doc);
  return rows.some((row) => row.some((cell) => [...cell].some((char) => char.charCodeAt(0) > 255)));
}

export async function downloadSchedulePdf(doc: CableMapDocument, stem = doc.name): Promise<void> {
  const allRows = documentCsvRows(doc);
  const trunkAt = allRows.findIndex((row) => (row[0] ?? "").trim() === "# trunks" && (row[1] ?? "").trim() === "Label");
  const rows = trunkAt >= 0 ? allRows.slice(0, trunkAt) : allRows;
  await downloadRowsPdf(rows, {
    title: doc.name || "Cable map",
    fileName: cableExportName(stem, "pdf"),
    emptyText: "No cable runs yet.",
    nonLatin: scheduleNeedsPrint(doc),
  });
}

/** True when a cell has a character the PDF's Latin font cannot draw. */
export function rowsNeedPrint(rows: readonly (readonly string[])[]): boolean {
  return rows.some((row) => row.some((cell) => [...cell].some((char) => char.charCodeAt(0) > 255)));
}

/**
 * A landscape letter PDF of a table. The first row is the header. Wide tables
 * split into column groups, and each group repeats the Cable ID, Circuit ID, or Step column.
 */
export type PdfRecordSection = { heading: string; rows: readonly (readonly [string, string])[] };

export type RowsPdfOptions = {
  title: string;
  fileName: string;
  emptyText: string;
  nonLatin?: boolean;
  /** Field and Value sections painted first, on their own pages, before the table. */
  record?: readonly PdfRecordSection[];
  /** Text when record is given but has no sections. */
  recordEmptyText?: string;
  /** A heading over the table when record pages come first, such as "Steps". */
  tableHeading?: string;
  /** Column index repeated on every column group. Defaults to the Cable ID, Circuit ID, or Step column. */
  repeatColumn?: number;
};

export async function downloadRowsPdf(rows: readonly (readonly string[])[], options: RowsPdfOptions): Promise<void> {
  (await rowsPdf(rows, options)).save(options.fileName);
}

/** The PDF that downloadRowsPdf saves. */
export async function rowsPdf(rows: readonly (readonly string[])[], options: Omit<RowsPdfOptions, "fileName">): Promise<JsPdf> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape" });
  paintRowsPdf(pdf, rows, options);
  return pdf;
}

/**
 * Paint the record pages and the table into an open landscape letter PDF.
 * With `continued`, the PDF already has pages, so this starts on a new one.
 */
export function paintRowsPdf(
  pdf: JsPdf,
  rows: readonly (readonly string[])[],
  options: Omit<RowsPdfOptions, "fileName"> & { continued?: boolean },
): void {
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const usable = pageWidth - margin * 2;
  // Wide enough for the longest word in the header, so a word is never split.
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  const headerWords = (rows[0] ?? []).flatMap((label) => latin(label).split(/\s+/));
  const minColumn = Math.max(PDF_MIN_COLUMN, ...headerWords.map((word) => Math.ceil(pdf.getTextWidth(word)) + 6));
  pdf.setFont("helvetica", "normal");
  const groups = pdfColumnGroups(rows, usable, options.repeatColumn, minColumn);
  const recordCells = (options.record ?? []).flatMap((section) => [[section.heading], ...section.rows.map((row) => [...row])]);
  const nonLatin = options.nonLatin ?? (rowsNeedPrint(rows) || rowsNeedPrint(recordCells));
  let y = margin;
  const paintHeader = (indexes: number[]) => {
    const colW = usable / Math.max(1, indexes.length);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    let lineCount = 1;
    indexes.forEach((column, index) => {
      const lines: string[] = pdf.splitTextToSize(latin(rows[0]?.[column] ?? ""), colW - 4);
      lineCount = Math.max(lineCount, lines.length);
      pdf.text(lines, margin + index * colW, y);
    });
    y += 16 + (lineCount - 1) * 9.2;
    pdf.setFont("helvetica", "normal");
    return colW;
  };
  const paintPage = () => {
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageWidth, pageHeight, "F");
    pdf.setTextColor(0, 0, 0);
  };
  const paintNote = () => {
    pdf.setFontSize(8);
    const note = pdf.splitTextToSize(
      "This PDF uses a Latin font. Characters outside that set are shown as ?. Use Print, then print to PDF, to keep other scripts.",
      usable,
    );
    pdf.text(note, margin, y);
    y += note.length * 10 + 6;
  };
  const record = options.record;
  if (record) {
    // The record pages: a heading per section, then a Field and Value table whose long values wrap line by line across pages.
    if (options.continued) pdf.addPage();
    paintPage();
    pdf.setFontSize(14);
    pdf.text(latin(options.title), margin, y);
    y += 20;
    if (nonLatin) paintNote();
    const labelW = Math.round(usable * 0.26);
    const valueX = margin + labelW + 10;
    const valueW = usable - labelW - 10;
    const lineH = 11;
    const bottom = pageHeight - margin;
    const nextPage = () => {
      pdf.addPage();
      paintPage();
      y = margin;
    };
    if (record.length === 0) {
      pdf.setFontSize(9);
      pdf.text(latin(options.recordEmptyText ?? "No fields are filled in."), margin, y);
      y += lineH;
    }
    for (const section of record) {
      if (y + 40 > bottom) nextPage();
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(latin(section.heading), margin, y);
      y += 6;
      pdf.setDrawColor(160, 160, 160);
      pdf.line(margin, y, margin + usable, y);
      y += 12;
      pdf.setFontSize(9);
      for (const [label, value] of section.rows) {
        pdf.setFont("helvetica", "bold");
        const labelLines: string[] = pdf.splitTextToSize(latin(label), labelW);
        pdf.setFont("helvetica", "normal");
        const valueLines: string[] = pdf.splitTextToSize(latin(value.trim() ? value : " "), valueW);
        if (y + lineH > bottom) nextPage();
        const count = Math.max(labelLines.length, valueLines.length);
        for (let line = 0; line < count; line += 1) {
          if (y + lineH > bottom) nextPage();
          if (labelLines[line]) {
            pdf.setFont("helvetica", "bold");
            pdf.text(labelLines[line]!, margin, y);
          }
          if (valueLines[line]) {
            pdf.setFont("helvetica", "normal");
            pdf.text(valueLines[line]!, valueX, y);
          }
          y += lineH;
        }
        y += 4;
      }
      pdf.setFont("helvetica", "normal");
      y += 10;
    }
  }
  groups.forEach((indexes, groupIndex) => {
    if (groupIndex > 0 || record || options.continued) {
      pdf.addPage();
      y = margin;
    }
    paintPage();
    pdf.setFontSize(14);
    pdf.text(latin(options.title), margin, y);
    y += 16;
    if (options.tableHeading) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(11);
      pdf.text(latin(options.tableHeading), margin, y);
      pdf.setFont("helvetica", "normal");
      y += 14;
    }
    if (groups.length > 1) {
      pdf.setFontSize(8);
      pdf.text(`Columns ${groupIndex + 1} of ${groups.length}`, margin, y);
      y += 12;
    }
    if (nonLatin && groupIndex === 0 && !record) {
      paintNote();
    }
    const colW = paintHeader(indexes);
    pdf.setFontSize(7);
    if (rows.length < 2) {
      pdf.text(options.emptyText, margin, y);
      return;
    }
    for (const row of rows.slice(1)) {
      const cells = indexes.map((index) => {
        const value = latin(row[index] ?? "");
        return pdf.splitTextToSize(value.trim() ? value : " ", colW - 4);
      });
      const height = Math.max(12, ...cells.map((lines) => Math.max(1, lines.length) * 9));
      if (y + height > pageHeight - margin) {
        pdf.addPage();
        paintPage();
        y = margin;
        paintHeader(indexes);
        pdf.setFontSize(7);
      }
      cells.forEach((lines, index) => {
        pdf.text(lines, margin + index * colW, y);
      });
      y += height;
    }
  });
}

function latin(value: string): string {
  let next = "";
  for (const char of value) next += char.charCodeAt(0) <= 255 ? char : "?";
  return next;
}

export function rackSvg(
  doc: CableMapDocument,
  panels: { room: string; rack: string; panel: string; ports: { port: string; status: string; label: string }[] }[],
  options?: { background?: boolean },
): string {
  const ink = cssColor("--ink", "#1c2420");
  const line = cssColor("--line", "#d5ddd7");
  const bg = cssColor("--bg", "#f3f6f4");
  const accent = cssColor("--accent", "#2f6f8f");
  const width = 960;
  const height = Math.max(240, panels.reduce((sum, panel) => sum + 72 + Math.ceil(panel.ports.length / 12) * 36, 40));
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`];
  if (options?.background !== false) parts.push(`<rect width="100%" height="100%" fill="${bg}"/>`);
  let y = 28;
  parts.push(`<text x="24" y="${y}" fill="${ink}" font-family="sans-serif" font-size="18">${escapeXml(doc.name)}</text>`);
  y += 28;
  for (const panel of panels) {
    parts.push(`<text x="24" y="${y}" fill="${accent}" font-family="sans-serif" font-size="13">${escapeXml([panel.room, panel.rack, panel.panel].filter(Boolean).join(" · "))}</text>`);
    y += 22;
    panel.ports.forEach((port, index) => {
      const column = index % 12;
      const row = Math.floor(index / 12);
      const x = 24 + column * 76;
      const top = y + row * 36;
      const fill = statusFill(port.status);
      const text = statusInk(port.status);
      parts.push(`<rect x="${x}" y="${top}" width="70" height="28" rx="4" fill="${fill}" stroke="${line}"/>`);
      parts.push(`<text x="${x + 8}" y="${top + 18}" fill="${text}" font-family="sans-serif" font-size="11">${escapeXml(port.port)}${port.status && port.status !== "open" ? ` ${escapeXml(port.status)}` : ""}</text>`);
    });
    y += Math.ceil(Math.max(panel.ports.length, 1) / 12) * 36 + 18;
  }
  parts.push("</svg>");
  return parts.join("");
}

export type RasterOptions = {
  /** JPEG has no transparency. A transparent PNG leaves the theme fill off. */
  mime?: "image/png" | "image/jpeg";
  transparent?: boolean;
  background?: string;
};

export async function svgToPngPages(svg: string, raster?: RasterOptions): Promise<Blob[]> {
  const pages = svgPages(svg);
  const width = svgRasterSize(pages[0] ?? svg).width;
  const blobs: Blob[] = [];
  for (const page of pages) {
    const size = svgRasterSize(page);
    const height = Math.max(2, Math.round(size.height * (width / Math.max(1, size.width))));
    blobs.push(await svgToPng(page, { width, height }, raster));
  }
  return blobs;
}

export async function svgToPng(
  svg: string,
  frame?: { width: number; height: number },
  raster?: RasterOptions,
): Promise<Blob> {
  const sized = svgWithPixelSize(sanitizeSvg(svg));
  if (frame) {
    sized.svg = sized.svg.replace(/<svg\b([^>]*)>/i, (_match, attrs: string) => {
      const stripped = attrs
        .replace(/\swidth\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
        .replace(/\sheight\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
      return `<svg${stripped} width="${frame.width}" height="${frame.height}">`;
    });
    sized.width = frame.width;
    sized.height = frame.height;
  }
  const lower = sized.svg.toLowerCase();
  if (lower.includes("<foreignobject") || lower.includes("<script")) {
    throw new Error("Could not draw that view.");
  }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([sized.svg], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not draw that view."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = sized.width;
    canvas.height = sized.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not draw that view.");
    const mime = raster?.mime ?? "image/png";
    const paintBackground = mime === "image/jpeg" || raster?.transparent === false;
    if (paintBackground) {
      context.fillStyle = raster?.background || cssColor("--bg", mime === "image/jpeg" ? "#ffffff" : "#f3f6f4");
      context.fillRect(0, 0, sized.width, sized.height);
    }
    context.drawImage(image, 0, 0, sized.width, sized.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
    if (!blob) throw new Error("Could not draw that view.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function safeName(name: string): string {
  return exportFileStem(name, "cable-map").slice(0, 80);
}

let onPaper = false;

/** Draw with a white page and dark text, whatever theme is open. Every color below falls back to its light value. */
export function withPaperColors(draw: () => string): string {
  onPaper = true;
  try {
    return draw();
  } finally {
    onPaper = false;
  }
}

function cssColor(name: string, fallback: string): string {
  if (onPaper) return name === "--bg" ? "#ffffff" : fallback;
  if (typeof document === "undefined") return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return fallback;
  if (raw.startsWith("#")) return raw;
  if (raw.startsWith("rgb")) return rgbToHex(raw) || fallback;
  if (raw.startsWith("var(") || raw.startsWith("color-mix")) return resolvedCssColor(name) || fallback;
  return raw;
}

function statusFill(status: string): string {
  if (status === "installed") return cssColor("--banner-ok-bg", "#e8f4ec");
  if (status === "tested") return cssColor("--accent", "#2f6f8f");
  if (status === "abandoned") return cssColor("--bg-muted", "#e8eeea");
  if (status === "open") return cssColor("--bg", "#f7faf8");
  return cssColor("--accent-soft", "#d7ebf4");
}

function statusInk(status: string): string {
  if (status === "tested") return cssColor("--bg-elevated", "#ffffff");
  if (status === "abandoned" || status === "open") return cssColor("--ink-soft", "#5c6b63");
  return cssColor("--ink", "#1c2420");
}

const EXPORT_COLORS: Record<string, string> = {
  "--ink": "#1c2420",
  "--ink-soft": "#5c6b63",
  "--line": "#d5ddd7",
  "--bg": "#f3f6f4",
  "--bg-elevated": "#ffffff",
  "--bg-muted": "#e8eeea",
  "--accent": "#2f6f8f",
  "--accent-soft": "#d7ebf4",
  "--banner-ok-bg": "#e8f4ec",
  "--banner-ok-ink": "#1c2420",
  "--markmap-circle-open-bg": "#ffffff",
  "--markmap-text-color": "#1c2420",
};

/** A saved SVG keeps the colours it was drawn with, not `var(--…)`. */
export function inlineExportColors(svg: string): string {
  return svg.replace(/var\(\s*(--[a-z0-9-]+)(?:\s*,\s*([^)]*))?\)/gi, (match, name: string, fallback?: string) => {
    const key = name.toLowerCase();
    if (/font/i.test(key)) return fallback?.trim() || "sans-serif";
    return resolvedCssColor(name) || fallback?.trim() || EXPORT_COLORS[key] || match;
  });
}

function resolvedCssColor(name: string): string {
  if (typeof document === "undefined") return "";
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return "";
  const probe = document.createElement("span");
  probe.style.color = `var(${name})`;
  (document.body ?? document.documentElement).appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return rgbToHex(computed);
}

function rgbToHex(value: string): string {
  const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(value.trim());
  if (!match) {
    return /^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value.trim()) ? value.trim() : "";
  }
  const part = (channel: string) => Math.round(Number(channel)).toString(16).padStart(2, "0");
  return `#${part(match[1] ?? "0")}${part(match[2] ?? "0")}${part(match[3] ?? "0")}`;
}

function groupTranslation(element: Element | null): { x: number; y: number } {
  const transform = element?.getAttribute("transform") ?? "";
  const match = /translate\(\s*([-\d.]+)(?:[,\s]+([-\d.]+))?\s*\)/.exec(transform);
  if (!match) return { x: 0, y: 0 };
  return { x: Number(match[1]) || 0, y: Number(match[2]) || 0 };
}

/** A wrapped label's link stub stops at the plate instead of crossing the text. */
function endLinkAtPlate(
  nodeGroup: Element | null,
  plate: { x: number; y: number; width: number; height: number },
): void {
  if (!nodeGroup) return;
  const top = plate.y;
  const bottom = plate.y + plate.height;
  const right = plate.x + plate.width;
  for (const child of [...nodeGroup.children]) {
    if (child.localName !== "line") continue;
    const y1 = Number(child.getAttribute("y1"));
    const y2 = Number(child.getAttribute("y2"));
    const x1 = Number(child.getAttribute("x1"));
    const x2 = Number(child.getAttribute("x2"));
    if (![y1, y2, x1, x2].every(Number.isFinite)) continue;
    const y = (y1 + y2) / 2;
    if (y < top - 0.5 || y > bottom + 0.5) continue;
    if (x2 >= x1) {
      if (x1 < plate.x && x2 > plate.x) child.setAttribute("x2", String(plate.x));
      else if (x2 > right && x1 < right) child.setAttribute("x1", String(right));
    } else if (x2 < plate.x && x1 > plate.x) {
      child.setAttribute("x1", String(plate.x));
    } else if (x1 > right && x2 < right) {
      child.setAttribute("x2", String(right));
    }
  }
}

/** Put the label plate under the node circle and the link, which Markmap draws first. */
function placeLabelPlate(plate: Element, foreignObject: Element): number {
  const nodeGroup = foreignObject.parentElement;
  const container = nodeGroup?.parentElement;
  const lift = Boolean(
    container instanceof Element &&
      container.namespaceURI === plate.namespaceURI &&
      container.querySelector("path, line, circle"),
  );
  const shift = lift ? groupTranslation(nodeGroup) : { x: 0, y: 0 };
  const x = Number(plate.getAttribute("x")) + shift.x;
  const y = Number(plate.getAttribute("y")) + shift.y;
  plate.setAttribute("x", String(x));
  plate.setAttribute("y", String(y));
  plate.setAttribute("data-cable-label", "plate");
  const layer = lift ? container : nodeGroup;
  layer?.insertBefore(plate, layer.firstChild);
  return y + Number(plate.getAttribute("height"));
}

function wrapLabel(text: string, width: number): string[] {
  const limit = Math.max(12, Math.floor(width / 7));
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > limit && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length > 0 ? lines : [text];
}

/** Turn HTML labels into SVG text and give a frameless picture a viewBox. */
export function labelsAsSvgText(
  svg: string,
  theme: "light" | "dark" = "light",
  options?: { backdrop?: boolean },
): string {
  if (typeof DOMParser === "undefined") return svg;
  const ink = theme === "dark" ? "#e8eef5" : "#1c2420";
  const bg = theme === "dark" ? "#0f141a" : "#f3f6f4";
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() === "parsererror") return svg;
  const ns = "http://www.w3.org/2000/svg";
  let lowest = 0;
  for (const node of [...root.querySelectorAll("foreignObject")]) {
    const text = (node.textContent || "").replace(/\s+/g, " ").trim();
    const x = Number(node.getAttribute("x") || "0");
    const y = Number(node.getAttribute("y") || "0");
    const boxWidth = Number(node.getAttribute("width") || "180");
    const height = Number(node.getAttribute("height") || "16");
    if (text) {
      const el = doc.createElementNS(ns, "text");
      const left = Number.isFinite(x) ? x + 4 : 4;
      const top = (Number.isFinite(y) ? y : 0) + Math.max(12, (Number.isFinite(height) ? height : 16) * 0.72);
      const lines = wrapLabel(text, Number.isFinite(boxWidth) ? boxWidth : 180);
      const blockTop = top - 14;
      const blockHeight = Math.max(Number.isFinite(height) ? height : 16, lines.length * 16) + 8;
      const plate = doc.createElementNS(ns, "rect");
      plate.setAttribute("x", String(left - 4));
      plate.setAttribute("y", String(blockTop));
      plate.setAttribute("width", String((Number.isFinite(boxWidth) ? boxWidth : 180) + 8));
      plate.setAttribute("height", String(blockHeight));
      plate.setAttribute("fill", bg);
      endLinkAtPlate(node.parentElement, {
        x: left - 4,
        y: blockTop,
        width: (Number.isFinite(boxWidth) ? boxWidth : 180) + 8,
        height: blockHeight,
      });
      const bottom = placeLabelPlate(plate, node);
      lowest = Math.max(lowest, bottom);
      el.setAttribute("x", String(left));
      el.setAttribute("y", String(top));
      el.setAttribute("fill", ink);
      el.setAttribute("font-family", "sans-serif");
      el.setAttribute("font-size", "14");
      lines.forEach((line, index) => {
        const span = doc.createElementNS(ns, "tspan");
        span.setAttribute("x", String(left));
        span.setAttribute("dy", index === 0 ? "0" : "16");
        span.textContent = line;
        el.append(span);
      });
      node.parentNode?.insertBefore(el, node);
    }
    node.remove();
  }
  const width = Number(root.getAttribute("width"));
  const height = Number(root.getAttribute("height"));
  if (!root.getAttribute("viewBox")) {
    const frameW = width > 2 ? width : 960;
    const frameH = height > 2 ? height : 640;
    root.setAttribute("viewBox", `0 0 ${frameW} ${frameH}`);
    if (!(width > 2)) root.setAttribute("width", String(frameW));
    if (!(height > 2)) root.setAttribute("height", String(frameH));
  }
  const box = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number) ?? [];
  const originX = box[0] ?? 0;
  const originY = box[1] ?? 0;
  const frameW = Math.abs(box[2] ?? 960) || 960;
  const contentBottom = Math.max((originY + (Math.abs(box[3] ?? 640) || 640)), lowest);
  const frameH = contentBottom - originY + 24;
  root.setAttribute("viewBox", `${originX} ${originY} ${frameW} ${frameH}`);
  if (Number(root.getAttribute("height")) > 2) root.setAttribute("height", String(frameH));
  if (options?.backdrop !== false) {
    const backdrop = doc.createElementNS(ns, "rect");
    backdrop.setAttribute("x", String(originX));
    backdrop.setAttribute("y", String(originY));
    backdrop.setAttribute("width", String(frameW));
    backdrop.setAttribute("height", String(frameH));
    backdrop.setAttribute("fill", bg);
    root.insertBefore(backdrop, root.firstChild);
  }
  return new XMLSerializer().serializeToString(root);
}

/** Remove a full-canvas fill. A transparent PNG keeps the marks and the gaps. */
export function omitPageBackground(svg: string): string {
  const view = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([-\d.]+)[\s,]+([-\d.]+)"/.exec(svg);
  const frameW = view ? Math.abs(Number(view[1])) : 0;
  const frameH = view ? Math.abs(Number(view[2])) : 0;
  return svg.replace(/<rect\b([^>]*)>(?:<\/rect>)?/g, (full, attrs: string) => {
    const width = /(?:^|\s)width="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const height = /(?:^|\s)height="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const klass = /(?:^|\s)class="([^"]*)"/.exec(attrs)?.[1] ?? "";
    const fill = (/(?:^|\s)fill="([^"]*)"/.exec(attrs)?.[1] ?? "").toLowerCase();
    if (fill === "none" || fill === "transparent") return full;
    const page =
      klass.split(/\s+/).includes("background") ||
      (width === "100%" && height === "100%") ||
      (frameW > 2 && frameH > 2 && Math.abs(Number(width) - frameW) < 2 && Math.abs(Number(height) - frameH) < 2);
    return page ? "" : full;
  });
}

export function rasterFileName(stem: string, kind: "png" | "png-transparent" | "jpg", index = 0, pages = 1): string {
  const base = kind === "png-transparent" ? `${stem}-transparent` : stem;
  const ext = kind === "jpg" ? "jpg" : "png";
  return pages === 1 ? `${base}.${ext}` : `${base}-${index + 1}.${ext}`;
}

export function gridSvg(doc: CableMapDocument, options?: { background?: boolean; columns?: ReturnType<typeof visibleColumns> }): string {
  const columns = options?.columns ?? visibleColumns(doc);
  const ink = cssColor("--ink", "#1c2420");
  const line = cssColor("--line", "#d5ddd7");
  const bg = cssColor("--bg-elevated", "#ffffff");
  const head = cssColor("--bg-muted", "#e8eeea");
  const rowH = 22;
  const colW = 118;
  const width = 16 + Math.max(1, columns.length) * colW;
  const height = 36 + (doc.runs.length + 1) * rowH;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<text x="16" y="22" fill="${ink}" font-family="sans-serif" font-size="14">${escapeXml(doc.name || "Cable map")}</text>`,
  ];
  if (options?.background !== false) {
    parts.splice(1, 0, `<rect width="${width}" height="${height}" fill="${bg}"/>`);
  }
  const top = 36;
  columns.forEach((column, index) => {
    const x = 8 + index * colW;
    parts.push(`<rect x="${x}" y="${top}" width="${colW - 4}" height="${rowH}" fill="${head}" stroke="${line}"/>`);
    parts.push(`<text x="${x + 4}" y="${top + 15}" fill="${ink}" font-family="sans-serif" font-size="10">${escapeXml(column.label)}</text>`);
  });
  doc.runs.forEach((run, row) => {
    columns.forEach((column, index) => {
      const x = 8 + index * colW;
      const y = top + (row + 1) * rowH;
      parts.push(`<rect x="${x}" y="${y}" width="${colW - 4}" height="${rowH}" fill="${bg}" stroke="${line}"/>`);
      parts.push(`<text x="${x + 4}" y="${y + 15}" fill="${ink}" font-family="sans-serif" font-size="10">${escapeXml(fieldValue(run, column.id))}</text>`);
    });
  });
  parts.push("</svg>");
  return parts.join("");
}

