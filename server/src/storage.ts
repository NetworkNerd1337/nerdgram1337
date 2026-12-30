import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { dataFileExtension } from "./dataFiles.js";
import { getMetaPath } from "./paths.js";
import { isNewerSchemaPath, stampSchemaValue, stateContractForPath } from "./stateSchema.js";
import { trimSlashes } from "./trim.js";

export { trimChar, trimSlashes } from "./trim.js";

/**
 * Shared disk helpers for diagram writes.
 *
 * Live diagrams stay plain `.mmd` files in the data directory. Trash,
 * revision history, and editor locks live under `.meta/`, which `buildTree`
 * already skips because the name starts with a dot:
 *
 * - `.meta/trash/items/<id>/` — one soft-deleted file or folder
 * - `.meta/versions/p_<encoded-path>/` — previous contents of one diagram
 * - `.meta/locks/p_<encoded-path>.json` — single-editor lock for one path. A path whose encoded name would exceed 255 bytes uses `h_<sha256>.json` instead, and the record still stores the path. The record includes instanceId, instanceName, and hostname. Older files without those fields still read.
 * - `.meta/instances/<instance-id>.json` — presence of one running install and its release, refreshed every minute. Used to warn about mixed releases on a shared folder. Removed when that install stops.
 * - `.meta/thumbs/p_<encoded-path>.json` — cached dashboard thumbnail SVG
 * - `.meta/search/index.json` — optional text-search cache; rebuilt from the diagrams if missing
 * - `.meta/replace/operations.json` — ids for workspace replace undo, pointing at revision ids
 * - `.meta/diagram-sightings.json` — path and content hash of diagrams already seen, used to repair click links after a rename outside the app
 * - `.meta/listen-host.json` — older Host setting. A valid value is copied once into the instance config (`~/.nerdgram/instance.json` or `NERDGRAM_INSTANCE_FILE`) when that config has no Host yet. The file is left in place and then ignored. New saves do not write it. HOST still overrides the saved Host. Git sync does not copy `.meta`
 * - `.meta/style-presets.json` — named style presets and the optional default for new diagrams. Applying a preset copies values into the `.mmd` file. The preset file is not part of a diagram.
 *
 * Move, duplicate, and import (#9) should reuse `atomicWriteText`,
 * `evaluateWrite`, and `resolveAvailablePath` instead of calling
 * `fs.writeFile` on a diagram directly. Creating a diagram from a bundled
 * template (#17) uses the same helpers. Git sync (#14) copies `.mmd`
 * files and the `.csv`, `.json`, `.network.json`, `.cdp`, and `.lldp` data files stored next to a generated
 * diagram. It does not copy `.meta` (favorites, style presets, syntax overrides, trash,
 * revisions, locks, thumbnails, the search index, or tokens). Bundled
 * templates live outside this directory, in the repo `templates/` folder,
 * and are not part of the mirror. User templates live in `.templates/`
 * under the data directory. That name starts with a dot, so the tree,
 * trash, and search skip it, and Git sync does not copy it.
 */

/** How many previous revisions to keep for each diagram. Newest are kept. */
export const REVISION_RETENTION = 100;

/**
 * How many named baselines each diagram keeps, in addition to
 * `REVISION_RETENTION`. Named baselines are not dropped by that limit.
 * `NERDGRAM_BASELINE_CAP` overrides this with a whole number from 1 to 1000.
 */
export const BASELINE_CAP = 100;

/**
 * Writable editors heartbeat on this interval. The server tells the client
 * the same value on acquire so the two sides do not drift.
 */
export const LOCK_HEARTBEAT_MS = 15_000;

/**
 * A lock whose heartbeat is older than this can be taken by another editor.
 * This is longer than the heartbeat so a background browser tab, which may
 * throttle timers, can miss a beat without losing the diagram.
 */
export const LOCK_STALE_MS = 90_000;

/** mtime values within this many milliseconds count as the same observation. */
export const MTIME_MATCH_TOLERANCE_MS = 1;

export const TRASH_DIR_NAME = "trash";
export const VERSIONS_DIR_NAME = "versions";
export const LOCKS_DIR_NAME = "locks";
/** One presence file per running install. See instancePresence.ts. */
export const INSTANCES_DIR_NAME = "instances";

export function getTrashRoot(): string {
  return path.join(getMetaPath(), TRASH_DIR_NAME);
}

export function getVersionsRoot(): string {
  return path.join(getMetaPath(), VERSIONS_DIR_NAME);
}

export function getLocksRoot(): string {
  return path.join(getMetaPath(), LOCKS_DIR_NAME);
}

