import type { TraceHop } from "../../../server/src/routing/trace.ts";

/** Mermaid numbers the second parallel edge `2`, then `3`. Tag and path order stay 0-based. */
export function mermaidEdgeIndex(order: number): number {
  return order <= 0 ? 0 : order + 1;
}

export function previewNode(root: ParentNode, id: string): Element | null {
  return [...root.querySelectorAll(".node")].find((node) => node.id.includes(`flowchart-${id}-`)) ?? null;
}

export function previewEdge(root: ParentNode, from: string, to: string, n: number): Element | null {
  const needle = `L_${from}_${to}_${mermaidEdgeIndex(n)}`;
  return (
    [...root.querySelectorAll("[id]")].find((element) => element.id === needle || element.id.endsWith(`-${needle}`)) ??
    null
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
    const mark = previewEdge(root, edge.from, edge.to, n);
    const onPath = tracedEdges.has(`${edge.from}>${edge.to}#${n}`);
    mark?.classList.add(onPath ? "is-traced" : "is-untraced");
    if (mark?.parentElement && mark.parentElement !== root) {
      mark.parentElement.classList.add(onPath ? "is-traced" : "is-untraced");
    }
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
