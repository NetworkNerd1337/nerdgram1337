import { escapeXml } from "../cableMap/svg.js";
import { rackElevationSvg } from "./elevation.js";
import { DEFAULT_RACKS_NAME, sitePlace, type RackElevationDocument } from "./model.js";

const PREVIEW_WIDTH = 320;
/** Racks drawn on a card. More are counted in the text line. */
const PREVIEW_RACKS = 6;

function clip(line: string): string {
  return line.length > 44 ? `${line.slice(0, 43)}…` : line;
}

/**
 * Card preview: the name, the site and counts, then the first racks of the
 * first row drawn small, with each device on its units. Text uses
 * currentColor so it follows the theme. The racks keep their hardware colors.
 */
export function racksPreviewSvg(doc: RackElevationDocument): string {
  const title = doc.name.trim() || DEFAULT_RACKS_NAME;
  const lines = [title];
  const place = sitePlace(doc);
  if (place) lines.push(clip(place));
  if (doc.racks.length === 0) {
    lines.push("No racks yet");
  } else {
    lines.push(
      `${doc.racks.length} ${doc.racks.length === 1 ? "rack" : "racks"} · ${doc.devices.length} ${doc.devices.length === 1 ? "device" : "devices"}`,
    );
  }
  const textHeight = 12 + lines.length * 18;
  let picture = "";
  let pictureHeight = 0;
  if (doc.racks.length > 0) {
    const shown = { ...doc, racks: doc.racks.slice(0, PREVIEW_RACKS) };
    const raw = rackElevationSvg(shown, { compact: true, face: "front", title: false, totals: false, perLine: PREVIEW_RACKS });
    const size = raw.match(/width="(\d+)" height="(\d+)"/);
    const width = Number(size?.[1] ?? 0);
    const height = Number(size?.[2] ?? 0);
    if (width > 0 && height > 0) {
      const scale = Math.min(1, (PREVIEW_WIDTH - 24) / width, 150 / height);
      pictureHeight = Math.round(height * scale);
      const inner = raw.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
      picture = `<g transform="translate(12 ${textHeight}) scale(${scale.toFixed(4)})">${inner}</g>`;
    }
  }
  const height = textHeight + pictureHeight + (pictureHeight ? 10 : 0);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PREVIEW_WIDTH}" height="${height}" viewBox="0 0 ${PREVIEW_WIDTH} ${height}">`,
    `<rect width="${PREVIEW_WIDTH}" height="${height}" fill="transparent"/>`,
  ];
  lines.forEach((line, index) => {
    const size = index === 0 ? 15 : 12;
    parts.push(
      `<text x="12" y="${22 + index * 18}" fill="currentColor" font-family="sans-serif" font-size="${size}">${escapeXml(line)}</text>`,
    );
  });
  if (picture) parts.push(picture);
  parts.push("</svg>");
  return parts.join("");
}
