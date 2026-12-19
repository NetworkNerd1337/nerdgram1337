/**
 * Links between a diagram and cable maps, circuit inventories, or rack
 * elevations, on the client.
 *
 * A diagram names its cable maps in `nerdgram.cableMaps`, its circuit
 * inventories in `nerdgram.circuitInventories`, and its rack elevations in
 * `nerdgram.rackElevations`. Its links carry `cable:<ID>` and `circuit:<ID>`
 * tags, and its nodes carry `device:<name>` tags. These helpers read and write that text for the
 * editor. They make no requests. IP plans have their own helpers in
 * `ipPlanLink.ts`, because their tags carry values, not row IDs.
 */
import { cableIndex } from "../../../server/src/cableMap/diagramLabels.ts";
import type { CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { endpointText } from "../../../server/src/cableMap/model.ts";
import { circuitIndex } from "../../../server/src/circuits/diagramLabels.ts";
import { todayDay } from "../../../server/src/circuits/grid.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { cableTag, cableTagId, circuitTag, circuitTagId, deviceTag, deviceTagId } from "../../../server/src/diagramLayers.ts";
import { checkDeviceTagUse, checkIdTagUse, linkedUse, readyDocuments, type IdTagCheck, type LinkedDocState } from "../../../server/src/linkedDataLint.ts";
import { deviceIndex, deviceUnits } from "../../../server/src/racks/diagramDevices.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import { applyDiagramPatch, parseDiagram } from "./frontMatter";
import { addTagTokens, normalizePlanPath, refKey } from "./ipPlanLink";

/** A linked document as the editor sees it: loading, not in the library, or read. */
export type { LinkedDocState, IdTagCheck };

export type LinkedDocKind = "cable" | "circuit" | "rack";

/** A document one of the kinds links. */
export type LinkedDocument = CableMapDocument | CircuitInventoryDocument | RackElevationDocument;

/** One cable or circuit the chooser can tag a link with. `key` is the lower-case ID. */
export type IdChoice = { key: string; id: string; detail: string };

type KindSpec = {
  listKey: "cableMaps" | "circuitInventories" | "rackElevations";
  /** Null for rack elevations, which add hover text and inspector details but no labels. */
  labelsKey: "cableLabels" | "circuitLabels" | null;
  /** What carries the tags: links for cables and circuits, nodes for devices. */
  target: "link" | "node";
  tag: (id: string) => string;
  tagId: (tag: string) => string | null;
};

export const LINKED_KINDS: Record<LinkedDocKind, KindSpec> = {
  cable: { listKey: "cableMaps", labelsKey: "cableLabels", target: "link", tag: cableTag, tagId: cableTagId },
  circuit: { listKey: "circuitInventories", labelsKey: "circuitLabels", target: "link", tag: circuitTag, tagId: circuitTagId },
  rack: { listKey: "rackElevations", labelsKey: null, target: "node", tag: deviceTag, tagId: deviceTagId },
};

/** True when the diagram turns this kind's labels on. Always false for rack elevations. */
export function labelsOnIn(parsed: { cableLabels: boolean; circuitLabels: boolean }, kind: LinkedDocKind): boolean {
  const key = LINKED_KINDS[kind].labelsKey;
  return key ? parsed[key] === true : false;
}

export { readyDocuments };

/** Runs with a Cable ID, then fiber trunks with a label. One row per ID, case ignored. */
export function cableChoices(map: CableMapDocument): IdChoice[] {
  const choices: IdChoice[] = [];
  const seen = new Set<string>();
  for (const run of map.runs) {
    const id = run.label.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const ends = [endpointText(run.source), endpointText(run.destination)].filter(Boolean).join(" → ");
    choices.push({ key: id.toLowerCase(), id, detail: [run.media.trim(), run.length.trim(), ends].filter(Boolean).join(" · ") });
  }
  for (const trunk of map.trunks) {
    const id = trunk.label.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    choices.push({
      key: id.toLowerCase(),
      id,
      detail: ["Fiber trunk", trunk.media.trim(), (trunk.length ?? "").trim(), `${trunk.strands} strands`].filter(Boolean).join(" · "),
    });
  }
  return choices;
}

/** Circuits with a circuit ID. One row per ID, case ignored. */
export function circuitChoices(inventory: CircuitInventoryDocument): IdChoice[] {
  const choices: IdChoice[] = [];
  const seen = new Set<string>();
  for (const circuit of inventory.circuits) {
    const id = circuit.circuitId.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const sites = [circuit.aSite.trim(), circuit.zSite.trim()].filter(Boolean).join(" → ");
    choices.push({
      key: id.toLowerCase(),
      id,
      detail: [circuit.carrier.trim(), circuit.bandwidth.trim(), circuit.serviceType.trim(), sites].filter(Boolean).join(" · "),
    });
  }
  return choices;
}

/** Devices with a name, one row per name, case ignored. The detail is the rack, units, role, and model. */
export function deviceChoices(elevation: RackElevationDocument): IdChoice[] {
  const choices: IdChoice[] = [];
  const seen = new Set<string>();
  for (const device of elevation.devices) {
    const id = device.name.trim();
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const where = [device.rack.trim() ? `Rack ${device.rack.trim()}` : "", deviceUnits(device)].filter(Boolean).join(" ");
    const model = [device.manufacturer.trim(), device.model.trim()].filter(Boolean).join(" ");
    choices.push({ key: id.toLowerCase(), id, detail: [where, device.role.trim(), model].filter(Boolean).join(" · ") });
  }
  return choices;
}

/** Lower-case IDs a document defines: Cable IDs, circuit IDs, or device names. */
export function documentIds(kind: LinkedDocKind, document: LinkedDocument): Set<string> {
  const index =
    kind === "cable"
      ? cableIndex([document as CableMapDocument])
      : kind === "circuit"
        ? circuitIndex([document as CircuitInventoryDocument])
        : deviceIndex([document as RackElevationDocument]);
  return new Set(index.keys());
}

/** IDs unlinking `document` takes out: everything it defines, less what a document that stays linked also defines. */
export function idsOnlyIn<T extends LinkedDocument>(kind: LinkedDocKind, document: T, others: readonly T[]): Set<string> {
  const kept = others.map((other) => documentIds(kind, other));
  return new Set([...documentIds(kind, document)].filter((id) => !kept.some((set) => set.has(id))));
}

/** Link the document and turn layers on, in one front matter write. */
export function linkDocumentInSource(source: string, kind: LinkedDocKind, path: string): string {
  const spec = LINKED_KINDS[kind];
  const parsed = parseDiagram(source);
  const wanted = normalizePlanPath(path);
  const linked = parsed[spec.listKey].map(normalizePlanPath);
  const patch: { cableMaps?: string[]; circuitInventories?: string[]; rackElevations?: string[]; layers?: boolean } = {};
  if (!linked.includes(wanted)) patch[spec.listKey] = [...linked, wanted];
  if (parsed.layers !== true) patch.layers = true;
  if (Object.keys(patch).length === 0) return source;
  const next = applyDiagramPatch(source, patch);
  return next.ok ? next.source : source;
}

/** Drop one document from its front matter list. The tags stay. The last document of a kind also turns its labels off. */
export function unlinkDocumentInSource(source: string, kind: LinkedDocKind, path: string): string {
  const spec = LINKED_KINDS[kind];
  const wanted = normalizePlanPath(path);
  const linked = parseDiagram(source)[spec.listKey].map(normalizePlanPath).filter((item) => item !== wanted);
  const cleared = spec.labelsKey ? { [spec.listKey]: null, [spec.labelsKey]: null } : { [spec.listKey]: null };
  const next = applyDiagramPatch(source, linked.length > 0 ? { [spec.listKey]: linked } : cleared);
  return next.ok ? next.source : source;
}

/** Turn a label kind on or off. */
export function setLabelsInSource(source: string, kind: LinkedDocKind, on: boolean): string {
  const key = LINKED_KINDS[kind].labelsKey;
  if (!key) return source;
  const next = applyDiagramPatch(source, { [key]: on ? true : null });
  return next.ok ? next.source : source;
}

/** Add `cable:` or `circuit:` tags to links, or `device:` tags to nodes. An ID the element already carries, case ignored, is skipped. */
export function addIdTags(source: string, kind: LinkedDocKind, refs: readonly string[], ids: readonly string[]): { source: string; added: number } {
  const spec = LINKED_KINDS[kind];
  if (ids.length === 0) return { source, added: 0 };
  return addTagTokens(source, refs, (current) => {
    const have = new Set(current.map((tag) => spec.tagId(tag)?.toLowerCase()).filter(Boolean));
    const fresh = ids.filter((id, index) => id.trim() && !have.has(id.trim().toLowerCase()) && ids.findIndex((other) => other.toLowerCase() === id.toLowerCase()) === index);
    return { tokens: fresh.map(spec.tag), added: fresh.length };
  });
}

const TAG_LINE = /^(\s*)%%[ \t]+nerdgram:tag[ \t]+(\S+)((?:[ \t]+\S+)*)[ \t]*$/;

/**
 * Take `cable:`, `circuit:`, or `device:` tags with the given lower-case IDs out of every
 * tag line. A tag line left with no tokens is removed. Other tags stay.
 */
export function removeIdTags(source: string, kind: LinkedDocKind, ids: ReadonlySet<string>): { source: string; removed: number; elements: number } {
  const spec = LINKED_KINDS[kind];
  if (ids.size === 0) return { source, removed: 0, elements: 0 };
  const breakText = source.includes("\r\n") ? "\r\n" : "\n";
  const touched = new Set<string>();
  let removed = 0;
  const out: string[] = [];
  for (const line of source.split(/\r?\n/)) {
    const match = TAG_LINE.exec(line);
    if (!match?.[2]) {
      out.push(line);
      continue;
    }
    const tokens = (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean);
    const kept = tokens.filter((token) => {
      const id = spec.tagId(token);
      return !(id && ids.has(id.toLowerCase()));
    });
    if (kept.length === tokens.length) {
      out.push(line);
      continue;
    }
    removed += tokens.length - kept.length;
    touched.add(refKey(match[2]));
    if (kept.length > 0) out.push(`${match[1] ?? ""}%% nerdgram:tag ${match[2]} ${kept.join(" ")}`);
  }
  return { source: out.join(breakText), removed, elements: touched.size };
}

/**
 * Compare the diagram's `cable:` or `circuit:` tags with its linked documents.
 * Unknown IDs and contract warnings are only reported once every linked
 * document has loaded, and only when at least one is linked and read. The
 * library check runs the same code on the server.
 */
export function checkIdTags<T extends LinkedDocument>(
  source: string,
  kind: LinkedDocKind,
  docs: readonly LinkedDocState<T>[],
  today = todayDay(),
): IdTagCheck {
  if (kind === "rack") return { ...checkDeviceTagUse(linkedUse(source), docs as readonly LinkedDocState<RackElevationDocument>[]), contracts: [] };
  return checkIdTagUse(linkedUse(source), kind, docs as readonly LinkedDocState<CableMapDocument | CircuitInventoryDocument>[], today);
}
