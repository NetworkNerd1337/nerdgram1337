/**
 * Impact view: what the library records as depending on a device, a cable, a
 * fiber cable, a circuit, or a PDU, or on several of them. Several are worked
 * out as one outage: a server loses power when both of its PDUs are chosen.
 *
 * A PDU takes down the devices with no other recorded feed, and the report
 * follows those devices as it follows a chosen one.
 *
 * Cabling is followed from the subject through patch panels, fiber strands,
 * and splices to the next device, and stops there. A device in the way is
 * never crossed: what it switches or routes is not recorded, so nothing here
 * says whether traffic has another way round. Abandoned runs, disconnected
 * circuits, and runbooks with an outcome are left out. These functions touch
 * no disk.
 */
import { closureMatchesEnd, strandSplices, traceStrand } from "./cableMap/fiber.js";
import { endpointText, type CableEnd, type CableMapDocument, type CableRun, type FiberTrunk } from "./cableMap/model.js";
import type { Circuit } from "./circuits/model.js";
import { deviceMatcher, trunkEnd, type DeviceMatcher, type RefEnd } from "./deviceUsage.js";
import { cableTagId, circuitTagId, deviceTagId, tagTokenSpans } from "./diagramLayers.js";
import { normalizeRackPath } from "./ipplans/model.js";
import { linkedDocuments } from "./linkedDocuments.js";
import { portKey } from "./racks/portLinks.js";
import type { RackDevice, RackPdu } from "./racks/model.js";
import { overloadedWithout, powerLoss, type PowerOutcome } from "./racks/powerLoss.js";
import { stepLabel, stepNumbers } from "./runbooks/model.js";
import { circuitKey, runCircuit } from "./strandCircuits.js";
import type { FindKind, FindSource, FindTarget } from "./valueFind.js";

export const IMPACT_KINDS = ["device", "cable", "fiber", "circuit", "pdu"] as const;
export type ImpactKind = (typeof IMPACT_KINDS)[number];

/** Most rows listed in one section. `totals` holds the full numbers. */
export const MAX_IMPACT_ROWS = 500;
/** Most subjects one search lists. */
export const MAX_IMPACT_SUBJECTS = 40;
/** Most places listed for one device or document. */
const MAX_PLACES = 20;
/** Most things one report starts from. */
export const MAX_IMPACT_ITEMS = 20;

/** A row or line in a library document. */
export type ImpactPlace = { kind: FindKind; path: string; target?: FindTarget };

export type ImpactSubject = {
  kind: ImpactKind;
  /** The document that holds it, as a library path, and that document's name. */
  path: string;
  document: string;
  /** The row id. */
  id: string;
  name: string;
  /** What tells it apart, such as its rack or its two ends. */
  detail: string;
};

export type ImpactDevice = {
  name: string;
  rack: string;
  /** Its row in a rack elevation. Left out when no single row matches. */
  place?: ImpactPlace;
  /** The connections it loses: the cable or circuit, and the device's port. */
  lost: { where: string; port: string; place: ImpactPlace }[];
  lostCount: number;
  /** Cables recorded on the device that are not affected. */
  keeps: number;
};

export type ImpactCircuit = {
  id: string;
  carrier: string;
  status: string;
  /** The A and Z ends the inventory records. */
  a: string;
  z: string;
  /** What ties it to the subject, such as `Carried on Cable C-12`. */
  why: string;
  /** False when a cable map names the ID and no circuit inventory lists it. */
  listed: boolean;
  /** The inventory that lists it. Blank when none does. */
  document: string;
  place: ImpactPlace;
};

export type ImpactCabling = {
  where: string;
  from: string;
  to: string;
  status: string;
  document: string;
  /** False for cabling reached through a patch panel, strand, or splice. */
  direct: boolean;
  place: ImpactPlace;
};

/** A device with a power supply on the chosen PDU. */
export type ImpactPower = {
  name: string;
  rack: string;
  status: string;
  /** `pdu` is given when more than one PDU was chosen. */
  supplies: { psu: number; outlet: string; pdu?: string }[];
  /** The PDUs that still feed it. */
  keeps: string[];
  /** `down` loses every recorded feed, `stays` keeps another PDU, `check` cannot be told from the record. */
  outcome: PowerOutcome;
  /** Why it cannot be told. Blank unless the outcome is `check`. */
  why: string;
  place: ImpactPlace;
};

export type ImpactAddress = { device: string; address: string; hostname: string; interface: string; document: string; place: ImpactPlace };

export type ImpactDocument = {
  kind: FindKind;
  path: string;
  name: string;
  uses: { where: string; names: string; target?: FindTarget }[];
  count: number;
};

