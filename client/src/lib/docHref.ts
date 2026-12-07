const IMAGE_EXT = new Set([".png", ".gif", ".jpg", ".jpeg", ".webp"]);
const BLOCKED_EXT = new Set([".html", ".htm", ".js", ".mjs", ".svg", ".svgz", ".xhtml"]);
const REPO_BLOB = "https://github.com/NetworkNerd1337/NerdGram1337/blob/main/";

export type ResolvedDocHref =
  | { kind: "page"; path: string; hash: string }
  | { kind: "asset"; path: string }
  | { kind: "external"; href: string }
  | { kind: "repo"; href: string }
  | { kind: "none" };

/** GitHub's heading anchor: lowercase, punctuation dropped, spaces become hyphens. */
export function githubSlug(text: string): string {
  return text
    .replace(/`([^`]+)`/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

export function headingIds(markdown: string): string[] {
  const seen = new Map<string, number>();
  const ids: string[] = [];
  let fence: string | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    const fenceMatch = /^(```+|~~~+)/.exec(line.trim());
    if (fenceMatch) {
      const marker = fenceMatch[1]?.[0] ?? "`";
      if (!fence) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence) continue;
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!heading?.[2]) continue;
    const base = githubSlug(heading[2]);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    ids.push(count === 0 ? base : `${base}-${count}`);
  }
  return ids;
}

function allowedPage(relative: string): boolean {
  if (relative === "README.md" || relative === "SECURITY.md" || relative === "CHANGELOG.md") return true;
  return relative.startsWith("docs/") && relative.toLowerCase().endsWith(".md") && !relative.split("/").includes("..");
}

function sampleTree(relative: string): boolean {
  return relative === "docs/samples" || relative.startsWith("docs/samples/") || relative === "docs/schema" || relative.startsWith("docs/schema/");
}

function sampleDirectory(relative: string): boolean {
  if (!sampleTree(relative) || relative.split("/").includes("..")) return false;
  const name = relative.split("/").pop() ?? "";
  return name.length > 0 && !name.includes(".");
}

function allowedAsset(relative: string): boolean {
  if (!relative.startsWith("docs/") || relative.split("/").includes("..")) return false;
  const ext = relative.slice(relative.lastIndexOf(".")).toLowerCase();
  if (IMAGE_EXT.has(ext)) return true;
  if (relative.endsWith(".md") || BLOCKED_EXT.has(ext) || sampleDirectory(relative)) return false;
  return relative.startsWith("docs/samples/") || relative.startsWith("docs/schema/");
}

function linkBase(fromFile: string): string[] {
  const parts = fromFile.split("/").filter((part) => part.length > 0);
  if (sampleDirectory(fromFile)) return parts;
  return parts.slice(0, -1);
}

function repoHref(relative: string): string | null {
  if (!relative || relative.split("/").some((part) => part === ".." || part.startsWith(".env"))) return null;
  const encoded = relative.split("/").map((part) => encodeURIComponent(part)).join("/");
  return `${REPO_BLOB}${encoded}`;
}

/**
 * A link or image in a bundled page. Guides stay in the docs tab. Raster
 * images, samples, and schemas are served by this app. A repo file outside
 * that set is a GitHub link the reader chooses to open. http(s) stays outbound.
 */
export function resolveDocHref(fromFile: string, href: string): ResolvedDocHref {
  const raw = href.trim();
  const scheme = raw.slice(0, raw.indexOf(":") + 1).toLowerCase();
  if (!raw || scheme === "javascript:" || scheme === "data:" || scheme === "vbscript:") return { kind: "none" };
  if (raw.startsWith("#")) return { kind: "page", path: fromFile, hash: raw.slice(1) };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) return { kind: "external", href: raw };

  const hashAt = raw.indexOf("#");
  const pathPart = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const hash = hashAt >= 0 ? raw.slice(hashAt + 1) : "";
  const parts = [...linkBase(fromFile)];
  for (const segment of pathPart.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (parts.length === 0) return { kind: "none" };
      parts.pop();
      continue;
    }
    parts.push(segment);
  }
  const next = parts.join("/");
  if (!pathPart) return { kind: "page", path: fromFile, hash };
  if (sampleDirectory(next)) return { kind: "page", path: next, hash };
  if (allowedPage(next)) return { kind: "page", path: next, hash };
  if (allowedAsset(next)) return { kind: "asset", path: next };
  const repo = repoHref(next);
  if (repo) return { kind: "repo", href: repo };
  return { kind: "none" };
}

export function docAssetUrl(relativePath: string): string {
  return `/api/docs/asset?path=${encodeURIComponent(relativePath)}`;
}
