/**
 * Linked-data checks: a diagram against the IP plans, cable maps, circuit
 * inventories, and rack elevations it links in its front matter.
 *
 * The editor's linked data panel, the code pane's problems list, Diagram
 * health, `nerdgram lint`, the v1 lint routes, and the MCP lint tool all use
 * these functions, so one diagram gets the same findings everywhere. This
 * module makes no requests and touches no disk. The caller reads the linked
 * documents and passes them in.
 */
import { cableIndex } from "./cableMap/diagramLabels.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { circuitIndex, contractState, type ContractState } from "./circuits/diagramLabels.js";
import { todayDay } from "./circuits/grid.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { normalizeLintRules, type LintDiagnostic, type LintOptions, type LintRuleId } from "./diagramLint.js";
import { normalizeWorkspacePath } from "./diagramLinks.js";
import { cableTagId, circuitTagId, deviceTagId, subnetTagPrefix, tagTokenSpans, vlanIds } from "./diagramLayers.js";
import { parseDiagram } from "./frontMatter.js";
import { planKeys, subnetTagKey } from "./ipplans/links.js";
import type { IpPlanDocument } from "./ipplans/model.js";
import { deviceIndex } from "./racks/diagramDevices.js";
import type { RackElevationDocument } from "./racks/model.js";
import { LINKED_DOCUMENT_KEYS, type LinkedDocumentKey } from "./linkedDocuments.js";

/**
 * A linked document as a check sees it. `loading` is a document that is not
 * read yet, or that could not be read for a reason other than not being in the
 * library. Checks that need it wait, so a slow or unreadable file never
 * reports IDs as unknown.
 */
export type LinkedDocState<T> = { path: string; status: "loading" } | { path: string; status: "missing" } | { path: string; status: "ready"; document: T };

export type LinkedDocSet = {
  ipPlans: readonly LinkedDocState<IpPlanDocument>[];
  cableMaps: readonly LinkedDocState<CableMapDocument>[];
  circuitInventories: readonly LinkedDocState<CircuitInventoryDocument>[];
  /** Optional, so a caller that reads no rack elevations can leave it out. */
  rackElevations?: readonly LinkedDocState<RackElevationDocument>[];
};

/** Where a check points: the span of a tag token, or of a path in the front matter. */
export type CheckSpan = { from: number; to: number; line: number; column: number };

/**
 * What a diagram links and tags, read once from its text. The library check
 * keeps this per diagram, so a linked document that changes is checked again
 * without parsing the diagram.
 */
export type LinkedUse = {
  /** Linked paths under each key, normalized, in file order, without duplicates. */
  docs: Record<LinkedDocumentKey, { path: string; span: CheckSpan }[]>;
  /** The first `cable:` tag on a link for each ID, case ignored, in source order. */
  cables: { id: string; key: string; span: CheckSpan }[];
  /** The first `circuit:` tag on a link for each ID, case ignored, in source order. */
  circuits: { id: string; key: string; span: CheckSpan }[];
  /** The first `device:` tag on a node for each device name, case ignored, in source order. */
  devices: { id: string; key: string; span: CheckSpan }[];
  /** The first `vlan:` tag that names each VLAN ID, on a node or a link. */
  vlans: { id: number; span: CheckSpan }[];
  /** The first `subnet:` tag for each canonical prefix, on a node or a link. `prefix` is as written. */
  subnets: { prefix: string; key: string; span: CheckSpan }[];
};

export type LinkedRuleId = Extract<
  LintRuleId,
  | "linked-missing-document"
  | "linked-unknown-cable"
  | "linked-unknown-circuit"
  | "linked-circuit-term"
  | "linked-unknown-device"
  | "linked-unknown-vlan"
  | "linked-unknown-subnet"
>;

export const LINKED_RULE_IDS: readonly LinkedRuleId[] = [
  "linked-missing-document",
  "linked-unknown-cable",
  "linked-unknown-circuit",
  "linked-circuit-term",
  "linked-unknown-device",
  "linked-unknown-vlan",
  "linked-unknown-subnet",
];

const KEY_NOUN: Record<LinkedDocumentKey, string> = {
  ipPlans: "IP plan",
  cableMaps: "cable map",
  circuitInventories: "circuit inventory",
  rackElevations: "rack elevation",
};

