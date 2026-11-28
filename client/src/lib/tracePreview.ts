import type { TraceHop } from "../../../server/src/routing/trace.ts";

/** Mermaid numbers the second parallel edge `2`, then `3`. Tag and path order stay 0-based. */
export function mermaidEdgeIndex(order: number): number {
  return order <= 0 ? 0 : order + 1;
}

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

export function previewEdge(root: ParentNode, from: string, to: string, n: number): Element | null {
  const needle = edgeIdNeedle(from, to, n);
  return (
    [...root.querySelectorAll("path[id]")].find((element) => element.id === needle || element.id.endsWith(`-${needle}`)) ??
    null
  );
}

/** The label group for one edge. Mermaid puts `data-id` on the inner `g.label`. */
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

export function clearTraceClasses(root: ParentNode): void {
  root.querySelectorAll(".is-traced, .is-untraced").forEach((element) => {
    element.classList.remove("is-traced", "is-untraced");
  });
}

/** Highlight the traced nodes and links. Null clears both classes. */
export function markTrace(
  root: ParentNode,
  nodes: readonly { id: string }[],
  edges: readonly { from: string; to: string }[],
  tracedNodes: ReadonlySet<string> | null,
  tracedEdges: ReadonlySet<string> | null,
): void {
  clearTraceClasses(root);
  if (!tracedNodes || !tracedEdges) return;
  for (const node of nodes) {
    const mark = previewNode(root, node.id);
    mark?.classList.add(tracedNodes.has(node.id) ? "is-traced" : "is-untraced");
  }
  const seen = new Map<string, number>();
  for (const edge of edges) {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    const onPath = tracedEdges.has(`${edge.from}>${edge.to}#${n}`);
    const name = onPath ? "is-traced" : "is-untraced";
    previewEdge(root, edge.from, edge.to, n)?.classList.add(name);
    previewEdgeLabel(root, edge.from, edge.to, n)?.classList.add(name);
  }
}

export function hopsWithNotes(hops: readonly TraceHop[], edges: readonly { from: string; to: string }[]): TraceHop[] {
  return hops.map((hop, index) => {
    if (index === 0 || hop.note) return hop;
    const previous = hops[index - 1];
    if (!previous) return hop;
    const joined = edges.some(
      (edge) =>
        (edge.from === previous.nodeId && edge.to === hop.nodeId) ||
        (edge.to === previous.nodeId && edge.from === hop.nodeId),
    );
    return joined ? hop : { ...hop, note: "No link is drawn for this hop." };
  });
}
