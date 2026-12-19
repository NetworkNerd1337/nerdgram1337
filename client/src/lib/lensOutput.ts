import type { LabelShow } from "../../../server/src/diagramLabels.ts";
import { choiceId, layerChoices, parseElementTags, type LayerChoice, type ShownLayer } from "../../../server/src/diagramLayers.ts";
import type { AstFacts } from "../../../server/src/diagramLint.ts";
import { readAstFacts } from "./mermaidFacts";
import { diagramConfigKey, parseDiagram } from "./frontMatter";
import { choiceAvailable, markLayerPreview, readLayerChoice, shownFor } from "./layerPreview";
import { effectiveLens, lensById, type LensId } from "./lenses";
import { inspectMermaid } from "./mermaidRender";
import { isFineChoice, viewButtonText, viewGroups } from "./viewPicker";

/** How much a dimmed element shows, the same as the preview's `.is-dimmed`. */
export const DIM_OPACITY = "0.22";

/**
 * The view the editor preview shows, for Present this lens and Use current lens.
 * It is read from this browser like the preview's own lens and view. Nothing is written.
 */
export type LensOutput = {
  lens: LensId;
  /** The layer view in effect: the lens's own, or a finer view picked in View. */
  choice: LayerChoice;
  /** The label kinds the lens draws. Null keeps the labels the file turns on. */
  labels: LabelShow | null;
  /** What the view is called, such as `WAN lens` or `VLAN 10 · Users`. */
  name: string;
};

/**
 * The lens or finer view in effect, or null when the preview shows the whole
 * diagram with the file's labels. Then Present and export have nothing else to offer.
 */
export function currentLensOutput(path: string, source: string, storedLens: LensId): LensOutput | null {
  const info = parseDiagram(source);
  if (info.layers !== true || diagramConfigKey(info.body) !== "flowchart") return null;
  const tags = parseElementTags(source);
  const catalog = layerChoices(tags);
  const lens = effectiveLens(storedLens, catalog, true);
  const stored = readLayerChoice(path);
  const wanted = isFineChoice(stored) && choiceAvailable(stored, catalog) ? stored : lensById(lens).view;
  const choice = choiceAvailable(wanted, catalog) ? wanted : ({ kind: "all" } as const);
  if (lens === "everything" && choice.kind === "all") return null;
  const name = isFineChoice(choice) ? viewButtonText(choice, viewGroups(tags, catalog)) : `${lensById(lens).name} lens`;
  return { lens, choice, labels: lensById(lens).labels, name };
}

/** The line a presented or exported view carries, so a reader knows parts are dimmed. */
export function lensCaption(output: Pick<LensOutput, "name">): string {
  return `${output.name}. Parts outside it are dimmed.`;
}

/** File names say which view they hold: `Core` becomes `Core (WAN lens)`. */
export function lensFileTitle(title: string, output: Pick<LensOutput, "name">): string {
  return `${title} (${output.name})`;
}

/**
 * Dim what the view hides in one drawn diagram, with an opacity attribute so the
 * marks survive outside the app's styles: in an SVG, PNG, PDF, or HTML file.
 */
export function dimForLens(svg: ParentNode, facts: AstFacts, shown: ShownLayer | null): void {
  markLayerPreview(svg, facts, shown);
  svg.querySelectorAll(".is-dimmed").forEach((element) => element.setAttribute("opacity", DIM_OPACITY));
}

/**
 * Reads the diagram once, then returns a function that dims any drawing of it.
 * Null when the text cannot be read or the view shows everything.
 */
export async function lensDimmer(source: string, choice: LayerChoice): Promise<((svg: ParentNode) => void) | null> {
  if (choice.kind === "all") return null;
  const result = await inspectMermaid(source);
  if (!result.ok) return null;
  const facts = readAstFacts(result.diagram);
  if (!facts) return null;
  const shown = shownFor(source, facts, choice);
  if (!shown) return null;
  return (svg) => dimForLens(svg, facts, shown);
}

/** A stable key for the view, so a caller can tell when it changed. */
export function lensOutputKey(output: LensOutput | null): string {
  return output ? `${output.lens}\0${choiceId(output.choice)}` : "";
}