export type ImpactReport = {
  /** The first thing chosen. */
  subject: ImpactSubject;
  /** Everything chosen, in order. */
  subjects: ImpactSubject[];
  /** Sites and racks of the chosen things and what they affect, where recorded. */
  locations: string[];
  /** For a PDU, the devices it feeds. Empty for any other subject. */
  power: ImpactPower[];
  devices: ImpactDevice[];
  circuits: ImpactCircuit[];
  cabling: ImpactCabling[];
  addresses: ImpactAddress[];
  documents: ImpactDocument[];
  /** `powerDown` counts the power rows that lose every feed. */
  totals: { power: number; powerDown: number; devices: number; circuits: number; cabling: number; addresses: number; documents: number };
  /** Things that limit the answer, such as a device name that two racks share. */
  notes: string[];
};

type MapSource = Extract<FindSource, { kind: "cablemap" }>;
type CircuitSource = Extract<FindSource, { kind: "circuits" }>;
type RackSource = Extract<FindSource, { kind: "racks" }>;

const SUBJECT_SOURCE: Record<ImpactKind, FindKind> = { device: "racks", cable: "cablemap", fiber: "cablemap", circuit: "circuits", pdu: "racks" };

function key(value: string): string {
  return value.trim().toLowerCase();
}

function words(...parts: string[]): string {
  return parts.map((part) => part.trim()).filter(Boolean).join(" ");
}

function count(total: number, one: string, many: string): string {
  return `${total} ${total === 1 ? one : many}`;
}

function runName(run: CableRun): string {
  return `Cable ${run.label.trim() || run.id}`;
}

function trunkName(trunk: FiberTrunk): string {
  return `Fiber cable ${trunk.label.trim() || trunk.id}`;
}

function runPlace(path: string, run: CableRun): ImpactPlace {
  const cable = run.label.trim();
  return { kind: "cablemap", path, ...(cable ? { target: { cable } } : {}) };
}

function circuitEnd(circuit: Circuit, side: "a" | "z"): string {
  return [circuit[`${side}Site`], circuit[`${side}Demarc`], words(circuit[`${side}Device`], circuit[`${side}Port`])]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" · ");
}

/* --------------------------------------------------------------- subjects */

function* subjectsIn(source: FindSource): Generator<ImpactSubject> {
  const at = { path: source.path, document: source.name.trim() || source.path };
  if (source.kind === "racks") {
    for (const device of source.document.devices) {
      const name = device.name.trim();
      if (name) yield { kind: "device", ...at, id: device.id, name, detail: device.rack.trim() ? `Rack ${device.rack.trim()}` : "" };
    }
    for (const pdu of source.document.pdus) {
      const name = pdu.name.trim();
      const detail = [pdu.rack.trim() && `Rack ${pdu.rack.trim()}`, pdu.feed.trim() && `Feed ${pdu.feed.trim()}`].filter(Boolean).join(" · ");
      if (name) yield { kind: "pdu", ...at, id: pdu.id, name, detail };
    }
  } else if (source.kind === "cablemap") {
    for (const run of source.document.runs) {
      const detail = [endpointText(run.source), endpointText(run.destination)].filter(Boolean).join(" → ");
      yield { kind: "cable", ...at, id: run.id, name: run.label.trim() || run.id, detail };
    }
    for (const trunk of source.document.trunks) {
      const ends = [trunk.sourcePanel.trim(), trunk.destinationPanel.trim()].filter(Boolean).join(" → ");
      yield { kind: "fiber", ...at, id: trunk.id, name: trunk.label.trim() || trunk.id, detail: ends || count(trunk.strands, "strand", "strands") };
    }
  } else if (source.kind === "circuits") {
    for (const circuit of source.document.circuits) {
      const name = circuit.circuitId.trim();
      const ends = [circuit.aSite.trim(), circuit.zSite.trim()].filter(Boolean).join(" → ");
      if (name) yield { kind: "circuit", ...at, id: circuit.id, name, detail: [circuit.carrier.trim(), ends].filter(Boolean).join(" · ") };
    }
  }
}

/** Devices, PDUs, cables, fiber cables, and circuits whose name or detail holds the text. Exact names come first, then names that start with it. */
export function impactSubjects(sources: Iterable<FindSource>, text: string): { subjects: ImpactSubject[]; more: number } {
  const needle = key(text);
  if (!needle) return { subjects: [], more: 0 };
  const found: { subject: ImpactSubject; rank: number }[] = [];
  for (const source of sources) {
    for (const subject of subjectsIn(source)) {
      const name = key(subject.name);
      const rank = name === needle ? 0 : name.startsWith(needle) ? 1 : name.includes(needle) ? 2 : key(subject.detail).includes(needle) ? 3 : -1;
      if (rank >= 0) found.push({ subject, rank });
    }
  }
  found.sort((a, b) => a.rank - b.rank || a.subject.name.localeCompare(b.subject.name, undefined, { numeric: true }) || a.subject.path.localeCompare(b.subject.path));
  return { subjects: found.slice(0, MAX_IMPACT_SUBJECTS).map((item) => item.subject), more: Math.max(0, found.length - MAX_IMPACT_SUBJECTS) };
}

