import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "./paths.js";

const ROOT_MARKDOWN = new Set(["README.md", "SECURITY.md", "CHANGELOG.md"]);
const IMAGE_EXT = new Set([".png", ".gif", ".jpg", ".jpeg", ".webp", ".svg"]);

const CONTENT_TYPE: Record<string, string> = {
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

export type BundledDoc = {
  relative: string;
  absolute: string;
  kind: "markdown" | "image";
  contentType: string;
};

function docError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}

/**
 * A request path for a shipped guide or one of its images.
 * Only README.md, SECURITY.md, CHANGELOG.md, and files under docs/ qualify.
 * Anything that leaves that set, including `..`, is rejected.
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
  const image = top === "docs" && IMAGE_EXT.has(ext);
  if (!markdown && !image) {
    throw docError(404, "That documentation file is not bundled");
  }

  let stat: fs.Stats;
  try {
    stat = fs.lstatSync(absolute);
  } catch {
    throw docError(404, "That documentation file is not bundled");
  }
  if (!stat.isFile()) throw docError(404, "That documentation file is not bundled");
  const realRoot = fs.realpathSync(REPO_ROOT);
  const realFile = fs.realpathSync(absolute);
  const realRelative = path.relative(realRoot, realFile);
  if (realRelative.startsWith("..") || path.isAbsolute(realRelative)) {
    throw docError(400, "Invalid documentation path");
  }

  return {
    relative: portable,
    absolute,
    kind: markdown ? "markdown" : "image",
    contentType: markdown ? "text/markdown; charset=utf-8" : (CONTENT_TYPE[ext] ?? "application/octet-stream"),
  };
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
