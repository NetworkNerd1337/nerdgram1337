import { flowchartStatements } from "./diagramLint.js";
import { parseDiagram } from "./frontMatter.js";

export type HubLayoutMode = "compact" | "radial";

export type Point = { x: number; y: number };

const HUB_MIN_SPOKES = 8;
/** Space between two node boxes in the grid or the rings. */
const GAP = 40;
/** The node size used when the drawing gives none. With GAP, a 200-unit cell. */
const DEFAULT_BOX: Box = { width: 160, height: 160 };

export type Box = { width: number; height: number };

export function readHubLayout(source: string): HubLayoutMode | null {
  const value = parseDiagram(source).hubLayout;
  if (value === "compact" || value === "radial") return value;
  return null;
}

/**
 * Positions for a hub and its leaf neighbors. Compact fills a grid with the
 * hub in the middle. Radial puts the hub at the center of one or more rings.
 * Both stay close to square, and no two boxes of the given size overlap.
 */
export function placeHubSpokes(
  spokeCount: number,
  mode: HubLayoutMode,
  box: Box = DEFAULT_BOX,
): { hub: Point; spokes: Point[] } {
  const raw = mode === "radial" ? placeRadial(spokeCount, box) : placeCompact(spokeCount, box);
  return shiftIntoView(raw);
}

function placeCompact(count: number, box: Box): { hub: Point; spokes: Point[] } {
  const cellX = box.width + GAP;
  const cellY = box.height + GAP;
  // Wide boxes get fewer columns, so the picture, not the grid, is square.
  const cols = Math.max(1, Math.ceil(Math.sqrt(((count + 1) * cellY) / cellX)));
  const rows = Math.max(1, Math.ceil((count + 1) / cols));
  const cells: Point[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      cells.push({ x: col * cellX, y: row * cellY });
    }
  }
  const center = Math.floor(cells.length / 2);
  const hub = cells[center] ?? { x: 0, y: 0 };
  const spokes = cells.filter((_, index) => index !== center).slice(0, count);
  return { hub, spokes };
}

function placeRadial(count: number, box: Box): { hub: Point; spokes: Point[] } {
  // Rings step by the larger side, so a ring clears the hub and the ring
  // inside it. Neighbors on a ring sit a box width apart along the ring.
  const step = Math.max(box.width, box.height) + GAP;
  const spacing = box.width + GAP;
  const spokes: Point[] = [];
  let placed = 0;
  let ring = 0;
  while (placed < count) {
    ring += 1;
    const radius = step * ring;
    const capacity = Math.max(6, Math.floor((2 * Math.PI * radius) / spacing));
    const take = Math.min(capacity, count - placed);
    for (let index = 0; index < take; index += 1) {
      const angle = (2 * Math.PI * index) / take - Math.PI / 2;
      spokes.push({ x: radius * Math.cos(angle), y: radius * Math.sin(angle) });
    }
    placed += take;
  }
  return spreadApart({ hub: { x: 0, y: 0 }, spokes }, box);
}

/** True when two boxes of this size, centered on these points, are closer than GAP. */
function boxesOverlap(a: Point, b: Point, box: Box): boolean {
  return Math.abs(a.x - b.x) < box.width + GAP - 0.5 && Math.abs(a.y - b.y) < box.height + GAP - 0.5;
}

function anyOverlap(points: readonly Point[], box: Box): boolean {
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (boxesOverlap(points[i]!, points[j]!, box)) return true;
    }
  }
  return false;
}

/** Grow the rings from the hub until no two boxes overlap. */
function spreadApart(layout: { hub: Point; spokes: Point[] }, box: Box): { hub: Point; spokes: Point[] } {
  let scale = 1;
  const at = (point: Point): Point => ({ x: point.x * scale, y: point.y * scale });
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (!anyOverlap([layout.hub, ...layout.spokes].map(at), box)) break;
    scale *= 1.1;
  }
  return { hub: at(layout.hub), spokes: layout.spokes.map(at) };
}

