import type { IpPlanIndex } from "../hooks/useWorkspace";
import { cableFolder, sortCableMaps } from "./cableLibrary";
import { displayName } from "./paths";

export type IpPlanMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "site" | "subnet" | "vlan";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why an IP and VLAN plan matched. Names only stays on the file name and path. */
export function ipPlanMatchReason(
  plan: Pick<IpPlanIndex, "name" | "path" | "site" | "owner" | "subnetNames" | "vlanNames" | "tags">,
  query: string,
  namesOnly = false,
): IpPlanMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(plan.path);
  const fields: { field: IpPlanMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: plan.path },
  ];
  if (!namesOnly) {
    if (plan.name.trim() && plan.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: plan.name });
    for (const tag of plan.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    if (plan.site?.trim()) fields.push({ field: "site", label: "Site", text: plan.site });
    if (plan.owner?.trim()) fields.push({ field: "site", label: "Owner", text: plan.owner });
    for (const subnet of plan.subnetNames ?? []) fields.push({ field: "subnet", label: "Subnet", text: subnet });
    for (const vlan of plan.vlanNames ?? []) fields.push({ field: "vlan", label: "VLAN", text: vlan });
  }
  for (const field of fields) {
    const start = field.text.toLowerCase().indexOf(needle);
    if (start >= 0) {
      return { field: field.field, label: field.label, snippet: field.text, matchStart: start, matchLength: needle.length };
    }
  }
  return null;
}

/** Same name order the dashboard uses for diagrams and the other tools. */
export const sortIpPlans = sortCableMaps;

export function ipPlansInFolder<T extends { path: string }>(plans: readonly T[], folder: string): T[] {
  return plans.filter((plan) => cableFolder(plan.path) === folder);
}

/** Direct IP and VLAN plans in each folder, for the sidebar count on every page. */
export function ipPlanCountsByFolder(plans: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const plan of plans) {
    const parent = cableFolder(plan.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function ipPlansMatching(plans: readonly IpPlanIndex[], query: string, namesOnly = false): IpPlanIndex[] {
  if (!query.trim()) return [...plans];
  return plans.filter((plan) => ipPlanMatchReason(plan, query, namesOnly) !== null);
}

export const IPPLAN_UNTAGGED = "Untagged";

export type IpPlanTagSection = {
  title: string;
  untagged: boolean;
  plans: IpPlanIndex[];
};

function planTags(plan: IpPlanIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of plan.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last. A plan with
 * several tags is in each of those sections. A tag filter keeps only those sections.
 */
export function ipPlanTagSections(plans: readonly IpPlanIndex[], tagFilter: readonly string[] = []): IpPlanTagSection[] {
  const buckets = new Map<string, IpPlanIndex[]>();
  const untagged: IpPlanIndex[] = [];
  for (const plan of plans) {
    const tags = planTags(plan);
    if (tags.length === 0) {
      untagged.push(plan);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(plan);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: IpPlanTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    plans: sortIpPlans(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: IPPLAN_UNTAGGED, untagged: true, plans: sortIpPlans(untagged) });
  }
  return sections;
}

/** Open or closed choice for one tag section on the IP and VLAN plan screen. */
export function ipPlanSectionStorageKey(section: Pick<IpPlanTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.ipPlanStart.untagged";
  return `nerdgram.ipPlanStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd` or another tool's file name is refused. The message is what the rename dialog shows. */
export function ipPlanRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.ipplan\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "IP and VLAN plans are not .mmd files.";
  if (/\.cablemap\.json$/i.test(stem)) return "IP and VLAN plans are not cable maps.";
  if (/\.circuits\.json$/i.test(stem)) return "IP and VLAN plans are not circuit inventories.";
  if (/\.runbook\.json$/i.test(stem)) return "IP and VLAN plans are not change runbooks.";
  if (/\.racks\.json$/i.test(stem)) return "IP and VLAN plans are not rack elevations.";
  if (/[\\/]/.test(stem)) return "Type a file name, not a folder path.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function ipPlanRenameTarget(name: string): string {
  if (ipPlanRenameMessage(name)) return "";
  return `${name.trim().replace(/\.ipplan\.json$/i, "")}.ipplan.json`;
}

export function isIpPlanFile(path: string): boolean {
  return path.toLowerCase().endsWith(".ipplan.json");
}
