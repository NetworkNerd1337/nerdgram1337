/**
 * Server side of diagram labels: read the documents a diagram links, then
 * write its labels into a copy of the source for `/api/v1/render` and MCP.
 */
import { normalizeWorkspacePath } from "./diagramLinks.js";
import { readCableMap } from "./cableMap/store.js";
import { readCircuitInventory } from "./circuits/store.js";
import { bakeDiagramLabels, withDiagramLabels, type LabelDocuments } from "./diagramLabels.js";
import { httpFail } from "./storage.js";
import { parseDiagram } from "./frontMatter.js";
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

/** The source to render, with the labels the diagram turns on. Only the documents those labels need are read. */
export async function sourceWithDiagramLabels(source: string): Promise<string> {
  const parsed = parseDiagram(source);
  if (!parsed.ipLabels && !parsed.cableLabels && !parsed.circuitLabels) return source;
  return withDiagramLabels(source, await labelDocuments(source));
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
