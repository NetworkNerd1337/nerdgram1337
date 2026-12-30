/**
 * Find a value across the library: a prefix, an address, a VLAN, a circuit
 * ID, a serial number, or any other text. These functions read documents a
 * caller already loaded. They touch no disk and change nothing.
 *
 * An address matches a subnet that holds it and the same address. A prefix
 * matches itself, the subnets and addresses inside it, and the subnets that
 * hold it. `VLAN 30`, `vlan:30`, and a bare `30` match VLAN 30 in a VLAN field
 * and in text such as `vlan:30` or `VLAN 30`. Other text matches with case
 * ignored.
 */
import { SCHEDULE_COLUMNS, fieldValue, type CableMapDocument } from "./cableMap/model.js";
import { CIRCUIT_COLUMNS, type CircuitInventoryDocument } from "./circuits/model.js";
import {
  parseIpAddress,
  parsePrefix,
  prefixContainsAddress,
  prefixContainsPrefix,
  type IpAddress,
  type IpPrefix,
} from "./ipplans/address.js";
import { HOST_COLUMNS, PLAN_FIELD_SPECS, SUBNET_COLUMNS, VLAN_COLUMNS, type IpPlanDocument } from "./ipplans/model.js";
import { portLabel } from "./racks/ports.js";
import { DEVICE_COLUMNS, PDU_COLUMNS, PORT_COLUMNS, RACK_COLUMNS, SITE_FIELD_SPECS, type RackElevationDocument } from "./racks/model.js";
import { SITE_DETAIL_SPECS, SITE_LINK_INFO, siteLinkKind, type SiteDocument } from "./sites/model.js";
import { RECORD_FIELD_SPECS, STEP_COLUMNS, stepLabel, stepNumbers, type RunbookDocument } from "./runbooks/model.js";

/** Document kinds, named as the API names them. */
export const FIND_KINDS = ["diagram", "cablemap", "circuits", "runbook", "racks", "ipplan", "site"] as const;
export type FindKind = (typeof FIND_KINDS)[number];

/** Longest query, in characters. */
export const MAX_FIND_QUERY = 200;
/** Most documents in one result. */
export const MAX_FIND_DOCUMENTS = 200;
/** Most matches listed for one document. The rest are counted in `more`. */
export const MAX_FIND_MATCHES = 20;
/** Longest value shown for a match, in characters. */
const MAX_VALUE = 160;

/** How the query was read. */
export type FindAs = "address" | "prefix" | "vlan" | "text";

export type FindQuery = {
  /** The query as typed, trimmed. */
  text: string;
  as: FindAs;
  /** Lower-case text, for a text match. */
  needle: string;
  address?: IpAddress;
  prefix?: IpPrefix;
  /** Set for `VLAN 30`, `vlan:30`, and a bare number from 1 to 4094. */
  vlan?: number;
};

/** How a match relates to the query. `contains`: the field's subnet holds the query. `inside`: the field's value is inside the query prefix. */
export type FindRelation = "equal" | "contains" | "inside" | "text";

/** Where a match is, for a link that opens the document on it. */
export type FindTarget = {
  /** A diagram source line, from 1. */
  line?: number;
  /** A cable map run's Cable ID: the schedule opens filtered to it. */
  cable?: string;
  /** A cable map fiber cable's id: the Fiber strands tab opens on it. */
  fiberCable?: string;
  /** A cable map splice point's id: the Splices tab opens on it. */
  splicePoint?: string;
  /** The editor tab that holds the match, such as `devices`, `steps`, or `subnets`. A circuit inventory has none. */
  view?: string;
  /** The id of the matched row. Left out for a field of the change record, site, or plan form. */
  row?: string;
  /** The id of the matched column or form field. */
  field?: string;
};

export type FindMatch = {
  /** The row or part of the document, such as `Cable C-12`, `Device core-sw1`, or `Line 14`. */
  where: string;
  /** The field, such as `Serial` or `Circuit`. Blank for a diagram line. */
  field: string;
  /** The field's text, cut to 160 characters. */
  value: string;
  relation: FindRelation;
  target?: FindTarget;
};

export type FindDocument = {
  kind: FindKind;
  path: string;
  /** The document's own name, or the diagram's title. */
  name: string;
  matches: FindMatch[];
  /** Matches past the first 20 that are not listed. */
  more: number;
};

export type FindResult = {
  query: string;
  as: FindAs;
  documents: FindDocument[];
  /** True when more documents matched than the result lists. */
  truncated: boolean;
};

/** A field a document holds, before it is compared with the query. */
type Field = { where: string; field: string; value: string; vlanField?: boolean; target?: FindTarget };

