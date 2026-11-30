import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DOCS_REPO, PAGE_DOCS, docsHref } from "../src/lib/docsLinks";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function githubSlug(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function headingSlugs(markdown: string): Set<string> {
  const slugs = new Set<string>();
  const seen = new Map<string, number>();
  for (const line of markdown.split(/\r?\n/)) {
    const match = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const base = githubSlug(match[2] ?? "");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    slugs.add(count === 0 ? base : `${base}-${count}`);
  }
  return slugs;
}

describe("page docs links", () => {
  it("points every page at a file and anchor that exist", () => {
    expect(DOCS_REPO).toBe("https://github.com/NetworkNerd1337/nerdgram1337/blob/main/");
    for (const [page, target] of Object.entries(PAGE_DOCS)) {
      const [file, anchor] = target.split("#");
      expect(file, page).toBeTruthy();
      const full = path.join(repoRoot, file ?? "");
      const markdown = readFileSync(full, "utf8");
      if (anchor) expect(headingSlugs(markdown), `${page} #${anchor}`).toContain(anchor);
      expect(docsHref(page as keyof typeof PAGE_DOCS)).toBe(`${DOCS_REPO}${target}`);
    }
    expect(PAGE_DOCS.dashboard).toBe("docs/README.md");
    expect(PAGE_DOCS.dashboard.includes("#")).toBe(false);
  });
});
