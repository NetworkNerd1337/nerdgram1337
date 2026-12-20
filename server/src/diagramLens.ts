/**
 * Lenses and views for a rendered diagram. A lens picks a layer view and the
 * labels to draw together. A view is one layer, VLAN, VRF, site, subnet, or
 * the links with a circuit. Rendering a lens dims every node and link outside
 * the view and narrows the labels, the same as the editor's lens export.
 *
 * This module makes no requests and runs in the browser and on the server.
 * The editor reads its lens rules from here, so the two cannot drift.
 */
import type { LabelShow } from "./diagramLabels.js";
import {
  applyLayer,
  choiceId,
  layerChoices,
  parseChoiceId,
  parseElementTags,
  type LayerCatalog,
  type LayerChoice,
} from "./diagramLayers.js";
import { flowchartStatements } from "./diagramLint.js";
import { parseDiagram } from "./frontMatter.js";
import { linkSites } from "./labelEdits.js";

export type LensId = "physical" | "switching" | "routing" | "wan" | "everything";

/** The part of a lens the server needs: its name, its view, and the labels it draws. */
export type LensRule = {
  id: LensId;
  name: string;
  /** The layer view the lens picks. */
  view: LayerChoice;
  /** The label kinds the lens draws, out of those the file turns on. Null keeps every kind. */
  labels: LabelShow | null;
  /** Why the lens is off when nothing in the diagram fits it. */
  emptyTitle: string;
};

export const LENS_RULES: readonly LensRule[] = [
  {
    id: "physical",
    name: "Physical",
    view: { kind: "layer", id: "l1" },
    labels: { ip: false, cable: true, circuit: false },
    emptyTitle: "Nothing is tagged l1.",
  },
  {
    id: "switching",
    name: "Switching",
    view: { kind: "layer", id: "l2" },
    labels: { ip: "vlans", cable: false, circuit: false },
    emptyTitle: "Nothing is tagged l2.",
  },
  {
    id: "routing",
    name: "Routing",
    view: { kind: "layer", id: "l3" },
    labels: { ip: true, cable: false, circuit: false },
    emptyTitle: "Nothing is tagged l3.",
  },
  {
    id: "wan",
    name: "WAN",
    view: { kind: "circuit" },
    labels: { ip: false, cable: false, circuit: true },
    emptyTitle: "No link has a circuit tag.",
  },
  {
    id: "everything",
    name: "Everything",
    view: { kind: "all" },
    labels: null,
    emptyTitle: "",
  },
];

export const LENS_IDS: readonly LensId[] = LENS_RULES.map((lens) => lens.id);

/** How much a dimmed element shows, the same as the editor preview and its exports. */
export const DIM_OPACITY = "0.22";

export function isLensId(value: unknown): value is LensId {
  return typeof value === "string" && (LENS_IDS as readonly string[]).includes(value);
}

export function lensRule(id: LensId): LensRule {
  return LENS_RULES.find((lens) => lens.id === id) ?? LENS_RULES[LENS_RULES.length - 1]!;
}

/** Whether the diagram has anything the lens shows. Everything always does. */
export function lensAvailable(id: LensId, catalog: LayerCatalog): boolean {
  if (id === "everything") return true;
  if (!catalog.tagLines) return false;
  if (id === "physical") return catalog.l1;
  if (id === "switching") return catalog.l2;
  if (id === "routing") return catalog.l3;
  return catalog.circuits;
}

/** A saved or requested view that no longer has tags should not dim the diagram. */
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

/** The line a rendered or exported view carries, so a reader knows parts are dimmed. */
export function lensCaption(output: { name: string }): string {
  return `${output.name}. Parts outside it are dimmed.`;
}

