import fs from "node:fs/promises";
import path from "node:path";
import { thumbnailCacheKey } from "./frontMatter.js";
import { rethrowKnownReadError } from "./readFailure.js";
import { svgForImage } from "./svgImage.js";
import { isPlainMarkup, parseSvg, renderSvg, walkSvg } from "./svgTree.js";
import { textFiles } from "./textFile.js";
import { getMetaPath, resolveSafePath, toRelativePath } from "./paths.js";
import {
  atomicWriteJson,
  decodeStorageKey,
  safeStorageKey,
  httpFail,
  normalizeRelative,
  pathExists,
  readJsonFile,
  rewriteMovedPath,
} from "./storage.js";

/**
 * Dashboard thumbnail cache. The source of truth is one JSON file per diagram
 * under `.meta/thumbs/`, next to favorites, trash, history, and locks.
 * `buildTree` never walks `.meta`, so a thumbnail cannot show up as a diagram.
 * Move and trash retarget the file with the diagram. A duplicate or import
 * does not copy it. Git sync (#14) should keep ignoring `.meta`.
 *
 * The client renders the SVG. This module only stores and serves it, and only
 * when `cacheKey` still matches `thumbnailCacheKey` of the bytes on disk.
 */

export const THUMBS_DIR_NAME = "thumbs";

/** Reject thumbnails larger than this. Mermaid output for a normal diagram is far smaller. */
export const MAX_THUMBNAIL_SVG_CHARS = 8_000_000;

type StoredThumbnail = {
  cacheKey: string;
  mtimeMs: number;
  svg: string;
};

export type ThumbnailHit = {
  hit: true;
  path: string;
  cacheKey: string;
  mtimeMs: number;
  svg: string;
};

export type ThumbnailMiss = {
  hit: false;
  path: string;
  cacheKey: string;
  mtimeMs: number;
};

export type ThumbnailLookup = ThumbnailHit | ThumbnailMiss;

function thumbsRoot(): string {
  return path.join(getMetaPath(), THUMBS_DIR_NAME);
}

async function pathForThumbName(root: string, name: string): Promise<string | null> {
  if (!name.endsWith(".json")) return null;
  const key = name.slice(0, -".json".length);
  const decoded = decodeStorageKey(key);
  if (decoded) return decoded;
  if (!key.startsWith("h_")) return null;
  const stored = await readJsonFile<{ path?: string }>(path.join(root, name));
  return typeof stored?.path === "string" ? stored.path : null;
}

function thumbFile(relativePath: string): string {
  return path.join(thumbsRoot(), `${safeStorageKey(relativePath, ".json")}.json`);
}

function requireDiagram(relativePath: string): string {
  const normalized = normalizeRelative(relativePath);
  if (!normalized.toLowerCase().endsWith(".mmd")) {
    throw httpFail(400, "Only .mmd diagram files are supported", "invalid");
  }
  return normalized;
}

const URL_ATTRS = new Set(["href", "xlink:href", "src"]);

function decodeUrl(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number.parseInt(num, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/[\u0000-\u0020]+/g, "")
    .trim()
    .toLowerCase();
}

const RASTER_DATA = /^data:image\/(png|jpe?g|gif|webp)[;,]/;

function isDangerousUrl(value: string): boolean {
  const decoded = decodeUrl(value);
  if (decoded.startsWith("javascript:") || decoded.startsWith("vbscript:")) return true;
  if (decoded.startsWith("data:")) return !RASTER_DATA.test(decoded);
  return false;
}

function isNameChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isSpace(char: string): boolean {
  return char === " " || char === "\n" || char === "\r" || char === "\t";
}

/** Drop `on…=` attributes, including `ononclick`, without a one-pass regex. */
function stripOnAttributes(value: string): string {
  let out = "";
  let index = 0;
  while (index < value.length) {
    if (!isSpace(value[index] ?? "")) {
      out += value[index];
      index += 1;
      continue;
    }
    const spaceAt = index;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    const nameAt = index;
    if ((value[index] ?? "").toLowerCase() !== "o" || (value[index + 1] ?? "").toLowerCase() !== "n") {
      out += value.slice(spaceAt, nameAt);
      continue;
    }
    while (index < value.length && isNameChar(value[index] ?? "")) index += 1;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    if (value[index] !== "=") {
      out += value.slice(spaceAt, nameAt);
      index = nameAt;
      continue;
    }
    index += 1;
    while (index < value.length && isSpace(value[index] ?? "")) index += 1;
    const quote = value[index];
    if (quote === '"' || quote === "'") {
      index += 1;
      while (index < value.length && value[index] !== quote) index += 1;
      if (index < value.length) index += 1;
    } else {
      while (index < value.length && !isSpace(value[index] ?? "") && value[index] !== ">") index += 1;
    }
  }
  return out;
}

/**
 * Remove `<script` and `</script…>`, including any that the removal builds:
 * taking `</script>` out of `<scr</script>ipt` leaves `<script`. The output is
 * checked as it grows, so one pass is enough however many there are.
 */
