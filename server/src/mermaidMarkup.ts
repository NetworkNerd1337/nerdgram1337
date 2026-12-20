/**
 * Where Mermaid puts flowchart ids in a drawn SVG.
 *
 * This is the one place that knows the markup. The editor preview, Present,
 * side-by-side compare, link badges, and the headless renderer all ask it.
 *
 * Two shapes are matched, so a Mermaid upgrade does not break a lookup:
 * - Mermaid 12: a node is `g.node` with `id="<render>-flowchart-<id>-<n>"`.
 *   A link is `path.flowchart-link` with `id="<render>-L_<from>_<to>_<i>"` and
 *   `data-id="L_<from>_<to>_<i>"`. An edge label is `g.edgeLabel` with the
 *   `data-id` on its inner `g.label`.
 * - Mermaid 13: a node is `g.node` with `data-id="<id>"` and no element id.
 *   A link is `g.edge.flowchart-link` with `data-id`, holding its path.
 *   An edge label is `g.edgeLabel` with its own `data-id`.
 *
 * `<i>` is Mermaid's parallel-link counter: the first link between a pair is
 * `0`, the second `2`, then `3` (see `mermaidEdgeIndex` in diagramLayers.ts).
 *
 * Self-contained on purpose: the renderer passes `mermaidMarkup`'s source
 * text into the headless browser page, so it may not call anything outside
 * itself. Call it once and use the returned helpers.
 */

export type MermaidMarkupElement = {
  getAttribute(name: string): string | null;
  querySelector(selector: string): MermaidMarkupElement | null;
  parentElement: MermaidMarkupElement | null;
  classList?: { contains(name: string): boolean };
};

export type MermaidMarkupRoot = {
  querySelectorAll(selector: string): ArrayLike<MermaidMarkupElement>;
};

export type MermaidEdgeRef = { from: string; to: string; n: number };

export type MermaidMarkup = {
  /** `L_<from>_<to>_<i>` for the `n`th (0-based) link between the pair, in source order. */
  edgeId(from: string, to: string, n: number): string;
  /** True when a `g.node` element draws the flowchart node `id`. */
  isNode(element: MermaidMarkupElement, id: string): boolean;
  /** The drawn flowchart node, or null. `sw` does not match `sw-1`. */
  findNode<T extends MermaidMarkupElement>(root: { querySelectorAll(selector: string): ArrayLike<T> }, id: string): T | null;
  /**
   * The flowchart node id a `g.node` draws. With `known`, the longest known id
   * that fits wins, so `Site` does not take a click on `Core-Site`.
   */
  nodeIdOf(element: MermaidMarkupElement, known: readonly string[]): string | null;
  /** Every element that draws a flowchart link: the path in Mermaid 12, the group in Mermaid 13. */
  edges<T extends MermaidMarkupElement>(root: { querySelectorAll(selector: string): ArrayLike<T> }): T[];
  /** The drawn link for the `n`th link between `from` and `to`, or null. */
  findEdge<T extends MermaidMarkupElement>(
    root: { querySelectorAll(selector: string): ArrayLike<T> },
    from: string,
    to: string,
    n: number,
  ): T | null;
  /** The `g.edgeLabel` for that link, or null. */
  findEdgeLabel<T extends MermaidMarkupElement>(
    root: { querySelectorAll(selector: string): ArrayLike<T> },
    from: string,
    to: string,
    n: number,
  ): T | null;
  /** The `L_…` id an element carries, from `data-id` or its element id, or "". */
  edgeIdOf(element: MermaidMarkupElement): string;
  /** True when an element's `L_…` id names `edgeId` (render prefix ignored). */
  edgeIdIs(element: MermaidMarkupElement, edgeId: string): boolean;
};

export function mermaidMarkup(): MermaidMarkup {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const list = <T>(items: ArrayLike<T>): T[] => Array.from(items);
  const suffixIs = (value: string, needle: string) => value === needle || value.endsWith(`-${needle}`);
  const nodePattern = (id: string) => new RegExp(`(?:^|-)${escape(`flowchart-${id}-`)}\\d+$`);
  const edgeIndex = (n: number) => (!Number.isInteger(n) || n <= 0 ? 0 : n + 1);

  const isNode = (element: MermaidMarkupElement, id: string): boolean => {
    if (!id) return false;
    if (element.getAttribute("data-id") === id) return true;
    return nodePattern(id).test(element.getAttribute("id") ?? "");
  };

  const edgeIdOf = (element: MermaidMarkupElement): string => {
    const dataId = element.getAttribute("data-id") ?? "";
    if (/^L[_-]/.test(dataId)) return dataId;
    const raw = element.getAttribute("id") ?? "";
    const at = raw.search(/(?:^|-)L_/);
    if (at < 0) return "";
    return raw.slice(raw[at] === "-" ? at + 1 : at);
  };

  const edgeIdIs = (element: MermaidMarkupElement, edgeId: string): boolean => {
    if (!edgeId) return false;
    if (suffixIs(element.getAttribute("data-id") ?? "", edgeId)) return true;
    return suffixIs(element.getAttribute("id") ?? "", edgeId);
  };

  const edges = <T extends MermaidMarkupElement>(root: { querySelectorAll(selector: string): ArrayLike<T> }): T[] => {
    const found = list(root.querySelectorAll(".flowchart-link"));
    // Mermaid 13 puts the class on the group and on nothing inside it.
    return found.filter((element) => {
      const parent = element.parentElement;
      return !(parent && parent.classList?.contains("flowchart-link"));
    });
  };

  return {
    edgeId: (from, to, n) => `L_${from}_${to}_${edgeIndex(n)}`,
    isNode,
    findNode: (root, id) => list(root.querySelectorAll(".node")).find((element) => isNode(element, id)) ?? null,
    nodeIdOf: (element, known) => {
      const dataId = element.getAttribute("data-id");
      if (dataId && (known.length === 0 || known.includes(dataId))) return dataId;
      const raw = element.getAttribute("id") ?? "";
      if (!raw && !dataId) return null;
      if (raw && known.includes(raw)) return raw;
      const hits = known.filter((id) => isNode(element, id));
      hits.sort((left, right) => right.length - left.length);
      if (hits[0]) return hits[0];
      if (dataId) return dataId;
      const generic = /(?:^|-)flowchart-(.+)-\d+$/.exec(raw);
      return generic?.[1] ?? null;
    },
    edges,
    findEdge: (root, from, to, n) => {
      const needle = `L_${from}_${to}_${edgeIndex(n)}`;
      const drawn = edges(root).find((element) => edgeIdIs(element, needle));
      if (drawn) return drawn;
      return list(root.querySelectorAll("path[id]")).find((element) => suffixIs(element.getAttribute("id") ?? "", needle)) ?? null;
    },
    findEdgeLabel: (root, from, to, n) => {
      const needle = `L_${from}_${to}_${edgeIndex(n)}`;
      return (
        list(root.querySelectorAll("g.edgeLabel")).find((label) => {
          if (suffixIs(label.getAttribute("data-id") ?? "", needle)) return true;
          const marked = label.querySelector("[data-id]");
          return suffixIs(marked?.getAttribute("data-id") ?? "", needle);
        }) ?? null
      );
    },
    edgeIdOf,
    edgeIdIs,
  };
}
