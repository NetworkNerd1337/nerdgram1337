import type { RacksIndex } from "../hooks/useWorkspace";
import { cableFolder, sortCableMaps } from "./cableLibrary";
import { displayName } from "./paths";

export type RacksMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "site" | "rack" | "device";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why a rack elevation matched. Names only stays on the file name and path. */
export function racksMatchReason(
  elevation: Pick<RacksIndex, "name" | "path" | "site" | "room" | "tenant" | "rackNames" | "deviceNames" | "tags">,
  query: string,
  namesOnly = false,
): RacksMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(elevation.path);
  const fields: { field: RacksMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: elevation.path },
  ];
  if (!namesOnly) {
    if (elevation.name.trim() && elevation.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: elevation.name });
    for (const tag of elevation.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    if (elevation.site?.trim()) fields.push({ field: "site", label: "Site", text: elevation.site });
    if (elevation.room?.trim()) fields.push({ field: "site", label: "Room", text: elevation.room });
    if (elevation.tenant?.trim()) fields.push({ field: "site", label: "Tenant", text: elevation.tenant });
    for (const rack of elevation.rackNames ?? []) fields.push({ field: "rack", label: "Rack", text: rack });
    for (const device of elevation.deviceNames ?? []) fields.push({ field: "device", label: "Device", text: device });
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
export const sortRackElevations = sortCableMaps;

export function racksInFolder<T extends { path: string }>(elevations: readonly T[], folder: string): T[] {
  return elevations.filter((elevation) => cableFolder(elevation.path) === folder);
}

/** Direct rack elevations in each folder, for the sidebar count on every page. */
export function racksCountsByFolder(elevations: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const elevation of elevations) {
    const parent = cableFolder(elevation.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function racksMatching(elevations: readonly RacksIndex[], query: string, namesOnly = false): RacksIndex[] {
  if (!query.trim()) return [...elevations];
  return elevations.filter((elevation) => racksMatchReason(elevation, query, namesOnly) !== null);
}

export const RACKS_UNTAGGED = "Untagged";

export type RacksTagSection = {
  title: string;
  untagged: boolean;
  elevations: RacksIndex[];
};

function elevationTags(elevation: RacksIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of elevation.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last. An elevation with
 * several tags is in each of those sections. A tag filter keeps only those sections.
 */
export function racksTagSections(elevations: readonly RacksIndex[], tagFilter: readonly string[] = []): RacksTagSection[] {
  const buckets = new Map<string, RacksIndex[]>();
  const untagged: RacksIndex[] = [];
  for (const elevation of elevations) {
    const tags = elevationTags(elevation);
    if (tags.length === 0) {
      untagged.push(elevation);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(elevation);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: RacksTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    elevations: sortRackElevations(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: RACKS_UNTAGGED, untagged: true, elevations: sortRackElevations(untagged) });
  }
  return sections;
}

/** Open or closed choice for one tag section on the rack elevation screen. */
export function racksSectionStorageKey(section: Pick<RacksTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.racksStart.untagged";
  return `nerdgram.racksStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd` or another tool's file name is refused. The message is what the rename dialog shows. */
export function racksRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.racks\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "Rack elevations are not .mmd files.";
  if (/\.cablemap\.json$/i.test(stem)) return "Rack elevations are not cable maps.";
  if (/\.circuits\.json$/i.test(stem)) return "Rack elevations are not circuit inventories.";
  if (/\.runbook\.json$/i.test(stem)) return "Rack elevations are not change runbooks.";
  if (/\.ipplan\.json$/i.test(stem)) return "Rack elevations are not IP and VLAN plans.";
  if (/[\\/]/.test(stem)) return "Type a file name, not a folder path.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function racksRenameTarget(name: string): string {
  if (racksRenameMessage(name)) return "";
  return `${name.trim().replace(/\.racks\.json$/i, "")}.racks.json`;
}

export function isRacksFile(path: string): boolean {
  return path.toLowerCase().endsWith(".racks.json");
}
