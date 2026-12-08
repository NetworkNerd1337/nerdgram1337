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

/** Lines that differ by position, so a repeated line stays on the copy that changed. */
export function diffPreviewLines(leftText: string, rightText: string): { left: PreviewLine[]; right: PreviewLine[] } {
  const left = leftText.split("\n");
  const right = rightText.split("\n");
  const points = [{ left: -1, right: -1 }, ...uniqueAnchors(left, right), { left: left.length, right: right.length }];
  const leftOut: PreviewLine[] = [];
  const rightOut: PreviewLine[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    if (!start || !end) continue;
    const aligned = alignSlice(left.slice(start.left + 1, end.left), right.slice(start.right + 1, end.right));
    leftOut.push(...aligned.left);
    rightOut.push(...aligned.right);
    if (end.left < left.length && end.right < right.length) {
      leftOut.push({ text: left[end.left] ?? "", kind: "same" });
      rightOut.push({ text: right[end.right] ?? "", kind: "same" });
    }
  }
  return { left: leftOut, right: rightOut };
}

/** Lines that appear once on each side, in the same order, so the slices between them stay small. */
function uniqueAnchors(left: string[], right: string[]): { left: number; right: number }[] {
  const leftAt = linePositions(left);
  const rightAt = linePositions(right);
  const pairs: { left: number; right: number }[] = [];
  for (const [key, leftIndexes] of leftAt) {
    if (leftIndexes.length !== 1) continue;
    const rightIndexes = rightAt.get(key);
    if (!rightIndexes || rightIndexes.length !== 1) continue;
    const leftIndex = leftIndexes[0];
    const rightIndex = rightIndexes[0];
    if (leftIndex == null || rightIndex == null) continue;
    pairs.push({ left: leftIndex, right: rightIndex });
  }
  pairs.sort((a, b) => a.left - b.left || a.right - b.right);
  const increasing: { left: number; right: number }[] = [];
  let lastRight = -1;
  for (const pair of pairs) {
    if (pair.right <= lastRight) continue;
    increasing.push(pair);
    lastRight = pair.right;
  }
  return increasing;
}

function linePositions(lines: string[]): Map<string, number[]> {
  const positions = new Map<string, number[]>();
  lines.forEach((line, index) => {
    const key = lineKey(line);
    const list = positions.get(key);
    if (list) list.push(index);
    else positions.set(key, [index]);
  });
  return positions;
}

/** Longest common subsequence when the slice is small. A huge slice keeps the older count. */
function alignSlice(left: string[], right: string[]): { left: PreviewLine[]; right: PreviewLine[] } {
  if (left.length * right.length > 200_000) return alignByCount(left, right);
  const a = left.map(lineKey);
  const b = right.map(lineKey);
  const rows = a.length + 1;
  const cols = b.length + 1;
  const scores: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    const row = scores[i];
    const next = scores[i + 1];
    if (!row || !next) continue;
    for (let j = b.length - 1; j >= 0; j -= 1) {
      row[j] = a[i] === b[j] ? (next[j + 1] ?? 0) + 1 : Math.max(next[j] ?? 0, row[j + 1] ?? 0);
    }
  }
  const leftOut: PreviewLine[] = [];
  const rightOut: PreviewLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      leftOut.push({ text: left[i] ?? "", kind: "same" });
      rightOut.push({ text: right[j] ?? "", kind: "same" });
      i += 1;
      j += 1;
      continue;
    }
    const down = scores[i + 1]?.[j] ?? 0;
    const across = scores[i]?.[j + 1] ?? 0;
    if (down >= across) {
      leftOut.push({ text: left[i] ?? "", kind: "remove" });
      i += 1;
    } else {
      rightOut.push({ text: right[j] ?? "", kind: "add" });
      j += 1;
    }
  }
  while (i < a.length) {
    leftOut.push({ text: left[i] ?? "", kind: "remove" });
    i += 1;
  }
  while (j < b.length) {
    rightOut.push({ text: right[j] ?? "", kind: "add" });
    j += 1;
  }
  return { left: leftOut, right: rightOut };
}

function alignByCount(left: string[], right: string[]): { left: PreviewLine[]; right: PreviewLine[] } {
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
