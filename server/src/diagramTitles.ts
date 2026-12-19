/**
 * Hover text for a flowchart's tagged nodes and links.
 *
 * A node or link that carries `vlan:`, `subnet:`, `cable:`, or `circuit:`
 * tags gets the details its linked documents hold for each tag: a VLAN's name,
 * VRF, and subnets; a subnet's gateway and DHCP range; a cable's media, length,
 * and ends; a circuit's carrier, ends, and contract. The client writes this
 * text into SVG `<title>` elements, so a browser shows it on hover. The file
 * text never changes, and the hover text does not depend on the label settings.
 *
 * Only the tags on an element itself are described. A kind whose documents
 * are not linked, or are still loading, adds nothing.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { cableIndex } from "./cableMap/diagramLabels.js";
import type { CableEnd, CableMapDocument } from "./cableMap/model.js";
import { circuitIndex, contractBadge, contractState } from "./circuits/diagramLabels.js";
import { todayDay } from "./circuits/grid.js";
import type { Circuit, CircuitInventoryDocument } from "./circuits/model.js";
import { cableTagId, circuitTagId, deviceTagId, parseElementTags, subnetTagPrefix, vlanIds } from "./diagramLayers.js";
import { flowchartStatements } from "./diagramLint.js";
import { canonicalPrefix } from "./ipplans/address.js";
import { readVlanId } from "./ipplans/grid.js";
import { subnetTagKey } from "./ipplans/links.js";
import type { IpPlanDocument, IpPlanSubnet, IpPlanVlan } from "./ipplans/model.js";
import { emptyLabelPlan, type LabelPlan } from "./labelEdits.js";
import { deviceBlock, deviceIndex } from "./racks/diagramDevices.js";
import type { RackElevationDocument } from "./racks/model.js";

export const TITLE_NOT_IN_PLAN = "not in a linked IP plan";
export const TITLE_NOT_IN_CABLE_MAP = "not in a linked cable map";
export const TITLE_NOT_IN_INVENTORY = "not in a linked circuit inventory";

/** VLANs one tag describes in full. A wider range adds a count line instead. */
export const TITLE_VLAN_LIMIT = 6;

/** Most lines one element's hover text holds. The last line then says how many were left out. */
export const TITLE_LINE_LIMIT = 40;

/** Linked documents to read. A kind that is missing, empty, or null (still loading) adds no hover text. */
export type TitleDocuments = {
  ipPlans?: readonly IpPlanDocument[] | null;
  cableMaps?: readonly CableMapDocument[] | null;
  circuitInventories?: readonly CircuitInventoryDocument[] | null;
  rackElevations?: readonly RackElevationDocument[] | null;
  /** Day number for contract warnings, from `todayDay`. Tests pin it. */
  today?: number;
};

/** Hover lines for each node id and each link ref (`from>to#n`). Elements with nothing to show are left out. */
export type DiagramTitles = LabelPlan;

export type PlanIndex = {
  vlans: Map<number, IpPlanVlan>;
  subnets: Map<string, IpPlanSubnet>;
  /** Subnet prefixes per VLAN ID, from each subnet's VLAN column. */
  vlanSubnets: Map<number, string[]>;
};

