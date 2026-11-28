import type { AstFacts } from "../../../server/src/diagramLint.ts";
import { edgeKey, type TraceHop } from "../../../server/src/routing/trace.ts";
import { parseDiagram } from "./frontMatter";
import { readLayerChoice, shownFor } from "./layerPreview";
import { flowchartNodes } from "./nodeFind";
import { previewEdge, previewEdgeLabel, previewNode } from "./previewMarks";

export function clearTraceClasses(root: ParentNode): void {
  root.querySelectorAll(".is-traced, .is-untraced").forEach((element) => {
    element.classList.remove("is-traced", "is-untraced");
  });
}

/**
 * Links the current layer view still shows. Null when layers are off or the
 * choice is All, so the link walk uses every drawn link.
 */
export function shownTraceLinks(
  source: string,
  path: string,
  edges: readonly { from: string; to: string }[],
): Set<string> | null {
  if (parseDiagram(source).layers !== true) return null;
  const choice = readLayerChoice(path);
  if (choice.kind === "all") return null;
  const facts: AstFacts = {
    kind: "flowchart",
    nodes: flowchartNodes(source).map((node) => ({ id: node.id, label: node.label })),
    edges: [...edges],
  };
  const shown = shownFor(source, facts, choice);
  if (!shown) return null;
  return new Set(shown.edges.map((edge) => edgeKey(edge.from, edge.to, edge.n)));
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