/** Read what the diagram links and tags. */
export function linkedUse(source: string): LinkedUse {
  const parsed = parseDiagram(source);
  const docs = {} as LinkedUse["docs"];
  for (const key of LINKED_DOCUMENT_KEYS) {
    const seen = new Set<string>();
    const list: { path: string; span: CheckSpan }[] = [];
    for (const raw of parsed[key]) {
      const path = normalizeWorkspacePath(raw);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      list.push({ path, span: frontMatterSpan(source, raw, key) });
    }
    docs[key] = list;
  }
  const use: LinkedUse = { docs, cables: [], circuits: [], devices: [], vlans: [], subnets: [] };
  const seenCables = new Set<string>();
  const seenCircuits = new Set<string>();
  const seenDevices = new Set<string>();
  const seenVlans = new Set<number>();
  const seenSubnets = new Set<string>();
  for (const token of tagTokenSpans(source)) {
    const span = { from: token.from, to: token.to, line: token.line, column: token.column };
    if (token.kind === "link") {
      const cable = cableTagId(token.tag);
      if (cable && !seenCables.has(cable.toLowerCase())) {
        seenCables.add(cable.toLowerCase());
        use.cables.push({ id: cable, key: cable.toLowerCase(), span });
      }
      const circuit = circuitTagId(token.tag);
      if (circuit && !seenCircuits.has(circuit.toLowerCase())) {
        seenCircuits.add(circuit.toLowerCase());
        use.circuits.push({ id: circuit, key: circuit.toLowerCase(), span });
      }
    } else {
      const device = deviceTagId(token.tag);
      if (device && !seenDevices.has(device.toLowerCase())) {
        seenDevices.add(device.toLowerCase());
        use.devices.push({ id: device, key: device.toLowerCase(), span });
      }
    }
    for (const id of vlanIds(token.tag) ?? []) {
      if (seenVlans.has(id)) continue;
      seenVlans.add(id);
      use.vlans.push({ id, span });
    }
    const prefix = subnetTagPrefix(token.tag);
    if (prefix) {
      const key = subnetTagKey(token.tag) ?? prefix.toLowerCase();
      if (!seenSubnets.has(key)) {
        seenSubnets.add(key);
        use.subnets.push({ prefix, key, span });
      }
    }
  }
  return use;
}

/** True when the diagram links at least one document. Diagrams that link nothing have no linked-data checks. */
export function linksAnyDocument(use: LinkedUse): boolean {
  return LINKED_DOCUMENT_KEYS.some((key) => use.docs[key].length > 0);
}

/** Cable maps or circuit inventories: linked files that are missing, unknown IDs, and circuit terms. */
export type IdTagCheck = {
  /** Linked documents that are not in the library. */
  missing: string[];
  /** IDs tagged on links that no linked document defines, as written. */
  unknown: string[];
  /** Circuits whose contract ends soon or has ended. Always empty for cables. */
  contracts: { id: string; state: ContractState }[];
};

/**
 * Compare the diagram's `cable:` or `circuit:` tags with its linked documents.
 * Unknown IDs and contract warnings are only reported once every linked
 * document has been read, and only when at least one is linked and read.
 */
export function checkIdTagUse<T extends CableMapDocument | CircuitInventoryDocument>(
  use: LinkedUse,
  kind: "cable" | "circuit",
  docs: readonly LinkedDocState<T>[],
  today = todayDay(),
): IdTagCheck {
  const missing = docs.filter((doc) => doc.status === "missing").map((doc) => doc.path);
  const ready = readyDocuments(docs);
  if (ready.length === 0 || docs.some((doc) => doc.status === "loading")) return { missing, unknown: [], contracts: [] };
  const known: ReadonlySet<string> =
    kind === "cable" ? new Set(cableIndex(ready as CableMapDocument[]).keys()) : new Set(circuitIndex(ready as CircuitInventoryDocument[]).keys());
  const circuits = kind === "circuit" ? circuitIndex(ready as CircuitInventoryDocument[]) : null;
  const unknown: string[] = [];
  const contracts: { id: string; state: ContractState }[] = [];
  for (const item of kind === "cable" ? use.cables : use.circuits) {
    if (!known.has(item.key)) {
      unknown.push(item.id);
      continue;
    }
    const circuit = circuits?.get(item.key);
    const state = circuit ? contractState(circuit, today) : null;
    if (circuit && state) contracts.push({ id: circuit.circuitId.trim(), state });
  }
  return { missing, unknown, contracts };
}