function shiftIntoView(layout: { hub: Point; spokes: Point[] }): { hub: Point; spokes: Point[] } {
  const points = [layout.hub, ...layout.spokes];
  let minX = Infinity;
  let minY = Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
  }
  const dx = 160 - minX;
  const dy = 160 - minY;
  const move = (point: Point): Point => ({ x: point.x + dx, y: point.y + dy });
  return { hub: move(layout.hub), spokes: layout.spokes.map(move) };
}

export function boundsAspect(points: readonly Point[]): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const width = Math.max(1, maxX - minX);
  const height = Math.max(1, maxY - minY);
  return Math.max(width, height) / Math.min(width, height);
}

type GraphEdge = { from: string; to: string };

function parseGraph(body: string): { nodes: Set<string>; edges: GraphEdge[] } {
  const nodes = new Set<string>();
  const edges: GraphEdge[] = [];
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("%%") || trimmed.startsWith("classDef") || trimmed.startsWith("class ") || trimmed.startsWith("click ")) {
      continue;
    }
    const declared = trimmed.match(/^([A-Za-z_][\w-]*)\s*(?:\[|\(|\{)/);
    if (declared?.[1]) nodes.add(declared[1]);
    const linked = trimmed.match(
      /^([A-Za-z_][\w-]*)\s+(?:-->|---|-\.->|==>|--o|--x)\s*(?:\|"[^"]*"\|)?\s*([A-Za-z_][\w-]*)\s*$/,
    );
    if (linked?.[1] && linked[2]) {
      nodes.add(linked[1]);
      nodes.add(linked[2]);
      edges.push({ from: linked[1], to: linked[2] });
    }
  }
  return { nodes, edges };
}

/** Leaf neighbors of the busiest node. Zero when the diagram has no edges. */
export function hubLeafCount(source: string): number {
  const graph = parseGraph(parseDiagram(source).body);
  return hubShape(graph.nodes, graph.edges, 1)?.spokes.length ?? 0;
}

/**
 * True when Compact grid or Radial rings would move this diagram: a hub with
 * enough leaves, and nothing else in the drawing.
 */
export function hubLayoutApplies(source: string): boolean {
  const graph = parseGraph(parseDiagram(source).body);
  const shape = hubAndSpokes(graph.nodes, graph.edges);
  return shape !== null && onlyHubAndLeaves(source, shape);
}

function hubAndSpokes(nodes: Set<string>, edges: readonly GraphEdge[]): { hub: string; spokes: string[] } | null {
  return hubShape(nodes, edges, HUB_MIN_SPOKES);
}

function hubShape(nodes: Set<string>, edges: readonly GraphEdge[], minimum: number): { hub: string; spokes: string[] } | null {
  const degree = new Map<string, number>();
  const neighbors = new Map<string, Set<string>>();
  for (const id of nodes) {
    degree.set(id, 0);
    neighbors.set(id, new Set());
  }
  for (const edge of edges) {
    if (!degree.has(edge.from) || !degree.has(edge.to) || edge.from === edge.to) continue;
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
    neighbors.get(edge.from)?.add(edge.to);
    neighbors.get(edge.to)?.add(edge.from);
  }
  let hub = "";
  let best = 0;
  for (const [id, count] of degree) {
    if (count > best) {
      best = count;
      hub = id;
    }
  }
  if (!hub || best < minimum) return null;
  const spokes = [...(neighbors.get(hub) ?? [])].filter((id) => (degree.get(id) ?? 0) === 1);
  if (spokes.length < minimum) return null;
  return { hub, spokes };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The opening tag of a drawn node: Mermaid 13 `data-id`, or a Mermaid 12 `flowchart-{id}-{n}` id. */
function nodeTagAt(svg: string, nodeId: string): { start: number; end: number } | null {
  const id = escapeRegExp(nodeId);
  const patterns = [
    new RegExp(`<g\\b[^>]*\\bclass="node\\b[^"]*"[^>]*\\bdata-id="${id}"[^>]*>`),
    new RegExp(`<g\\b[^>]*\\bid="[^"]*flowchart-${id}-\\d+"[^>]*>`),
  ];
  for (const pattern of patterns) {
    const found = pattern.exec(svg);
    if (found) return { start: found.index, end: found.index + found[0].length };
  }
  return null;
}

/** The drawn size of a node: its first rect, polygon, circle, or ellipse. Null when there is none. */
function nodeBox(svg: string, nodeId: string): Box | null {
  const at = nodeTagAt(svg, nodeId);
  if (!at) return null;
  const next = svg.indexOf('class="node', at.end);
  const inner = svg.slice(at.end, next < 0 ? at.end + 4000 : next);
  const shape = /<(rect|polygon|circle|ellipse)\b[^>]*>/.exec(inner);
  if (!shape) return null;
  const tag = shape[0];
  const attr = (name: string): number => Number(new RegExp(`\\s${name}="(-?[\\d.]+)"`).exec(tag)?.[1] ?? NaN);
  let width = NaN;
  let height = NaN;
  if (shape[1] === "rect") {
    width = attr("width");
    height = attr("height");
  } else if (shape[1] === "circle") {
    width = height = attr("r") * 2;
  } else if (shape[1] === "ellipse") {
    width = attr("rx") * 2;
    height = attr("ry") * 2;
  } else {
    const values = (/\spoints="([^"]*)"/.exec(tag)?.[1] ?? "").trim().split(/[\s,]+/).map(Number);
    const xs = values.filter((_, index) => index % 2 === 0);
    const ys = values.filter((_, index) => index % 2 === 1);
    if (xs.length > 0 && ys.length > 0 && values.every(Number.isFinite)) {
      width = Math.max(...xs) - Math.min(...xs);
      height = Math.max(...ys) - Math.min(...ys);
    }
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return { width, height };
}

/** The largest drawn box among these nodes, or the default when none is drawn. */
function largestBox(svg: string, ids: readonly string[]): Box {
  let width = 0;
  let height = 0;
  for (const id of ids) {
    const box = nodeBox(svg, id);
    if (!box) continue;
    width = Math.max(width, box.width);
    height = Math.max(height, box.height);
  }
  return width > 0 && height > 0 ? { width, height } : DEFAULT_BOX;
}

function replaceNodeTranslate(svg: string, nodeId: string, point: Point): string {
  const at = nodeTagAt(svg, nodeId);
  if (!at) return svg;
  const tag = svg.slice(at.start, at.end).replace(
    /transform="translate\([^"]*\)"/,
    `transform="translate(${Math.round(point.x)}, ${Math.round(point.y)})"`,
  );
  return svg.slice(0, at.start) + tag + svg.slice(at.end);
}

