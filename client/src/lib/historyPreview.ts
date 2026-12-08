/** Cable revisions are stored as one JSON line. The history preview shows them indented. */
export function formatHistoryPreview(path: string, content: string): string {
  if (!path.toLowerCase().endsWith(".cablemap.json")) return content;
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}