/** The subjects of this kind in one document that a row id or a name means. A row id wins over a name. */
export function findSubjects(sources: Iterable<FindSource>, kind: ImpactKind, path: string, id: string): ImpactSubject[] {
  const all: ImpactSubject[] = [];
  for (const source of sources) {
    if (source.kind !== SUBJECT_SOURCE[kind] || source.path !== path) continue;
    for (const subject of subjectsIn(source)) if (subject.kind === kind) all.push(subject);
  }
  const byId = all.filter((subject) => subject.id === id.trim());
  return byId.length > 0 ? byId : all.filter((subject) => key(subject.name) === key(id));
}

/* ---------------------------------------------------------------- cabling */

export type KnownDevice = { source: RackSource; device: RackDevice };

/** A device or patch panel at a cable end. */
type Node = {
  /** The same for every end that names it. */
  id: string;
  name: string;
  rack: string;
  known?: KnownDevice;
  /** Cabling continues on the other side of the port. */
  panel: boolean;
};

export type RunEnd = { node: Node; port: string; side: string };
export type RunItem = { map: MapSource; run: CableRun; id: string; ends: RunEnd[]; strand: string; retired: boolean };
type StrandItem = { map: MapSource; trunk: FiberTrunk; strand: number };

function knownId(known: KnownDevice): string {
  return `rack\n${known.source.path}\n${known.device.id}`;
}

function strandId(path: string, trunkId: string, strand: number): string {
  return `${path}\n${trunkId}\n${strand}`;
}

/** Every device in the library's rack elevations, with a lookup from a cable end to the one it names. */
export class Devices {
  private readonly byName = new Map<string, { known: KnownDevice; matches: DeviceMatcher }[]>();

  constructor(sources: readonly RackSource[]) {
    for (const source of sources) {
      for (const device of source.document.devices) {
        const name = key(device.name);
        if (!name) continue;
        const entry = { known: { source, device }, matches: deviceMatcher(source.path, source.document, device) };
        const list = this.byName.get(name);
        if (list) list.push(entry);
        else this.byName.set(name, [entry]);
      }
    }
  }

  /** The devices a name in this document can mean. */
  named(source: FindSource, name: string, end?: RefEnd): KnownDevice[] {
    return (this.byName.get(key(name)) ?? []).filter((item) => item.matches(source, name, end)).map((item) => item.known);
  }

  /** The device or panel at an end. Null for an end that names neither. */
  node(source: MapSource, name: string, end: RefEnd, faced: boolean): Node | null {
    if (!name.trim()) return null;
    const found = this.named(source, name, end);
    const roles = found.map((item) => key(item.device.role));
    // A face means a panel, unless the rack elevation says what the device is.
    const panel = roles.length > 0 && roles.every(Boolean) ? roles.every((role) => role === "patch panel") : faced;
    const known = found.length === 1 ? found[0] : undefined;
    const place = [source.path, name, end.building, end.floor, end.room, end.rack].map(key).join("\n");
    return {
      id: known ? knownId(known) : `map\n${place}`,
      name: known?.device.name.trim() ?? name.trim(),
      rack: known?.device.rack.trim() || end.rack.trim(),
      ...(known ? { known } : {}),
      panel,
    };
  }
}

/** Every cable run and strand in the library's cable maps, joined where one continues as another. */
export class Cabling {
  readonly runs = new Map<string, RunItem>();
  /** Runs on each device or panel. */
  readonly onNode = new Map<string, RunItem[]>();
  private readonly onStrand = new Map<string, RunItem[]>();
  private readonly onPanelPort = new Map<string, { item: RunItem; side: string }[]>();
  private readonly maps = new Map<string, MapSource>();

  /** `refine` sees every end before the cables are joined, and may mark more of them as panels. */
  constructor(sources: readonly MapSource[], devices: Devices, refine?: (runs: readonly { run: CableRun; ends: RunEnd[] }[]) => void) {
    const ended = sources.map((map) => map.document.runs.map((run) => ({ run, ends: [run.source, run.destination].flatMap((end) => this.runEnd(map, end, devices)) })));
    refine?.(ended.flat());
    for (const [index, map] of sources.entries()) {
      this.maps.set(map.path, map);
      for (const { run, ends } of ended[index]!) {
        const strand = Number(run.strand);
        const onStrand = run.trunkId && Number.isInteger(strand) && strand > 0 ? strandId(map.path, run.trunkId, strand) : "";
        const item: RunItem = { map, run, id: `${map.path}\n${run.id}`, ends, strand: onStrand, retired: key(run.status) === "abandoned" };
        this.runs.set(item.id, item);
        if (item.retired) continue;
        for (const id of new Set(ends.map((end) => end.node.id))) push(this.onNode, id, item);
        if (onStrand) push(this.onStrand, onStrand, item);
        for (const end of ends) if (end.node.panel && portKey(end.port)) push(this.onPanelPort, `${end.node.id}\n${portKey(end.port)}`, { item, side: end.side });
      }
    }
  }