/** Hover lines for every tagged node and link. A diagram that is not a flowchart gets none. */
export function diagramTitles(source: string, documents: TitleDocuments): DiagramTitles {
  const titles = emptyLabelPlan();
  if (!flowchartStatements(source)) return titles;
  const plans = documents.ipPlans?.length ? planIndex(documents.ipPlans) : null;
  const cables = documents.cableMaps?.length ? cableIndex(documents.cableMaps) : null;
  const circuits = documents.circuitInventories?.length ? circuitIndex(documents.circuitInventories) : null;
  const devices = documents.rackElevations?.length ? deviceIndex(documents.rackElevations) : null;
  if (!plans && !cables && !circuits && !devices) return titles;
  const today = documents.today ?? todayDay();
  const describe = (tags: readonly string[]): string[] => {
    const blocks: string[][] = [];
    const seenVlans = new Set<number>();
    const seenSubnets = new Set<string>();
    const seenIds = new Set<string>();
    for (const tag of tags) {
      if (plans) {
        const ids = vlanIds(tag);
        if (ids) {
          const fresh = ids.filter((id) => !seenVlans.has(id));
          for (const id of fresh) seenVlans.add(id);
          if (fresh.length > 0) blocks.push(vlanBlock(fresh, plans));
          continue;
        }
        if (subnetTagPrefix(tag)) {
          const key = subnetTagKey(tag);
          if (key && !seenSubnets.has(key)) {
            seenSubnets.add(key);
            blocks.push(subnetBlock(key, plans));
          }
          continue;
        }
      }
      const cableId = cables ? cableTagId(tag) : null;
      if (cables && cableId != null) {
        const key = `cable:${cableId.toLowerCase()}`;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          blocks.push(cableBlock(cableId, cables));
        }
        continue;
      }
      const circuitId = circuits ? circuitTagId(tag) : null;
      if (circuits && circuitId != null) {
        const key = `circuit:${circuitId.toLowerCase()}`;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          blocks.push(circuitBlock(circuitId, circuits, today));
        }
        continue;
      }
      const deviceName = devices ? deviceTagId(tag) : null;
      if (devices && deviceName != null) {
        const key = `device:${deviceName.toLowerCase()}`;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          blocks.push(deviceBlock(deviceName, devices));
        }
      }
    }
    return capLines(blocks.flatMap((block, index) => (index === 0 ? block : ["", ...block])));
  };
  const tags = parseElementTags(source);
  for (const [id, list] of tags.nodes) {
    const lines = describe(list);
    if (lines.length > 0) titles.nodes.set(id, lines);
  }
  for (const [ref, list] of tags.links) {
    const lines = describe(list);
    if (lines.length > 0) titles.links.set(ref, lines);
  }
  return titles;
}

/** The text one `<title>` holds: lines joined with newlines. */
export function titleText(lines: readonly string[]): string {
  return lines.join("\n");
}

function capLines(lines: string[]): string[] {
  if (lines.length <= TITLE_LINE_LIMIT) return lines;
  const kept = lines.slice(0, TITLE_LINE_LIMIT - 1);
  return [...kept, `+${lines.length - kept.length} more lines`];
}

/** `Label: value` pairs with a value, joined with ` · `. */
function fields(pairs: readonly [string, string][]): string {
  return pairs
    .map(([label, value]) => [label, value.trim()] as const)
    .filter(([, value]) => value)
    .map(([label, value]) => (label ? `${label}: ${value}` : value))
    .join(" · ");
}

function lines(...values: string[]): string[] {
  return values.filter((value) => value.trim());
}

/** @internal Shared with the inspector. */
export function planIndex(plans: readonly IpPlanDocument[]): PlanIndex {
  const index: PlanIndex = { vlans: new Map(), subnets: new Map(), vlanSubnets: new Map() };
  for (const plan of plans) {
    for (const row of plan.vlans) {
      const id = readVlanId(row.vlanId);
      if (id != null && !index.vlans.has(id)) index.vlans.set(id, row);
    }
    for (const row of plan.subnets) {
      const key = canonicalPrefix(row.prefix);
      if (!key || index.subnets.has(key)) continue;
      index.subnets.set(key, row);
      const vlan = readVlanId(row.vlan);
      if (vlan != null) index.vlanSubnets.set(vlan, [...(index.vlanSubnets.get(vlan) ?? []), key]);
    }
  }
  return index;
}

/** @internal Shared with the inspector. */
export function vlanBlock(ids: readonly number[], plans: PlanIndex): string[] {
  const shown = ids.slice(0, TITLE_VLAN_LIMIT);
  const out: string[] = [];
  for (const id of shown) {
    const row = plans.vlans.get(id);
    if (!row) {
      out.push(`VLAN ${id} · ${TITLE_NOT_IN_PLAN}`);
      continue;
    }
    out.push(
      ...lines(
        [`VLAN ${id}`, row.name.trim()].filter(Boolean).join(" · "),
        fields([
          ["VRF", row.vrf],
          ["Purpose", row.purpose],
          ["Status", row.status],
        ]),
        fields([["Subnets", (plans.vlanSubnets.get(id) ?? []).join(", ")]]),
      ),
    );
  }
  const left = ids.length - shown.length;
  if (left > 0) out.push(`+${left} more VLAN${left === 1 ? "" : "s"}`);
  return out;
}

