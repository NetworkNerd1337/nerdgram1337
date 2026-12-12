export type FolderTag = {
  tag: string;
  count: number;
};

/** Tags used by diagrams and cable maps directly in one folder, with a count of those items. */
export function folderTagCounts(items: readonly { tags?: readonly string[] | null }[]): FolderTag[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const seen = new Set<string>();
    for (const tag of item.tags ?? []) {
      const name = tag.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));
}

/**
 * Keep a selected tag when the folder being opened still uses it.
 * Drop a tag that would filter this folder to nothing.
 */
export function tagsKeptInFolder(selected: readonly string[], available: readonly string[]): string[] {
  const allowed = new Set(available);
  return selected.filter((tag) => allowed.has(tag));
}
