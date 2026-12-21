import { hasXmlDeclaration, padEdgeLabelBoxes, repairSvgMarkup } from "../../../server/src/edgeLabelPadding.ts";

/**
 * Pad HTML edge labels in a rendered Mermaid SVG. Mermaid 13 draws edge
 * labels as SVG text in a padded box. Only HTML labels, from the HTML labels
 * plugin, still sit in a foreignObject, so other SVGs are only repaired.
 *
 * The SVG is parsed only when it declares no DOCTYPE or entity, so the
 * parser never expands entities.
 */
export function padEdgeLabelSvg(svg: string): string {
  const prepared = repairSvgMarkup(svg);
  if (!svg.includes("edgeLabel") || !svg.includes("foreignObject")) return prepared;
  if (hasXmlDeclaration(prepared)) return prepared;
  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") return prepared;
  const doc = new DOMParser().parseFromString(prepared, "image/svg+xml");
  if (doc.querySelector("parsererror")) return prepared;
  padEdgeLabelBoxes(doc);
  return repairSvgMarkup(new XMLSerializer().serializeToString(doc.documentElement));
}