  private runEnd(map: MapSource, end: CableEnd, devices: Devices): RunEnd[] {
    const side = key(end.side);
    const faced = side === "front" || side === "rear";
    const node = devices.node(map, end.panel, end, faced);
    return node ? [{ node, port: end.port.trim(), side: faced ? side : "" }] : [];
  }

  strand(id: string): StrandItem | null {
    const [path = "", trunkId = "", strand = ""] = id.split("\n");
    const map = this.maps.get(path);
    const trunk = map?.document.trunks.find((item) => item.id === trunkId);
    return map && trunk ? { map, trunk, strand: Number(strand) } : null;
  }

  /** The strands of a fiber cable that anything is recorded on. */
  usedStrands(map: MapSource, trunk: FiberTrunk): string[] {
    const doc = map.document;
    const out: string[] = [];
    for (let strand = 1; strand <= trunk.strands; strand += 1) {
      const id = strandId(map.path, trunk.id, strand);
      const recorded = (doc.strands ?? []).some((item) => item.trunkId === trunk.id && item.strand === strand);
      if (recorded || this.onStrand.has(id) || strandSplices(doc, trunk.id, strand).length > 0) out.push(id);
    }
    return out;
  }

  /** Follow these runs and strands through strands, splices, and patch panel ports. */
  follow(runIds: readonly string[], strandIds: readonly string[]): { runs: Set<string>; strands: Set<string> } {
    const runs = new Set(runIds);
    const strands = new Set(strandIds);
    const runQueue = [...runs];
    const strandQueue = [...strands];
    const addRun = (item: RunItem) => {
      if (runs.has(item.id)) return;
      runs.add(item.id);
      runQueue.push(item.id);
    };
    const addStrand = (id: string) => {
      if (strands.has(id)) return;
      strands.add(id);
      strandQueue.push(id);
    };
    while (runQueue.length > 0 || strandQueue.length > 0) {
      const strand = strandQueue.pop();
      if (strand !== undefined) {
        const item = this.strand(strand);
        for (const run of this.onStrand.get(strand) ?? []) addRun(run);
        if (!item) continue;
        for (const hop of traceStrand(item.map.document, item.trunk.id, item.strand).hops) {
          if (hop.kind === "strand" && hop.trunkId && hop.strand) addStrand(strandId(item.map.path, hop.trunkId, hop.strand));
        }
        continue;
      }
      const run = this.runs.get(runQueue.pop()!);
      if (!run) continue;
      if (run.strand) addStrand(run.strand);
      for (const end of run.ends) {
        if (!end.node.panel || !portKey(end.port)) continue;
        for (const next of this.onPanelPort.get(`${end.node.id}\n${portKey(end.port)}`) ?? []) {
          // Two cables on the same face of a port do not meet through the panel.
          if (!end.side || end.side !== next.side) addRun(next.item);
        }
      }
    }
    return { runs, strands };
  }
}

function push<T>(map: Map<string, T[]>, id: string, value: T): void {
  const list = map.get(id);
  if (list) list.push(value);
  else map.set(id, [value]);
}

/** The devices and panels a fiber cable ends on. An end at a splice point is neither. */
function trunkNodes(map: MapSource, trunk: FiberTrunk, devices: Devices): Node[] {
  const doc: CableMapDocument = map.document;
  return (["source", "destination"] as const).flatMap((side) => {
    const name = side === "source" ? trunk.sourcePanel : trunk.destinationPanel;
    if ((doc.closures ?? []).some((closure) => closureMatchesEnd(closure, name))) return [];
    // A fiber cable ends on a panel unless a rack elevation says otherwise.
    const node = devices.node(map, name, trunkEnd(doc, trunk, side), true);
    return node ? [node] : [];
  });
}

/* ----------------------------------------------------------------- report */

/** `1-4, 7` */
function ranges(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let index = 0; index < sorted.length; index += 1) {
    const first = sorted[index]!;
    while (sorted[index + 1] === sorted[index]! + 1) index += 1;
    out.push(first === sorted[index] ? String(first) : `${first}-${sorted[index]}`);
  }
  return out.join(", ");
}

function linksTo(source: Extract<FindSource, { kind: "diagram" }>, field: "cableMaps" | "circuitInventories", paths: ReadonlySet<string>): boolean {
  const links = linkedDocuments(source.source, field);
  return links.length === 0 || links.some((link) => paths.has(key(normalizeRackPath(link))));
}