function removeScriptTags(value: string): string {
  if (!/<\/?script/i.test(value)) return value;
  const out: string[] = [];
  const endsWith = (text: string): boolean => {
    if (out.length < text.length) return false;
    for (let at = 0; at < text.length; at += 1) {
      if (out[out.length - text.length + at]!.toLowerCase() !== text[at]) return false;
    }
    return true;
  };
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]!;
    out.push(char);
    if (char !== "t" && char !== "T") continue;
    if (endsWith("<script")) {
      out.length -= "<script".length;
    } else if (endsWith("</script")) {
      out.length -= "</script".length;
      const end = value.indexOf(">", index);
      if (end === -1) break;
      index = end;
    }
  }
  return out.join("");
}

function sweepMarkup(value: string): string {
  return stripOnAttributes(removeScriptTags(value)).replace(
    /(\s(?:href|xlink:href|src)\s*=\s*)(["'])([^"']*)\2/gi,
    (match, prefix: string, quote: string, url: string) => {
      return isDangerousUrl(url) ? `${prefix}${quote}#${quote}` : match;
    },
  );
}

/**
 * Strip active content from an SVG before it is stored or drawn.
 * A clean document is returned unchanged, unless its markup is not plain. Event-handler attributes,
 * scriptable URLs, and script-bearing markup are removed, including
 * markup nested in `foreignObject`.
 */
export function sanitizeThumbnailSvg(svg: string): string {
  const trimmed = svg.trim();
  if (!trimmed) return svg;
  let changed = !isPlainMarkup(trimmed);
  const document = parseSvg(trimmed);
  walkSvg(document, (el) => {
    if (el.type !== "tag" && el.type !== "script") return "keep";
    const name = el.name.toLowerCase();
    if (name === "script" || name === "iframe" || name === "object" || name === "embed" || name === "link" || name === "meta" || name === "base") {
      changed = true;
      return "remove";
    }
    const attribs = el.attribs;
    for (const [attr, raw] of Object.entries(attribs)) {
      const lower = attr.toLowerCase();
      const value = raw ?? "";
      if (lower.startsWith("on")) {
        delete attribs[attr];
        changed = true;
        continue;
      }
      if (URL_ATTRS.has(lower) || lower.endsWith(":href")) {
        if (isDangerousUrl(value)) {
          delete attribs[attr];
          changed = true;
        }
      }
      if (lower === "style" && /javascript\s*:|expression\s*\(|behavior\s*:|-moz-binding|@import/i.test(value)) {
        delete attribs[attr];
        changed = true;
      }
      if (
        (name === "set" || name === "animate" || name === "animatetransform") &&
        lower === "attributename" &&
        (value.toLowerCase().startsWith("on") || value.toLowerCase() === "href" || value.toLowerCase().endsWith(":href"))
      ) {
        changed = true;
        return "remove";
      }
    }
    return "keep";
  });
  const structured = changed ? renderSvg(document).trim() : trimmed;
  const swept = sweepMarkup(structured);
  const cleaned = swept === svg || swept === trimmed ? svg : swept;
  return svgForImage(cleaned);
}

function assertSvg(svg: string): string {
  const trimmed = svg.trim();
  if (!trimmed.startsWith("<svg") && !trimmed.startsWith("<?xml")) {
    throw httpFail(400, "Thumbnail must be an SVG document", "invalid");
  }
  if (trimmed.length > MAX_THUMBNAIL_SVG_CHARS) {
    throw httpFail(413, "Thumbnail is too large to cache", "too_large");
  }
  if (/<script[\s>/]/i.test(trimmed)) {
    throw httpFail(400, "Thumbnail SVG cannot contain a script", "invalid");
  }
  const cleaned = sanitizeThumbnailSvg(svg);
  if (!cleaned.trim().startsWith("<svg") && !cleaned.trim().startsWith("<?xml")) {
    throw httpFail(400, "Thumbnail must be an SVG document", "invalid");
  }
  return cleaned;
}

async function readDiagram(relativePath: string): Promise<{
  path: string;
  content: string;
  mtimeMs: number;
}> {
  const normalized = requireDiagram(relativePath);
  const abs = resolveSafePath(normalized);
  try {
    const stat = await fs.stat(abs);
    if (!stat.isFile()) throw httpFail(400, "Not a diagram file", "invalid");
    const content = await textFiles.read(abs);
    return { path: toRelativePath(abs), content, mtimeMs: stat.mtimeMs };
  } catch (err) {
    if (err && typeof err === "object" && "status" in err) throw err;
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "Not found", "not_found");
    rethrowKnownReadError(path.basename(abs), err);
    throw err;
  }
}

function isStored(value: StoredThumbnail | null): value is StoredThumbnail {
  return !!value && typeof value.cacheKey === "string" && typeof value.svg === "string" && value.svg.length > 0;
}

/**
 * Cached SVG when it still matches the file. A miss is `hit: false`, not an
 * HTTP error: the dashboard asks for every visible card, including ones that
 * have never been drawn.
 */
export async function readThumbnail(relativePath: string): Promise<ThumbnailLookup> {
  const diagram = await readDiagram(relativePath);
  const cacheKey = thumbnailCacheKey(diagram.content);
  const stored = await readJsonFile<StoredThumbnail>(thumbFile(diagram.path));
  const miss: ThumbnailMiss = { hit: false, path: diagram.path, cacheKey, mtimeMs: diagram.mtimeMs };
  if (!isStored(stored) || stored.cacheKey !== cacheKey || stored.svg.length > MAX_THUMBNAIL_SVG_CHARS) return miss;
  let svg: string;
  try {
    svg = sanitizeThumbnailSvg(stored.svg);
  } catch {
    // An older release stored it, or another program wrote it. The browser draws it again.
    return miss;
  }
  return {
    hit: true,
    path: diagram.path,
    cacheKey,
    mtimeMs: diagram.mtimeMs,
    svg,
  };
}

/**
 * Store an SVG the client already rendered. The key has to match the file
 * now, so a save that landed in between cannot pin a stale picture.
 */
export async function writeThumbnail(
  relativePath: string,
  cacheKey: string,
  svg: string,
): Promise<ThumbnailHit> {
  if (!cacheKey.trim()) throw httpFail(400, "cacheKey is required", "invalid");
  const safeSvg = assertSvg(svg);
  const diagram = await readDiagram(relativePath);
  const current = thumbnailCacheKey(diagram.content);
  if (cacheKey !== current) {
    throw httpFail(409, "Thumbnail does not match the diagram on disk", "stale");
  }
  const record: StoredThumbnail = {
    cacheKey: current,
    mtimeMs: diagram.mtimeMs,
    svg: safeSvg,
  };
  await atomicWriteJson(thumbFile(diagram.path), record);
  return {
    hit: true,
    path: diagram.path,
    cacheKey: current,
    mtimeMs: diagram.mtimeMs,
    svg: safeSvg,
  };
}

export async function dropThumbnail(relativePath: string): Promise<void> {
  const normalized = normalizeRelative(relativePath);
  if (!normalized) return;
  await fs.rm(thumbFile(normalized), { force: true });
}

/** Remove every cached preview. Each is drawn again when its card is next shown. */
export async function clearThumbnails(): Promise<number> {
  const names = await fs.readdir(thumbsRoot()).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return [];
    throw err;
  });
  const files = names.filter((name) => name.endsWith(".json") || name.endsWith(".json.bak"));
  for (const name of files) await fs.rm(path.join(thumbsRoot(), name), { force: true });
  return files.filter((name) => name.endsWith(".json")).length;
}

