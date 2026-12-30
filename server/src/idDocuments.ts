/**
 * IDs from one tool document that other tool documents hold as text: circuit
 * IDs on cable runs and fiber strands, and VLAN IDs on the ports of a rack
 * elevation. These functions find them and rewrite them. They touch no disk.
 */
import type { CableMapDocument } from "./cableMap/model.js";
import { planLinksElevation, type IpPlanDocument } from "./ipplans/model.js";
import type { RackElevationDocument, RackPort } from "./racks/model.js";
import { readVlan, readVlanList, type VlanRange } from "./racks/ports.js";
import { circuitKey } from "./strandCircuits.js";

/** One cable map or rack elevation that holds an ID. */
export type IdDocumentUse = {
  kind: "cablemap" | "racks";
  path: string;
  name: string;
  /** The ID, as the document that defines it writes it. */
  id: string;
  /** Cable runs whose own Circuit is the ID. */
  runs?: number;
  /** Fiber strands whose Circuit is the ID. */
  strands?: number;
  /** Ports whose VLAN or tagged VLANs hold the ID. */
  ports?: number;
  /** False when the ID could mean another document's circuit or VLAN. */
  suggested: boolean;
  /** `shared`: `others` could own it too. `repeated`: more than one row of this document has it. */
  reason?: "shared" | "repeated";
  others?: string[];
};

type Named<T> = { path: string; name: string; document: T };

/** Why a use is in doubt, or nothing when it is not. */
function doubt(others: readonly string[], repeated: boolean): Pick<IdDocumentUse, "suggested" | "reason" | "others"> {
  if (others.length > 0) return { suggested: false, reason: "shared", others: [...others] };
  return repeated ? { suggested: false, reason: "repeated" } : { suggested: true };
}

/**
 * Cable maps with a run or strand that carries one of an inventory's circuit
 * IDs, by path, then ID. A cable map does not say which inventory it means, so
 * an ID that another inventory lists too is not suggested.
 */
export function circuitDocumentUses(
  circuitIds: readonly string[],
  others: readonly { name: string; circuitIds: readonly string[] }[],
  maps: readonly Named<CableMapDocument>[],
): IdDocumentUse[] {
  const ids = new Map<string, { id: string; rows: number }>();
  for (const text of circuitIds) {
    const key = circuitKey(text);
    if (!key) continue;
    const known = ids.get(key);
    if (known) known.rows += 1;
    else ids.set(key, { id: text.trim(), rows: 1 });
  }
  const holders = new Map<string, string[]>();
  for (const other of others) {
    for (const key of new Set(other.circuitIds.map(circuitKey))) {
      if (ids.has(key)) holders.set(key, [...(holders.get(key) ?? []), other.name]);
    }
  }
  const out: IdDocumentUse[] = [];
  for (const { path, name, document } of [...maps].sort((a, b) => a.path.localeCompare(b.path))) {
    const found = new Map<string, { runs: number; strands: number }>();
    const count = (circuit: string | undefined, field: "runs" | "strands") => {
      const key = circuitKey(circuit ?? "");
      if (!ids.has(key)) return;
      const use = found.get(key) ?? { runs: 0, strands: 0 };
      use[field] += 1;
      found.set(key, use);
    };
    for (const run of document.runs) count(run.circuit, "runs");
    for (const strand of document.strands ?? []) count(strand.circuit, "strands");
    for (const [key, use] of found) {
      const { id, rows } = ids.get(key)!;
      out.push({ kind: "cablemap", path, name, id, ...use, ...doubt(holders.get(key) ?? [], rows > 1) });
    }
  }
  return out;
}

/**
 * The cable map with changed circuit IDs on its runs and strands, or null when
 * it holds none of them. `moves` maps `circuitKey` of an old ID to the new ID.
 */
export function rewriteMapCircuits(document: CableMapDocument, moves: ReadonlyMap<string, string>): CableMapDocument | null {
  let changed = false;
  const move = <T extends { circuit?: string }>(row: T): T => {
    const next = moves.get(circuitKey(row.circuit ?? ""));
    if (next === undefined || next === row.circuit) return row;
    changed = true;
    return { ...row, circuit: next };
  };
  const runs = document.runs.map(move);
  const strands = document.strands?.map(move);
  return changed ? { ...document, runs, ...(strands ? { strands } : {}) } : null;
}

