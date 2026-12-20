import elkLayouts from "@mermaid-js/layout-elk";
import gridLayouts from "@mermaid-js/layout-grid";
import tidyTreeLayouts from "@mermaid-js/layout-tidy-tree";
import { handDrawn } from "@mermaid-js/plugin-hand-drawn";
import { math } from "@mermaid-js/plugin-math";
import mermaid from "mermaid";

/**
 * Mermaid in this Node process. Mermaid 13 needs no DOM, so the server parses
 * and draws diagrams here, with the same plugins the editor registers: the
 * hand-drawn look, TeX math, and the ELK, grid, and tidy-tree layouts. All
 * of them are npm packages bundled with NerdGram. Nothing loads at runtime
 * from the network.
 */

let ready: Promise<void> | null = null;

export async function nodeMermaid(): Promise<typeof mermaid> {
  ready ??= Promise.resolve(mermaid.registerPlugins([handDrawn, math, elkLayouts, gridLayouts, tidyTreeLayouts])).catch((error: unknown) => {
    ready = null;
    throw error;
  });
  await ready;
  return mermaid;
}
