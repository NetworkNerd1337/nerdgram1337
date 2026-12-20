import { mermaidMarkup } from "../../../server/src/mermaidMarkup.ts";

const markup = mermaidMarkup();

/** The drawn flowchart node. `sw` must not match `sw-1`. */
export function previewNode(root: ParentNode, id: string): Element | null {
  return markup.findNode(root, id);
}

/** The drawn link only. The parent `g.edgePaths` is shared by every link. */
export function previewEdge(root: ParentNode, from: string, to: string, n: number): Element | null {
  return markup.findEdge(root, from, to, n);
}

/** The `g.edgeLabel` of a link. */
export function previewEdgeLabel(root: ParentNode, from: string, to: string, n: number): Element | null {
  return markup.findEdgeLabel(root, from, to, n);
}

export function clearPreviewClass(root: ParentNode, name: string): void {
  root.querySelectorAll(`.${name}`).forEach((element) => element.classList.remove(name));
}
