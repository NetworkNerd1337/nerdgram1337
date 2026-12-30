import type { SiteIndex } from "../hooks/useWorkspace";
import { cableFolder, sortCableMaps } from "./cableLibrary";
import { displayName } from "./paths";

export type SiteMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "site" | "document";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why a site package matched. Names only stays on the file name and path. */
export function siteMatchReason(
  site: Pick<SiteIndex, "name" | "path" | "siteName" | "siteCode" | "details" | "tags">,
  query: string,
  namesOnly = false,
): SiteMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(site.path);
  const fields: { field: SiteMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: site.path },
  ];
  if (!namesOnly) {
    if (site.name.trim() && site.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: site.name });
    for (const tag of site.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    if (site.siteName.trim()) fields.push({ field: "site", label: "Site", text: site.siteName });
    if (site.siteCode.trim()) fields.push({ field: "site", label: "Site code", text: site.siteCode });
    for (const detail of site.details) fields.push({ field: "document", label: "Contents", text: detail });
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
export const sortSites = sortCableMaps;

export function sitesInFolder<T extends { path: string }>(sites: readonly T[], folder: string): T[] {
  return sites.filter((site) => cableFolder(site.path) === folder);
}

/** Direct site packages in each folder, for the sidebar count on every page. */
export function siteCountsByFolder(sites: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const site of sites) {
    const parent = cableFolder(site.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function sitesMatching(sites: readonly SiteIndex[], query: string, namesOnly = false): SiteIndex[] {
  if (!query.trim()) return [...sites];
  return sites.filter((site) => siteMatchReason(site, query, namesOnly) !== null);
}

export const SITE_UNTAGGED = "Untagged";

export type SiteTagSection = {
  title: string;
  untagged: boolean;
  sites: SiteIndex[];
};

function siteTags(site: SiteIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of site.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last. A site with
 * several tags is in each of those sections. A tag filter keeps only those sections.
 */
export function siteTagSections(sites: readonly SiteIndex[], tagFilter: readonly string[] = []): SiteTagSection[] {
  const buckets = new Map<string, SiteIndex[]>();
  const untagged: SiteIndex[] = [];
  for (const site of sites) {
    const tags = siteTags(site);
    if (tags.length === 0) {
      untagged.push(site);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(site);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: SiteTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    sites: sortSites(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: SITE_UNTAGGED, untagged: true, sites: sortSites(untagged) });
  }
  return sections;
}

/** Open or closed choice for one tag section on the site package screen. */
export function siteSectionStorageKey(section: Pick<SiteTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.siteStart.untagged";
  return `nerdgram.siteStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd` or another tool's file name is refused. The message is what the rename dialog shows. */
export function siteRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.site\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "Site packages are not .mmd files.";
  if (/\.cablemap\.json$/i.test(stem)) return "Site packages are not cable maps.";
  if (/\.circuits\.json$/i.test(stem)) return "Site packages are not circuit inventories.";
  if (/\.runbook\.json$/i.test(stem)) return "Site packages are not change runbooks.";
  if (/\.racks\.json$/i.test(stem)) return "Site packages are not rack elevations.";
  if (/\.ipplan\.json$/i.test(stem)) return "Site packages are not IP and VLAN plans.";
  if (/[\\/]/.test(stem)) return "Type a file name, not a folder path.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function siteRenameTarget(name: string): string {
  if (siteRenameMessage(name)) return "";
  return `${name.trim().replace(/\.site\.json$/i, "")}.site.json`;
}

export function isSiteFile(path: string): boolean {
  return path.toLowerCase().endsWith(".site.json");
}