/** Rack elevations: linked files that are missing, and device names no linked elevation has. */
export type DeviceTagCheck = {
  missing: string[];
  /** Device names tagged on nodes that no linked rack elevation lists, as written. */
  unknown: string[];
};

/**
 * Compare the diagram's `device:` tags with its linked rack elevations.
 * Unknown names are only reported once every linked elevation has been read,
 * and only when at least one is linked and read.
 */
export function checkDeviceTagUse(use: LinkedUse, docs: readonly LinkedDocState<RackElevationDocument>[]): DeviceTagCheck {
  const missing = docs.filter((doc) => doc.status === "missing").map((doc) => doc.path);
  const ready = readyDocuments(docs);
  if (ready.length === 0 || docs.some((doc) => doc.status === "loading")) return { missing, unknown: [] };
  const known = deviceIndex(ready);
  return { missing, unknown: use.devices.filter((item) => !known.has(item.key)).map((item) => item.id) };
}

export type PlanTagCheck = {
  /** Linked plans that are not in the library. */
  missing: string[];
  /** VLAN IDs tagged in the diagram that no linked plan defines. */
  unknownVlans: number[];
  /** Subnet prefixes tagged in the diagram that no linked plan defines, as written. */
  unknownSubnets: string[];
};

/**
 * Compare the diagram's VLAN and subnet tags with its linked plans. Unknown
 * values are only reported once every linked plan has been read, and only
 * when at least one plan is linked and read.
 */
export function checkPlanTagUse(use: LinkedUse, plans: readonly LinkedDocState<IpPlanDocument>[]): PlanTagCheck {
  const missing = plans.filter((plan) => plan.status === "missing").map((plan) => plan.path);
  const ready = readyDocuments(plans);
  if (ready.length === 0 || plans.some((plan) => plan.status === "loading")) return { missing, unknownVlans: [], unknownSubnets: [] };
  const knownVlans = new Set<number>();
  const knownSubnets = new Set<string>();
  for (const plan of ready) {
    const keys = planKeys(plan);
    for (const id of keys.vlans) knownVlans.add(id);
    for (const prefix of keys.subnets) knownSubnets.add(prefix);
  }
  return {
    missing,
    unknownVlans: use.vlans
      .filter((item) => !knownVlans.has(item.id))
      .map((item) => item.id)
      .sort((a, b) => a - b),
    unknownSubnets: use.subnets.filter((item) => !knownSubnets.has(item.key)).map((item) => item.prefix),
  };
}

export function readyDocuments<T>(docs: readonly LinkedDocState<T>[]): T[] {
  return docs.flatMap((doc) => (doc.status === "ready" ? [doc.document] : []));
}

/** The sentence a circuit term warning uses, in the panel and in the problems list. */
export function contractMessage(id: string, state: ContractState): string {
  return state.kind === "ended"
    ? `Circuit ${id}: the term ended ${state.date}.`
    : `Circuit ${id}: the term ends ${state.date}, in ${state.days} ${state.days === 1 ? "day" : "days"}.`;
}

/**
 * Warnings for one diagram, from what it links and tags and the documents the
 * caller read. They never block a save. A diagram that mutes warnings drops
 * them with every other warning.
 */
