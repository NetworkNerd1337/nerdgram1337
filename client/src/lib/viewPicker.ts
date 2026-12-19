/**
 * The View picker: one searchable list of the finer layer views (one VLAN,
 * subnet, VRF, or site) a diagram's tags offer, with plan names and how many
 * nodes and links carry each value. These helpers make no requests.
 */
import { choiceId, subnetTagPrefix, vlanIds, type ElementTags, type LayerCatalog, type LayerChoice } from "../../../server/src/diagramLayers.ts";
import { subnetNameKey } from "./ipPlanLink";

export type ViewGroupId = "vlans" | "subnets" | "vrfs" | "sites";

/** One finer view. `key` is the choice id. */
export type ViewOption = { key: string; choice: LayerChoice; label: string; name: string; count: number };

export type ViewGroup = { id: ViewGroupId; title: string; options: ViewOption[] };

export type PlanNames = { vlans: Map<number, string>; subnets: Map<string, string> };

/** Subnets shown before a "+ N more" row, when nothing is typed. */
export const VIEW_SUBNET_PREVIEW = 6;

const GROUP_TITLES: Record<ViewGroupId, string> = { vlans: "VLANs", subnets: "Subnets", vrfs: "VRFs", sites: "Sites" };

/** How many nodes and links carry each finer value. */
function counts(tags: ElementTags): { vlans: Map<number, number>; subnets: Map<string, number>; vrfs: Map<string, number>; sites: Map<string, number> } {
  const out = { vlans: new Map<number, number>(), subnets: new Map<string, number>(), vrfs: new Map<string, number>(), sites: new Map<string, number>() };
  const bump = <K>(map: Map<K, number>, key: K) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const list of [...tags.nodes.values(), ...tags.links.values()]) {
    const vlans = new Set<number>();
    const subnets = new Set<string>();
    const vrfs = new Set<string>();
    const sites = new Set<string>();
    for (const tag of list) {
      for (const id of vlanIds(tag) ?? []) vlans.add(id);
      const prefix = subnetTagPrefix(tag);
      if (prefix) subnets.add(subnetNameKey(prefix));
      if (tag.startsWith("vrf:") && tag.length > 4) vrfs.add(tag.slice(4));
      if (tag.startsWith("site:") && tag.length > 5) sites.add(tag.slice(5));
    }
    for (const id of vlans) bump(out.vlans, id);
    for (const key of subnets) bump(out.subnets, key);
    for (const name of vrfs) bump(out.vrfs, name);
    for (const name of sites) bump(out.sites, name);
  }
  return out;
}

/** Every finer view the tags offer, grouped, with plan names and counts. Empty groups are left out. */
export function viewGroups(tags: ElementTags, catalog: LayerCatalog, names?: PlanNames): ViewGroup[] {
  const tally = counts(tags);
  const option = (choice: LayerChoice, label: string, name: string, count: number): ViewOption => ({ key: choiceId(choice), choice, label, name, count });
  const groups: ViewGroup[] = [
    {
      id: "vlans",
      title: GROUP_TITLES.vlans,
      options: [...catalog.vlans].sort((a, b) => a - b).map((id) => option({ kind: "vlan", id }, `VLAN ${id}`, names?.vlans.get(id) ?? "", tally.vlans.get(id) ?? 0)),
    },
    {
      id: "subnets",
      title: GROUP_TITLES.subnets,
      options: catalog.subnets.map((prefix) => {
        const key = subnetNameKey(prefix);
        return option({ kind: "subnet", prefix }, prefix, names?.subnets.get(key) ?? "", tally.subnets.get(key) ?? 0);
      }),
    },
    { id: "vrfs", title: GROUP_TITLES.vrfs, options: catalog.vrfs.map((name) => option({ kind: "vrf", name }, `VRF ${name}`, "", tally.vrfs.get(name) ?? 0)) },
    { id: "sites", title: GROUP_TITLES.sites, options: catalog.sites.map((name) => option({ kind: "site", name }, `Site ${name}`, "", tally.sites.get(name) ?? 0)) },
  ];
  return groups.filter((group) => group.options.length > 0);
}

/** Options whose label or plan name holds every typed word, case ignored. Groups left empty are dropped. */
export function filterViewGroups(groups: readonly ViewGroup[], query: string): ViewGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...groups];
  return groups
    .map((group) => ({
      ...group,
      options: group.options.filter((option) => {
        const text = `${option.label} ${option.name} ${group.title}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.options.length > 0);
}

/** What the View button says for the view in effect. A whole-diagram view is the lens's own. */
export function viewButtonText(choice: LayerChoice, groups: readonly ViewGroup[]): string {
  const key = choiceId(choice);
  for (const group of groups) {
    const found = group.options.find((option) => option.key === key);
    if (found) return found.name ? `${found.label} · ${found.name}` : found.label;
  }
  return "Lens view";
}

/** True for a view the picker owns: one VLAN, subnet, VRF, or site. */
export function isFineChoice(choice: LayerChoice): boolean {
  return choice.kind === "vlan" || choice.kind === "vrf" || choice.kind === "site" || choice.kind === "subnet";
}

/** `n element(s)` for a count. */
export function countText(count: number): string {
  return `${count} ${count === 1 ? "element" : "elements"}`;
}
