import type { CableMapIndex } from "../hooks/useWorkspace";

export const CABLE_TEMPLATES_HREF = "/templates?category=Cable%20maps#template-cable-maps";

export function cableFolder(path: string): string {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

export function cableFolderLabel(path: string): string {
  const folder = cableFolder(path);
  return folder || "Library root";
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

export function cableMapsMatching(maps: readonly CableMapIndex[], query: string): CableMapIndex[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...maps];
  return maps.filter((map) => [map.name, map.path, ...map.labels].join(" ").toLowerCase().includes(needle));
}

export function cableRenameTarget(name: string): string {
  const stem = name.trim().replace(/\.cablemap\.json$/i, "");
  return stem ? `${stem}.cablemap.json` : "";
}

export function isCableMapFile(path: string): boolean {
  return path.toLowerCase().endsWith(".cablemap.json");
}
