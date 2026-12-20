import { extractClickLinks, libraryLinkMark } from "../../../server/src/diagramLinks.ts";
import { mermaidMarkup } from "../../../server/src/mermaidMarkup.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const LINK_PATH = "M-3.2 1.4h2.1a1.7 1.7 0 0 0 0-3.4H-3.2M3.2-1.4H1.1a1.7 1.7 0 0 0 0 3.4H3.2";

const markup = mermaidMarkup();

/** A click names the node id. Mermaid 12 may also draw it as a bare `<id>-<n>`. */
function nodeMatches(element: Element, nodeId: string): boolean {
  if (markup.isNode(element, nodeId)) return true;
  const id = element.getAttribute("id") ?? "";
  if (!id || !nodeId) return false;
  if (id === nodeId) return true;
  const escaped = nodeId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|-)${escaped}-\\d+$`).test(id);
}

function findNode(svg: SVGSVGElement, nodeId: string): SVGGElement | null {
  const nodes = [...svg.querySelectorAll("g.node")];
  const found = nodes.find((element) => nodeMatches(element, nodeId));
  return found instanceof SVGGElement ? found : null;
}

/**
 * Draw a link mark on each click. A diagram in this library gets the open mark.
 * A path or address outside the library, or a missing file, gets a quieter mark.
 * Hovering the node shows the same sentence. Call again after a render.
 */
export function applyLinkBadges(
  svg: SVGSVGElement,
  source: string,
  sourcePath = "",
  knownPaths: readonly string[] | null = null,
): void {
  svg.querySelectorAll(".nerdgram-link-badge, .nerdgram-link-tip").forEach((node) => node.remove());
  for (const link of extractClickLinks(source)) {
    const mark = libraryLinkMark(link.target, sourcePath, knownPaths);
    if (!mark) continue;
    const node = findNode(svg, link.nodeId);
    if (!node) continue;
    const tip = document.createElementNS(SVG_NS, "title");
    tip.setAttribute("class", "nerdgram-link-tip");
    tip.textContent = mark.label;
    node.prepend(tip);
    const badge = document.createElementNS(SVG_NS, "g");
    badge.setAttribute("class", mark.kind === "open" ? "nerdgram-link-badge" : "nerdgram-link-badge is-unavailable");
    badge.setAttribute("data-node", link.nodeId);
    badge.setAttribute("data-state", mark.kind);
    badge.setAttribute("aria-hidden", "true");
    let x = 0;
    let y = 0;
    try {
      const box = node.getBBox();
      if (box.width > 0 || box.height > 0) {
        x = box.x + box.width;
        y = box.y;
      }
    } catch {
      x = 0;
      y = 0;
    }
    badge.setAttribute("transform", `translate(${x} ${y})`);
    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = mark.label;
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("r", "7");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", LINK_PATH);
    badge.append(title, circle, path);
    node.append(badge);
  }
}
