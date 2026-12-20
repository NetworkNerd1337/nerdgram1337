import {
  applyLayer,
  choiceId,
  parseChoiceId,
  parseElementTags,
  type LayerCatalog,
  type LayerChoice,
  type ShownLayer,
} from "../../../server/src/diagramLayers.ts";
import type { CommandContext, PaletteCommand } from "./commands";
import type { AstFacts } from "../../../server/src/diagramLint.ts";
import { clearPreviewClass, previewEdge, previewEdgeLabel, previewNode } from "./previewMarks";
import { applyDiagramPatch, parseDiagram } from "./frontMatter";

/** The localStorage key for stored layer views. Another tab listens for it to follow a pick. */
export const LAYER_VIEW_STORAGE = "nerdgram.layerView";
const STORAGE = LAYER_VIEW_STORAGE;

export function layersPaletteCommand(input: {
  lockMessage: string | null;
  readOnly: boolean;
  onToggle: () => void;
}): PaletteCommand {
  return {
    id: "editor.toggleLayers",
    title: "Toggle layers",
    section: "Editor",
    keywords: ["layer", "l1", "l2", "l3", "vlan", "vrf", "site", "subnet"],
    order: 126,
    detail: input.lockMessage ?? undefined,
    when: (ctx: CommandContext) => ctx.route === "editor",
    run: () => {
      if (input.readOnly || input.lockMessage) return;
      input.onToggle();
    },
  };
}

export function toggleLayers(source: string, onSource: (source: string) => void): void {
  const next = applyDiagramPatch(source, { layers: parseDiagram(source).layers === true ? false : true });
  if (next.ok) onSource(next.source);
}

export function readLayerChoice(path: string): LayerChoice {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (!raw) return { kind: "all" };
    const stored = JSON.parse(raw) as unknown;
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return { kind: "all" };
    const value = (stored as Record<string, unknown>)[path];
    return typeof value === "string" ? parseChoiceId(value) : { kind: "all" };
  } catch {
    return { kind: "all" };
  }
}

export function writeLayerChoice(path: string, choice: LayerChoice): void {
  let stored: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(STORAGE);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) stored = parsed as Record<string, string>;
  } catch {
    stored = {};
  }
  stored[path] = choiceId(choice);
  localStorage.setItem(STORAGE, JSON.stringify(stored));
}

/** Dim everything the view hides. `null` clears the marks, which All and layers-off do. */
export function markLayerPreview(root: ParentNode, facts: AstFacts, shown: ShownLayer | null): void {
  clearPreviewClass(root, "is-dimmed");
  if (!shown || facts.kind !== "flowchart") return;
  const nodes = new Set(shown.nodes);
  for (const node of facts.nodes) {
    if (nodes.has(node.id)) continue;
    previewNode(root, node.id)?.classList.add("is-dimmed");
  }
  const edges = new Set(shown.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`));
  const seen = new Map<string, number>();
  for (const edge of facts.edges) {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    if (edges.has(`${edge.from}>${edge.to}#${n}`)) continue;
    previewEdge(root, edge.from, edge.to, n)?.classList.add("is-dimmed");
    previewEdgeLabel(root, edge.from, edge.to, n)?.classList.add("is-dimmed");
  }
}

/** A saved view that no longer has tags should not keep dimming the diagram. */
export function choiceAvailable(choice: LayerChoice, catalog: LayerCatalog): boolean {
  if (choice.kind === "all") return true;
  if (!catalog.tagLines) return false;
  if (choice.kind === "layer") {
    if (choice.id === "l1") return catalog.l1;
    if (choice.id === "l2") return catalog.l2;
    return catalog.l3;
  }
  if (choice.kind === "vlan") return catalog.vlans.includes(choice.id);
  if (choice.kind === "vrf") return catalog.vrfs.includes(choice.name);
  if (choice.kind === "subnet") return catalog.subnets.some((prefix) => prefix.toLowerCase() === choice.prefix.toLowerCase());
  if (choice.kind === "circuit") return catalog.circuits;
  return catalog.sites.includes(choice.name);
}

export function shownFor(source: string, facts: AstFacts, choice: LayerChoice): ShownLayer | null {
  if (choice.kind === "all" || facts.kind !== "flowchart") return null;
  return applyLayer(parseElementTags(source), facts.nodes, facts.edges, choice);
}