const VLAN_TEXT = /^vlan[\s:_-]*(\d{1,4})$/i;

function vlanNumber(value: number): number | undefined {
  return Number.isInteger(value) && value >= 1 && value <= 4094 ? value : undefined;
}

/** Read a query. Null when it is blank or too short to match anything useful. */
export function parseFindQuery(raw: string): FindQuery | null {
  const text = raw.trim().slice(0, MAX_FIND_QUERY);
  if (text.length < 2 && !/^\d$/.test(text)) return null;
  const needle = text.toLowerCase();
  const prefix = parsePrefix(text);
  if (prefix) return { text, as: "prefix", needle, prefix };
  const address = parseIpAddress(text);
  if (address) return { text, as: "address", needle, address };
  const tagged = VLAN_TEXT.exec(text);
  if (tagged) {
    const vlan = vlanNumber(Number(tagged[1]));
    if (vlan !== undefined) return { text, as: "vlan", needle, vlan };
  }
  if (/^\d{1,4}$/.test(text)) {
    const vlan = vlanNumber(Number(text));
    if (vlan !== undefined) return { text, as: "vlan", needle, vlan };
  }
  return { text, as: "text", needle };
}

/** Address-like tokens in a value: dotted IPv4 and colon IPv6, with an optional prefix length. */
const IP_TOKEN = /[0-9A-Fa-f:.]*[0-9A-Fa-f][0-9A-Fa-f:.]*(?:\/\d{1,3})?/g;

function ipRelation(query: FindQuery, value: string): FindRelation | null {
  let best: FindRelation | null = null;
  for (const match of value.matchAll(IP_TOKEN)) {
    const token = match[0];
    if (!token.includes(".") && !token.includes(":")) continue;
    const prefix = token.includes("/") ? parsePrefix(token) : null;
    const address = prefix ? null : parseIpAddress(token);
    if (!prefix && !address) continue;
    let relation: FindRelation | null = null;
    if (query.address) {
      if (address && address.family === query.address.family && address.value === query.address.value) relation = "equal";
      else if (prefix && prefixContainsAddress(prefix, query.address)) relation = "contains";
    } else if (query.prefix) {
      if (prefix && prefix.family === query.prefix.family && prefix.network === query.prefix.network && prefix.length === query.prefix.length) {
        relation = "equal";
      } else if (prefix && prefixContainsPrefix(query.prefix, prefix)) relation = "inside";
      else if (prefix && prefixContainsPrefix(prefix, query.prefix)) relation = "contains";
      else if (address && prefixContainsAddress(query.prefix, address)) relation = "inside";
    }
    if (relation === "equal") return relation;
    if (relation && !best) best = relation;
  }
  return best;
}

/** VLAN numbers a VLAN field lists: `30`, `30, 40`, `100-110`, or `vlan 30`. */
function vlanFieldHolds(value: string, vlan: number): boolean {
  for (const match of value.matchAll(/(\d{1,4})(?:\s*-\s*(\d{1,4}))?/g)) {
    const first = Number(match[1]);
    const last = match[2] ? Number(match[2]) : first;
    if (vlan >= Math.min(first, last) && vlan <= Math.max(first, last)) return true;
  }
  return false;
}

function vlanTextHolds(value: string, vlan: number): boolean {
  return new RegExp(`(?:^|[^a-z0-9])vlan[\\s:_-]*0*${vlan}(?![0-9])`, "i").test(value);
}

/** How one field relates to the query, or null when it does not match. */
export function matchField(query: FindQuery, value: string, vlanField = false): FindRelation | null {
  const text = value.trim();
  if (!text) return null;
  if (query.address || query.prefix) return ipRelation(query, text);
  if (query.vlan !== undefined) {
    if (vlanField) return vlanFieldHolds(text, query.vlan) ? "equal" : null;
    if (vlanTextHolds(text, query.vlan)) return "text";
    // `VLAN 30` as typed also matches the same words in text.
    return query.as === "vlan" && !/^\d+$/.test(query.text) && text.toLowerCase().includes(query.needle) ? "text" : null;
  }
  const at = text.toLowerCase().indexOf(query.needle);
  if (at < 0) return null;
  return text.length === query.needle.length ? "equal" : "text";
}

function shortValue(value: string): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > MAX_VALUE ? `${flat.slice(0, MAX_VALUE - 1)}…` : flat;
}

