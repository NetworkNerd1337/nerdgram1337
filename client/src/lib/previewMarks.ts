import { mermaidEdgeIndex } from "../../../server/src/diagramLayers.ts";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Mermaid node ids look like `<render>-flowchart-<id>-<n>`. `sw` must not match `sw-1`. */
export function previewNode(root: ParentNode, id: string): Element | null {
  const pattern = new RegExp(`(?:^|-)${escapeRegExp(`flowchart-${id}-`)}\\d+$`);
  return [...root.querySelectorAll(".node")].find((node) => pattern.test(node.id)) ?? null;
}

export function edgeIdNeedle(from: string, to: string, n: number): string {
  return `L_${from}_${to}_${mermaidEdgeIndex(n)}`;
}

/** The edge path only. The parent `g.edgePaths` is shared by every link. */
export function previewEdge(root: ParentNode, from: string, to: string, n: number): Element | null {
  const needle = edgeIdNeedle(from, to, n);
  return (
    [...root.querySelectorAll("path[id]")].find((element) => element.id === needle || element.id.endsWith(`-${needle}`)) ??
    null
  );
}

/** Mermaid puts `data-id` on the inner `g.label` of each `g.edgeLabel`. */
export function previewEdgeLabel(root: ParentNode, from: string, to: string, n: number): Element | null {
  const needle = edgeIdNeedle(from, to, n);
  return (
    [...root.querySelectorAll("g.edgeLabel")].find((label) => {
      const marked = label.querySelector("[data-id]");
      const dataId = marked?.getAttribute("data-id") ?? label.getAttribute("data-id") ?? "";
      return dataId === needle || dataId.endsWith(`-${needle}`);
    }) ?? null
  );
}

export function clearPreviewClass(root: ParentNode, name: string): void {
  root.querySelectorAll(`.${name}`).forEach((element) => element.classList.remove(name));
}