/** What a view is called on its own, such as `VLAN 10` or `Site HQ`. */
export function viewName(choice: LayerChoice): string {
  if (choice.kind === "layer") return `${choice.id.toUpperCase()} view`;
  if (choice.kind === "circuit") return "Circuits view";
  if (choice.kind === "vlan") return `VLAN ${choice.id}`;
  if (choice.kind === "vrf") return `VRF ${choice.name}`;
  if (choice.kind === "site") return `Site ${choice.name}`;
  if (choice.kind === "subnet") return choice.prefix;
  return "Everything";
}

/** The lens ids a diagram can render, then its view ids, for messages that say what it does have. */
export function renderableViews(catalog: LayerCatalog): { lenses: LensId[]; views: string[] } {
  const lenses = LENS_IDS.filter((id) => lensAvailable(id, catalog));
  const views: LayerChoice[] = [];
  if (catalog.tagLines) {
    if (catalog.l1) views.push({ kind: "layer", id: "l1" });
    if (catalog.l2) views.push({ kind: "layer", id: "l2" });
    if (catalog.l3) views.push({ kind: "layer", id: "l3" });
    if (catalog.circuits) views.push({ kind: "circuit" });
    for (const id of [...catalog.vlans].sort((a, b) => a - b)) views.push({ kind: "vlan", id });
    for (const name of catalog.vrfs) views.push({ kind: "vrf", name });
    for (const name of catalog.sites) views.push({ kind: "site", name });
    for (const prefix of catalog.subnets) views.push({ kind: "subnet", prefix });
  }
  return { lenses, views: views.map(choiceId) };
}

/** The elements a view leaves out. Links are `from>to#n`, numbered per directed pair as tag lines are. */
export type LensDim = { nodes: string[]; edges: { from: string; to: string; n: number }[] };

/** How to render one lens or view of a diagram. */
export type LensRenderPlan = {
  lens: LensId;
  /** The view in effect: the lens's own, or the one asked for. */
  view: string;
  /** What the rendered view is called, such as `Switching lens` or `VLAN 10`. */
  name: string;
  /** The SVG `<desc>` caption. */
  caption: string;
  /** The label kinds to draw, or null to keep every label the file turns on. */
  labels: LabelShow | null;
  /** The nodes and links to dim. Empty for Everything. */
  dim: LensDim;
};

function listing(values: readonly string[]): string {
  return values.length > 0 ? values.join(", ") : "none";
}

/** A plan, null when neither a lens nor a view was asked for, or why the diagram cannot show it. */
export type LensPlanResult = { ok: true; plan: LensRenderPlan | null } | { ok: false; error: string };

/**
 * Plan a lens or view render. The plan is null when neither is asked for, so
 * the diagram renders as it always has. Anything the diagram cannot show is
 * an error that says what it can show. Callers send it as a 400.
 */
export function planLensRender(source: string, request: { lens?: string | null; view?: string | null }): LensPlanResult {
  try {
    return { ok: true, plan: planOrThrow(source, request) };
  } catch (err) {
    if (err instanceof LensRequestError) return { ok: false, error: err.message };
    throw err;
  }
}

class LensRequestError extends Error {}

function fail(message: string): never {
  throw new LensRequestError(message);
}

