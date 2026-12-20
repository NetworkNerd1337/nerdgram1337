import { flowchartStatements } from "../../../server/src/diagramLint.ts";
import { metaTextForNode, type NodeMeta } from "./nodeMeta";
import { centerViewOn, type Point, type Size } from "./viewTransform";

export { centerViewOn };

export type NodeMatch = {
  id: string;
  label: string;
};

const IP = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

/**
 * Every node of a flowchart with the label it is drawn with, in the order they
 * first appear. Read from the same statements the IP labels and lenses use, so
 * `A[x] --> B[y]`, chains, `&` groups, and `-- text -->` links all count. The
 * first shape written for an id gives its label, as in Mermaid.
 */
export function flowchartNodes(source: string): NodeMatch[] {
  const statements = flowchartStatements(source);
  if (!statements) return [];
  const labels = new Map<string, string>();
  for (const statement of statements) {
    for (const group of statement.groups) {
      for (const node of group) {
        const shape = node.shape;
        const written =
          shape && shape.labelFrom != null && shape.labelTo != null
            ? cleanLabel(source.slice(shape.labelFrom, shape.labelTo))
            : "";
        const current = labels.get(node.id);
        if (current === undefined || (current === node.id && written)) {
          labels.set(node.id, written || node.id);
        }
      }
    }
  }
  return [...labels.entries()].map(([id, label]) => ({ id, label }));
}

/** `"Core"`, `` "`**Core**`" ``, and `Core<br/>switch` read as the words shown. */
function cleanLabel(raw: string): string {
  let text = raw.trim();
  const quoted = /^"([\s\S]*)"$/.exec(text);
  if (quoted) text = (quoted[1] ?? "").trim();
  const markdown = /^`([\s\S]*)`$/.exec(text);
  if (markdown) text = (markdown[1] ?? "").replace(/[*_]/g, "").trim();
  return text.replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
}

export function matchNodes(nodes: readonly NodeMatch[], query: string, meta: readonly NodeMeta[] = []): NodeMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return nodes.filter((node) => {
    const extra = metaTextForNode(node.label, node.id, meta);
    const haystack = `${node.id} ${node.label} ${extra}`.toLowerCase();
    if (haystack.includes(needle)) return true;
    const ips = haystack.match(IP) ?? [];
    return ips.some((ip) => ip.includes(needle));
  });
}

/** Keys while the node search box is open. Closed, Present keeps Escape for leaving. */
export function nodeFindKey(
  event: { key: string; shiftKey?: boolean },
  open: boolean,
): "close" | "next" | "prev" | "ignore" {
  if (!open) return "ignore";
  if (event.key === "Escape") return "close";
  if (event.key === "ArrowDown" || (event.key === "Enter" && !event.shiftKey)) return "next";
  if (event.key === "ArrowUp" || (event.key === "Enter" && event.shiftKey)) return "prev";
  return "ignore";
}

export function stepMatch(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (index + delta + count) % count;
}

/** Diagram-center point of a node whose SVG transform is a top-left-relative center. */
export function nodePointInDiagram(translate: Point, content: Size): Point {
  return { x: translate.x - content.width / 2, y: translate.y - content.height / 2 };
}

export function nodeFindShortcut(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean },
  codeEditor: boolean,
): "open" | "ignore" {
  if (codeEditor) return "ignore";
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "f") return "open";
  return "ignore";
}
