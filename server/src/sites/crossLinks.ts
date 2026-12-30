/**
 * Links that documents in one site package could have to each other and do
 * not. A plan or cable map that links a rack elevation is checked against it,
 * and a diagram that links a document has its tags checked. The links are the
 * ones the editors make: `rackElevations` in a plan or cable map, and the
 * `nerdgram` lists in a diagram. Nothing here touches the disk.
 */
import { cableIndex } from "../cableMap/diagramLabels.js";
import type { CableMapDocument } from "../cableMap/model.js";
import { circuitIndex } from "../circuits/diagramLabels.js";
import { deviceTagId } from "../diagramLayers.js";
import { diagramTagElements, linkDocumentInSource, linkedDocumentLists, linkedKeyOfPath } from "../diagramTags.js";
import { addressSubnet, hostAddressText } from "../ipplans/hosts.js";
import { planKeys } from "../ipplans/links.js";
import { MAX_RACK_LINKS, type IpPlanDocument } from "../ipplans/model.js";
import { linkedUse } from "../linkedDataLint.js";
import { findRack } from "../racks/layout.js";
import type { RackElevationDocument } from "../racks/model.js";
import { readVlan } from "../racks/ports.js";
import { linkName, sameSitePath, type SiteLinkKind } from "./model.js";
import type { LoadedLink, SiteContent } from "./page.js";

/** One link that is missing. It would be saved in `from`. */
export type SiteCrossLink = {
  from: string;
  fromName: string;
  fromKind: SiteLinkKind;
  to: string;
  toName: string;
  toKind: SiteLinkKind;
  /** What the link turns on. */
  checks: string;
  /** What the two have in common, or that nothing matches. */
  match: string;
  /** False when linking needs a decision. `reason` says why. */
  suggested: boolean;
  reason?: string;
};

export type LinkPair = { from: string; to: string };

export type SiteLinkResult = {
  /** The links that were made. */
  linked: LinkPair[];
  /** Documents that were not changed, each with the reason. */
  skipped: { path: string; reason: string }[];
  /** What the checks find now, for each linked document with a problem. */
  problems: { path: string; name: string; count: number }[];
};

function share(found: number, total: number, one: string, many = `${one}s`): string {
  return total > 0 ? `${found} of ${total} ${total === 1 ? one : many}` : "";
}

function matchText(parts: readonly string[], verb: string): string {
  const said = parts.filter(Boolean);
  if (said.length === 0) return "Nothing to compare yet";
  return said.every((part) => part.startsWith("0 ")) ? "Nothing matches" : `${said.join(", ")} ${verb}`;
}

function planRackMatch(plan: IpPlanDocument, racks: RackElevationDocument): string {
  const addresses = racks.devices.map((device) => hostAddressText(device.mgmtAddress)).filter((text): text is string => text !== null);
  const vlans = new Set(racks.ports.map((port) => readVlan(port.vlan)).filter((vlan): vlan is number => vlan !== null && vlan !== 1));
  const known = planKeys(plan).vlans;
  return matchText(
    [
      share(addresses.filter((address) => addressSubnet(plan.subnets, address)).length, addresses.length, "management address", "management addresses"),
      share([...vlans].filter((vlan) => known.has(vlan)).length, vlans.size, "port VLAN"),
    ],
    "in the plan",
  );
}

/** Rack names on a cable map's ends, each once. */
function mapRacks(map: CableMapDocument): string[] {
  const names = new Map<string, string>();
  for (const run of map.runs) for (const end of [run.source, run.destination]) if (end.rack.trim()) names.set(end.rack.trim().toLowerCase(), end.rack.trim());
  return [...names.values()];
}

/** How many of a document's IDs a diagram's tags or node labels already name. */
function diagramMatches(source: string, content: SiteContent): number {
  const use = linkedUse(source);
  switch (content.kind) {
    case "cablemaps": {
      const ids = cableIndex([content.document]);
      return use.cables.filter((item) => ids.has(item.key)).length;
    }
    case "circuits": {
      const ids = circuitIndex([content.document]);
      return use.circuits.filter((item) => ids.has(item.key)).length;
    }
    case "ipplans": {
      const known = planKeys(content.document);
      return use.vlans.filter((item) => known.vlans.has(item.id)).length + use.subnets.filter((item) => known.subnets.has(item.key)).length;
    }
    case "racks": {
      const devices = content.document.devices.filter((device) => device.name.trim());
      const nodes = diagramTagElements(source).filter((element) => element.kind === "node");
      const names = new Set(nodes.flatMap((node) => [node.label ?? node.ref, ...node.tags.map((tag) => deviceTagId(tag) ?? "")]).map((name) => name.trim().toLowerCase()));
      return devices.filter((device) => names.has(device.name.trim().toLowerCase())).length;
    }
    default:
      return 0;
  }
}

const DIAGRAM_NOUN: Partial<Record<SiteLinkKind, string>> = {
  cablemaps: "cable ID",
  circuits: "circuit ID",
  ipplans: "VLAN or subnet",
  racks: "device name",
};

