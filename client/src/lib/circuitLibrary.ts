import type { CircuitInventoryIndex } from "../hooks/useWorkspace";
import { cableFolder, sortCableMaps } from "./cableLibrary";
import { displayName } from "./paths";

export type CircuitMatchReason = {
  field: "filename" | "path" | "name" | "tag" | "circuit" | "carrier";
  label: string;
  snippet: string;
  matchStart: number;
  matchLength: number;
};

/** Why an inventory matched. Names only stays on the file name and path. */
export function circuitMatchReason(
  inventory: Pick<CircuitInventoryIndex, "name" | "path" | "circuitIds" | "carriers" | "tags">,
  query: string,
  namesOnly = false,
): CircuitMatchReason | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return null;
  const fileName = displayName(inventory.path);
  const fields: { field: CircuitMatchReason["field"]; label: string; text: string }[] = [
    { field: "filename", label: "File name", text: fileName },
    { field: "path", label: "Path", text: inventory.path },
  ];
  if (!namesOnly) {
    if (inventory.name.trim() && inventory.name.trim() !== fileName) fields.push({ field: "name", label: "Name", text: inventory.name });
    for (const tag of inventory.tags ?? []) fields.push({ field: "tag", label: "Tag", text: tag });
    for (const id of inventory.circuitIds ?? []) fields.push({ field: "circuit", label: "Circuit ID", text: id });
    for (const carrier of inventory.carriers ?? []) fields.push({ field: "carrier", label: "Carrier", text: carrier });
  }
  for (const field of fields) {
    const start = field.text.toLowerCase().indexOf(needle);
    if (start >= 0) {
      return { field: field.field, label: field.label, snippet: field.text, matchStart: start, matchLength: needle.length };
    }
  }
  return null;
}

/** Same name order the dashboard uses for diagrams and cable maps. */
export const sortCircuitInventories = sortCableMaps;

export function circuitInventoriesInFolder<T extends { path: string }>(inventories: readonly T[], folder: string): T[] {
  return inventories.filter((inventory) => cableFolder(inventory.path) === folder);
}

/** Direct inventories in each folder, for the sidebar count on every page. */
export function circuitCountsByFolder(inventories: readonly { path: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const inventory of inventories) {
    const parent = cableFolder(inventory.path);
    counts.set(parent, (counts.get(parent) ?? 0) + 1);
  }
  return counts;
}

export function circuitInventoriesMatching(
  inventories: readonly CircuitInventoryIndex[],
  query: string,
  namesOnly = false,
): CircuitInventoryIndex[] {
  if (!query.trim()) return [...inventories];
  return inventories.filter((inventory) => circuitMatchReason(inventory, query, namesOnly) !== null);
}

export const CIRCUIT_UNTAGGED = "Untagged";

export type CircuitTagSection = {
  title: string;
  untagged: boolean;
  inventories: CircuitInventoryIndex[];
};

function inventoryTags(inventory: CircuitInventoryIndex): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const tag of inventory.tags ?? []) {
    const name = tag.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    tags.push(name);
  }
  return tags;
}

/**
 * One section per tag, alphabetical, then Untagged last. An inventory with
 * several tags is in each of those sections. A tag filter keeps only those sections.
 */
export function circuitTagSections(
  inventories: readonly CircuitInventoryIndex[],
  tagFilter: readonly string[] = [],
): CircuitTagSection[] {
  const buckets = new Map<string, CircuitInventoryIndex[]>();
  const untagged: CircuitInventoryIndex[] = [];
  for (const inventory of inventories) {
    const tags = inventoryTags(inventory);
    if (tags.length === 0) {
      untagged.push(inventory);
      continue;
    }
    for (const tag of tags) {
      const list = buckets.get(tag) ?? [];
      list.push(inventory);
      buckets.set(tag, list);
    }
  }
  const selected = new Set(tagFilter.map((tag) => tag.trim()).filter(Boolean));
  const titles = [...buckets.keys()]
    .filter((tag) => selected.size === 0 || selected.has(tag))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  const sections: CircuitTagSection[] = titles.map((title) => ({
    title,
    untagged: false,
    inventories: sortCircuitInventories(buckets.get(title) ?? []),
  }));
  if (selected.size === 0 && untagged.length > 0) {
    sections.push({ title: CIRCUIT_UNTAGGED, untagged: true, inventories: sortCircuitInventories(untagged) });
  }
  return sections;
}

/** Open or closed choice for one tag section on the circuit inventory screen. */
export function circuitSectionStorageKey(section: Pick<CircuitTagSection, "title" | "untagged">): string {
  if (section.untagged) return "nerdgram.circuitStart.untagged";
  return `nerdgram.circuitStart.tag.${encodeURIComponent(section.title)}`;
}

/** A typed `.mmd` or `.cablemap.json` is refused. The message is what the rename dialog shows. */
export function circuitRenameMessage(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return "Name is required";
  const stem = trimmed.replace(/\.circuits\.json$/i, "");
  if (/\.mmd$/i.test(stem)) return "Circuit inventories are not .mmd files.";
  if (/\.cablemap\.json$/i.test(stem)) return "Circuit inventories are not cable maps.";
  if (/[\\/]/.test(stem)) return "Type a file name, not a folder path.";
  if (!stem || stem === "." || stem === "..") return "Name is required";
  return null;
}

export function circuitRenameTarget(name: string): string {
  if (circuitRenameMessage(name)) return "";
  return `${name.trim().replace(/\.circuits\.json$/i, "")}.circuits.json`;
}

export function isCircuitInventoryFile(path: string): boolean {
  return path.toLowerCase().endsWith(".circuits.json");
}
