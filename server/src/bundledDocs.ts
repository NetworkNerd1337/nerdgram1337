import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths.js";

const ROOT_MARKDOWN = new Set(["README.md", "SECURITY.md", "CHANGELOG.md"]);
const RASTER_EXT = new Set([".png", ".gif", ".jpg", ".jpeg", ".webp"]);
const BLOCKED_EXT = new Set([".html", ".htm", ".js", ".mjs", ".svg", ".svgz", ".xhtml"]);

const CONTENT_TYPE: Record<string, string> = {
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".vsdx": "application/octet-stream",
};

export type BundledDoc = {
  relative: string;
  absolute: string;
  kind: "markdown" | "image" | "file" | "directory";
  contentType: string;
};

function docError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}

function sampleFile(portable: string, ext: string): boolean {
  if (!portable.startsWith("docs/samples/") && !portable.startsWith("docs/schema/")) return false;
  if (ext === ".md" || BLOCKED_EXT.has(ext)) return false;
  return true;
}

/**
 * A request path for a shipped guide, a raster image, or a sample or schema file.
 * Only README.md, SECURITY.md, CHANGELOG.md, and files under docs/ qualify.
 * Anything that leaves that set, including `..` and SVG, is rejected.
 */
export function resolveBundledDoc(requestPath: string): BundledDoc {
  if (typeof requestPath !== "string" || requestPath.includes("\0")) {
    throw docError(400, "Invalid documentation path");
  }
  const cleaned = requestPath.replace(/\\/g, "/").trim();
  if (!cleaned || cleaned.startsWith("/") || /^[a-zA-Z]:/.test(cleaned)) {
    throw docError(400, "Invalid documentation path");
  }
  const segments = cleaned.split("/");
  if (segments.some((part) => part === "" || part === "." || part === "..")) {
    throw docError(400, "Invalid documentation path");
  }

  const absolute = path.resolve(REPO_ROOT, cleaned);
  const relative = path.relative(REPO_ROOT, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw docError(400, "Invalid documentation path");
  }
  const portable = relative.split(path.sep).join("/");
  const ext = path.extname(portable).toLowerCase();
  const top = portable.split("/")[0] ?? "";
  const markdown = ext === ".md" && (ROOT_MARKDOWN.has(portable) || top === "docs");
  const image = top === "docs" && RASTER_EXT.has(ext);
  const file = sampleFile(portable, ext);
  if (!markdown && !image && !file) {
    throw docError(404, "That documentation file is not bundled");
  }

  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    throw docError(404, "That documentation file is not bundled");
  }
  const sampleTree =
    portable === "docs/samples" ||
    portable.startsWith("docs/samples/") ||
    portable === "docs/schema" ||
    portable.startsWith("docs/schema/");
  if (stat.isDirectory()) {
    if (!sampleTree) throw docError(404, "That documentation file is not bundled");
  } else if (!stat.isFile()) {
    throw docError(404, "That documentation file is not bundled");
  }
  const realRoot = fs.realpathSync(REPO_ROOT);
  const realFile = fs.realpathSync(absolute);
  const realRelative = path.relative(realRoot, realFile);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw docError(400, "Invalid documentation path");
  }

  return {
    relative: portable,
    absolute,
    kind: stat.isDirectory() ? "directory" : markdown ? "markdown" : image ? "image" : "file",
    contentType: markdown ? "text/markdown; charset=utf-8" : (CONTENT_TYPE[ext] ?? "text/plain; charset=utf-8"),
  };
}

function linkLabel(name: string): string {
  return name.replace(/[\[\]]/g, "");
}

/** A themed-page body for one sample or schema folder. Entries are names in that folder only. */
export function sampleDirectoryMarkdown(doc: BundledDoc): string {
  const entries = fs.readdirSync(doc.absolute, { withFileTypes: true });
  const lines: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) lines.push(`- [${linkLabel(entry.name)}](${entry.name}/)`);
    else if (entry.isFile()) lines.push(`- [${linkLabel(entry.name)}](${entry.name})`);
  }
  lines.sort((a, b) => a.localeCompare(b));
  return `# ${doc.relative}\n\nFiles in this sample folder.\n\n${lines.join("\n")}\n`;
}

export function readBundledDoc(doc: BundledDoc): Buffer {
  const bytes = fs.readFileSync(doc.absolute);
  if (bytes.length > 12 * 1024 * 1024) {
    throw docError(413, "That documentation file is too large");
  }
  return bytes;
}

/** In-app URL for a repo-relative doc path, including an optional #anchor. */
export function localDocUrl(repoPath: string): string {
  return `/docs/${repoPath.replace(/^\/+/, "")}`;
}
