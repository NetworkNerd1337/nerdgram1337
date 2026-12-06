import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { documentCsvRows, labelRows } from "../../../server/src/cableMap/parse.ts";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { escapeXml } from "../../../server/src/cableMap/svg.ts";
import { sanitizeSvg } from "./sanitizeSvg";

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

export function schedulePdfHtml(doc: CableMapDocument): string {
  const rows = documentCsvRows(doc).filter((row) => (row[0] ?? "") !== "# trunks");
  const header = rows[0] ?? [];
  const keep = ["Cable ID", "Source room", "Source panel", "Source port", "Destination room", "Destination panel", "Destination port", "Outlet", "Media", "Length", "Status", "Notes"];
  const indexes = keep.map((label) => header.indexOf(label)).filter((index) => index >= 0);
  const head = indexes.map((index) => `<th>${escapeXml(header[index] ?? "")}</th>`).join("");
  const body = rows.slice(1).map((row) => `<tr>${indexes.map((index) => `<td>${escapeXml(row[index] ?? "")}</td>`).join("")}</tr>`).join("");
  const ink = cssColor("--ink", "#1c2420");
  const bg = cssColor("--bg", "#f3f6f4");
  return `<div style="font-family:sans-serif;color:${ink};background:${bg};padding:16px"><h1>${escapeXml(doc.name || "Cable map")}</h1><table><thead><tr>${head}</tr></thead><tbody>${body || "<tr><td>No cable runs yet.</td></tr>"}</tbody></table></div>`;
}

export async function downloadSchedulePdf(doc: CableMapDocument): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter" });
  const host = document.createElement("div");
  host.innerHTML = schedulePdfHtml(doc);
  host.style.width = "540px";
  document.body.appendChild(host);
  try {
    await pdf.html(host, { x: 28, y: 28, width: 540, windowWidth: 540, autoPaging: "text" });
    pdf.save(`${safeName(doc.name)}-schedule.pdf`);
  } finally {
    host.remove();
  }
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
  const clean = sanitizeSvg(svg);
  const lower = clean.toLowerCase();
  if (lower.includes("<foreignobject") || lower.includes("<script")) {
    throw new Error("Could not draw that view.");
  }
  const image = new Image();
  const url = URL.createObjectURL(new Blob([clean], { type: "image/svg+xml" }));
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not draw that view."));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.width || 960;
    canvas.height = image.height || 540;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not draw that view.");
    context.drawImage(image, 0, 0);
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