function collect(query: FindQuery, fields: Iterable<Field>): { matches: FindMatch[]; more: number } {
  const matches: FindMatch[] = [];
  let more = 0;
  for (const item of fields) {
    const relation = matchField(query, item.value, item.vlanField);
    if (!relation) continue;
    if (matches.length >= MAX_FIND_MATCHES) {
      more += 1;
      continue;
    }
    matches.push({
      where: item.where,
      field: item.field,
      value: shortValue(item.value),
      relation,
      ...(item.target ? { target: item.target } : {}),
    });
  }
  return { matches, more };
}

function* columnFields<T extends Record<string, string>>(
  where: string,
  row: T,
  columns: readonly { id: string; label: string }[],
  at: { view?: string; row: string },
  vlanIds: readonly string[] = [],
): Generator<Field> {
  for (const column of columns) {
    yield {
      where,
      field: column.label,
      value: row[column.id] ?? "",
      vlanField: vlanIds.includes(column.id),
      target: { ...at, field: column.id },
    };
  }
}

function* cableMapFields(doc: CableMapDocument): Generator<Field> {
  for (const run of doc.runs) {
    const label = run.label.trim() || run.id;
    const target = run.label.trim() ? { cable: run.label.trim() } : undefined;
    for (const column of SCHEDULE_COLUMNS) {
      // The trunk column holds an internal id. Its label is matched on the fiber cable.
      if (column.id === "trunkId") continue;
      yield { where: `Cable ${label}`, field: column.label, value: fieldValue(run, column.id), ...(target ? { target } : {}) };
    }
  }
  for (const trunk of doc.trunks) {
    const where = `Fiber cable ${trunk.label || trunk.id}`;
    const target = { fiberCable: trunk.id };
    yield { where, field: "Label", value: trunk.label, target };
    yield { where, field: "A end", value: trunk.sourcePanel, target };
    yield { where, field: "Z end", value: trunk.destinationPanel, target };
    yield { where, field: "Notes", value: trunk.notes ?? "", target };
  }
  const trunkLabels = new Map(doc.trunks.map((trunk) => [trunk.id, trunk.label || trunk.id]));
  for (const strand of doc.strands ?? []) {
    const where = `Strand ${strand.strand} of ${trunkLabels.get(strand.trunkId) ?? strand.trunkId}`;
    const target = { fiberCable: strand.trunkId };
    yield { where, field: "Circuit", value: strand.circuit, target };
    yield { where, field: "Service", value: strand.service, target };
    yield { where, field: "A end", value: strand.aEnd, target };
    yield { where, field: "Z end", value: strand.zEnd, target };
    yield { where, field: "Notes", value: strand.notes, target };
  }
  for (const closure of doc.closures ?? []) {
    const where = `Splice point ${closure.label || closure.id}`;
    const target = { splicePoint: closure.id };
    yield { where, field: "Label", value: closure.label, target };
    yield { where, field: "Location", value: [closure.building, closure.room, closure.location].filter(Boolean).join(" "), target };
    yield { where, field: "Notes", value: closure.notes, target };
  }
}

function* circuitFields(doc: CircuitInventoryDocument): Generator<Field> {
  for (const circuit of doc.circuits) {
    yield* columnFields(`Circuit ${circuit.circuitId.trim() || circuit.id}`, circuit, CIRCUIT_COLUMNS, { row: circuit.id }, ["vlan"]);
  }
}

function* runbookFields(doc: RunbookDocument): Generator<Field> {
  for (const spec of RECORD_FIELD_SPECS) {
    yield { where: "Change record", field: spec.label, value: doc.fields[spec.id] ?? "", target: { view: "record", field: spec.id } };
  }
  const numbers = stepNumbers(doc.steps);
  for (const step of doc.steps) yield* columnFields(stepLabel(step, numbers), step, STEP_COLUMNS, { view: "steps", row: step.id });
}

function* rackFields(doc: RackElevationDocument): Generator<Field> {
  for (const spec of SITE_FIELD_SPECS) {
    yield { where: "Site", field: spec.label, value: doc.fields[spec.id] ?? "", target: { view: "site", field: spec.id } };
  }
  for (const rack of doc.racks) yield* columnFields(`Rack ${rack.name.trim() || rack.id}`, rack, RACK_COLUMNS, { view: "racks", row: rack.id });
  for (const device of doc.devices) yield* columnFields(`Device ${device.name.trim() || device.id}`, device, DEVICE_COLUMNS, { view: "devices", row: device.id });
  for (const port of doc.ports) yield* columnFields(`Port ${portLabel(port) || port.id}`, port, PORT_COLUMNS, { view: "ports", row: port.id }, ["vlan", "taggedVlans"]);
  for (const pdu of doc.pdus) yield* columnFields(`PDU ${pdu.name.trim() || pdu.id}`, pdu, PDU_COLUMNS, { view: "pdus", row: pdu.id });
}

