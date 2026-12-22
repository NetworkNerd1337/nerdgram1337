import { applyLayer, layerChoices, parseElementTags, parseTagRef, type ElementTags, type LayerCatalog, type LayerChoice } from "../../../server/src/diagramLayers.ts";
import { diagramTagElements } from "../../../server/src/diagramTags.ts";
import { diagramConfigKey, parseDiagram } from "./frontMatter";
import { elementTags } from "./inspector";
import { choiceAvailable } from "./layerPreview";
import { effectiveLens, lensById, type LensId } from "./lenses";
import { isFineChoice } from "./viewPicker";

/**
 * Lenses in the topology view. The topology view draws devices and links from
 * the diagram's CDP, LLDP, MAC-table, or routing data, not from the Mermaid
 * text, so a lens is matched to it by name: a device is the node whose label
 * or ID is the device name. Nothing here writes the diagram.
 */

/** What the topology view needs from the diagram text. */
export type TopologyLensSource = {
  tags: ElementTags;
  catalog: LayerCatalog;
  /** Layers on, a flowchart, and at least one tag line: the lens row shows. */
  available: boolean;
};

export function topologyLensSource(source: string): TopologyLensSource {
  const info = parseDiagram(source);
  const tags = parseElementTags(source);
  const catalog = layerChoices(tags);
  const available = info.layers === true && diagramConfigKey(info.body) === "flowchart" && catalog.tagLines;
  return { tags, catalog, available };
}

/** The lens and view in effect, read the way the editor's lens row reads them. */
export function topologyLensChoice(
  lensSource: TopologyLensSource,
  storedLens: LensId,
  storedChoice: LayerChoice,
): { lens: LensId; choice: LayerChoice } {
  if (!lensSource.available) return { lens: "everything", choice: { kind: "all" } };
  const lens = effectiveLens(storedLens, lensSource.catalog, true);
  const wanted = isFineChoice(storedChoice) && choiceAvailable(storedChoice, lensSource.catalog) ? storedChoice : lensById(lens).view;
  const choice = choiceAvailable(wanted, lensSource.catalog) ? wanted : ({ kind: "all" } as const);
  return { lens, choice };
}

export type TopologyDeviceRef = { id: string; name: string };
export type TopologyLinkRef = { id: string; localDevice: string; remoteDevice: string };

/** Device and link IDs the view dims. Both empty when it shows everything. */
export type TopologyDim = { devices: Set<string>; links: Set<string> };

const NONE: TopologyDim = { devices: new Set(), links: new Set() };

/** The same ID the generated diagram gives a device name, lower case, for matching. */
function idKey(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}\n${b}` : `${b}\n${a}`;
}

/** The diagram's nodes and links, and the topology device or link each one draws. */
type TopologyRefs = {
  nodes: { id: string }[];
  edges: { from: string; to: string }[];
  /** A device ID to its node ID. A device the diagram does not draw is left out. */
  devices: Map<string, string>;
  /** A link ID to its tag reference, such as `core>edge#0`. */
  links: Map<string, string>;
  /** The diagram's links between the same two nodes, for a link with none of its own. */
  spare: Map<string, string[]>;
};

/**
 * Match devices and links to the diagram. Parallel links pair up in order
 * with the diagram's links between the same two nodes.
 */
function topologyRefs(source: string, devices: readonly TopologyDeviceRef[], links: readonly TopologyLinkRef[]): TopologyRefs {
  const elements = diagramTagElements(source).filter((element) => element.found);
  const nodes: { id: string }[] = [];
  const byKey = new Map<string, string>();
  const edges: { from: string; to: string }[] = [];
  for (const element of elements) {
    if (element.kind === "node") {
      nodes.push({ id: element.ref });
      const labelKey = element.label?.trim().toLowerCase();
      if (labelKey && !byKey.has(labelKey)) byKey.set(labelKey, element.ref);
      continue;
    }
    const ref = parseTagRef(element.ref);
    if (ref?.kind === "link") edges.push({ from: ref.from, to: ref.to });
  }
  // A label match wins over an ID match, so add IDs after every label.
  for (const node of nodes) {
    const key = node.id.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, node.id);
  }
  const nodeOf = new Map<string, string>();
  for (const device of devices) {
    const name = device.name.trim().toLowerCase();
    const node = byKey.get(name) ?? byKey.get(idKey(device.name)) ?? byKey.get(device.id.toLowerCase());
    if (node) nodeOf.set(device.id, node);
  }

  // The diagram's links between each pair of nodes, either way round, in order.
  const pairEdges = new Map<string, string[]>();
  const seen = new Map<string, number>();
  for (const edge of edges) {
    const directed = `${edge.from}>${edge.to}`;
    const n = seen.get(directed) ?? 0;
    seen.set(directed, n + 1);
    const key = pairKey(edge.from, edge.to);
    const list = pairEdges.get(key) ?? [];
    list.push(`${directed}#${n}`);
    pairEdges.set(key, list);
  }
  const used = new Map<string, number>();
  const linkRefs = new Map<string, string>();
  const spare = new Map<string, string[]>();
  for (const link of links) {
    const a = nodeOf.get(link.localDevice);
    const b = nodeOf.get(link.remoteDevice);
    if (!a || !b) continue;
    const key = pairKey(a, b);
    const list = pairEdges.get(key) ?? [];
    const index = used.get(key) ?? 0;
    used.set(key, index + 1);
    const match = list[index];
    if (match) linkRefs.set(link.id, match);
    else spare.set(link.id, list);
  }
  return { nodes, edges, devices: nodeOf, links: linkRefs, spare };
}

/**
 * What the topology view dims for this view of the diagram. A device the
 * diagram does not draw is dimmed, and so is a link between devices the
 * diagram does not join. A link beyond the diagram's parallel links shows when
 * any link between the same two nodes does.
 */
export function topologyDim(
  source: string,
  choice: LayerChoice,
  devices: readonly TopologyDeviceRef[],
  links: readonly TopologyLinkRef[],
): TopologyDim {
  if (choice.kind === "all") return NONE;
  const refs = topologyRefs(source, devices, links);
  const shown = applyLayer(parseElementTags(source), refs.nodes, refs.edges, choice);
  const shownNodes = new Set(shown.nodes);
  const shownEdges = new Set(shown.edges.map((edge) => `${edge.from}>${edge.to}#${edge.n}`));
  const linkShown = (id: string): boolean => {
    const ref = refs.links.get(id);
    return ref ? shownEdges.has(ref) : (refs.spare.get(id) ?? []).some((other) => shownEdges.has(other));
  };
  return {
    devices: new Set(devices.filter((device) => !shownNodes.has(refs.devices.get(device.id) ?? "")).map((device) => device.id)),
    links: new Set(links.filter((link) => !linkShown(link.id)).map((link) => link.id)),
  };
}

/** The diagram's tags on a topology device or link. */
export function topologyTags(
  source: string,
  devices: readonly TopologyDeviceRef[],
  links: readonly TopologyLinkRef[],
  target: { device: string } | { link: string },
): readonly string[] {
  const refs = topologyRefs(source, devices, links);
  if ("device" in target) {
    const ref = refs.devices.get(target.device);
    return ref ? elementTags(source, { kind: "node", ref }) : [];
  }
  const ref = refs.links.get(target.link);
  return ref ? elementTags(source, { kind: "link", ref }) : [];
}