/**
 * Redraw one hub link as a straight line. Mermaid 13 draws a link as
 * `<g class="edge" data-id="L_…">` holding the line and a separate arrowhead
 * path. The arrowhead would stay at the old spot, so it is dropped; the line
 * ends under the spoke node. Mermaid 12 put `data-id` on the path itself.
 */
function replaceEdge(svg: string, from: string, to: string, d: string): string {
  for (const token of [`L_${from}_${to}_`, `L_${to}_${from}_`]) {
    const at = svg.indexOf(`data-id="${token}`);
    if (at < 0) continue;
    const tagStart = svg.lastIndexOf("<", at);
    const tagEnd = svg.indexOf(">", at);
    if (tagStart < 0 || tagEnd < 0) continue;
    if (svg.startsWith("<path", tagStart)) {
      const tag = svg.slice(tagStart, tagEnd).replace(/\bd="[^"]*"/, `d="${d}"`);
      return svg.slice(0, tagStart) + tag + svg.slice(tagEnd);
    }
    const groupEnd = svg.indexOf("</g>", tagEnd);
    if (groupEnd < 0) continue;
    const inner = svg
      .slice(tagEnd + 1, groupEnd)
      .replace(/<path\b[^>]*\bclass="marker\b[^"]*"[^>]*\/>/g, "")
      .replace(/<path\b[^>]*>/, (path) => path.replace(/\bd="[^"]*"/, `d="${d}"`));
    return svg.slice(0, tagEnd + 1) + inner + svg.slice(groupEnd);
  }
  return svg;
}

/** Move a Mermaid 13 edge label, drawn at absolute coordinates, to the middle of its redrawn link. */
function moveEdgeLabel(svg: string, from: string, to: string, middle: Point): string {
  for (const token of [`L_${from}_${to}_`, `L_${to}_${from}_`]) {
    const found = new RegExp(`<g class="edgeLabel" data-id="${escapeRegExp(token)}\\d+">`).exec(svg);
    if (!found) continue;
    const after = found.index + found[0].length;
    const rect = /^<rect\b[^>]*\bx="(-?[\d.]+)"[^>]*\by="(-?[\d.]+)"[^>]*\bwidth="([\d.]+)"[^>]*\bheight="([\d.]+)"/.exec(svg.slice(after));
    if (!rect) return svg;
    const dx = Math.round(middle.x - (Number(rect[1]) + Number(rect[3]) / 2));
    const dy = Math.round(middle.y - (Number(rect[2]) + Number(rect[4]) / 2));
    const tag = found[0].replace(/>$/, ` transform="translate(${dx}, ${dy})">`);
    return svg.slice(0, found.index) + tag + svg.slice(after);
  }
  return svg;
}

function setViewBox(svg: string, points: readonly Point[], box: Box): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  // Half a box past each outer center, plus the gap, keeps every node inside.
  const padX = box.width / 2 + GAP;
  const padY = box.height / 2 + GAP;
  const x = Math.round(minX - padX);
  const y = Math.round(minY - padY);
  const width = Math.round(maxX - minX + padX * 2);
  const height = Math.round(maxY - minY + padY * 2);
  return svg.replace(/^(<svg\b[^>]*?)viewBox="[^"]+"/, `$1viewBox="${x} ${y} ${width} ${height}"`).replace(
    /^(<svg\b[^>]*?style="[^"]*?)max-width:\s*[0-9.]+px/,
    `$1max-width: ${width}px`,
  );
}