function planOrThrow(source: string, request: { lens?: string | null; view?: string | null }): LensRenderPlan | null {
  const lensText = request.lens?.trim() ?? "";
  const viewText = request.view?.trim() ?? "";
  if (!lensText && !viewText) return null;
  if (lensText && !isLensId(lensText)) {
    fail(`lens must be one of ${LENS_IDS.join(", ")}.`);
  }
  const parsed = parseDiagram(source);
  const statements = flowchartStatements(source);
  if (!statements) fail("Lenses and views need a flowchart.");
  if (parsed.layers !== true) fail("Lenses and views need layers on. Turn on Layers in Diagram tools, or link a document.");
  const tags = parseElementTags(source);
  const catalog = layerChoices(tags);
  const available = renderableViews(catalog);
  const lens: LensId = lensText ? (lensText as LensId) : "everything";
  const rule = lensRule(lens);
  if (!lensAvailable(lens, catalog)) {
    fail(`${rule.emptyTitle} Lenses this diagram has: ${listing(available.lenses)}.`);
  }
  let choice = rule.view;
  if (viewText) {
    const asked = parseChoiceId(viewText);
    if (asked.kind === "all" && viewText !== "all") {
      fail(`view must be l1, l2, l3, circuits, vlan:<id>, vrf:<name>, site:<name>, or subnet:<prefix>. Views this diagram has: ${listing(available.views)}.`);
    }
    if (!choiceAvailable(asked, catalog)) {
      fail(`This diagram has nothing tagged for ${viewText}. Views it has: ${listing(available.views)}.`);
    }
    choice = asked;
  }
  const nodes = [...new Set(statements.flatMap((statement) => statement.groups.flat()).map((node) => node.id))].map((id) => ({ id }));
  const edges = linkSites(statements).map((site) => ({ from: site.from, to: site.to }));
  const dim: LensDim = { nodes: [], edges: [] };
  if (choice.kind !== "all") {
    const shown = applyLayer(tags, nodes, edges, choice);
    const keptNodes = new Set(shown.nodes);
    const keptEdges = new Set(shown.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`));
    dim.nodes = nodes.map((node) => node.id).filter((id) => !keptNodes.has(id));
    const seen = new Map<string, number>();
    for (const edge of edges) {
      const pair = `${edge.from}>${edge.to}`;
      const n = seen.get(pair) ?? 0;
      seen.set(pair, n + 1);
      if (!keptEdges.has(`${pair}#${n}`)) dim.edges.push({ from: edge.from, to: edge.to, n });
    }
  }
  const fine = viewText !== "" && choiceId(choice) !== choiceId(rule.view);
  const name = fine ? viewName(choice) : `${rule.name} lens`;
  return { lens, view: choiceId(choice), name, caption: lensCaption({ name }), labels: rule.labels, dim };
}

/**
 * Dim a drawn Mermaid flowchart in an SVG document, and put the caption in
 * its `<desc>`. Opacity is an attribute so the marks survive outside any
 * stylesheet: in an SVG, PNG, PDF, or HTML file.
 *
 * Self-contained on purpose: the renderer passes its source text into the
 * headless browser page, so it may not call anything outside itself.
 */
export function dimDrawnSvg(
  doc: { querySelectorAll(selector: string): ArrayLike<Element>; documentElement: Element | null; createElementNS(ns: string, name: string): Element },
  dim: { nodes: readonly string[]; edges: readonly { from: string; to: string; n: number }[] },
  opacity: string,
  caption: string,
): void {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const all = (selector: string) => Array.from(doc.querySelectorAll(selector));
  const nodes = all(".node");
  for (const id of dim.nodes) {
    const pattern = new RegExp(`(?:^|-)${escape(`flowchart-${id}-`)}\\d+$`);
    nodes.find((node) => pattern.test(node.getAttribute("id") ?? ""))?.setAttribute("opacity", opacity);
  }
  const paths = all("path[id]");
  const labels = all("g.edgeLabel");
  for (const edge of dim.edges) {
    const index = edge.n <= 0 ? 0 : edge.n + 1;
    const needle = `L_${edge.from}_${edge.to}_${index}`;
    const matches = (value: string) => value === needle || value.endsWith(`-${needle}`);
    paths.find((path) => matches(path.getAttribute("id") ?? ""))?.setAttribute("opacity", opacity);
    labels
      .find((label) => {
        const marked = label.querySelector("[data-id]");
        return matches(marked?.getAttribute("data-id") ?? label.getAttribute("data-id") ?? "");
      })
      ?.setAttribute("opacity", opacity);
  }
  const root = doc.documentElement;
  if (root && caption) {
    const desc = doc.createElementNS("http://www.w3.org/2000/svg", "desc");
    desc.textContent = caption;
    root.insertBefore(desc, root.firstChild);
  }
}
