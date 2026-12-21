/**
 * Markmap 1.x for the Config explorer and the cable map Hierarchy view.
 *
 * Both views build the tree themselves, with their own node ids, instead of
 * writing Markdown for Markmap to parse. A label is plain text: Markmap draws
 * it as SVG text, so nothing in a label is read as Markdown or HTML.
 */

import type { FontStyle, MarkmapNode, Measurer, Primitive, Theme } from "@markmap/core";
import type { Markmap, ViewOptions } from "@markmap/view";
import { resolvedThemeColor } from "./configMapTheme";

/** One node of a map, as the views build it. */
export type MapItem = {
  id: string;
  label: string;
  /** Drawn bold, as a search hit is. */
  strong?: boolean;
  children: MapItem[];
};

/** Resolved colors and font for one map. Resolved values keep an export self-contained. */
export type MapLook = {
  /** Node colors by depth. */
  palette: string[];
  ink: string;
  /** Lines between nodes. */
  line: string;
  bg: string;
  /** Inside of an open fold circle. */
  toggleBg: string;
  font: string;
};

const FALLBACK_PALETTE = ["#2f6f8f", "#1e5c86", "#2a6a4a", "#8a5a12", "#1c2420"];

export function toMarkmapTree(item: MapItem): MarkmapNode {
  const text = { type: "text" as const, value: item.label };
  return {
    id: item.id,
    type: "heading",
    content: item.strong ? [{ type: "strong", children: [text] }] : [text],
    notes: [],
    data: {},
    children: item.children.map(toMarkmapTree),
  };
}

/** Ids of every node in pre-order, for tests and for picking a fold level. */
export function mapItemIds(item: MapItem): string[] {
  return [item.id, ...item.children.flatMap(mapItemIds)];
}

/**
 * The root takes the second palette color, its children the third, and so on.
 * Markmap 0.18 counted the root as depth 1, so this keeps the colors people know.
 */
export function depthColor(palette: readonly string[], depth: number): string {
  const list = palette.length ? palette : FALLBACK_PALETTE;
  return list[(depth + 1) % list.length] ?? list[0] ?? FALLBACK_PALETTE[0];
}

/**
 * Expand level as the toolbar shows it: 1 is the root alone, 2 adds its
 * children. Markmap 1.x folds nodes at `foldLevel` and deeper, with the root at 0.
 */
export function foldLevelFor(expandLevel: number): number {
  return Math.max(0, Math.floor(expandLevel) - 1);
}

export function mapLook(palette: string[], root?: Element): MapLook {
  return {
    palette,
    ink: resolvedThemeColor("--ink", "#1c2420", root),
    line: resolvedThemeColor("--line", "#8aa090", root),
    bg: resolvedThemeColor("--bg", "#f3f6f4", root),
    toggleBg: resolvedThemeColor("--bg-elevated", "#ffffff", root),
    font: resolvedThemeColor("--font-sans", "system-ui, sans-serif", root),
  };
}

const BRANCH = "var(--mm-branch-0)";

/** Swap the theme's one branch color for `color`, in a primitive list and its groups. */
export function recolorPrimitives(list: readonly Primitive[], color: string): Primitive[] {
  return list.map((item) => {
    const next = { ...item } as Primitive & { stroke?: string; fill?: string; children?: Primitive[] };
    if (next.stroke === BRANCH) next.stroke = color;
    if (next.fill === BRANCH) next.fill = color;
    if (Array.isArray(next.children)) next.children = recolorPrimitives(next.children, color);
    return next;
  });
}

/**
 * The classic Markmap look (underlined labels, curved lines, fold circles),
 * colored by depth with the app palette, and with the app's colors and font.
 * `base` is the classic theme with one branch color, so every branch-colored
 * primitive carries `var(--mm-branch-0)` and can be recolored.
 */
export function nerdgramTheme(base: Theme, look: MapLook): Theme {
  return {
    ...base,
    name: "nerdgram",
    options: undefined,
    configure: undefined,
    tokens: { ...base.tokens, "mm-text": look.ink, "mm-bg": look.bg, "mm-toggle-bg": look.toggleBg },
    // The app resolves light or dark itself and rebuilds the map when it changes.
    darkTokens: undefined,
    font: { ...base.font, family: look.font },
    node: {
      ...base.node,
      render: (node, box, ctx) => recolorPrimitives(base.node.render(node, box, ctx), depthColor(look.palette, ctx.depth)),
    },
    edge: {
      render: (from, to, ctx) => recolorPrimitives(base.edge.render(from, to, ctx), look.line),
    },
  };
}

/**
 * Canvas text measurement, or an estimate where there is no canvas (tests).
 * The estimate only has to keep labels from overlapping.
 */
export function textMeasurer(): Measurer {
  const context = typeof document === "undefined" ? null : canvasContext();
  if (context) {
    return {
      measure(text: string, font: FontStyle) {
        context.font = `${font.style} ${font.weight} ${font.size}px ${font.family}`;
        return context.measureText(text).width;
      },
    };
  }
  return { measure: (text: string, font: FontStyle) => text.length * font.size * 0.6 };
}

function canvasContext(): CanvasRenderingContext2D | null {
  try {
    const context = document.createElement("canvas").getContext("2d");
    return context && typeof context.measureText === "function" ? context : null;
  } catch {
    return null;
  }
}

export type MarkmapEngine = {
  Markmap: typeof Markmap;
  theme: (look: MapLook) => Theme;
  /** A standalone SVG of what the map shows, with the colors written in. */
  toSvg: (map: Markmap) => string;
};

let engine: Promise<MarkmapEngine> | null = null;

