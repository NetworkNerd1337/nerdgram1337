import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { documentCsvRows, labelRows } from "../../../server/src/cableMap/parse.ts";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { escapeXml } from "../../../server/src/cableMap/svg.ts";
import { sanitizeSvg } from "./sanitizeSvg";
import { svgWithPixelSize } from "./svgSize";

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

export function downloadScheduleCsv(doc: CableMapDocument): void {
  downloadText(`${safeName(doc.name)}.csv`, toCsv(documentCsvRows(doc)), "text/csv");
}

export function downloadLabelCsv(doc: CableMapDocument): void {
  downloadText(`${safeName(doc.name)}-labels.csv`, toCsv(labelRows(doc)), "text/csv");
}

export function downloadCableJson(doc: CableMapDocument): void {
  downloadText(`${safeName(doc.name)}.cablemap.json`, `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

const PDF_COLUMNS = ["Cable ID", "Source room", "Source panel", "Source port", "Destination room", "Destination panel", "Destination port", "Outlet", "Media", "Length", "Status", "Notes"];

export function scheduleNeedsPrint(doc: CableMapDocument): boolean {
  const rows = documentCsvRows(doc);
  return rows.some((row) => row.some((cell) => [...cell].some((char) => char.charCodeAt(0) > 255)));
}

export async function downloadSchedulePdf(doc: CableMapDocument): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape" });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 28;
  const allRows = documentCsvRows(doc);
  const trunkAt = allRows.findIndex((row) => (row[0] ?? "").trim() === "# trunks" && (row[1] ?? "").trim() === "Label");
  const rows = trunkAt >= 0 ? allRows.slice(0, trunkAt) : allRows;
  const header = rows[0] ?? [];
  const indexes = PDF_COLUMNS.map((label) => header.indexOf(label)).filter((index) => index >= 0);
  const labels = indexes.map((index) => header[index] ?? "");
  const usable = pageWidth - margin * 2;
  const colW = usable / Math.max(1, labels.length);
  const nonLatin = scheduleNeedsPrint(doc);
  let y = margin;
  const paintHeader = () => {
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    labels.forEach((label, index) => {
      const lines = pdf.splitTextToSize(latin(label), colW - 4);
      pdf.text(lines, margin + index * colW, y);
    });
    y += 16;
    pdf.setFont("helvetica", "normal");
  };
  pdf.setFontSize(14);
  pdf.text(latin(doc.name || "Cable map"), margin, y);
  y += 16;
  if (nonLatin) {
    pdf.setFontSize(8);
    const note = pdf.splitTextToSize(
      "This PDF uses a Latin font. Characters outside that set are shown as ?. Use Print, then print to PDF, to keep other scripts.",
      usable,
    );
    pdf.text(note, margin, y);
    y += note.length * 10 + 6;
  }
  paintHeader();
  pdf.setFontSize(7);
  for (const row of rows.slice(1)) {
    const cells = indexes.map((index) => pdf.splitTextToSize(latin(row[index] ?? ""), colW - 4));
    const height = Math.max(12, ...cells.map((lines) => lines.length * 9));
    if (y + height > pageHeight - margin) {
      pdf.addPage();
      y = margin;
      paintHeader();
      pdf.setFontSize(7);
    }
    cells.forEach((lines, index) => {
      pdf.text(lines, margin + index * colW, y);
    });
    y += height;
  }
  if (rows.length < 2) pdf.text("No cable runs yet.", margin, y);
  pdf.save(`${safeName(doc.name)}-schedule.pdf`);
}

function latin(value: string): string {
  let next = "";
  for (const char of value) next += char.charCodeAt(0) <= 255 ? char : "?";
  return next;
}

export function rackSvg(doc: CableMapDocument, panels: { room: string; rack: string; panel: string; ports: { port: string; status: string; label: string }[] }[]): string {
  const ink = cssColor("--ink", "#1c2420");
  const line = cssColor("--line", "#d5ddd7");
  const bg = cssColor("--bg", "#f3f6f4");
  const accent = cssColor("--accent", "#2f6f8f");
  const width = 960;
  const height = Math.max(240, panels.reduce((sum, panel) => sum + 72 + Math.ceil(panel.ports.length / 12) * 36, 40));
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`, `<rect width="100%" height="100%" fill="${bg}"/>`];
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
      parts.push(`<rect x="${x}" y="${top}" width="70" height="28" rx="4" fill="${bg}" stroke="${line}"/>`);
      parts.push(`<text x="${x + 8}" y="${top + 18}" fill="${ink}" font-family="sans-serif" font-size="11">${escapeXml(port.port)} ${escapeXml(port.status)}</text>`);
    });
    y += Math.ceil(Math.max(panel.ports.length, 1) / 12) * 36 + 18;
  }
  parts.push("</svg>");
  return parts.join("");
}

export async function svgToPng(svg: string): Promise<Blob> {
  const sized = svgWithPixelSize(sanitizeSvg(svg));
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
    context.drawImage(image, 0, 0, sized.width, sized.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("Could not draw that view.");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function safeName(name: string): string {
  const cleaned = name.trim().replace(/[<>:"|?*\\/]/g, "-") || "cable-map";
  return cleaned.slice(0, 80);
}

function cssColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

