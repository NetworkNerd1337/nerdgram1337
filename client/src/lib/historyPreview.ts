/** Cable revisions are stored as one JSON line. The history preview shows them indented. */
export function formatHistoryPreview(path: string, content: string): string {
  if (!path.toLowerCase().endsWith(".cablemap.json")) return content;
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}

export type PreviewLine = { text: string; kind: "same" | "add" | "remove" };

/** A trailing comma is JSON punctuation, not a tag change. */
function lineKey(text: string): string {
  return text.replace(/,\s*$/, "");
}

/** Lines present on only one side of a pretty-printed cable revision. */
export function diffPreviewLines(leftText: string, rightText: string): { left: PreviewLine[]; right: PreviewLine[] } {
  const left = leftText.split("\n");
  const right = rightText.split("\n");
  const count = (lines: string[]) => {
    const totals = new Map<string, number>();
    for (const line of lines) {
      const key = lineKey(line);
      totals.set(key, (totals.get(key) ?? 0) + 1);
    }
    return totals;
  };
  const mark = (lines: string[], other: Map<string, number>, only: "add" | "remove"): PreviewLine[] => {
    const used = new Map<string, number>();
    return lines.map((text) => {
      const key = lineKey(text);
      const seen = used.get(key) ?? 0;
      used.set(key, seen + 1);
      return { text, kind: seen < (other.get(key) ?? 0) ? "same" : only };
    });
  };
  return { left: mark(left, count(right), "remove"), right: mark(right, count(left), "add") };
}
