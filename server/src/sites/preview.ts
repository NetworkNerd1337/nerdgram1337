import { escapeXml } from "../cableMap/svg.js";
import { DEFAULT_SITE_NAME, SITE_LINK_INFO, SITE_LINK_KINDS, linksOfKind, type SiteDocument } from "./model.js";

function clip(line: string): string {
  return line.length > 44 ? `${line.slice(0, 43)}…` : line;
}

/** Card preview: the name, the site, then how many documents of each type. Text uses currentColor so it follows the theme. */
export function sitePreviewSvg(doc: SiteDocument): string {
  const title = doc.name.trim() || DEFAULT_SITE_NAME;
  const lines = [title];
  const place = [doc.fields.siteName, doc.fields.siteCode].map((part) => part.trim()).filter(Boolean).join(" · ");
  if (place) lines.push(clip(place));
  if (doc.links.length === 0) lines.push("No documents yet");
  for (const kind of SITE_LINK_KINDS) {
    const count = linksOfKind(doc, kind).length;
    if (count > 0) lines.push(`${SITE_LINK_INFO[kind].title}: ${count}`);
  }
  const height = 28 + lines.length * 18;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="${height}" viewBox="0 0 320 ${height}">`,
    `<rect width="320" height="${height}" fill="transparent"/>`,
  ];
  lines.forEach((line, index) => {
    parts.push(
      `<text x="12" y="${22 + index * 18}" fill="currentColor" font-family="sans-serif" font-size="${index === 0 ? 15 : 12}">${escapeXml(line)}</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("");
}