/** The devices the chosen PDUs of one rack elevation feed, with notes on what the record cannot say. */
function powerRows(source: RackSource, pdus: readonly RackPdu[], several: boolean, notes: string[], later: string[]): ImpactPower[] {
  const doc = source.document;
  const rows = powerLoss(doc, pdus).map((row): ImpactPower => ({
    name: row.device.name.trim() || "Unnamed device",
    rack: row.device.rack.trim(),
    status: row.device.status.trim(),
    supplies: row.supplies.map((item) => ({ psu: item.psu, outlet: item.outlet, ...(several ? { pdu: item.pdu } : {}) })),
    keeps: row.keeps,
    outcome: row.outcome,
    why: row.why,
    place: { kind: "racks", path: source.path, target: { view: "devices", row: row.device.id, field: "name" } },
  }));
  for (const pdu of pdus) {
    if (powerLoss(doc, [pdu]).length === 0) notes.push(`No power supply in ${source.name.trim() || source.path} names ${pdu.name.trim()}.`);
  }
  const inRack = new Map<string, RackPdu[]>();
  for (const pdu of pdus) push(inRack, key(pdu.rack), pdu);
  for (const lost of inRack.values()) {
    for (const item of overloadedWithout(doc, lost[0]!.rack, lost)) {
      later.push(`${item.name} would carry ${item.watts} W without ${lost.map((pdu) => pdu.name.trim()).join(" and ")}, over 80% of its rating (${item.usable} W).`);
    }
  }
  for (const pdu of pdus) {
    if (doc.pdus.some((item) => !pdus.includes(item) && key(item.name) === key(pdu.name) && key(item.rack) === key(pdu.rack))) {
      later.push(`Another PDU in the same rack is named ${pdu.name.trim()}. Power supplies on either one are listed.`);
    }
  }
  return rows;
}

const POWER_ORDER: Record<PowerOutcome, number> = { down: 0, check: 1, stays: 2 };

