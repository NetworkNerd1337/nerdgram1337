import elkLayouts from "@mermaid-js/layout-elk";
import { handDrawn } from "@mermaid-js/plugin-hand-drawn";
import mermaid from "mermaid";

/**
 * Mermaid in this Node process. Mermaid 13 needs no DOM, so the server parses
 * and draws diagrams here, with the same plugins the editor registers: ELK
 * layouts and the hand-drawn look.
 */

let ready: Promise<void> | null = null;

export async function nodeMermaid(): Promise<typeof mermaid> {
  ready ??= Promise.resolve(mermaid.registerPlugins([handDrawn, elkLayouts])).catch((error: unknown) => {
    ready = null;
    throw error;
  });
  await ready;
  return mermaid;
}
