export type SkippedReferenceSync = { mermaidVersion: string | null; installedVersion: string | null };

function majorLabel(version: string | null, fallback: string): string {
  const major = version ? /^(\d+)\./.exec(version.trim())?.[1] : undefined;
  return major ? `Mermaid ${major}` : fallback;
}

/**
 * The note shown when the server skipped a synced copy made for another
 * Mermaid major. A copy with no version was synced on Mermaid 12.
 */
export function skippedSyncMessage(skipped: SkippedReferenceSync | null | undefined): string | null {
  if (!skipped) return null;
  const synced = majorLabel(skipped.mermaidVersion, "Mermaid 12");
  const installed = majorLabel(skipped.installedVersion, "this Mermaid version");
  return `Your last sync copied the ${synced} docs. NerdGram now draws with ${installed}, so this page shows the reference bundled with it. Sync again to replace your copy.`;
}