/** What depends on the chosen things, all out of service together. `sources` holds every library document. */
export function impactOf(chosen: ImpactSubject | readonly ImpactSubject[], sources: readonly FindSource[]): ImpactReport {
  const subjects = "kind" in chosen ? [chosen] : [...chosen];
  const subject = subjects[0]!;
  const several = subjects.length > 1;
  const wanted = (kind: ImpactKind, path: string, id: string) => subjects.some((item) => item.kind === kind && item.path === path && item.id === id);
  const maps = sources.filter((item): item is MapSource => item.kind === "cablemap");
  const inventories = sources.filter((item): item is CircuitSource => item.kind === "circuits");
  const racks = sources.filter((item): item is RackSource => item.kind === "racks");
  const devices = new Devices(racks);
  const cabling = new Cabling(maps, devices);
  const notes: string[] = [];

  // The devices that are out of service: the chosen ones, and those the PDUs take down.
  const selves: KnownDevice[] = [];
  const power: ImpactPower[] = [];
  const targetNames = new Set(subjects.filter((item) => item.kind === "fiber" || item.kind === "pdu").map((item) => key(item.name)));
  for (const source of racks) {
    for (const device of source.document.devices) if (wanted("device", source.path, device.id)) selves.push({ source, device });
  }
  const chosenDevices = new Set(selves.map(knownId));
  const later: string[] = [];
  const pduCount = subjects.filter((item) => item.kind === "pdu").length;
  for (const source of racks) {
    const pdus = source.document.pdus.filter((item) => wanted("pdu", source.path, item.id));
    if (pdus.length === 0) continue;
    const rows = powerRows(source, pdus, pduCount > 1, notes, later);
    power.push(...rows);
    // Light passes a patch panel with no power, so its cabling stays up.
    const down = new Set(rows.filter((row) => row.outcome === "down").map((row) => row.place.target?.row));
    for (const device of source.document.devices) {
      if (device.name.trim() && down.has(device.id) && key(device.role) !== "patch panel" && !chosenDevices.has(knownId({ source, device }))) selves.push({ source, device });
    }
  }
  power.sort((a, b) => POWER_ORDER[a.outcome] - POWER_ORDER[b.outcome]);
  const unsure = power.filter((row) => row.outcome === "check").length;
  if (unsure > 0) notes.push(`${count(unsure, "device", "devices")} may lose power. The tables below follow only devices that lose every recorded feed.`);
  notes.push(...later);
  for (const { device } of selves) {
    const others = racks.flatMap((item) => item.document.devices).filter((item) => key(item.name) === key(device.name)).length - 1;
    if (others > 0) {
      notes.push(`${others === 1 ? "Another device is" : `${others} other devices are`} named ${device.name.trim()}. A circuit, address, tag, or runbook step that gives only the name is listed here too.`);
    }
  }
  const selfIds = new Set(selves.map(knownId));
  const selfMatchers = selves.map(({ source, device }) => ({ name: device.name.trim(), matches: deviceMatcher(source.path, source.document, device) }));
  const selfNamed = (source: FindSource, name: string) => selfMatchers.find((item) => item.matches(source, name))?.name ?? "";
  const matchesSelf: DeviceMatcher = (source, name) => selfNamed(source, name) !== "";

  // Where the subject touches cabling.
  const startRuns: string[] = [];
  const startStrands: string[] = [];
  const directTrunks = new Set<string>();
  const wantedCircuits = new Set(subjects.filter((item) => item.kind === "circuit").map((item) => circuitKey(item.name)));
  for (const item of subjects) if (item.kind === "cable") startRuns.push(`${item.path}\n${item.id}`);
  for (const id of selfIds) for (const item of cabling.onNode.get(id) ?? []) startRuns.push(item.id);
  for (const map of maps) {
    const doc = map.document;
    for (const trunk of doc.trunks) {
      if (wanted("fiber", map.path, trunk.id) || (selfIds.size > 0 && trunkNodes(map, trunk, devices).some((node) => selfIds.has(node.id)))) {
        directTrunks.add(`${map.path}\n${trunk.id}`);
        startStrands.push(...cabling.usedStrands(map, trunk));
        // A run can name its fiber cable and no strand.
        for (const run of doc.runs) if (run.trunkId === trunk.id && key(run.status) !== "abandoned") startRuns.push(`${map.path}\n${run.id}`);
      }
    }
    if (wantedCircuits.size === 0) continue;
    for (const run of doc.runs) {
      if (wantedCircuits.has(circuitKey(run.circuit ?? "")) && key(run.status) !== "abandoned") startRuns.push(`${map.path}\n${run.id}`);
    }
    for (const strand of doc.strands ?? []) if (wantedCircuits.has(circuitKey(strand.circuit))) startStrands.push(strandId(map.path, strand.trunkId, strand.strand));
  }
  const path = cabling.follow(startRuns, startStrands);
  /** Nothing in a cable map is recorded on this chosen device or circuit. */
  const untouched = (item: ImpactSubject) => {
    if (item.kind === "device") {
      const id = `rack\n${item.path}\n${item.id}`;
      return !cabling.onNode.has(id) && !maps.some((map) => map.document.trunks.some((trunk) => trunkNodes(map, trunk, devices).some((node) => node.id === id)));
    }
    if (item.kind !== "circuit") return false;
    const id = circuitKey(item.name);
    return !maps.some(
      (map) =>
        map.document.runs.some((run) => circuitKey(run.circuit ?? "") === id && key(run.status) !== "abandoned") ||
        (map.document.strands ?? []).some((strand) => circuitKey(strand.circuit) === id),
    );
  };
  const runs = [...cabling.runs.values()].filter((item) => path.runs.has(item.id));
  const direct = new Set([...startRuns, ...startStrands]);

  // Fiber cables on the path, each with its strands.
  const trunks = new Map<string, { map: MapSource; trunk: FiberTrunk; strands: number[]; direct: boolean }>();
  for (const id of path.strands) {
    const item = cabling.strand(id);
    if (!item) continue;
    const trunkId = `${item.map.path}\n${item.trunk.id}`;
    const row = trunks.get(trunkId) ?? { map: item.map, trunk: item.trunk, strands: [], direct: false };
    row.strands.push(item.strand);
    row.direct ||= direct.has(id);
    trunks.set(trunkId, row);
  }
  for (const id of directTrunks) {
    const [mapPath, trunkId] = id.split("\n");
    const map = maps.find((item) => item.path === mapPath);
    const trunk = map?.document.trunks.find((item) => item.id === trunkId);
    if (map && trunk && !trunks.has(id)) trunks.set(id, { map, trunk, strands: [], direct: true });
  }

  const trunkRows = [...trunks.values()].map((row): ImpactCabling => ({
    where: trunkName(row.trunk) + (row.strands.length > 0 ? `, ${row.strands.length === 1 ? "strand" : "strands"} ${ranges(row.strands)}` : ""),
    from: row.trunk.sourcePanel.trim(),
    to: row.trunk.destinationPanel.trim(),
    status: "",
    document: row.map.name.trim() || row.map.path,
    direct: row.direct,
    place: { kind: "cablemap", path: row.map.path, target: { fiberCable: row.trunk.id } },
  }));
  const runRows = runs.map((item): ImpactCabling => ({
    where: runName(item.run),
    from: endpointText(item.run.source),
    to: endpointText(item.run.destination),
    status: item.run.status.trim(),
    document: item.map.name.trim() || item.map.path,
    direct: direct.has(item.id),
    place: runPlace(item.map.path, item.run),
  }));
  const cablingRows = [...runRows, ...trunkRows].sort((a, b) => Number(b.direct) - Number(a.direct));

  // Devices that lose a connection. A patch panel is on the path, and loses nothing of its own.
  const lost = new Map<string, ImpactDevice>();
  const lose = (node: Node, where: string, port: string, place: ImpactPlace) => {
    if (selfIds.has(node.id)) return;
    const row: ImpactDevice = lost.get(node.id) ?? {
      name: node.name,
      rack: node.rack,
      ...(node.known ? { place: { kind: "racks", path: node.known.source.path, target: { view: "devices", row: node.known.device.id, field: "name" } } } : {}),
      lost: [],
      lostCount: 0,
      keeps: (cabling.onNode.get(node.id) ?? []).filter((item) => !path.runs.has(item.id)).length,
    };
    row.lostCount += 1;
    if (row.lost.length < MAX_PLACES) row.lost.push({ where, port, place });
    lost.set(node.id, row);
  };
  for (const item of runs) {
    for (const end of item.ends) if (!end.node.panel) lose(end.node, runName(item.run), end.port, runPlace(item.map.path, item.run));
  }
  for (const row of trunks.values()) {
    for (const node of trunkNodes(row.map, row.trunk, devices)) {
      if (!node.panel) lose(node, trunkName(row.trunk), "", { kind: "cablemap", path: row.map.path, target: { fiberCable: row.trunk.id } });
    }
  }

  // Circuits on the path, by the first cable that carries each, and circuits that end on the device.
  const carried = new Map<string, { id: string; where: string; more: number; place: ImpactPlace }>();
  const carry = (id: string, where: string, place: ImpactPlace) => {
    const found = carried.get(circuitKey(id));
    if (found) found.more += 1;
    else if (id.trim()) carried.set(circuitKey(id), { id: id.trim(), where, more: 0, place });
  };
  for (const item of runs) carry(runCircuit(item.map.document, item.run).circuit, runName(item.run), runPlace(item.map.path, item.run));
  for (const row of trunks.values()) {
    const place: ImpactPlace = { kind: "cablemap", path: row.map.path, target: { fiberCable: row.trunk.id } };
    for (const record of row.map.document.strands ?? []) {
      if (record.trunkId === row.trunk.id && row.strands.includes(record.strand)) carry(record.circuit, `strand ${record.strand} of ${row.trunk.label.trim() || row.trunk.id}`, place);
    }
  }
  // Where the work and its effects are. A rack is named with its site, since two sites can share a rack name.
  const locations = new Map<string, string>();
  const locate = (site: string, rack: string) => {
    const text = [site.trim(), rack.trim() && `Rack ${rack.trim()}`].filter(Boolean).join(" · ");
    if (text && !locations.has(key(text))) locations.set(key(text), text);
  };
  const siteOf = (path: string) => racks.find((item) => item.path === path)?.document.fields.site ?? "";
  for (const item of subjects) if (item.kind === "pdu") locate(siteOf(item.path), racks.find((rack) => rack.path === item.path)?.document.pdus.find((pdu) => pdu.id === item.id)?.rack ?? "");
  for (const { source, device } of selves) locate(siteOf(source.path), device.rack);
  const circuits: ImpactCircuit[] = [];
  const listed = new Set<string>();
  const affectedIds = new Set<string>();
  const circuitPaths = new Set<string>();
  // Both ends of a circuit lose it. The cabling may already have reached one of them.
  const loseEnds = (source: CircuitSource, circuit: Circuit, place: ImpactPlace) => {
    for (const side of ["a", "z"] as const) {
      const name = circuit[`${side}Device`].trim();
      if (!name || matchesSelf(source, name)) continue;
      const found = devices.named(source, name);
      const known = found.length === 1 ? found[0] : undefined;
      const same = known ? [] : [...lost.entries()].filter(([, row]) => key(row.name) === key(name));
      const node: Node = {
        id: known ? knownId(known) : same.length === 1 ? same[0]![0] : `name\n${key(name)}`,
        name,
        rack: known?.device.rack.trim() ?? "",
        ...(known ? { known } : {}),
        panel: false,
      };
      lose(node, `Circuit ${circuit.circuitId.trim() || circuit.id}`, circuit[`${side}Port`].trim(), place);
    }
  };
  for (const source of inventories) {
    for (const circuit of source.document.circuits) {
      const id = circuitKey(circuit.circuitId);
      if (id) listed.add(id);
      const place: ImpactPlace = { kind: "circuits", path: source.path, target: { row: circuit.id, field: "circuitId" } };
      if (id && wantedCircuits.has(id)) {
        if (!wanted("circuit", source.path, circuit.id)) continue;
        locate(circuit.aSite, "");
        locate(circuit.zSite, "");
        circuitPaths.add(key(source.path));
        loseEnds(source, circuit, place);
        continue;
      }
      if (key(circuit.status) === "disconnected") continue;
      const why: string[] = [];
      for (const side of ["a", "z"] as const) {
        const name = circuit[`${side}Device`];
        if (name.trim() && matchesSelf(source, name)) why.push(`${side.toUpperCase()} end on ${words(name, circuit[`${side}Port`])}`);
      }
      const on = id ? carried.get(id) : undefined;
      if (on) why.push(`Carried on ${on.where}${on.more > 0 ? ` and ${on.more} more` : ""}`);
      if (why.length === 0) continue;
      if (id) affectedIds.add(id);
      circuitPaths.add(key(source.path));
      loseEnds(source, circuit, place);
      locate(circuit.aSite, "");
      locate(circuit.zSite, "");
      circuits.push({
        id: circuit.circuitId.trim() || circuit.id,
        carrier: circuit.carrier.trim(),
        status: circuit.status.trim(),
        a: circuitEnd(circuit, "a"),
        z: circuitEnd(circuit, "z"),
        why: why.join(". "),
        listed: true,
        document: source.name.trim() || source.path,
        place,
      });
    }
  }
  for (const [id, on] of carried) {
    if (listed.has(id) || wantedCircuits.has(id)) continue;
    affectedIds.add(id);
    circuits.push({ id: on.id, carrier: "", status: "", a: "", z: "", why: `Carried on ${on.where}${on.more > 0 ? ` and ${on.more} more` : ""}`, listed: false, document: "", place: on.place });
  }
  for (const id of wantedCircuits) affectedIds.add(id);

  // Addresses, and the documents that name the subject, a circuit, or a cable on the path.
  const addresses: ImpactAddress[] = [];
  const documents: ImpactDocument[] = [];
  const cableIds = new Set(runs.map((item) => key(item.run.label)).filter(Boolean));
  const mapPaths = new Set(runs.map((item) => key(item.map.path)));
  for (const source of sources) {
    if (source.kind === "ipplan" && selves.length > 0) {
      for (const host of source.document.hosts ?? []) {
        const device = host.device.trim() ? selfNamed(source, host.device) : "";
        if (!device) continue;
        addresses.push({
          device,
          address: host.address.trim(),
          hostname: host.hostname.trim(),
          interface: host.interface.trim(),
          document: source.name.trim() || source.path,
          place: { kind: "ipplan", path: source.path, target: { view: "hosts", row: host.id, field: "address" } },
        });
      }
    }
    const uses: ImpactDocument["uses"] = [];
    if (source.kind === "diagram") {
      const cables = cableIds.size > 0 && linksTo(source, "cableMaps", mapPaths);
      const onCircuits = affectedIds.size > 0 && linksTo(source, "circuitInventories", circuitPaths);
      for (const span of tagTokenSpans(source.source)) {
        const at = { where: `Line ${span.line}`, target: { line: span.line } };
        const device = deviceTagId(span.tag);
        const cable = cableTagId(span.tag);
        const circuit = circuitTagId(span.tag);
        if (device && matchesSelf(source, device)) uses.push({ ...at, names: `Device ${device}` });
        else if (cable && cables && cableIds.has(key(cable))) uses.push({ ...at, names: `Cable ${cable}` });
        else if (circuit && onCircuits && affectedIds.has(circuitKey(circuit))) uses.push({ ...at, names: `Circuit ${circuit}` });
      }
    } else if (source.kind === "runbook" && !source.document.fields.outcome.trim()) {
      const numbers = stepNumbers(source.document.steps);
      for (const step of source.document.steps) {
        const target = step.target.trim();
        const id = key(target);
        if (!id) continue;
        if (!matchesSelf(source, target) && !cableIds.has(id) && !affectedIds.has(id) && !targetNames.has(id)) continue;
        uses.push({ where: stepLabel(step, numbers), names: target, target: { view: "steps", row: step.id, field: "target" } });
      }
    }
    if (uses.length > 0) documents.push({ kind: source.kind, path: source.path, name: source.name.trim() || source.path, uses: uses.slice(0, MAX_PLACES), count: uses.length });
  }

  if (pduCount > 0 && selves.length > 0 && cablingRows.length === 0) notes.push("No cable map records cabling on the devices that lose power.");
  for (const item of subjects) {
    if (item.kind === "pdu" || (cablingRows.length > 0 && !(several && untouched(item)))) continue;
    notes.push(item.kind === "circuit" ? `No cable run or fiber strand carries ${item.name}, so only its recorded ends are listed.` : `No cable map records cabling on ${item.name}.`);
  }
  for (const row of lost.values()) locate(row.place ? siteOf(row.place.path) : "", row.rack);
  const deviceRows = [...lost.values()].sort((a, b) => a.keeps - b.keeps || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const cut = <T>(rows: T[]) => rows.slice(0, MAX_IMPACT_ROWS);
  return {
    subject,
    subjects,
    locations: [...locations.values()].slice(0, MAX_IMPACT_ROWS),
    power: cut(power),
    devices: cut(deviceRows),
    circuits: cut(circuits),
    cabling: cut(cablingRows),
    addresses: cut(addresses),
    documents: cut(documents),
    totals: { power: power.length, powerDown: power.filter((row) => row.outcome === "down").length, devices: deviceRows.length, circuits: circuits.length, cabling: cablingRows.length, addresses: addresses.length, documents: documents.length },
    notes: [...new Set(notes)],
  };
}
