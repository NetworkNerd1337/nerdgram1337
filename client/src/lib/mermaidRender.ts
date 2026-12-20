import elkLayouts from "@mermaid-js/layout-elk";
import gridLayouts from "@mermaid-js/layout-grid";
import tidyTreeLayouts from "@mermaid-js/layout-tidy-tree";
import { handDrawn } from "@mermaid-js/plugin-hand-drawn";
import { math } from "@mermaid-js/plugin-math";
import mermaid from "mermaid";
import { padEdgeLabelSvg } from "../../../server/src/edgeLabelPadding.ts";
import { relayoutHubSvg } from "../../../server/src/hubLayout.ts";
import { STATIC_COLOR_OUTPUT } from "./exportSvg";
import { diagramInitConfig, FALLBACK_THEME, withNodeLabelRoom } from "./frontMatter";
import { stripDangerousSvgUrls } from "./svgClickUrls";

let renderSeq = 0;
let chain: Promise<unknown> = Promise.resolve();
let plugins: Promise<void> | null = null;

/**
 * Mermaid 13 ships these as plugins: the hand-drawn look, TeX math (built in
 * on Mermaid 12), and the ELK, grid, and tidy-tree layouts. Register them
 * once. They are bundled into the build, and math loads its typesetter
 * chunk only for a diagram with `$$…$$`.
 */
function registerPlugins(): Promise<void> {
  plugins ??= Promise.resolve(mermaid.registerPlugins([handDrawn, math, elkLayouts, gridLayouts, tidyTreeLayouts])).catch((error: unknown) => {
    plugins = null;
    throw error;
  });
  return plugins;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const ready = async () => {
    await registerPlugins();
    return task();
  };
  const run = chain.then(ready, ready);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Mermaid parks a temporary SVG on document.body. Drop it after every render. */
function removeMermaidTemp(id: string): void {
  if (typeof document === "undefined") return;
  for (const elementId of [id, `d${id}`, `i${id}`]) {
    document.getElementById(elementId)?.remove();
  }
}

function padRenderedSvg(svg: string): string {
  return stripDangerousSvgUrls(padEdgeLabelSvg(svg));
}

function initializeFor(code: string, fallbackTheme: string): void {
  const config = withNodeLabelRoom(diagramInitConfig(code, fallbackTheme));
  mermaid.initialize(config as Parameters<typeof mermaid.initialize>[0]);
}

export async function parseMermaid(code: string): Promise<void> {
  const inspected = await inspectMermaid(code);
  if (!inspected.ok) throw inspected.error instanceof Error ? inspected.error : new Error(String(inspected.error));
}

export type MermaidInspection =
  | { ok: true; diagram: unknown }
  | { ok: false; error: unknown };

/**
 * Parse the diagram text Mermaid received, without trimming, so a failure's
 * line and column refer to the editor buffer. `diagram` is Mermaid's parsed
 * model, from `mermaid.prepare`.
 */
export async function inspectMermaid(code: string): Promise<MermaidInspection> {
  return enqueue(async () => {
    if (!code.trim()) {
      return { ok: false, error: new Error("Paste Mermaid markdown to render a diagram.") };
    }
    initializeFor(code, FALLBACK_THEME);
    try {
      const diagram = await mermaid.prepare(code);
      return { ok: true, diagram };
    } catch (error) {
      return { ok: false, error };
    }
  });
}

/**
 * Render a copy for export. Colors are written out rather than left as CSS
 * variables, so svg2pdf, a drawing program, and an image viewer show them.
 */
export async function renderForExport(
  code: string,
  fallbackTheme: string = FALLBACK_THEME,
): Promise<string> {
  return enqueue(async () => {
    const trimmed = code.trim();
    if (!trimmed) throw new Error("Nothing to export yet.");
    initializeFor(trimmed, fallbackTheme);
    const id = `nerdgram-export-${++renderSeq}`;
    try {
      const { svg } = await mermaid.render(id, trimmed, { config: STATIC_COLOR_OUTPUT });
      return relayoutHubSvg(padRenderedSvg(svg), code);
    } finally {
      removeMermaidTemp(id);
    }
  });
}

/** Render for the HTML share file. Mermaid 13 labels are SVG text, so this is the export render. */
export async function renderForShare(
  code: string,
  fallbackTheme: string = FALLBACK_THEME,
): Promise<string> {
  return renderForExport(code, fallbackTheme);
}

/**
 * Render a diagram. `fallbackTheme` is used only when the file does not set
 * `config.theme` (or a diagram-type theme). Front matter and `%%{init}%%`
 * are applied by initializing with that config before `mermaid.render`, so a
 * file theme wins over the app fallback.
 */
export async function renderMermaid(
  code: string,
  fallbackTheme: string = FALLBACK_THEME,
): Promise<{ svg: string; id: string }> {
  return enqueue(async () => {
    const trimmed = code.trim();
    if (!trimmed) {
      throw new Error("Paste Mermaid markdown to render a diagram.");
    }
    initializeFor(trimmed, fallbackTheme);
    const id = `nerdgram-${++renderSeq}`;
    try {
      const { svg } = await mermaid.render(id, trimmed);
      return { svg: relayoutHubSvg(padRenderedSvg(svg), code), id };
    } finally {
      removeMermaidTemp(id);
    }
  });
}
