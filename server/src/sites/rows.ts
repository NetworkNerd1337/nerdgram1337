/**
 * The rows of a shared circuit inventory or IP and VLAN plan that belong to
 * one site. The site page, the row preview, and the export all use these
 * functions, so what a person sees is what they send. Nothing here touches
 * the disk, and the shared document is never changed.
 *
 * Rule for every branch below: when it is not certain that a row belongs to
 * the site, it is left out.
 */
import type { Circuit, CircuitInventoryDocument } from "../circuits/model.js";
import { canonicalPrefix, parsePrefix, prefixContainsPrefix, type IpPrefix } from "../ipplans/address.js";
import { readVlanId, vrfKey } from "../ipplans/grid.js";
import { hostSubnets } from "../ipplans/hosts.js";
import { normalizeRackPath, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../ipplans/model.js";
import type { RowChoice, RowPick } from "./model.js";

function key(value: string): string {
  return value.trim().toLowerCase();
}

export function circuitLabel(row: Circuit): string {
  return [row.circuitId.trim(), row.carrier.trim()].filter(Boolean).join(" · ");
}

export function subnetLabel(row: Pick<IpPlanSubnet, "prefix" | "vrf">): string {
  return [canonicalPrefix(row.prefix) ?? row.prefix.trim(), row.vrf.trim()].filter(Boolean).join(" · ");
}

export function vlanLabel(row: Pick<IpPlanVlan, "vlanId" | "vrf" | "name">): string {
  return [row.vlanId.trim(), row.vrf.trim(), row.name.trim()].filter(Boolean).join(" · ");
}

export function circuitMatches(row: Pick<Circuit, "aSite" | "zSite">, names: readonly string[]): boolean {
  const wanted = new Set(names.map(key).filter(Boolean));
  return wanted.has(key(row.aSite)) || wanted.has(key(row.zSite));
}

export function subnetMatches(row: Pick<IpPlanSubnet, "location">, names: readonly string[]): boolean {
  const wanted = new Set(names.map(key).filter(Boolean));
  return wanted.has(key(row.location));
}

type Resolved = { ids: Set<string>; lost: RowPick[] };

/**
 * The rows that picks still name. A pick holds while its row id and label
 * both match. After an import gave rows new ids, the one row with that label
 * is used. A pick that fits no row, or more than one, is reported as lost.
 */
function resolvePicks<T extends { id: string }>(rows: readonly T[], picks: readonly RowPick[], labelOf: (row: T) => string): Resolved {
  const ids = new Set<string>();
  const lost: RowPick[] = [];
  if (picks.length === 0) return { ids, lost };
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byLabel = new Map<string, T[]>();
  for (const row of rows) {
    const label = key(labelOf(row));
    if (label) byLabel.set(label, [...(byLabel.get(label) ?? []), row]);
  }
  for (const pick of picks) {
    const row = byId.get(pick.id);
    if (row && key(labelOf(row)) === key(pick.label)) {
      ids.add(row.id);
      continue;
    }
    const same = key(pick.label) ? (byLabel.get(key(pick.label)) ?? []) : [];
    if (same.length === 1) ids.add(same[0]!.id);
    else lost.push(pick);
  }
  return { ids, lost };
}

/** Row ids left out by hand. Leaving out is the safe side, so an id or a label is enough. */
function omitted<T extends { id: string }>(rows: readonly T[], picks: readonly RowPick[], labelOf: (row: T) => string): Set<string> {
  const ids = new Set(picks.map((pick) => pick.id));
  const labels = new Set(picks.map((pick) => key(pick.label)).filter(Boolean));
  return new Set(rows.filter((row) => ids.has(row.id) || labels.has(key(labelOf(row)))).map((row) => row.id));
}

/** Why a row is in or out, for the row chooser. */
export type RowReason = "matched" | "added" | "omitted" | "none";

export type RowSelection = {
  ids: Set<string>;
  reasons: Map<string, RowReason>;
  /** Rows picked by hand that no longer fit one row in the document. */
  lost: RowPick[];
};

function select<T extends { id: string }>(
  rows: readonly T[],
  choice: RowChoice,
  matches: (row: T) => boolean,
  labelOf: (row: T) => string,
): RowSelection {
  const added = resolvePicks(rows, choice.add, labelOf);
  const out = omitted(rows, choice.omit, labelOf);
  const ids = new Set<string>();
  const reasons = new Map<string, RowReason>();
  for (const row of rows) {
    const reason: RowReason = out.has(row.id) ? "omitted" : added.ids.has(row.id) ? "added" : matches(row) ? "matched" : "none";
    reasons.set(row.id, reason);
    if (reason === "added" || reason === "matched") ids.add(row.id);
  }
  return { ids, reasons, lost: added.lost };
}

export function selectCircuits(doc: Pick<CircuitInventoryDocument, "circuits">, choice: RowChoice): RowSelection {
  return select(doc.circuits, choice, (row) => circuitMatches(row, choice.match), circuitLabel);
}

export function selectSubnets(doc: Pick<IpPlanDocument, "subnets">, choice: RowChoice): RowSelection {
  return select(doc.subnets, choice, (row) => subnetMatches(row, choice.match), subnetLabel);
}

/** The inventory with only the chosen circuits. */
export function circuitsForSite(doc: CircuitInventoryDocument, choice: RowChoice): CircuitInventoryDocument {
  const { ids } = selectCircuits(doc, choice);
  return { ...doc, circuits: doc.circuits.filter((row) => ids.has(row.id)) };
}

/**
 * VLAN rows the chosen subnets use. A VLAN ID can exist in several VRFs. The
 * row in the subnet's VRF is used, then a row with no VRF. A row in another
 * VRF is used only when the subnet names no VRF and the ID has one row.
 */
function vlansInUse(vlans: readonly IpPlanVlan[], subnets: readonly IpPlanSubnet[]): Set<string> {
  const byId = new Map<number, IpPlanVlan[]>();
  for (const vlan of vlans) {
    const id = readVlanId(vlan.vlanId);
    if (id !== null) byId.set(id, [...(byId.get(id) ?? []), vlan]);
  }
  const used = new Set<string>();
  for (const subnet of subnets) {
    const id = readVlanId(subnet.vlan);
    const rows = id === null ? [] : (byId.get(id) ?? []);
    const vrf = vrfKey(subnet.vrf);
    let found = rows.filter((row) => vrfKey(row.vrf) === vrf);
    if (found.length === 0) found = rows.filter((row) => !vrfKey(row.vrf));
    if (found.length === 0 && !vrf && rows.length === 1) found = rows;
    for (const row of found) used.add(row.id);
  }
  return used;
}

export type PlanRows = { subnets: RowSelection; vlanIds: Set<string>; usedVlanIds: Set<string>; hostIds: Set<string>; lost: RowPick[] };

/** Every row of the plan that belongs to the site: chosen subnets, the hosts in them, and their VLANs. */
export function planRows(doc: IpPlanDocument, choice: RowChoice): PlanRows {
  const subnets = selectSubnets(doc, choice);
  const chosen = doc.subnets.filter((row) => subnets.ids.has(row.id));
  const usedVlanIds = vlansInUse(doc.vlans, chosen);
  const picked = resolvePicks(doc.vlans, choice.vlans, vlanLabel);
  // A host belongs to the longest subnet in the whole plan that holds it, so a
  // chosen supernet does not bring along the hosts of another site's subnet.
  const hostIds = new Set<string>();
  for (const [host, subnet] of hostSubnets(doc)) if (subnets.ids.has(subnet.id)) hostIds.add(host);
  return { subnets, usedVlanIds, vlanIds: new Set([...usedVlanIds, ...picked.ids]), hostIds, lost: [...subnets.lost, ...picked.lost] };
}

function keptBlocks(raw: string, chosen: readonly IpPrefix[]): string {
  return raw
    .split(/[,;\s]+/)
    .filter((part) => {
      const block = parsePrefix(part);
      return block !== null && chosen.some((prefix) => prefixContainsPrefix(block, prefix));
    })
    .join(", ");
}

/**
 * The plan with only the site's rows. Allocations stay only when a chosen
 * subnet is inside them, and an overlap approval only when both of its
 * subnets are chosen. The plan's notes, and its own site, location, and
 * service fields, describe the shared plan and can name other sites, so they
 * are left out. `linkedRacks` are the rack elevations in the package.
 */
export function planForSite(doc: IpPlanDocument, choice: RowChoice, linkedRacks: readonly string[] = []): IpPlanDocument {
  const rows = planRows(doc, choice);
  const subnets = doc.subnets.filter((row) => rows.subnets.ids.has(row.id));
  const prefixes = subnets.map((row) => parsePrefix(row.prefix)).filter((prefix): prefix is IpPrefix => prefix !== null);
  const held = new Set(subnets.map((row) => `${vrfKey(row.vrf)}|${canonicalPrefix(row.prefix) ?? ""}`));
  const racks = new Set(linkedRacks.map((path) => normalizeRackPath(path).toLowerCase()));
  return {
    ...doc,
    fields: {
      ...doc.fields,
      site: "",
      location: "",
      ipv4Allocation: keptBlocks(doc.fields.ipv4Allocation, prefixes),
      ipv6Allocation: keptBlocks(doc.fields.ipv6Allocation, prefixes),
      dnsServers: "",
      ntpServers: "",
      dhcpServers: "",
      notes: "",
    },
    subnets,
    vlans: doc.vlans.filter((row) => rows.vlanIds.has(row.id)),
    hosts: doc.hosts.filter((row) => rows.hostIds.has(row.id)),
    rackElevations: doc.rackElevations.filter((path) => racks.has(normalizeRackPath(path).toLowerCase())),
    overlapApprovals: doc.overlapApprovals.filter((item) => item.prefixes.every((prefix) => held.has(`${vrfKey(item.vrf)}|${prefix}`))),
  };
}

/** How many of a document's circuits or subnets match the site names. */
export function countMatches(document: CircuitInventoryDocument | IpPlanDocument, names: readonly string[]): { matched: number; total: number } {
  if ("circuits" in document) {
    return { matched: document.circuits.filter((row) => circuitMatches(row, names)).length, total: document.circuits.length };
  }
  return { matched: document.subnets.filter((row) => subnetMatches(row, names)).length, total: document.subnets.length };
}
