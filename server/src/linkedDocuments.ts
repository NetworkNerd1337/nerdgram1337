/**
 * Front matter lists that link a diagram to library documents:
 * `nerdgram.ipPlans`, `nerdgram.cableMaps`, `nerdgram.circuitInventories`, and
 * `nerdgram.rackElevations`.
 * A rename or move of a linked document rewrites these lists in the diagrams
 * that name it. These functions touch no disk.
 */
import { normalizeWorkspacePath, relocateDiagramPath } from "./diagramLinks.js";
import { applyDiagramPatch, parseDiagram, type DiagramPatch } from "./frontMatter.js";

export const LINKED_DOCUMENT_KEYS = ["ipPlans", "cableMaps", "circuitInventories", "rackElevations"] as const;
export type LinkedDocumentKey = (typeof LINKED_DOCUMENT_KEYS)[number];

export type DiagramSource = { path: string; content: string };
export type LinkedDocumentRewrite = { path: string; nextPath: string; content: string };

/** Library paths a diagram links under one key, normalized, in file order. */
export function linkedDocuments(source: string, key: LinkedDocumentKey): string[] {
  return parseDiagram(source)[key].map((path) => normalizeWorkspacePath(path)).filter(Boolean);
}

/**
 * Add linked-document rewrites to the click-link rewrites of a rename or
 * move. A diagram in both lists gets one rewrite with every change.
 */
export function withLinkedDocumentRewrites(
  sources: readonly DiagramSource[],
  rewrites: readonly LinkedDocumentRewrite[],
  from: string,
  to: string,
  isDirectory: boolean,
): LinkedDocumentRewrite[] {
  const byPath = new Map(rewrites.map((rewrite) => [rewrite.path, rewrite]));
  const out = new Map<string, LinkedDocumentRewrite>(byPath);
  for (const file of sources) {
    const path = normalizeWorkspacePath(file.path);
    const base = byPath.get(path)?.content ?? file.content;
    const patch: DiagramPatch = {};
    for (const key of LINKED_DOCUMENT_KEYS) {
      const linked = linkedDocuments(base, key);
      if (linked.length === 0) continue;
      const next = linked.map((item) => relocateDiagramPath(item, from, to, isDirectory));
      if (next.some((item, index) => item !== linked[index])) patch[key] = next;
    }
    if (Object.keys(patch).length === 0) continue;
    const patched = applyDiagramPatch(base, patch);
    if (!patched.ok || patched.source === base) continue;
    out.set(path, {
      path,
      nextPath: byPath.get(path)?.nextPath ?? relocateDiagramPath(path, from, to, isDirectory),
      content: patched.source,
    });
  }
  return [...out.values()].sort((a, b) => a.path.localeCompare(b.path));
}