function* ipPlanFields(doc: IpPlanDocument): Generator<Field> {
  for (const spec of PLAN_FIELD_SPECS) {
    yield { where: "Plan", field: spec.label, value: doc.fields[spec.id] ?? "", target: { view: "plan", field: spec.id } };
  }
  for (const subnet of doc.subnets) yield* columnFields(`Subnet ${subnet.prefix.trim() || subnet.id}`, subnet, SUBNET_COLUMNS, { view: "subnets", row: subnet.id }, ["vlan"]);
  for (const vlan of doc.vlans) yield* columnFields(`VLAN ${vlan.vlanId.trim() || vlan.id}`, vlan, VLAN_COLUMNS, { view: "vlans", row: vlan.id }, ["vlanId"]);
  for (const host of doc.hosts ?? []) yield* columnFields(`Host ${host.address.trim() || host.id}`, host, HOST_COLUMNS, { view: "hosts", row: host.id });
}

function* siteFields(doc: SiteDocument): Generator<Field> {
  for (const spec of SITE_DETAIL_SPECS) {
    yield { where: "Site details", field: spec.label, value: doc.fields[spec.id], target: { view: "details", field: spec.id } };
  }
  for (const link of doc.links) {
    const kind = siteLinkKind(link.path);
    yield { where: "Documents", field: kind ? SITE_LINK_INFO[kind].title : "", value: link.path, target: { row: link.path } };
  }
}

function* diagramFields(source: string): Generator<Field> {
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const value = lines[index] ?? "";
    if (!value.trim()) continue;
    yield { where: `Line ${index + 1}`, field: "", value, target: { line: index + 1 } };
  }
}

/** A loaded document, by kind. */
export type FindSource =
  | { kind: "diagram"; path: string; name: string; source: string }
  | { kind: "cablemap"; path: string; name: string; document: CableMapDocument }
  | { kind: "circuits"; path: string; name: string; document: CircuitInventoryDocument }
  | { kind: "runbook"; path: string; name: string; document: RunbookDocument }
  | { kind: "racks"; path: string; name: string; document: RackElevationDocument }
  | { kind: "ipplan"; path: string; name: string; document: IpPlanDocument }
  | { kind: "site"; path: string; name: string; document: SiteDocument };

function fieldsOf(source: FindSource): Iterable<Field> {
  switch (source.kind) {
    case "diagram":
      return diagramFields(source.source);
    case "cablemap":
      return cableMapFields(source.document);
    case "circuits":
      return circuitFields(source.document);
    case "runbook":
      return runbookFields(source.document);
    case "racks":
      return rackFields(source.document);
    case "ipplan":
      return ipPlanFields(source.document);
    case "site":
      return siteFields(source.document);
  }
}

/** The matches in one document, or null when it holds none. */
export function findInDocument(query: FindQuery, source: FindSource): FindDocument | null {
  const { matches, more } = collect(query, fieldsOf(source));
  if (matches.length === 0) return null;
  return { kind: source.kind, path: source.path, name: source.name, matches, more };
}

const KIND_ORDER = new Map<FindKind, number>(FIND_KINDS.map((kind, index) => [kind, index]));

/** Every document that holds the value, by kind in `FIND_KINDS` order, then path. */
export function findValue(query: FindQuery, sources: Iterable<FindSource>): FindResult {
  const documents: FindDocument[] = [];
  for (const source of sources) {
    const found = findInDocument(query, source);
    if (found) documents.push(found);
  }
  documents.sort((a, b) => (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0) || a.path.localeCompare(b.path));
  return {
    query: query.text,
    as: query.as,
    documents: documents.slice(0, MAX_FIND_DOCUMENTS),
    truncated: documents.length > MAX_FIND_DOCUMENTS,
  };
}

/** Parse the `kinds` filter: a comma list of `FIND_KINDS`. Blank means every kind. Null when one is unknown. */
export function parseFindKinds(value: unknown): FindKind[] | null {
  if (value == null || value === "") return [...FIND_KINDS];
  const parts = (Array.isArray(value) ? value : String(value).split(","))
    .map((part) => String(part).trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return [...FIND_KINDS];
  const kinds: FindKind[] = [];
  for (const part of parts) {
    if (!(FIND_KINDS as readonly string[]).includes(part)) return null;
    if (!kinds.includes(part as FindKind)) kinds.push(part as FindKind);
  }
  return kinds;
}
