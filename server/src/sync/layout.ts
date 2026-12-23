import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { ensureDataRoot, getMetaPath } from "../paths.js";
import { isDataFileName } from "../dataFiles.js";
import { toolKindOfPath, type ToolKind } from "../toolKinds.js";
import { warnUnreadable } from "../readError.js";
import { httpFail } from "../storage.js";
import {
  CONFIG_FILE_NAME,
  CONFLICTS_FILE_NAME,
  MIRROR_DIR_NAME,
  SERVER_CONFIG_FILE_NAME,
  SERVER_TOKEN_FILE_NAME,
  TOKEN_FILE_NAME,
} from "./constants.js";

export type SyncProvider = "github" | "git";

/** Another Git server is in use while its settings file exists. */
export function activeProvider(): SyncProvider {
  return existsSync(configPath("git")) ? "git" : "github";
}

export function tokenPath(provider: SyncProvider = activeProvider()): string {
  return path.join(getMetaPath(), provider === "git" ? SERVER_TOKEN_FILE_NAME : TOKEN_FILE_NAME);
}

export function configPath(provider: SyncProvider = activeProvider()): string {
  return path.join(getMetaPath(), provider === "git" ? SERVER_CONFIG_FILE_NAME : CONFIG_FILE_NAME);
}

export function conflictsPath(): string {
  return path.join(getMetaPath(), CONFLICTS_FILE_NAME);
}

/**
 * The git working copy lives in a hidden directory under the data root.
 * `resolveSafePath` rejects dot segments, and `buildTree` skips them, so the
 * API cannot read or write this folder. It stays on the data volume for Docker.
 */
export function mirrorPath(): string {
  const override = process.env.NERDGRAM_SYNC_MIRROR?.trim();
  const root = ensureDataRoot();
  const chosen = override ? path.resolve(override) : path.join(root, MIRROR_DIR_NAME);
  assertSafeMirror(chosen, root);
  return chosen;
}

export function assertSafeMirror(mirror: string, dataRoot: string): void {
  const resolved = path.resolve(mirror);
  const root = path.resolve(dataRoot);
  if (resolved === root) {
    throw httpFail(500, "Refusing to use the data directory as the git mirror.", "invalid");
  }
  const relative = path.relative(root, resolved);
  const inside = relative.length > 0 && !relative.startsWith("..") && !path.isAbsolute(relative);
  if (!inside) return;
  const first = relative.split(path.sep)[0] ?? "";
  if (!first.startsWith(".")) {
    throw httpFail(
      500,
      "A mirror inside the data directory must be a hidden folder the editor cannot address.",
      "invalid",
    );
  }
}

function safeWorkspacePath(relativePath: string): boolean {
  if (!relativePath || relativePath.includes("\0")) return false;
  const parts = relativePath.split("/");
  return !parts.some((part) => part.length === 0 || part === "." || part === ".." || part.startsWith("."));
}

export function isUserDiagram(relativePath: string): boolean {
  if (!safeWorkspacePath(relativePath)) return false;
  return relativePath.split("/").pop()?.toLowerCase().endsWith(".mmd") ?? false;
}

/** CSV, JSON, network JSON, CDP, or LLDP stored next to a generated diagram. Synced with the `.mmd` files. */
export function isDataFile(relativePath: string): boolean {
  if (!safeWorkspacePath(relativePath)) return false;
  const name = relativePath.split("/").pop() ?? "";
  return isDataFileName(name);
}

/** The tool a library path belongs to, such as a cable map, or null for any other file. */
export function toolDocumentKind(relativePath: string): ToolKind | null {
  return safeWorkspacePath(relativePath) ? toolKindOfPath(relativePath) : null;
}

/** Which files one install syncs. A path it turns down is never copied, changed, or deleted. */
export type SyncFilter = (relativePath: string) => boolean;

const everyFile: SyncFilter = (relativePath) =>
  isUserDiagram(relativePath) || isDataFile(relativePath) || toolDocumentKind(relativePath) !== null;
const diagramsOnly: SyncFilter = (relativePath) => isUserDiagram(relativePath) || isDataFile(relativePath);

/** `documents` is false while tool documents are turned off, or the person has not been asked yet. */
export function syncFilter(documents: boolean): SyncFilter {
  return documents ? everyFile : diagramsOnly;
}

/** Any file sync could copy, whatever this install has chosen. */
export function isSyncableFile(relativePath: string): boolean {
  return everyFile(relativePath);
}

/** The files `include` accepts, skipping dot paths and symlinks. */
export async function listUserFiles(root: string, include: SyncFilter = everyFile): Promise<Map<string, string>> {
  return (await listUserFilesDetailed(root, include)).files;
}

export type UnreadableUserFile = { path: string; code: string };

/**
 * Same listing as `listUserFiles`. A file that cannot be read is named in
 * `unreadable` and left out of `files`, so a sync does not treat it as deleted.
 */
export async function listUserFilesDetailed(root: string, include: SyncFilter = everyFile): Promise<{
  files: Map<string, string>;
  unreadable: UnreadableUserFile[];
}> {
  const files = new Map<string, string>();
  const unreadable: UnreadableUserFile[] = [];
  await walkUserFiles(root, root, include, files, unreadable);
  warnUnreadable(unreadable);
  return { files, unreadable };
}

const READ_SKIP = new Set(["EACCES", "EPERM", "EIO", "EBUSY", "ETIMEDOUT", "ENOENT"]);

async function walkUserFiles(
  root: string,
  dir: string,
  include: SyncFilter,
  out: Map<string, string>,
  unreadable: UnreadableUserFile[],
): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkUserFiles(root, abs, include, out, unreadable);
      continue;
    }
    if (!entry.isFile()) continue;
    const rel = path.relative(root, abs).split(path.sep).join("/");
    if (!include(rel)) continue;
    try {
      out.set(rel, await fs.readFile(abs, "utf8"));
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (!READ_SKIP.has(code)) throw err;
      unreadable.push({ path: rel, code });
    }
  }
}

/** How many tool documents the library holds. Reads names only. */
export async function countToolDocuments(root: string): Promise<number> {
  let count = 0;
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) count += await countToolDocuments(path.join(root, entry.name));
    else if (entry.isFile() && toolKindOfPath(entry.name)) count += 1;
  }
  return count;
}

export async function writePrivateFile(file: string, content: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  // A second write in this process, such as two MCP requests updating lastUsedAt,
  // must not share this name. rename of a shared temp file fails with ENOENT.
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  await fs.writeFile(tmp, content, { encoding: "utf8", mode: 0o600 });
  await fs.chmod(tmp, 0o600);
  await fs.rename(tmp, file);
  await fs.chmod(file, 0o600);
}

export async function removePrivateFile(file: string): Promise<void> {
  await fs.rm(file, { force: true });
}