/** Load Markmap once. It is bundled with the app and loads nothing from the network. */
export function loadMarkmap(): Promise<MarkmapEngine> {
  engine ??= Promise.all([import("@markmap/view"), import("@markmap/render")]).then(([view, render]) => {
    const base = render.createClassicTheme({ color: ["#000000"] });
    return {
      Markmap: view.Markmap,
      theme: (look: MapLook) => nerdgramTheme(base, look),
      toSvg: (map: Markmap) => {
        const result = map.result;
        if (!result) return "";
        const tokens = render.themeTokens(result.theme);
        return inlineMarkmapTokens(render.toSVGString(result, { background: true, padding: 24 }), (paint) => render.resolvePaint(paint, tokens));
      },
    };
  });
  return engine;
}

/**
 * Write each `var(--mm-…)` in an exported map as its value and drop the token
 * stylesheet, so a PNG, a PDF, or a file opened elsewhere keeps its colors.
 * `resolve` gives a paint's value, or undefined when it has none.
 */
export function inlineMarkmapTokens(svg: string, resolve: (paint: string) => string | undefined): string {
  const withoutTokens = svg.replace(/<style>[^<]*<\/style>/, "");
  return withoutTokens.replace(/var\(--mm-[\w-]+(?:,[^()]*)?\)/g, (paint) => resolve(paint) ?? "currentColor");
}

/** Maps on screen, by their svg, so an export can ask the engine for clean markup. */
const liveMaps = new WeakMap<SVGSVGElement, { map: Markmap; engine: MarkmapEngine }>();

/** A standalone SVG of the map drawn in `svg`, or null when `svg` shows no map. */
export function liveMapSvg(svg: Element | null): string | null {
  if (!(svg instanceof SVGSVGElement)) return null;
  const live = liveMaps.get(svg);
  const markup = live ? live.engine.toSvg(live.map) : "";
  return markup || null;
}

export type CreateMapOptions = {
  look: MapLook;
  expandLevel: number;
  duration?: number;
  /** Folded node ids to restore in place of `expandLevel`, as when Present opens the map the page shows. */
  foldedIds?: Iterable<string>;
  /**
   * Abort when the caller no longer wants this map, such as an effect that was cleaned up.
   * Every map on one svg shares its zoom listeners, so destroying a map that was built late
   * would take zoom and pan away from the map that replaced it. An aborted call builds nothing.
   */
  signal?: AbortSignal;
};

/** The error an aborted `createMarkmap` throws. */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function stopIfAborted(signal: AbortSignal | undefined): void {
  if (!signal?.aborted) return;
  const error = new Error("The map was replaced before it was drawn.");
  error.name = "AbortError";
  throw error;
}

/** Show `item` in `svg`. Fit is left to the caller, which knows when the box has a size. */
export async function createMarkmap(svg: SVGSVGElement, item: MapItem, options: CreateMapOptions): Promise<{ map: Markmap; engine: MarkmapEngine }> {
  const loaded = await loadMarkmap();
  // Measure labels in the app font, not a fallback the canvas used before the font arrived.
  await document.fonts?.ready?.catch(() => undefined);
  stopIfAborted(options.signal);
  const viewOptions: ViewOptions = {
    theme: loaded.theme(options.look),
    measurer: textMeasurer(),
    foldLevel: foldLevelFor(options.expandLevel),
    duration: options.duration ?? 160,
    wrapWidth: 360,
    fitPadding: 16,
    highlight: false,
  };
  const map = loaded.Markmap.create(svg, toMarkmapTree(item), viewOptions);
  // d3-zoom reads `svg.width.baseVal` by default, which throws for a CSS-sized
  // svg before it resolves. The layout box is the same size and always a number.
  map.zoomBehavior.extent(function extent(this: Element) {
    const box = this.getBoundingClientRect();
    return [
      [0, 0],
      [Math.max(1, box.width), Math.max(1, box.height)],
    ];
  });
  if (options.foldedIds) map.setFoldedIds(options.foldedIds, { animate: false });
  liveMaps.set(svg, { map, engine: loaded });
  return { map, engine: loaded };
}

let viewWatchers = 0;

/** What the user did to a map since its last fit. */
export type UserView = {
  /** True once the user zoomed, panned, or folded since `settle`. */
  moved: () => boolean;
  /** Call after a fit: the view is the app's again. */
  settle: () => void;
  /** Note a change the user asked for that is not a gesture, such as a zoom button. */
  mark: () => void;
  stop: () => void;
};

/**
 * Track whether the user moved the view (wheel, drag, pinch) or opened or closed a branch.
 * A resize refits the map only while they have not, so expanding a node never shrinks
 * the whole tree back into the box.
 */
export function watchUserView(map: Markmap): UserView {
  let moved = false;
  const name = `start.nerdgram${++viewWatchers}`;
  // Only gestures carry a source event. A fit or a zoom button does not.
  map.zoomBehavior.on(name, (event: { sourceEvent?: unknown }) => {
    if (event.sourceEvent) moved = true;
  });
  const stopFold = map.on("fold", () => {
    moved = true;
  });
  return {
    moved: () => moved,
    settle: () => {
      moved = false;
    },
    mark: () => {
      moved = true;
    },
    stop: () => {
      map.zoomBehavior.on(name, null);
      stopFold();
    },
  };
}

/** The id of the node under a click, if any. */
export function nodeIdAt(map: Markmap, clientX: number, clientY: number): string | null {
  const [x, y] = map.layoutPoint(clientX, clientY);
  const hit = map.hitAt(x, y);
  if (!hit || hit.kind === "toggle" || hit.kind === "link") return null;
  return hit.nodeId ?? null;
}
