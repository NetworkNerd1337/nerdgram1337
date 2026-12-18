import { escapeXml } from "../cableMap/svg.js";
import { ipPlanSummary } from "./grid.js";
import { DEFAULT_IPPLAN_NAME, planPlace, type IpPlanDocument } from "./model.js";

const PREVIEW_WIDTH = 320;
/** Subnets listed on a card. More are counted in the text line. */
const PREVIEW_ROWS = 5;

function clip(line: string, max = 44): string {
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/**
 * Card preview: the name, the site, the counts, then the first subnets with
 * their VLAN and name. Text uses currentColor and the rules use a faded
 * currentColor, so the card follows the theme.
 */
export function ipPlanPreviewSvg(doc: IpPlanDocument): string {
  const title = doc.name.trim() || DEFAULT_IPPLAN_NAME;
  const lines = [title];
  const place = planPlace(doc);
  if (place) lines.push(clip(place));
  const summary = ipPlanSummary(doc);
  if (summary.subnets === 0 && summary.vlans === 0) {
    lines.push("No subnets or VLANs yet");
  } else {
    lines.push(
      `${summary.subnets} ${summary.subnets === 1 ? "subnet" : "subnets"} · ${summary.vlans} ${summary.vlans === 1 ? "VLAN" : "VLANs"}`,
    );
  }
  const textHeight = 12 + lines.length * 18;
  const shown = doc.subnets.filter((row) => row.prefix.trim()).slice(0, PREVIEW_ROWS);
  const rowHeight = 18;
  const tableHeight = shown.length > 0 ? shown.length * rowHeight + 8 : 0;
  const height = textHeight + tableHeight + (tableHeight ? 8 : 0);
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
  shown.forEach((row, index) => {
    const y = textHeight + 4 + index * rowHeight;
    parts.push(`<rect x="12" y="${y}" width="${PREVIEW_WIDTH - 24}" height="${rowHeight - 2}" rx="3" fill="currentColor" fill-opacity="0.06"/>`);
    parts.push(
      `<text x="18" y="${y + 12}" fill="currentColor" font-family="monospace" font-size="11">${escapeXml(clip(row.prefix.trim(), 22))}</text>`,
    );
    const vlan = row.vlan.trim() ? `VLAN ${row.vlan.trim()}` : "";
    const label = [vlan, row.name.trim()].filter(Boolean).join(" · ");
    if (label) {
      parts.push(
        `<text x="160" y="${y + 12}" fill="currentColor" fill-opacity="0.8" font-family="sans-serif" font-size="11">${escapeXml(clip(label, 24))}</text>`,
      );
    }
  });
  parts.push("</svg>");
  return parts.join("");
}
