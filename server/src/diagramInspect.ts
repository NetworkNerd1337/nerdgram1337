/**
 * What the editor's inspector shows for one node or link.
 *
 * The element's own tags are grouped by the lens that uses them: cables and
 * rack elevation devices are Physical, VLANs are Switching, subnets and VRFs are Routing, and circuits
 * are WAN. Each value gets the same detail lines as the hover text, from the
 * first linked document that defines it, and that document's path, so the
 * editor can offer to open it. A value no linked document defines is listed
 * with `known: false`.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { cableIndex } from "./cableMap/diagramLabels.js";
import type { CableMapDocument } from "./cableMap/model.js";
import { circuitIndex } from "./circuits/diagramLabels.js";
import { todayDay } from "./circuits/grid.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { cableTagId, circuitTagId, deviceTagId, subnetTagPrefix, vlanIds } from "./diagramLayers.js";
import { cableBlock, circuitBlock, planIndex, subnetBlock, TITLE_VLAN_LIMIT, vlanBlock } from "./diagramTitles.js";
import { subnetTagKey } from "./ipplans/links.js";
import type { IpPlanDocument } from "./ipplans/model.js";
import type { LinkedDocumentKey } from "./linkedDocuments.js";
import { deviceBlock, deviceIndex } from "./racks/diagramDevices.js";
import type { RackElevationDocument } from "./racks/model.js";

export type InspectKind = "physical" | "switching" | "routing" | "wan";

/** Lens order, which is also the order the inspector lists its sections in. */
export const INSPECT_KINDS: readonly InspectKind[] = ["physical", "switching", "routing", "wan"];

/** A linked document and where it lives in the library. */
export type PathDocument<T> = { path: string; document: T };

export type InspectDocuments = {
  ipPlans?: readonly PathDocument<IpPlanDocument>[];
  cableMaps?: readonly PathDocument<CableMapDocument>[];
  circuitInventories?: readonly PathDocument<CircuitInventoryDocument>[];
  rackElevations?: readonly PathDocument<RackElevationDocument>[];
  /** Day number for contract warnings, from `todayDay`. Tests pin it. */
  today?: number;
};

/** One tagged value. `lines[0]` is its heading. `path` is the linked document that defines it. */
export type InspectEntry = {
  kind: InspectKind;
  /** The tag that carries the value, such as `vlan:10-12` or `cable:B1-02`. */
  tag: string;
  lines: string[];
  known: boolean;
  path?: string;
  /** The front matter list `path` comes from, so the editor opens the right tool. */
  source?: LinkedDocumentKey;
};

/** Values beyond this many VLANs in one tag are counted, not listed. */
export const INSPECT_VLAN_LIMIT = TITLE_VLAN_LIMIT;

/**
 * Group one element's tags into inspector entries. Layer tags (`l1`, `l2`,
 * `l3`), sites, and free tags add no entry. They show as tag chips.
 */
export function inspectTags(tags: readonly string[], documents: InspectDocuments): InspectEntry[] {
  const plans = (documents.ipPlans ?? []).map((entry) => ({ path: entry.path, index: planIndex([entry.document]) }));
  const cables = (documents.cableMaps ?? []).map((entry) => ({ path: entry.path, index: cableIndex([entry.document]) }));
  const circuits = (documents.circuitInventories ?? []).map((entry) => ({ path: entry.path, index: circuitIndex([entry.document]) }));
  const racks = (documents.rackElevations ?? []).map((entry) => ({ path: entry.path, index: deviceIndex([entry.document]) }));
  const today = documents.today ?? todayDay();
  const emptyPlan = planIndex([]);
  const entries: InspectEntry[] = [];
  const seen = new Set<string>();
  const once = (key: string): boolean => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  };

  for (const tag of tags) {
    const ids = vlanIds(tag);
    if (ids) {
      const fresh = ids.filter((id) => once(`vlan:${id}`));
      for (const id of fresh.slice(0, INSPECT_VLAN_LIMIT)) {
        const home = plans.find((plan) => plan.index.vlans.has(id));
        entries.push({ kind: "switching", tag, lines: vlanBlock([id], home?.index ?? emptyPlan), known: Boolean(home), path: home?.path, source: home ? "ipPlans" : undefined });
      }
      const left = fresh.length - INSPECT_VLAN_LIMIT;
      if (left > 0) entries.push({ kind: "switching", tag, lines: [`+${left} more VLAN${left === 1 ? "" : "s"}`], known: true });
      continue;
    }
    if (subnetTagPrefix(tag)) {
      const key = subnetTagKey(tag);
      if (!key || !once(`subnet:${key}`)) continue;
      const home = plans.find((plan) => plan.index.subnets.has(key));
      entries.push({ kind: "routing", tag, lines: subnetBlock(key, home?.index ?? emptyPlan), known: Boolean(home), path: home?.path, source: home ? "ipPlans" : undefined });
      continue;
    }
    if (tag.startsWith("vrf:") && tag.length > "vrf:".length) {
      const name = tag.slice(4);
      if (once(`vrf:${name}`)) entries.push({ kind: "routing", tag, lines: [`VRF ${name}`], known: true });
      continue;
    }
    const cableId = cableTagId(tag);
    if (cableId != null) {
      const key = cableId.toLowerCase();
      if (!once(`cable:${key}`)) continue;
      const home = cables.find((map) => map.index.has(key));
      entries.push({ kind: "physical", tag, lines: cableBlock(cableId, home?.index ?? new Map()), known: Boolean(home), path: home?.path, source: home ? "cableMaps" : undefined });
      continue;
    }
    const circuitId = circuitTagId(tag);
    if (circuitId != null) {
      const key = circuitId.toLowerCase();
      if (!once(`circuit:${key}`)) continue;
      const home = circuits.find((inventory) => inventory.index.has(key));
      entries.push({ kind: "wan", tag, lines: circuitBlock(circuitId, home?.index ?? new Map(), today), known: Boolean(home), path: home?.path, source: home ? "circuitInventories" : undefined });
      continue;
    }
    const deviceName = deviceTagId(tag);
    if (deviceName != null) {
      const key = deviceName.toLowerCase();
      if (!once(`device:${key}`)) continue;
      const home = racks.find((rack) => rack.index.has(key));
      entries.push({ kind: "physical", tag, lines: deviceBlock(deviceName, home?.index ?? new Map()), known: Boolean(home), path: home?.path, source: home ? "rackElevations" : undefined });
    }
  }
  return entries;
}