const DIAGRAM_CHECKS: Partial<Record<SiteLinkKind, string>> = {
  cablemaps: "Cable ID tags and labels",
  circuits: "Circuit ID tags, labels, and contract dates",
  ipplans: "VLAN and subnet tags and labels",
  racks: "Device tags",
};

/** Whether `from` already links `to`. */
export function crossLinked(from: SiteContent, to: string): boolean {
  if (from.kind === "ipplans" || from.kind === "cablemaps") return (from.document.rackElevations ?? []).some((path) => sameSitePath(path, to));
  const key = linkedKeyOfPath(to);
  return from.kind === "diagrams" && key !== null && linkedDocumentLists(from.source)[key].some((path) => sameSitePath(path, to));
}

type Read = LoadedLink & { content: SiteContent };

function nameOf(entry: Read): string {
  return (entry.content.kind === "diagrams" ? entry.content.title : entry.content.document.name).trim() || linkName(entry.link.path);
}

/**
 * The links that are missing between a package's documents, in package order.
 * A diagram is listed only for a document it has something in common with,
 * because linking it to any other checks nothing.
 */
export function siteCrossLinks(entries: readonly LoadedLink[]): SiteCrossLink[] {
  const read = entries.filter((entry): entry is Read => entry.status === "ok" && entry.content !== undefined);
  const racks = read.flatMap((entry) => (entry.content.kind === "racks" ? [{ entry, document: entry.content.document }] : []));
  const out: SiteCrossLink[] = [];
  const add = (from: Read, to: Read, rest: Pick<SiteCrossLink, "checks" | "match" | "reason">) => {
    if (crossLinked(from.content, to.link.path)) return;
    out.push({
      from: from.link.path,
      fromName: nameOf(from),
      fromKind: from.kind,
      to: to.link.path,
      toName: nameOf(to),
      toKind: to.kind,
      checks: rest.checks,
      match: rest.match,
      suggested: !rest.reason,
      ...(rest.reason ? { reason: rest.reason } : {}),
    });
  };
  for (const from of read) {
    const { content } = from;
    if (content.kind === "ipplans") {
      for (const { entry, document } of racks) {
        add(from, entry, {
          checks: "Management addresses, port VLANs, and host devices",
          match: planRackMatch(content.document, document),
          ...(from.link.rows ? { reason: "This plan is shared. Linking it to one site's racks would warn about every other site's devices." } : {}),
        });
      }
    } else if (content.kind === "cablemaps") {
      const names = mapRacks(content.document);
      const elsewhere = names.filter((name) => !racks.some(({ document }) => findRack(document, name)));
      const mixed = elsewhere.length > 0 && elsewhere.length < names.length;
      const shown = elsewhere.slice(0, 3).join(", ") + (elsewhere.length > 3 ? `, and ${elsewhere.length - 3} more` : "");
      for (const { entry, document } of racks) {
        add(from, entry, {
          checks: "Rack names and rack units on cable ends",
          match: matchText([share(names.filter((name) => findRack(document, name)).length, names.length, "rack")], names.length === 1 ? "matches" : "match"),
          ...(mixed ? { reason: `This cable map also names racks that no rack elevation here has: ${shown}. Each would be a warning.` } : {}),
        });
      }
    } else if (content.kind === "diagrams") {
      for (const to of read) {
        const noun = DIAGRAM_NOUN[to.kind];
        if (!noun || crossLinked(content, to.link.path)) continue;
        const found = diagramMatches(content.source, to.content);
        if (found === 0) continue;
        const many = noun === "VLAN or subnet" ? "VLANs or subnets" : `${noun}s`;
        add(from, to, {
          checks: DIAGRAM_CHECKS[to.kind]!,
          match: found === 1 ? `1 ${noun} matches` : `${found} ${many} match`,
          reason: "Linking a diagram changes its file and turns its layered views on.",
        });
      }
    }
  }
  return out;
}

/** The document with links to `targets` added, or the reason it cannot be changed. */
export function withCrossLinks(content: SiteContent, targets: readonly string[]): { content: SiteContent } | { problem: string } {
  if (content.kind === "diagrams") {
    let { source } = content;
    for (const path of targets) {
      const key = linkedKeyOfPath(path);
      if (key) source = linkDocumentInSource(source, key, path);
    }
    const next: SiteContent = { ...content, source };
    if (targets.every((path) => crossLinked(next, path))) return { content: next };
    return { problem: "Its front matter could not be changed. Fix it in the editor first." };
  }
  if (content.kind !== "ipplans" && content.kind !== "cablemaps") return { problem: "This type of document holds no links to others." };
  const links = [...(content.document.rackElevations ?? [])];
  for (const path of targets) if (!links.some((link) => sameSitePath(link, path))) links.push(path);
  if (links.length > MAX_RACK_LINKS) return { problem: `It can link at most ${MAX_RACK_LINKS} rack elevations.` };
  return { content: { ...content, document: { ...content.document, rackElevations: links } } as SiteContent };
}
