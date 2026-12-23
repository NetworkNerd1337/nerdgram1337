import { parseSvg, renderSvg, walkSvg } from "../svgTree.js";
import { sanitizeThumbnailSvg } from "../thumbnails.js";

const DROP = new Set(["script", "foreignobject", "iframe", "object", "embed", "link", "meta", "base"]);

/**
 * Remove active SVG content by parsing the document.
 * A tag walk deletes each element, so a split name such as `<scr<script>`
 * cannot be glued back into `<script`, and an `on*` attribute is removed
 * in full rather than shortened.
 */
export function sanitizeSvg(svg: string): string {
  const trimmed = svg.trim();
  if (!trimmed) return svg;
  const document = parseSvg(trimmed);
  walkSvg(document, (el) => {
    if (el.type !== "tag") return "keep";
    const name = el.name.toLowerCase();
    if (DROP.has(name)) return "remove";
    for (const attr of Object.keys(el.attribs ?? {})) {
      const lower = attr.toLowerCase();
      const value = el.attribs[attr] ?? "";
      if (lower.startsWith("on") || lower.includes(":on")) {
        delete el.attribs[attr];
        continue;
      }
      if (lower === "href" || lower === "src" || lower.endsWith(":href")) {
        if (isActiveUrl(value)) delete el.attribs[attr];
      }
      if (lower === "style" && /javascript\s*:|expression\s*\(|behavior\s*:|-moz-binding|@import/i.test(value)) {
        delete el.attribs[attr];
      }
    }
    return "keep";
  });
  return sanitizeThumbnailSvg(renderSvg(document));
}

function isActiveUrl(value: string): boolean {
  const decoded = value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => safeCode(Number.parseInt(num, 10)))
    .replace(/[\u0000-\u0020]+/g, "")
    .trim()
    .toLowerCase();
  if (decoded.startsWith("javascript:") || decoded.startsWith("vbscript:")) return true;
  if (!decoded.startsWith("data:")) return false;
  return !decoded.startsWith("data:image/png") && !decoded.startsWith("data:image/jpeg") && !decoded.startsWith("data:image/jpg") && !decoded.startsWith("data:image/gif") && !decoded.startsWith("data:image/webp");
}

function safeCode(code: number): string {
  return Number.isFinite(code) ? String.fromCodePoint(code) : "";
}