/**
 * True when the drawing is only the hub and its leaves, with no subgraph.
 * The relayout moves those nodes alone, so any other node or subgraph box
 * would stay where the rank layout put it and overlap the grid or rings.
 */
function onlyHubAndLeaves(source: string, shape: { hub: string; spokes: string[] }): boolean {
  if (/^\s*subgraph\b/im.test(parseDiagram(source).body)) return false;
  const statements = flowchartStatements(source);
  if (!statements) return false;
  const allowed = new Set([shape.hub, ...shape.spokes]);
  return statements.every((statement) => statement.groups.every((group) => group.every((node) => allowed.has(node.id))));
}

/**
 * Move a rendered hub-and-spoke flowchart into a compact grid or radial rings.
 * Ordinary diagrams, and files that do not opt in, are returned unchanged.
 */
export function relayoutHubSvg(svg: string, source: string): string {
  const mode = readHubLayout(source);
  if (!mode || !svg.includes("<svg")) return svg;
  const graph = parseGraph(parseDiagram(source).body);
  const shape = hubAndSpokes(graph.nodes, graph.edges);
  if (!shape) return svg;
  // Other nodes and subgraph boxes keep their rank positions, so such a
  // diagram keeps the rank layout rather than draw them over the hub.
  if (!onlyHubAndLeaves(source, shape)) return svg;
  const box = largestBox(svg, [shape.hub, ...shape.spokes]);
  const placed = placeHubSpokes(shape.spokes.length, mode, box);
  const byId = new Map<string, Point>([[shape.hub, placed.hub]]);
  shape.spokes.forEach((id, index) => {
    const point = placed.spokes[index];
    if (point) byId.set(id, point);
  });
  let next = svg;
  for (const [id, point] of byId) next = replaceNodeTranslate(next, id, point);
  for (const spoke of shape.spokes) {
    const from = byId.get(shape.hub);
    const to = byId.get(spoke);
    if (!from || !to) continue;
    next = replaceEdge(next, shape.hub, spoke, `M${Math.round(from.x)},${Math.round(from.y)} L${Math.round(to.x)},${Math.round(to.y)}`);
    next = moveEdgeLabel(next, shape.hub, spoke, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  }
  return setViewBox(next, [...byId.values()], box);
}
