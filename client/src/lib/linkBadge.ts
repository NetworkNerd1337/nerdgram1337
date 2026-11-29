import { clickTargetKind, extractClickLinks, resolveDiagramTarget } from "../../../server/src/diagramLinks.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const LINK_PATH = "M-3.2 1.4h2.1a1.7 1.7 0 0 0 0-3.4H-3.2M3.2-1.4H1.1a1.7 1.7 0 0 0 0 3.4H3.2";

function nodeMatches(element: Element, nodeId: string): boolean {
  if (element.getAttribute("data-id") === nodeId) return true;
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
 * Draw a small link mark on each node whose click target is a library diagram.
 * The mark does not take clicks. Call it again after a render; the previous marks are removed.
 */
export function applyLinkBadges(svg: SVGSVGElement, source: string, sourcePath = ""): void {
  svg.querySelectorAll(".nerdgram-link-badge").forEach((node) => node.remove());
  for (const link of extractClickLinks(source)) {
    if (clickTargetKind(link.target) !== "diagram") continue;
    if (!resolveDiagramTarget(link.target, sourcePath).ok) continue;
    const node = findNode(svg, link.nodeId);
    if (!node) continue;
    const badge = document.createElementNS(SVG_NS, "g");
    badge.setAttribute("class", "nerdgram-link-badge");
    badge.setAttribute("data-node", link.nodeId);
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
    title.textContent = "Linked diagram";
    const circle = document.createElementNS(SVG_NS, "circle");
    circle.setAttribute("r", "7");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", LINK_PATH);
    badge.append(title, circle, path);
    node.append(badge);
  }
}