export function linkedDataDiagnostics(
  use: LinkedUse,
  docs: LinkedDocSet,
  options: { today?: number; rules?: LintOptions["rules"] } = {},
): LintDiagnostic[] {
  if (!linksAnyDocument(use)) return [];
  const enabled = normalizeLintRules(options.rules);
  const today = options.today ?? todayDay();
  const out: LintDiagnostic[] = [];
  const warn = (ruleId: LinkedRuleId, message: string, span: CheckSpan, subject?: string) => {
    if (!enabled[ruleId]) return;
    out.push({ ruleId, severity: "warning", message, ...span, ...(subject ? { subject } : {}), fixes: [] });
  };

  for (const key of LINKED_DOCUMENT_KEYS) {
    const states = (docs[key] ?? []) as readonly LinkedDocState<unknown>[];
    for (const doc of use.docs[key]) {
      if (states.find((state) => state.path === doc.path)?.status !== "missing") continue;
      warn("linked-missing-document", `The linked ${KEY_NOUN[key]} ${doc.path} is not in this library.`, doc.span, doc.path);
    }
  }

  const spanOf = <T extends { span: CheckSpan }>(items: readonly T[], match: (item: T) => boolean): CheckSpan => items.find(match)?.span ?? FIRST_LINE;

  const cables = checkIdTagUse(use, "cable", docs.cableMaps, today);
  for (const id of cables.unknown) {
    warn("linked-unknown-cable", `Cable ${id} is not in a linked cable map.`, spanOf(use.cables, (item) => item.id === id), id);
  }
  const circuits = checkIdTagUse(use, "circuit", docs.circuitInventories, today);
  for (const id of circuits.unknown) {
    warn("linked-unknown-circuit", `Circuit ${id} is not in a linked circuit inventory.`, spanOf(use.circuits, (item) => item.id === id), id);
  }
  for (const { id, state } of circuits.contracts) {
    warn("linked-circuit-term", contractMessage(id, state), spanOf(use.circuits, (item) => item.key === id.toLowerCase()), id);
  }

  const devices = checkDeviceTagUse(use, docs.rackElevations ?? []);
  for (const id of devices.unknown) {
    warn("linked-unknown-device", `Device ${id} is not in a linked rack elevation.`, spanOf(use.devices, (item) => item.id === id), id);
  }

  const plans = checkPlanTagUse(use, docs.ipPlans);
  for (const id of plans.unknownVlans) {
    warn("linked-unknown-vlan", `VLAN ${id} is not in a linked IP plan.`, spanOf(use.vlans, (item) => item.id === id), String(id));
  }
  for (const prefix of plans.unknownSubnets) {
    warn("linked-unknown-subnet", `Subnet ${prefix} is not in a linked IP plan.`, spanOf(use.subnets, (item) => item.prefix === prefix), prefix);
  }

  out.sort((a, b) => a.from - b.from || a.line - b.line || a.ruleId.localeCompare(b.ruleId));
  return out;
}

/**
 * Reads one linked document. Resolve to `missing` when the path is not in the
 * library or is not that kind of document, and to `loading` when it could
 * not be read for another reason.
 */
export type LinkedDocLoader = (key: LinkedDocumentKey, path: string) => Promise<LinkedDocState<unknown>>;

/** Read every document the diagram links, one read per path. */
export async function loadLinkedDocs(use: LinkedUse, load: LinkedDocLoader): Promise<LinkedDocSet> {
  const read = async (key: LinkedDocumentKey) => Promise.all(use.docs[key].map((doc) => load(key, doc.path)));
  const [ipPlans, cableMaps, circuitInventories, rackElevations] = await Promise.all(LINKED_DOCUMENT_KEYS.map(read));
  return {
    ipPlans: (ipPlans ?? []) as LinkedDocState<IpPlanDocument>[],
    cableMaps: (cableMaps ?? []) as LinkedDocState<CableMapDocument>[],
    circuitInventories: (circuitInventories ?? []) as LinkedDocState<CircuitInventoryDocument>[],
    rackElevations: (rackElevations ?? []) as LinkedDocState<RackElevationDocument>[],
  };
}

const FIRST_LINE: CheckSpan = { from: 0, to: 0, line: 1, column: 1 };

/** The front matter line that lists `raw`, or the line of its key, or line 1. */
function frontMatterSpan(source: string, raw: string, key: LinkedDocumentKey): CheckSpan {
  const value = raw.trim();
  const end = frontMatterEnd(source);
  const head = source.slice(0, end);
  let at = value ? head.indexOf(value) : -1;
  let length = value.length;
  if (at < 0) {
    at = head.search(new RegExp(`\\b${key}\\s*:`));
    length = key.length;
  }
  if (at < 0) return FIRST_LINE;
  const before = source.slice(0, at);
  const line = before.split(/\r\n|\n|\r/).length;
  const lineStart = Math.max(before.lastIndexOf("\n"), before.lastIndexOf("\r")) + 1;
  return { from: at, to: at + length, line, column: at - lineStart + 1 };
}

/** Offset just past the closing `---` of the YAML header, or 0 when there is none. */
function frontMatterEnd(source: string): number {
  const text = source.startsWith("\uFEFF") ? source.slice(1) : source;
  const shift = source.length - text.length;
  const open = /^\s*---[ \t]*(?:\r\n|\n|\r)/.exec(text);
  if (!open) return 0;
  const close = /(?:\r\n|\n|\r)[ \t]*---[ \t]*(?:\r\n|\n|\r|$)/.exec(text.slice(open[0].length));
  if (!close) return 0;
  return shift + open[0].length + close.index + close[0].length;
}