export function getInstancesRoot(): string {
  return path.join(getMetaPath(), INSTANCES_DIR_NAME);
}

export function normalizeRelative(input: string): string {
  return trimSlashes(input.replace(/\\/g, "/"));
}

/**
 * One file name directly inside `root`. A name with a separator, `.`, or
 * `..` is rejected, and the resolved path has to stay in that directory.
 */
export function resolveUnder(root: string, fileName: string): string {
  if (
    fileName.includes("/") ||
    fileName.includes("\\") ||
    fileName.includes("\0") ||
    fileName === "." ||
    fileName === ".."
  ) {
    throw httpFail(400, "Invalid template id", "invalid");
  }
  const base = path.resolve(root);
  const full = path.resolve(base, fileName);
  if (!full.startsWith(base + path.sep) || path.dirname(full) !== base) {
    throw httpFail(400, "Invalid template id", "invalid");
  }
  return full;
}

export function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export function createId(): string {
  return `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}`;
}

export function assertSafeId(id: string): void {
  if (!/^[a-z0-9][a-z0-9-]{0,80}$/i.test(id)) {
    throw httpFail(400, "Invalid id", "invalid");
  }
}

/** One path segment, reversible, and safe as a file or directory name. */
export function encodeStorageKey(relativePath: string): string {
  const normalized = normalizeRelative(relativePath);
  if (!normalized || normalized.includes("\0")) {
    throw httpFail(400, "Invalid path", "invalid");
  }
  return `p_${encodeURIComponent(normalized)}`;
}

/**
 * A storage filename that fits in 255 bytes. Short paths keep the reversible
 * `p_` key. Longer paths use `h_` plus a sha256 of the path. `suffix` is the
 * extra the caller appends, such as `.json`, and is counted in the limit.
 */
export function safeStorageKey(relativePath: string, suffix = ""): string {
  const encoded = encodeStorageKey(relativePath);
  if (Buffer.byteLength(`${encoded}${suffix}`) <= 255) return encoded;
  const digest = createHash("sha256").update(normalizeRelative(relativePath), "utf8").digest("hex");
  return `h_${digest}`;
}