type ThumbMatch = { key: string; itemPath: string; file: string };

async function matchingThumbs(relativePath: string, isDir: boolean): Promise<ThumbMatch[]> {
  const root = thumbsRoot();
  let names: string[] = [];
  try {
    names = await fs.readdir(root);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return [];
    throw err;
  }
  const from = normalizeRelative(relativePath);
  const matches: ThumbMatch[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const key = name.slice(0, -".json".length);
    const itemPath = await pathForThumbName(root, name);
    if (!itemPath) continue;
    const hit = itemPath === from || (isDir && itemPath.startsWith(`${from}/`));
    if (!hit) continue;
    matches.push({ key, itemPath, file: path.join(root, name) });
  }
  return matches;
}

/** Keep the cached SVG when a diagram or folder changes path. */
export async function relocateThumbnails(
  fromPath: string,
  toPath: string,
  isDir: boolean,
): Promise<void> {
  const matches = await matchingThumbs(fromPath, isDir);
  for (const match of matches) {
    const nextPath = rewriteMovedPath(match.itemPath, fromPath, toPath, isDir);
    const dest = thumbFile(nextPath);
    if (path.resolve(match.file) === path.resolve(dest)) continue;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (await pathExists(dest)) await fs.rm(dest, { force: true });
    await fs.rename(match.file, dest);
  }
}

/** Move cached SVGs into a trash item so restore can put them back. */
export async function archiveThumbnails(
  fromPath: string,
  isDir: boolean,
  destDir: string,
): Promise<void> {
  const matches = await matchingThumbs(fromPath, isDir);
  if (matches.length === 0) return;
  await fs.mkdir(destDir, { recursive: true });
  for (const match of matches) {
    const target = path.join(destDir, `${match.key}.json`);
    if (await pathExists(target)) continue;
    await fs.rename(match.file, target);
  }
}

export async function unarchiveThumbnails(
  archiveDir: string,
  originalPath: string,
  restoredPath: string,
  isDir: boolean,
): Promise<void> {
  let names: string[] = [];
  try {
    names = await fs.readdir(archiveDir);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw err;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const itemPath = await pathForThumbName(archiveDir, name);
    if (!itemPath) continue;
    const nextPath = rewriteMovedPath(itemPath, originalPath, restoredPath, isDir);
    const dest = thumbFile(nextPath);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    if (await pathExists(dest)) await fs.rm(dest, { force: true });
    await fs.rename(path.join(archiveDir, name), dest);
  }
}
