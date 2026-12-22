import { cableIndex } from "../../../server/src/cableMap/diagramLabels.ts";
import { circuitIndex } from "../../../server/src/circuits/diagramLabels.ts";
import { inspectTags, type InspectDocuments, type InspectEntry } from "../../../server/src/diagramInspect.ts";
import { cableTagId, circuitTagId, deviceTagId, subnetTagPrefix, vlanIds } from "../../../server/src/diagramLayers.ts";
import { planIndex } from "../../../server/src/diagramTitles.ts";
import type { ImpactKind } from "../../../server/src/impact.ts";
import { subnetTagKey } from "../../../server/src/ipplans/links.ts";
import { deviceIndex } from "../../../server/src/racks/diagramDevices.ts";
import type { FindTarget } from "../../../server/src/valueFind.ts";
import { libraryEditHref } from "./circuitPaths";
import { impactHref } from "./impactLinks";
import type { LibraryMenuItem } from "./libraryMenu";
import { anchorsFromElement, type SourceAnchor } from "./sourceJump";
import { targetSearch } from "./valueFindMatches";

/** Most Impact lines, and most lines for one tool. The inspector lists the rest. */
const MAX_LINES = 4;

/** AST ids of drawn nodes and links. A pie slice, a chart axis, or a packet field is neither. */
const NODE_OR_LINK = /^(?:n|e|p|node|link|block|requirement|element|relation):|^m:.*>/;

/** True when a preview element draws a node or a link. */
export function drawsNodeOrLink(anchors: readonly SourceAnchor[]): boolean {
  return anchors.some((anchor) => anchor.dataAst !== null && NODE_OR_LINK.test(anchor.dataAst));
}

/** How far from a link a right-click still counts, in pixels. A drawn link can be one pixel wide. */
const LINK_REACH = 6;

/** The node or link at a point in a preview, or the nearest one within a few pixels. Null when there is none. */
export function drawnElementAt(root: HTMLElement, target: Element, at: { x: number; y: number }): Element | null {
  if (!root.contains(target)) return null;
  if (drawsNodeOrLink(anchorsFromElement(target))) return target;
  for (let reach = 2; reach <= LINK_REACH; reach += 2) {
    for (let turn = 0; turn < 8; turn += 1) {
      const angle = (turn * Math.PI) / 4;
      const near = document.elementFromPoint(at.x + Math.cos(angle) * reach, at.y + Math.sin(angle) * reach);
      if (near && root.contains(near) && drawsNodeOrLink(anchorsFromElement(near))) return near;
    }
  }
  return null;
}

/** A heading for a drawn node or link: its text, or the names in its AST id. */
export function drawnItemName(anchors: readonly SourceAnchor[]): string {
  const anchor = anchors.find((item) => item.dataAst !== null && NODE_OR_LINK.test(item.dataAst));
  const text = anchor?.text.replace(/\s+/g, " ").trim() ?? "";
  if (text && text.length <= 60) return text;
  const id = anchor?.dataAst?.replace(/^\w+:/, "").replace(/[@#]\d+$/, "") ?? "";
  return id.replace(/-?>/g, " → ") || "Diagram item";
}

type LinkedRow = { name: string; open: string; path: string; target?: FindTarget; impact?: { kind: ImpactKind; id: string } };

/** The row a tag names, in the linked document that defines it. */
function linkedRow(entry: InspectEntry, documents: InspectDocuments): LinkedRow | null {
  const { path, tag } = entry;
  if (!path) return null;
  if (entry.source === "rackElevations") {
    const name = deviceTagId(tag) ?? "";
    const file = documents.rackElevations?.find((item) => item.path === path);
    const device = file && deviceIndex([file.document]).get(name.toLowerCase())?.device;
    return device ? { name, open: "Open in rack elevation", path, target: { view: "devices", row: device.id }, impact: { kind: "device", id: device.id } } : null;
  }
  if (entry.source === "cableMaps") {
    const name = cableTagId(tag) ?? "";
    const file = documents.cableMaps?.find((item) => item.path === path);
    const cable = file && cableIndex([file.document]).get(name.toLowerCase());
    const open = "Open in cable map";
    if (cable?.trunk) return { name, open, path, target: { fiberCable: cable.trunk.id }, impact: { kind: "fiber", id: cable.trunk.id } };
    return cable?.run ? { name, open, path, target: { cable: cable.id }, impact: { kind: "cable", id: cable.run.id } } : null;
  }
  if (entry.source === "circuitInventories") {
    const name = circuitTagId(tag) ?? "";
    const file = documents.circuitInventories?.find((item) => item.path === path);
    const circuit = file && circuitIndex([file.document]).get(name.toLowerCase());
    return circuit ? { name, open: "Open in circuit inventory", path, target: { row: circuit.id }, impact: { kind: "circuit", id: circuit.id } } : null;
  }
  if (entry.source !== "ipPlans") return null;
  const file = documents.ipPlans?.find((item) => item.path === path);
  if (!file) return null;
  const index = planIndex([file.document]);
  const open = "Open in IP plan";
  if (subnetTagPrefix(tag)) {
    const key = subnetTagKey(tag) ?? "";
    const row = index.subnets.get(key);
    return row ? { name: key, open, path, target: { view: "subnets", row: row.id } } : null;
  }
  // A tag such as `vlan:10-12` has an entry for each VLAN. The heading names which one.
  const vlan = (vlanIds(tag) ?? []).find((item) => entry.lines[0]?.match(/\d+/)?.[0] === String(item));
  const row = vlan === undefined ? undefined : index.vlans.get(vlan);
  return row ? { name: `VLAN ${vlan}`, open, path, target: { view: "vlans", row: row.id } } : null;
}

/** Impact, then the linked documents, for the tags on one device or link. */
export function linkedDocumentItems(tags: readonly string[], documents: InspectDocuments, openHref: (href: string) => void): LibraryMenuItem[] {
  const rows = inspectTags(tags, documents)
    .map((entry) => linkedRow(entry, documents))
    .filter((row): row is LinkedRow => row !== null);
  const impact = rows.filter((row) => row.impact);
  const items: LibraryMenuItem[] = impact.slice(0, MAX_LINES).map((row) => ({
    label: impact.length > 1 ? `Impact of ${row.name}` : "Impact",
    onSelect: () => openHref(impactHref(row.impact!.kind, row.path, row.impact!.id)),
  }));
  for (const open of new Set(rows.map((row) => row.open))) {
    const same = rows.filter((row) => row.open === open);
    for (const row of same.slice(0, MAX_LINES)) {
      items.push({
        label: same.length > 1 ? open.replace("Open", `Open ${row.name}`) : open,
        onSelect: () => openHref(libraryEditHref(row.path) + targetSearch(row.target)),
      });
    }
  }
  return items;
}
