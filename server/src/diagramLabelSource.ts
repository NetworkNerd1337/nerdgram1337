/**
 * Server side of diagram labels: read the documents a diagram links, then
 * write its labels into a copy of the source for `/api/v1/render` and MCP.
 */
import { normalizeWorkspacePath } from "./diagramLinks.js";
import { readCableMap } from "./cableMap/store.js";
import { readCircuitInventory } from "./circuits/store.js";
import { bakeDiagramLabels, withDiagramLabels, type LabelDocuments, type LabelShow } from "./diagramLabels.js";
import { httpFail } from "./storage.js";
import { planLensRender, type LensRenderPlan } from "./diagramLens.js";
import { parseDiagram } from "./frontMatter.js";
import { renderDiagram, type RenderFormat, type RenderOutput } from "./renderDiagram.js";
import { readIpPlan } from "./ipplans/store.js";

/** Read each path. A missing or unreadable document is skipped: the editor's checks report it, not a render. */
async function readAll<T>(paths: readonly string[], read: (path: string) => Promise<{ document: T }>): Promise<T[]> {
  const documents: T[] = [];
  for (const path of paths.map(normalizeWorkspacePath).filter(Boolean)) {
    try {
      documents.push((await read(path)).document);
    } catch {
      // Skipped on purpose.
    }
  }
  return documents;
}

/** The documents the diagram's labels read. A kind whose labels are off reads nothing. */
async function labelDocuments(source: string): Promise<LabelDocuments> {
  const parsed = parseDiagram(source);
  return {
    ipPlans: parsed.ipLabels ? await readAll(parsed.ipPlans, readIpPlan) : [],
    cableMaps: parsed.cableLabels ? await readAll(parsed.cableMaps, readCableMap) : [],
    circuitInventories: parsed.circuitLabels ? await readAll(parsed.circuitInventories, readCircuitInventory) : [],
  };
}

/**
 * The source to render, with the labels the diagram turns on. Only the
 * documents those labels need are read. `show` narrows the label kinds to a
 * lens's, the same as the editor preview.
 */
export async function sourceWithDiagramLabels(source: string, show?: LabelShow | null): Promise<string> {
  const parsed = parseDiagram(source);
  if (!parsed.ipLabels && !parsed.cableLabels && !parsed.circuitLabels) return source;
  const documents = await labelDocuments(source);
  return withDiagramLabels(source, show ? { ...documents, show } : documents);
}

/**
 * The source with its labels written in and the label settings removed, for
 * `labels=bake` and `bakeLabels`. Nothing is saved. A diagram with no label
 * setting comes back unchanged.
 */
export async function sourceWithBakedLabels(source: string): Promise<string> {
  const parsed = parseDiagram(source);
  if (!parsed.ipLabels && !parsed.cableLabels && !parsed.circuitLabels) return source;
  const baked = bakeDiagramLabels(source, await labelDocuments(source));
  if (!baked.ok) throw httpFail(400, baked.error, "invalid");
  return baked.source;
}

/**
 * Render a diagram's source with its labels, whole or as one lens or view,
 * for `/api/v1/render` and the `nerdgram_render` MCP tool. A lens or view the
 * diagram cannot show is a 400 that says what it can show.
 */
export async function renderWithLabels(
  raw: string,
  input: { format: RenderFormat; background?: string; lens?: string; view?: string },
): Promise<{ rendered: RenderOutput; plan: LensRenderPlan | null }> {
  const planned = planLensRender(raw, { lens: input.lens, view: input.view });
  if (!planned.ok) throw httpFail(400, planned.error, "invalid");
  const plan = planned.plan;
  const source = await sourceWithDiagramLabels(raw, plan?.labels);
  const rendered = await renderDiagram({
    source,
    format: input.format,
    background: input.background,
    ...(plan ? { lens: { dim: plan.dim, caption: plan.caption } } : {}),
  });
  return { rendered, plan };
}