export function decodeStorageKey(key: string): string | null {
  if (!key.startsWith("p_")) return null;
  try {
    const decoded = decodeURIComponent(key.slice(2));
    if (!decoded || decoded.includes("\0") || decoded.startsWith("/")) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function mtimeMatches(actual: number, expected: number): boolean {
  return Math.abs(actual - expected) <= MTIME_MATCH_TOLERANCE_MS;
}

export function httpFail(
  status: number,
  message: string,
  code: string,
  details?: Record<string, unknown>,
): Error {
  return Object.assign(new Error(message), { status, code, details });
}

export type DiskState =
  | { exists: false }
  | {
      exists: true;
      content: string;
      mtimeMs: number;
      size: number;
      hash: string;
    };

export type WriteBaseline = {
  expectedMtimeMs?: number | null;
  expectedHash?: string | null;
  force?: boolean;
};

export type WriteIntent = WriteBaseline & {
  content: string;
};

export type WriteDecision =
  | { action: "create" }
  | { action: "unchanged" }
  | { action: "overwrite" }
  | { action: "reject"; code: "missing" | "conflict" | "exists" };

/**
 * Decide whether a write may replace a diagram.
 *
 * A hash match means the bytes the editor last saw are still the bytes on
 * disk, so a drifted mtime is not a conflict. A hash mismatch is a conflict
 * even when mtime still matches. Sending neither baseline on an existing
 * file is refused: creates are the only writes that may omit it.
 * Identical bytes are a no-op so a retry cannot move mtime or grow history.
 */
export function evaluateWrite(disk: DiskState, intent: WriteIntent): WriteDecision {
  const hasBaseline =
    typeof intent.expectedMtimeMs === "number" ||
    (typeof intent.expectedHash === "string" && intent.expectedHash.length > 0);

  if (!disk.exists) {
    if (hasBaseline && !intent.force) return { action: "reject", code: "missing" };
    return { action: "create" };
  }

  if (hashContent(intent.content) === disk.hash) return { action: "unchanged" };
  if (intent.force) return { action: "overwrite" };
  if (!hasBaseline) return { action: "reject", code: "exists" };

  if (typeof intent.expectedHash === "string" && intent.expectedHash.length > 0) {
    if (intent.expectedHash !== disk.hash) return { action: "reject", code: "conflict" };
    return { action: "overwrite" };
  }

  if (
    typeof intent.expectedMtimeMs === "number" &&
    !mtimeMatches(disk.mtimeMs, intent.expectedMtimeMs)
  ) {
    return { action: "reject", code: "conflict" };
  }

  return { action: "overwrite" };
}

/** Put `suffix` before the whole extension, so `Core.network.json` stays a network file. */
export function insertSuffix(relativePath: string, suffix: string): string {
  const normalized = normalizeRelative(relativePath);
  const slash = normalized.lastIndexOf("/");
  const dir = slash >= 0 ? normalized.slice(0, slash) : "";
  const base = slash >= 0 ? normalized.slice(slash + 1) : normalized;
  const lower = base.toLowerCase();
  const dataExt = dataFileExtension(base);
  const renamed = lower.endsWith(".cablemap.json")
    ? `${base.slice(0, -".cablemap.json".length)}${suffix}.cablemap.json`
    : lower.endsWith(".circuits.json")
    ? `${base.slice(0, -".circuits.json".length)}${suffix}.circuits.json`
    : lower.endsWith(".runbook.json")
    ? `${base.slice(0, -".runbook.json".length)}${suffix}.runbook.json`
    : lower.endsWith(".racks.json")
    ? `${base.slice(0, -".racks.json".length)}${suffix}.racks.json`
    : lower.endsWith(".ipplan.json")
    ? `${base.slice(0, -".ipplan.json".length)}${suffix}.ipplan.json`
    : lower.endsWith(".site.json")
    ? `${base.slice(0, -".site.json".length)}${suffix}.site.json`
    : lower.endsWith(".mmd")
    ? `${base.slice(0, -".mmd".length)}${suffix}.mmd`
    : dataExt
      ? `${base.slice(0, -dataExt.length)}${suffix}${base.slice(-dataExt.length)}`
      : `${base}${suffix}`;
  return dir ? `${dir}/${renamed}` : renamed;
}

/**
 * First free path at or near `desired`.
 *
 * With `word: "copy"`, a taken `Notes.mmd` becomes `Notes (copy).mmd`, then
 * `Notes (copy 2).mmd`. Trash restore uses `word: "restored"` the same way.
 * Without a word, the suffixes are ` 2`, ` 3`, which import uses when the
 * user chooses to rename instead of replacing.
 */
export async function resolveAvailablePath(
  desired: string,
  isTaken: (candidate: string) => boolean | Promise<boolean>,
  options?: { word?: string },
): Promise<string> {
  if (!(await isTaken(desired))) return desired;
  const word = options?.word;
  const start = word ? 1 : 2;
  for (let n = start; n < 1000; n += 1) {
    const suffix = word ? (n === 1 ? ` (${word})` : ` (${word} ${n})`) : ` ${n}`;
    const candidate = insertSuffix(desired, suffix);
    if (!(await isTaken(candidate))) return candidate;
  }
  throw httpFail(409, "No free path is available", "collision", { path: desired });
}

export function rewriteMovedPath(
  itemPath: string,
  fromPath: string,
  toPath: string,
  isDir: boolean,
): string {
  const item = normalizeRelative(itemPath);
  const from = normalizeRelative(fromPath);
  const to = normalizeRelative(toPath);
  if (item === from) return to;
  if (isDir && item.startsWith(`${from}/`)) return `${to}${item.slice(from.length)}`;
  return item;
}

async function replaceFile(tmp: string, dest: string): Promise<void> {
  try {
    await fs.rename(tmp, dest);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // Windows refuses to rename onto an existing file.
    if (code !== "EEXIST" && code !== "EPERM") throw err;
    await fs.rm(dest, { force: true });
    await fs.rename(tmp, dest);
  }
}

/** Flush a directory entry so a crash or a sync tool is less likely to keep an empty file. */
async function syncDirectory(dir: string): Promise<void> {
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(dir, "r");
    await handle.sync();
  } catch {
    // Some systems refuse to sync a directory. The file sync above still stands.
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

/**
 * Lock and presence files are refreshed often and may live on SMB. A `.bak`
 * next to them is another rename, which is what leaves `.smbdelete*` files.
 * They are not backed up.
 */
function isLockStateFile(absolutePath: string): boolean {
  const base = path.basename(absolutePath);
  if (base === "instance-lock.json") return true;
  const meta = getMetaPath();
  const prefix = meta.endsWith(path.sep) ? meta : `${meta}${path.sep}`;
  const resolved = path.resolve(absolutePath);
  return (
    resolved.startsWith(`${prefix}${LOCKS_DIR_NAME}${path.sep}`) ||
    resolved.startsWith(`${prefix}${INSTANCES_DIR_NAME}${path.sep}`)
  );
}

/** One previous copy of a `.meta` state file. Diagrams, including revision `.mmd` files, are left alone. */
function isMetaStateFile(absolutePath: string): boolean {
  if (!absolutePath.endsWith(".json")) return false;
  if (isLockStateFile(absolutePath)) return false;
  const meta = getMetaPath();
  const prefix = meta.endsWith(path.sep) ? meta : `${meta}${path.sep}`;
  if (!absolutePath.startsWith(prefix)) return false;
  if (absolutePath.includes(`${path.sep}quarantine${path.sep}`)) return false;
  if (absolutePath.endsWith(".bak")) return false;
  return true;
}

async function keepStateBak(absolutePath: string): Promise<void> {
  if (!isMetaStateFile(absolutePath)) return;
  let source: fs.FileHandle | null = null;
  let out: fs.FileHandle | null = null;
  try {
    source = await fs.open(absolutePath, "r");
    const data = await source.readFile();
    out = await fs.open(`${absolutePath}.bak`, "w");
    await out.writeFile(data);
    await out.sync();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") {
      console.warn(`Could not keep a backup of ${path.basename(absolutePath)} (${code ?? "error"}).`);
    }
  } finally {
    await source?.close().catch(() => undefined);
    await out?.close().catch(() => undefined);
  }
}

/** Write a file by renaming a temp file into place. Callers on the same disk get an atomic replace. */
export async function atomicWriteText(absolutePath: string, content: string | Uint8Array): Promise<void> {
  const dir = path.dirname(absolutePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.ng-${process.pid}-${randomBytes(6).toString("hex")}.tmp`);
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(tmp, "w");
    await handle.writeFile(content, typeof content === "string" ? "utf8" : undefined);
    await handle.sync();
    await handle.close();
    handle = null;
    await keepStateBak(absolutePath);
    await replaceFile(tmp, absolutePath);
    if (path.basename(absolutePath) === "api-tokens.json" || path.basename(absolutePath) === "github-sync.json" || path.basename(absolutePath) === "git-sync.json") {
      await fs.chmod(absolutePath, 0o600);
    }
    await syncDirectory(dir);
  } catch (err) {
    await handle?.close().catch(() => undefined);
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function atomicWriteJson(absolutePath: string, value: unknown): Promise<void> {
  if (isNewerSchemaPath(absolutePath)) {
    throw Object.assign(new Error("This file was written by a newer NerdGram and was not changed."), { code: "newer-schema" });
  }
  const contract = stateContractForPath(absolutePath);
  const stamped = contract ? stampSchemaValue(value, contract.current) : value;
  await atomicWriteText(absolutePath, `${JSON.stringify(stamped, null, 2)}\n`);
}

/**
 * Refresh a file without renaming it. Heartbeats use this so an SMB share
 * does not turn every 15 second update into a delete. A crash can leave a
 * short or torn file. Callers retry the read and then treat the lock as held.
 */
/** With `create` false, a file that is gone stays gone and the ENOENT is thrown. */
export async function writeTextInPlace(absolutePath: string, content: string, create = true): Promise<void> {
  const dir = path.dirname(absolutePath);
  await fs.mkdir(dir, { recursive: true });
  let handle: fs.FileHandle | null = null;
  try {
    try {
      handle = await fs.open(absolutePath, "r+");
    } catch (err) {
      if (!create || (err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
      handle = await fs.open(absolutePath, "w");
    }
    await handle.writeFile(content, "utf8");
    await handle.truncate(Buffer.byteLength(content));
    await handle.sync();
  } finally {
    await handle?.close().catch(() => undefined);
  }
}

export async function writeJsonInPlace(absolutePath: string, value: unknown, create = true): Promise<void> {
  if (isNewerSchemaPath(absolutePath)) {
    throw Object.assign(new Error("This file was written by a newer NerdGram and was not changed."), { code: "newer-schema" });
  }
  const contract = stateContractForPath(absolutePath);
  const stamped = contract ? stampSchemaValue(value, contract.current) : value;
  await writeTextInPlace(absolutePath, `${JSON.stringify(stamped, null, 2)}\n`, create);
}

export async function readJsonFile<T>(absolutePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(absolutePath, "utf8");
    return JSON.parse(raw) as T;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw err;
  }
}

export async function pathExists(absolutePath: string): Promise<boolean> {
  try {
    await fs.stat(absolutePath);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return false;
    throw err;
  }
}

export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return code === "EPERM";
  }
}
