import { mermaidEdgeIndex } from "../../../server/src/diagramLayers.ts";

/** Find a rendered flowchart node. Mermaid ids look like `<render>-flowchart-<id>-<n>`. */
export function previewNode(root: ParentNode, id: string): Element | null {
  return [...root.querySelectorAll(".node")].find((node) => node.id.includes(`flowchart-${id}-`)) ?? null;
}

/** Find a rendered edge. Tag `#n` is source order; the SVG id uses Mermaid's counter. */
export function previewEdge(root: ParentNode, from: string, to: string, n: number): Element | null {
  const needle = `L_${from}_${to}_${mermaidEdgeIndex(n)}`;
  return (
    [...root.querySelectorAll("[id]")].find((element) => element.id === needle || element.id.endsWith(`-${needle}`)) ??
    null
  );
}

export function clearPreviewClass(root: ParentNode, name: string): void {
  root.querySelectorAll(`.${name}`).forEach((element) => element.classList.remove(name));
}