/** @internal Shared with the inspector. */
export function subnetBlock(prefix: string, plans: PlanIndex): string[] {
  const row = plans.subnets.get(prefix);
  if (!row) return [`${prefix} · ${TITLE_NOT_IN_PLAN}`];
  const dhcp = row.dhcpStart.trim() && row.dhcpEnd.trim() ? `${row.dhcpStart.trim()}-${row.dhcpEnd.trim()}` : "";
  return lines(
    [prefix, row.name.trim()].filter(Boolean).join(" · "),
    fields([
      ["VRF", row.vrf],
      ["VLAN", row.vlan],
      ["Purpose", row.purpose],
      ["Status", row.status],
    ]),
    fields([
      ["Gateway", row.gateway],
      ["DHCP", dhcp],
      ["DHCP server", row.dhcpServer],
    ]),
    fields([
      ["Reserved", row.reserved],
      ["Location", row.location],
    ]),
  );
}

function cableEndText(end: CableEnd): string {
  return [
    end.building,
    end.floor,
    end.room,
    end.rack ? `rack ${end.rack}` : "",
    end.ru ? `RU ${end.ru}` : "",
    end.panel,
    end.port ? `port ${end.port}` : "",
    end.outlet ? `outlet ${end.outlet}` : "",
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

/** @internal Shared with the inspector. */
export function cableBlock(id: string, cables: NonNullable<ReturnType<typeof cableIndex>>): string[] {
  const info = cables.get(id.toLowerCase());
  if (!info) return [`Cable ${id} · ${TITLE_NOT_IN_CABLE_MAP}`];
  if (info.kind === "trunk") {
    const trunk = info.trunk;
    return lines(
      `Fiber trunk ${info.id}`,
      fields([
        ["", info.media],
        ["", info.length],
        ["Strands", trunk ? String(trunk.strands) : ""],
      ]),
      trunk && (trunk.sourcePanel.trim() || trunk.destinationPanel.trim())
        ? `${trunk.sourcePanel.trim() || "?"} → ${trunk.destinationPanel.trim() || "?"}`
        : "",
    );
  }
  const run = info.run;
  const a = run ? cableEndText(run.source) : "";
  const z = run ? cableEndText(run.destination) : "";
  return lines(
    `Cable ${info.id}`,
    fields([
      ["", info.media],
      ["", run?.connector ?? ""],
      ["", info.length],
      ["Status", run?.status ?? ""],
    ]),
    a || z ? `A: ${a || "?"} → Z: ${z || "?"}` : "",
    fields([
      ["Test", run?.testResult ?? ""],
      ["Tested", run?.testDate ?? ""],
    ]),
  );
}

function circuitEndText(circuit: Circuit, side: "a" | "z"): string {
  const site = circuit[side === "a" ? "aSite" : "zSite"].trim();
  const device = circuit[side === "a" ? "aDevice" : "zDevice"].trim();
  const port = circuit[side === "a" ? "aPort" : "zPort"].trim();
  return [site, device, port ? `port ${port}` : ""].filter(Boolean).join(" ");
}

/** @internal Shared with the inspector. */
export function circuitBlock(id: string, circuits: Map<string, Circuit>, today: number): string[] {
  const circuit = circuits.get(id.toLowerCase());
  if (!circuit) return [`Circuit ${id} · ${TITLE_NOT_IN_INVENTORY}`];
  const a = circuitEndText(circuit, "a");
  const z = circuitEndText(circuit, "z");
  const state = contractState(circuit, today);
  return lines(
    `Circuit ${circuit.circuitId.trim()}`,
    fields([
      ["", circuit.carrier],
      ["", circuit.serviceType],
      ["", circuit.bandwidth],
      ["Status", circuit.status],
    ]),
    a || z ? `A: ${a || "?"} → Z: ${z || "?"}` : "",
    fields([
      ["Handoff", circuit.handoff],
      ["VLAN", circuit.vlan],
      ["IP", circuit.ipAddressing],
    ]),
    fields([["Contract end", circuit.contractEnd]]),
    state ? contractBadge(state) : "",
  );
}
