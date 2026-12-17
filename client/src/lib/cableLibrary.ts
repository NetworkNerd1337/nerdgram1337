import type { CableMapIndex } from "../hooks/useWorkspace";
import { displayName } from "./paths";

export const CABLE_TEMPLATES_HREF = "/templates?category=Cable%20maps#template-cable-maps";

export function cableFolder(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

export function cableFolderLabel(path: string): string {
  return cableFolder(path);
}

export type CableMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "label" | "fiber";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why a cable map matched. Names only stays on the file name and path. */
export function cableMatchReason(
  map: Pick<CableMapIndex, "name" | "path" | "labels" | "tags"> & { fiber?: string[] },
  query: string,
  namesOnly = false,
): CableMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(map.path);
  const fields: { field: CableMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: map.path },
  ];
  if (!namesOnly) {
    if (map.name.trim() && map.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: map.name });
    for (const tag of map.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    for (const label of map.labels) fields.push({ field: "label", label: "Cable ID", text: label });
    for (const label of map.fiber ?? []) fields.push({ field: "fiber", label: "Fiber", text: label });
  }
  for (const field of fields) {
    const start = field.text.toLowerCase().indexOf(needle);
    if (start >= 0) {
      return { field: field.field, label: field.label, snippet: field.text, matchStart: start, matchLength: needle.length };
    }
  }
  return null;
}

/** Same name order the dashboard uses for diagram files. */
export function sortCableMaps<T extends { name: string; path: string }>(maps: readonly T[]): T[] {
  return [...maps].sort(
    (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.path.localeCompare(b.path),
  );
}

export function cableMapsInFolder<T extends { path: string }>(maps: readonly T[], folder: string): T[] {
  return maps.filter((map) => cableFolder(map.path) === folder);
}

/** Direct cable maps in each folder, for the sidebar count on every page. */
export function cableCountsByFolder(maps: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const map of maps) {
    const parent = cableFolder(map.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function cableMapsMatching(maps: readonly CableMapIndex[], query: string, namesOnly = false): CableMapIndex[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...maps];
  return maps.filter((map) => cableMatchReason(map, needle, namesOnly) !== null);
}

export const CABLE_UNTAGGED = "Untagged";

export type CableTagSection = {
  /** Visible title. Untagged is the section for maps with no tags. */
  title: string;
  untagged: boolean;
  maps: CableMapIndex[];
};

function mapTags(map: CableMapIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of map.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last.
 * A map with several tags is listed in each of those sections.
 * A selected tag list keeps only those sections.
 */
export function cableTagSections(maps: readonly CableMapIndex[], tagFilter: readonly string[] = []): CableTagSection[] {
  const buckets = new Map<string, CableMapIndex[]>();
  const untagged: CableMapIndex[] = [];
  for (const map of maps) {
    const tags = mapTags(map);
    if (tags.length === 0) {
      untagged.push(map);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(map);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: CableTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    maps: sortCableMaps(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: CABLE_UNTAGGED, untagged: true, maps: sortCableMaps(untagged) });
  }
  return sections;
}

/** Open or closed choice for one cable-map tag section. Never a dashboard section key. */
export function cableSectionStorageKey(section: Pick<CableTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.cableStart.untagged";
  return `nerdgram.cableStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd` is refused. The message is what the rename dialog shows. */
export function cableRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.cablemap\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "Cable maps are not .mmd files.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function cableRenameTarget(name: string): string {
  if (cableRenameMessage(name)) return "";
  const stem = name.trim().replace(/\.cablemap\.json$/i, "");
  return `${stem}.cablemap.json`;
}

export function isCableMapFile(path: string): boolean {
  return path.toLowerCase().endsWith(".cablemap.json");
}
