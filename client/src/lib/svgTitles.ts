import { titleText, type DiagramTitles } from "../../../server/src/diagramTitles.ts";
import { previewEdge, previewEdgeLabel, previewNode } from "./previewMarks";

const SVG_NS = "http://www.w3.org/2000/svg";
/** Marks the titles this module writes, so a later pass replaces them and leaves Mermaid's own alone. */
export const TITLE_MARK = "data-nerdgram-title";

const LINK_REF = /^(.+)>(.+)#(\d+)$/;

function addTitle(element: Element | null, text: string): void {
  if (!element) return;
  const title = element.ownerDocument.createElementNS(SVG_NS, "title");
  title.setAttribute(TITLE_MARK, "");
  title.textContent = text;
  element.insertBefore(title, element.firstChild);
}

/**
 * Write hover text into a rendered flowchart: one `<title>` on each tagged
 * node, and on each tagged link's path and label. Titles from an earlier
 * pass are removed first, so calling this again with new text is safe.
 */
export function applySvgTitles(root: Element, titles: DiagramTitles): void {
  root.querySelectorAll(`title[${TITLE_MARK}]`).forEach((title) => title.remove());
  for (const [id, lines] of titles.nodes) addTitle(previewNode(root, id), titleText(lines));
  for (const [ref, lines] of titles.links) {
    const match = LINK_REF.exec(ref);
    if (!match) continue;
    const [, from, to, n] = match;
    const text = titleText(lines);
    addTitle(previewEdge(root, from, to, Number(n)), text);
    addTitle(previewEdgeLabel(root, from, to, Number(n)), text);
  }
}