function holds(ranges: readonly VlanRange[], vlan: number): boolean {
  return ranges.some((range) => vlan >= range.from && vlan <= range.to);
}

/**
 * A port's tagged VLANs with changed IDs, or null when nothing changes. A
 * range is split only around a changed ID: 25 to 125 in `20-30` gives
 * `20-24,26-30,125`. A new ID the list already holds is not added again.
 * `all`, `none`, and text that is not a VLAN list are left alone.
 */
export function rewriteVlanList(text: string, moves: ReadonlyMap<number, number>): string | null {
  const ranges = readVlanList(text) ?? [];
  const from = [...moves.keys()].sort((a, b) => a - b);
  if (!from.some((vlan) => holds(ranges, vlan))) return null;
  const parts: VlanRange[] = [];
  const added: number[] = [];
  for (const range of ranges) {
    let start = range.from;
    for (const vlan of from) {
      if (vlan < range.from || vlan > range.to) continue;
      if (vlan > start) parts.push({ from: start, to: vlan - 1 });
      start = vlan + 1;
      added.push(moves.get(vlan)!);
    }
    if (start <= range.to) parts.push({ from: start, to: range.to });
  }
  for (const vlan of added) {
    if (holds(parts, vlan)) continue;
    const at = parts.findIndex((part) => part.from > vlan);
    parts.splice(at < 0 ? parts.length : at, 0, { from: vlan, to: vlan });
  }
  const separator = /,\s/.test(text) ? ", " : ",";
  return parts.map((part) => (part.from === part.to ? String(part.from) : `${part.from}-${part.to}`)).join(separator);
}

/** VLAN IDs from `wanted` on a port, as its VLAN or inside its tagged VLANs. */
function portVlans(port: RackPort, wanted: Iterable<number>): number[] {
  const access = readVlan(port.vlan);
  const tagged = readVlanList(port.taggedVlans) ?? [];
  return [...wanted].filter((vlan) => vlan === access || holds(tagged, vlan));
}

/**
 * Rack elevations that a plan links, with a port that holds one of its VLAN
 * IDs, by path, then ID. The same number can mean something else at another
 * site, so an elevation the plan does not link is left out, one that another
 * plan links too is not suggested, and neither is an ID the plan lists more
 * than once, such as in two VRFs.
 */
export function vlanDocumentUses(
  plan: IpPlanDocument,
  otherPlans: readonly { name: string; document: Pick<IpPlanDocument, "rackElevations"> }[],
  elevations: readonly Named<RackElevationDocument>[],
): IdDocumentUse[] {
  const rows = new Map<number, number>();
  for (const vlan of plan.vlans) {
    const id = readVlan(vlan.vlanId);
    if (id) rows.set(id, (rows.get(id) ?? 0) + 1);
  }
  const out: IdDocumentUse[] = [];
  for (const { path, name, document } of [...elevations].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!planLinksElevation(plan, path)) continue;
    const ports = new Map<number, number>();
    for (const port of document.ports) for (const vlan of portVlans(port, rows.keys())) ports.set(vlan, (ports.get(vlan) ?? 0) + 1);
    if (ports.size === 0) continue;
    const others = otherPlans.filter((item) => planLinksElevation(item.document, path)).map((item) => item.name);
    for (const [vlan, count] of [...ports].sort((a, b) => a[0] - b[0])) {
      out.push({ kind: "racks", path, name, id: String(vlan), ports: count, ...doubt(others, (rows.get(vlan) ?? 0) > 1) });
    }
  }
  return out;
}

/** The rack elevation with changed VLAN IDs on its ports, or null when no port holds one. */
export function rewritePortVlans(document: RackElevationDocument, moves: ReadonlyMap<number, number>): RackElevationDocument | null {
  let changed = false;
  const ports = document.ports.map((port) => {
    const access = moves.get(readVlan(port.vlan) ?? 0);
    const tagged = rewriteVlanList(port.taggedVlans, moves);
    if (access === undefined && tagged === null) return port;
    changed = true;
    return {
      ...port,
      ...(access === undefined ? {} : { vlan: port.vlan.replace(/\d+/, String(access)) }),
      ...(tagged === null ? {} : { taggedVlans: tagged }),
    };
  });
  return changed ? { ...document, ports } : null;
}
