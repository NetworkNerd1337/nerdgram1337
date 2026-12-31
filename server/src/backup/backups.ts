import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import { validateFolder } from "../dataDir.js";
import { assertDataWritable } from "../dataHealth.js";
import {
  getInstanceIdentity,
  readInstanceBackup,
  saveInstanceBackup,
  type BackupEvery,
  type BackupSettings,
} from "../instanceConfig.js";
import { listEditing } from "../locks.js";
import { HTTPS_FOLDER_NAME } from "../https/state.js";
import { TRUSTED_FILE_NAME } from "../https/trusted.js";
import { META_DIR_NAME, ensureDataRoot, resolveSafePath } from "../paths.js";
import { atomicWriteText, httpFail, pathExists, resolveAvailablePath } from "../storage.js";
import { MIRROR_DIR_NAME } from "../sync/constants.js";
import { noteSync } from "../sync/note.js";
import { toolKindOfPath } from "../toolKinds.js";
import { getVersionInfo } from "../updates/versionInfo.js";
import { detectInstallKind } from "../updates/installKind.js";
import { survivesContainer } from "./mounts.js";
import { DamagedArchive, readTar, tarEnd, tarHeader, tarPadding, type TarBody, type TarEntry } from "./tar.js";
import { setBackupFailure } from "./status.js";

/**
 * Full backups to a folder outside the library. One backup is one `.tar.gz`
 * that is written once and never edited. The folder and the schedule belong to
 * this install, so two installs on one shared library keep their own.
 */

const FORMAT = 1;
const MANIFEST = "nerdgram-backup.json";
const PREFIX = "library/";
const TEMPLATES_DIR = ".templates";
export const DEFAULT_KEEP = 14;
export const MAX_KEEP = 365;
/** Safety copies made before a restore do not use up the places of ordinary backups. */
const KEEP_BEFORE_RESTORE = 3;
const HOUR = 60 * 60 * 1000;
const INTERVAL: Record<Exclude<BackupEvery, "off">, number> = { daily: 24 * HOUR, weekly: 7 * 24 * HOUR };
const CHECK_EVERY = 10 * 60 * 1000;
const RETRY_AFTER = HOUR;
/** One library file is read into memory. Nothing NerdGram writes is near this. */
const MAX_FILE_BYTES = 1024 * 1024 * 1024;
const LIST_LIMIT = 200;
const CHANGED_LIMIT = 100;

const NAME = /^nerdgram-backup-([0-9a-f]{8})-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(-before-restore)?\.tar\.gz$/;

/**
 * Under `.meta`, what a backup leaves out: sign-ins, what belongs to one
 * running install, and what NerdGram builds again.
 */
const LEFT_OUT = new Set([
  "github-token",
  "github-sync.json",
  TRUSTED_FILE_NAME,
  // The certificate and its private key, in Docker.
  HTTPS_FOLDER_NAME,
  "github-conflicts.json",
  "git-token",
  "git-sync.json",
  "git-open-note-id",
  "api-tokens.json",
  "listen-host.json",
  "instance.json",
  "instance-lock.json",
  "updates.json",
  "locks",
  "instances",
  "thumbs",
  "search",
  "replace",
  "reference",
  // Copies of the files above can be in these.
  "backups",
  "quarantine",
]);

export type BackupManifest = {
  format: number;
  createdAt: string;
  version: string;
  instanceName: string;
  documents: number;
  files: number;
};

export type BackupEntry = {
  name: string;
  createdAt: string;
  sizeBytes: number;
  /** Made by this install. Only these are removed by the keep setting. */
  own: boolean;
  beforeRestore: boolean;
  /** Null when the archive cannot be read. */
  manifest: BackupManifest | null;
};

export type BackupStatus = {
  folder: string | null;
  /** `env` is NERDGRAM_BACKUP_DIR, which Settings cannot change. */
  folderSource: "env" | "saved" | null;
  every: BackupEvery;
  keep: number;
  running: boolean;
  last: { at: string; ok: boolean; message: string } | null;
  nextAt: string | null;
  /** Why the folder cannot be read, such as a drive that is not connected. */
  folderError: string | null;
  backups: BackupEntry[];
};

export type RestorePreview = {
  name: string;
  createdAt: string;
  manifest: BackupManifest;
  /** Library files in the backup that are missing here. */
  added: number;
  changed: number;
  same: number;
  /** Library files here that the backup does not have. They stay. */
  onlyHere: number;
  /** Templates, history, Trash, and settings that would be written. */
  settings: number;
  /** The first added and changed paths. */
  paths: { path: string; change: "added" | "changed" }[];
  /** Files open in an editor. A restore in place waits until they are closed. */
  open: string[];
};

export type RestoreMode = "copy" | "replace";

let running = false;
let last: BackupStatus["last"] = null;
let stopping: AbortController | null = null;
let timer: NodeJS.Timeout | null = null;
let lastAttempt = 0;
const manifests = new Map<string, BackupManifest | null>();

export function resetBackupsForTests(): void {
  running = false;
  last = null;
  lastAttempt = 0;
  manifests.clear();
  setBackupFailure(null);
}

function envFolder(): string | null {
  const value = process.env.NERDGRAM_BACKUP_DIR?.trim();
  return value ? path.resolve(value) : null;
}

function settings(): Pick<BackupStatus, "folder" | "folderSource" | "every" | "keep"> {
  const saved = readInstanceBackup();
  const env = envFolder();
  const folder = env ?? saved.folder ?? null;
  return { folder, folderSource: env ? "env" : folder ? "saved" : null, every: saved.every ?? "daily", keep: saved.keep ?? DEFAULT_KEEP };
}

async function real(target: string): Promise<string> {
  return fs.realpath(target).catch(() => path.resolve(target));
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

const NOT_MOUNTED =
  "That folder is inside the container, so its backups would be lost when the container is recreated. Mount a folder from the host and use the path it has in the container.";

async function lostWithContainer(folder: string): Promise<boolean> {
  return detectInstallKind() === "docker" && !survivesContainer(await real(folder));
}

/** The folder must exist. Creating a missing one could fill the local disk while a drive is not connected. */
async function usableFolder(): Promise<string> {
  const { folder } = settings();
  if (!folder) throw httpFail(409, "Choose a backup folder first.", "no_folder");
  const stat = await fs.stat(folder).catch(() => null);
  if (!stat?.isDirectory()) {
    const check = detectInstallKind() === "docker" ? "the folder is mounted into the container" : "the drive or share is connected";
    throw httpFail(409, `The backup folder was not found. Check that ${check}.`, "folder_missing");
  }
  if (await lostWithContainer(folder)) throw httpFail(409, NOT_MOUNTED, "not_mounted");
  if (isInside(await real(folder), await real(ensureDataRoot()))) {
    throw httpFail(409, "The backup folder is inside the data folder. Choose a folder outside it.", "folder_inside");
  }
  return folder;
}

export async function saveBackupSettings(input: { folder?: unknown; every?: unknown; keep?: unknown }): Promise<BackupStatus> {
  const next: BackupSettings = { ...readInstanceBackup() };
  if (input.folder !== undefined) {
    if (envFolder()) throw httpFail(409, "NERDGRAM_BACKUP_DIR sets the backup folder. Change that variable instead.", "read_only");
    if (input.folder === null || input.folder === "") {
      next.folder = null;
    } else {
      const parsed = await validateFolder(input.folder, "Backup folder");
      if (!parsed.ok) throw httpFail(400, parsed.error, "invalid");
      const parent = await real(path.dirname(parsed.path));
      const target = (await pathExists(parsed.path)) ? await real(parsed.path) : path.join(parent, path.basename(parsed.path));
      if (isInside(target, await real(ensureDataRoot()))) {
        throw httpFail(400, "Choose a folder outside the data folder. A backup inside it is lost with it.", "invalid");
      }
      if (await lostWithContainer(target)) throw httpFail(400, NOT_MOUNTED, "not_mounted");
      await fs.mkdir(parsed.path, { recursive: true });
      next.folder = parsed.path;
    }
  }
  if (input.every !== undefined) {
    if (input.every !== "off" && input.every !== "daily" && input.every !== "weekly") {
      throw httpFail(400, "every must be off, daily, or weekly", "invalid");
    }
    next.every = input.every;
  }
  if (input.keep !== undefined) {
    if (typeof input.keep !== "number" || !Number.isInteger(input.keep) || input.keep < 1 || input.keep > MAX_KEEP) {
      throw httpFail(400, `Keep must be a whole number from 1 to ${MAX_KEEP}.`, "invalid");
    }
    next.keep = input.keep;
  }
  await saveInstanceBackup(next);
  // A new folder or schedule is tried at once, not an hour after an old failure.
  lastAttempt = 0;
  setBackupFailure(null);
  return backupStatus();
}

function ownPrefix(instanceId: string): string {
  return createHash("sha256").update(instanceId).digest("hex").slice(0, 8);
}

function createdAtOf(match: RegExpExecArray): string {
  return `${match[2]}-${match[3]}-${match[4]}T${match[5]}:${match[6]}:${match[7]}.000Z`;
}

function archiveName(own: string, at: Date, beforeRestore: boolean): string {
  const stamp = at.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  return `nerdgram-backup-${own}-${stamp}${beforeRestore ? "-before-restore" : ""}.tar.gz`;
}

/** Read an archive through gunzip. A wrong checksum or a short file throws DamagedArchive. */
async function readArchive(
  file: string,
  visit: (entry: TarEntry, body: TarBody) => Promise<boolean | void>,
): Promise<void> {
  const source = createReadStream(file);
  const gunzip = createGunzip();
  source.on("error", (err) => gunzip.destroy(err));
  source.pipe(gunzip);
  try {
    await readTar(gunzip as AsyncIterable<Buffer>, visit);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code ?? "";
    if (code.startsWith("Z_") || code === "ERR_STREAM_PREMATURE_CLOSE") throw new DamagedArchive();
    throw err;
  } finally {
    source.destroy();
    gunzip.destroy();
  }
}

async function readBody(entry: TarEntry, body: TarBody): Promise<Buffer> {
  if (entry.size > MAX_FILE_BYTES) throw new DamagedArchive("A file in the archive is too large.");
  const parts: Buffer[] = [];
  for await (const part of body) parts.push(part);
  return Buffer.concat(parts);
}

function parseManifest(raw: string): BackupManifest | null {
  try {
    const value = JSON.parse(raw) as Partial<BackupManifest> | null;
    if (!value || typeof value.format !== "number") return null;
    return {
      format: value.format,
      createdAt: String(value.createdAt ?? ""),
      version: String(value.version ?? ""),
      instanceName: String(value.instanceName ?? ""),
      documents: Number(value.documents) || 0,
      files: Number(value.files) || 0,
    };
  } catch {
    return null;
  }
}

async function readManifest(file: string): Promise<BackupManifest | null> {
  let found: BackupManifest | null = null;
  await readArchive(file, async (entry, body) => {
    if (entry.path === MANIFEST && entry.size < 64 * 1024) found = parseManifest((await readBody(entry, body)).toString("utf8"));
    return false;
  });
  return found;
}

async function listBackups(folder: string): Promise<BackupEntry[]> {
  const own = ownPrefix((await getInstanceIdentity()).instanceId);
  const matches = (await fs.readdir(folder))
    .map((name) => NAME.exec(name))
    .filter((match): match is RegExpExecArray => match !== null)
    .sort((a, b) => createdAtOf(b).localeCompare(createdAtOf(a)) || b[0].localeCompare(a[0]))
    .slice(0, LIST_LIMIT);
  const out: BackupEntry[] = [];
  for (const match of matches) {
    const file = path.join(folder, match[0]);
    const stat = await fs.lstat(file).catch(() => null);
    if (!stat?.isFile()) continue;
    const key = `${file}\0${stat.size}\0${stat.mtimeMs}`;
    if (!manifests.has(key)) manifests.set(key, await readManifest(file).catch(() => null));
    out.push({
      name: match[0],
      createdAt: createdAtOf(match),
      sizeBytes: stat.size,
      own: match[1] === own,
      beforeRestore: Boolean(match[8]),
      manifest: manifests.get(key) ?? null,
    });
  }
  return out;
}

function nextDue(every: BackupEvery, backups: readonly BackupEntry[]): number | null {
  if (every === "off") return null;
  const newest = backups.find((item) => item.own && !item.beforeRestore && item.manifest);
  return newest ? Date.parse(newest.createdAt) + INTERVAL[every] : 0;
}

export async function backupStatus(): Promise<BackupStatus> {
  const { folder, folderSource, every, keep } = settings();
  let backups: BackupEntry[] = [];
  let folderError: string | null = null;
  if (folder) {
    try {
      backups = await listBackups(await usableFolder());
    } catch (err) {
      folderError = messageOf(err);
    }
  }
  const due = folder && !folderError ? nextDue(every, backups) : null;
  return {
    folder,
    folderSource,
    every,
    keep,
    running,
    last,
    nextAt: due === null ? null : new Date(Math.max(due, Date.now())).toISOString(),
    folderError,
    backups,
  };
}

/** A message for a person. A system error is named by its code, never by the path it holds. */
function messageOf(err: unknown): string {
  if (err instanceof DamagedArchive) return err.message;
  const code = (err as NodeJS.ErrnoException)?.code ?? "";
  if (typeof (err as { status?: unknown })?.status === "number" && err instanceof Error) return err.message;
  if (code === "ENOSPC") return "The backup folder is out of space.";
  if (code === "EACCES" || code === "EPERM" || code === "EROFS") return "The backup folder cannot be written. Check its permissions.";
  if (code === "ABORT_ERR") return "NerdGram stopped before the backup finished.";
  return `The backup folder could not be used${/^[A-Z][A-Z0-9_]+$/.test(code) ? ` (${code})` : ""}.`;
}

function isTempName(name: string): boolean {
  return name.endsWith(".tmp") || name.endsWith(".partial");
}

/** Whether a path in the library belongs in a backup. The same check guards what a restore writes. */
export function isBackedUp(relativePath: string): boolean {
  if (!relativePath || /[\0\\]/.test(relativePath)) return false;
  const parts = relativePath.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) return false;
  const [top, second] = parts;
  if (top === META_DIR_NAME) {
    if (!second || parts.slice(1).some((part) => part.startsWith(".") || isTempName(part))) return false;
    const base = second.replace(/\.bak$/, "");
    return !LEFT_OUT.has(base) && !/token|secret|credential/i.test(second);
  }
  if (top === TEMPLATES_DIR) return parts.length > 1 && !parts.slice(1).some((part) => part.startsWith(".") || isTempName(part));
  return !parts.some((part) => part.startsWith("."));
}

function isLibraryPath(relativePath: string): boolean {
  return !relativePath.startsWith(".");
}

function isDocument(relativePath: string): boolean {
  return isLibraryPath(relativePath) && (relativePath.toLowerCase().endsWith(".mmd") || toolKindOfPath(relativePath) !== null);
}

/** Every file a backup holds, in a stable order. Links are not followed. */
async function collect(root: string, skip: string[]): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch (err) {
      if (prefix && (err as NodeJS.ErrnoException).code === "ENOENT") return;
      if (!prefix) throw httpFail(409, "The data folder could not be read.", "unreadable");
      skip.push(prefix.slice(0, -1));
      return;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        if (relative === MIRROR_DIR_NAME) continue;
        if (relative === META_DIR_NAME || relative === TEMPLATES_DIR || isBackedUp(relative)) await walk(path.join(dir, entry.name), `${relative}/`);
      } else if (entry.isFile() && isBackedUp(relative)) {
        out.push(relative);
      }
    }
  };
  await walk(root, "");
  return out;
}

type Written = { name: string; documents: number; files: number; skipped: string[] };

/** Write one archive under a temporary name, read it back, and only then give it its real name. */
async function writeArchive(folder: string, beforeRestore: boolean, signal: AbortSignal): Promise<Written> {
  const root = ensureDataRoot();
  const identity = await getInstanceIdentity();
  const own = ownPrefix(identity.instanceId);
  let at = new Date();
  while (await pathExists(path.join(folder, archiveName(own, at, beforeRestore)))) at = new Date(at.getTime() + 1000);
  const name = archiveName(own, at, beforeRestore);
  const partial = path.join(folder, `${name}.partial`);

  // Left by a run that was cut off.
  for (const left of await fs.readdir(folder)) {
    if (left.startsWith(`nerdgram-backup-${own}-`) && left.endsWith(".tar.gz.partial")) await fs.rm(path.join(folder, left), { force: true });
  }

  const skipped: string[] = [];
  const paths = await collect(root, skipped);
  const manifest: BackupManifest = {
    format: FORMAT,
    createdAt: at.toISOString(),
    version: getVersionInfo().version,
    instanceName: identity.instanceName,
    documents: paths.filter(isDocument).length,
    files: paths.length,
  };
  let written = 0;

  async function* blocks(): AsyncGenerator<Buffer> {
    const head = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    yield tarHeader({ path: MANIFEST, size: head.length, mtimeMs: at.getTime() });
    yield head;
    yield tarPadding(head.length);
    for (const relative of paths) {
      const file = path.join(root, ...relative.split("/"));
      let content: Buffer;
      let mtimeMs: number;
      try {
        const stat = await fs.stat(file);
        if (stat.size > MAX_FILE_BYTES) {
          skipped.push(relative);
          continue;
        }
        mtimeMs = stat.mtimeMs;
        content = await fs.readFile(file);
      } catch (err) {
        // Deleted since the listing. Anything else is a file the backup is missing.
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") skipped.push(relative);
        continue;
      }
      yield tarHeader({ path: `${PREFIX}${relative}`, size: content.length, mtimeMs });
      if (content.length > 0) yield content;
      yield tarPadding(content.length);
      written += 1;
    }
    yield tarEnd();
  }

  try {
    await pipeline(Readable.from(blocks()), createGzip(), createWriteStream(partial, { mode: 0o600, flush: true }), { signal });
    let seen = 0;
    await readArchive(partial, async (entry) => {
      if (entry.path.startsWith(PREFIX)) seen += 1;
      if (signal.aborted) signal.throwIfAborted();
    });
    if (seen !== written) throw new DamagedArchive("The new backup did not read back correctly.");
    await fs.rename(partial, path.join(folder, name));
  } catch (err) {
    await fs.rm(partial, { force: true }).catch(() => undefined);
    throw err;
  }
  return { name, documents: manifest.documents, files: written, skipped };
}

/**
 * Remove this install's oldest backups past the keep setting. Nothing is
 * removed after a backup that is empty or incomplete, because the older ones
 * may be the only good copies.
 */
async function rotate(folder: string, keep: number, made: Written): Promise<void> {
  if (made.documents === 0 || made.skipped.length > 0) return;
  const own = await listAllOwn(folder);
  const ordinary = own.filter((name) => !name.includes("-before-restore"));
  const safety = own.filter((name) => name.includes("-before-restore"));
  for (const name of [...ordinary.slice(keep), ...safety.slice(KEEP_BEFORE_RESTORE)]) {
    await fs.rm(path.join(folder, name), { force: true });
  }
}

async function listAllOwn(folder: string): Promise<string[]> {
  const own = ownPrefix((await getInstanceIdentity()).instanceId);
  return (await fs.readdir(folder)).filter((name) => NAME.exec(name)?.[1] === own).sort((a, b) => (a < b ? 1 : -1));
}

async function exclusive<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (running) throw httpFail(409, "A backup or restore is already running.", "busy");
  running = true;
  stopping = new AbortController();
  try {
    return await task(stopping.signal);
  } finally {
    running = false;
    stopping = null;
  }
}

function summary(made: Written): string {
  const count = `${made.documents} ${made.documents === 1 ? "document" : "documents"}`;
  if (made.skipped.length === 0) return `Backed up ${count}.`;
  const first = made.skipped.slice(0, 3).join(", ");
  return `Backed up ${count}, but ${made.skipped.length} ${made.skipped.length === 1 ? "file" : "files"} could not be read: ${first}${made.skipped.length > 3 ? ", and more" : ""}. Older backups were kept.`;
}

export async function runBackup(): Promise<BackupStatus> {
  await exclusive(async (signal) => {
    lastAttempt = Date.now();
    try {
      const folder = await usableFolder();
      const made = await writeArchive(folder, false, signal);
      const complete = made.skipped.length === 0;
      last = { at: new Date().toISOString(), ok: complete, message: summary(made) };
      setBackupFailure(complete ? null : last.message);
      await rotate(folder, settings().keep, made).catch(() => {
        console.error("An old backup could not be removed.");
      });
    } catch (err) {
      const message = messageOf(err);
      last = { at: new Date().toISOString(), ok: false, message };
      if (!signal.aborted) setBackupFailure(message);
      const status = (err as { status?: unknown }).status;
      throw typeof status === "number" ? err : httpFail(500, message, "backup_failed");
    }
  });
  return backupStatus();
}

/** Run a scheduled backup when one is due. A backup missed while NerdGram was off runs at the next start. */
export async function backupIfDue(now = Date.now()): Promise<boolean> {
  const { folder, every } = settings();
  if (!folder || every === "off" || running || (lastAttempt && now - lastAttempt < RETRY_AFTER)) return false;
  let due: number | null;
  try {
    due = nextDue(every, await listBackups(await usableFolder()));
  } catch (err) {
    lastAttempt = now;
    const message = messageOf(err);
    last = { at: new Date(now).toISOString(), ok: false, message };
    setBackupFailure(message);
    return false;
  }
  if (due === null || now < due) return false;
  await runBackup();
  return true;
}

export function startBackupSchedule(): void {
  stopSchedule();
  const check = () =>
    void backupIfDue().catch((err) => {
      console.error(`Scheduled backup failed: ${messageOf(err)}`);
    });
  // Not in the first moments of a start, when the library is being read.
  const first = setTimeout(check, 60_000);
  first.unref();
  timer = setInterval(check, CHECK_EVERY);
  timer.unref();
}

function stopSchedule(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Stop the timer and an archive that is being written. A restore that has started writing finishes. */
export async function stopBackupsForShutdown(): Promise<void> {
  stopSchedule();
  stopping?.abort();
  const deadline = Date.now() + 8_000;
  while (running && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
}

async function archiveFor(name: unknown): Promise<{ file: string; match: RegExpExecArray }> {
  const match = typeof name === "string" ? NAME.exec(name) : null;
  if (!match) throw httpFail(400, "Choose a backup from the list.", "invalid");
  const file = path.join(await usableFolder(), match[0]);
  if (!(await fs.lstat(file).catch(() => null))?.isFile()) throw httpFail(404, "That backup was not found.", "not_found");
  return { file, match };
}

function hash(content: Buffer): string {
  return createHash("sha256").update(content).digest("hex");
}

/** A saved history or trashed item is one unit. The copy here wins, so newer history is not lost. */
function unitOf(relativePath: string): string | null {
  const parts = relativePath.split("/");
  if (parts[0] !== META_DIR_NAME) return null;
  if (parts[1] === "versions" && parts.length > 3) return parts.slice(0, 3).join("/");
  if (parts[1] === "trash" && parts.length > 4) return parts.slice(0, 4).join("/");
  return null;
}

type Plan = RestorePreview & { write: Set<string> };

/** Read the whole archive and compare it with the library. This is also what proves the archive is sound. */
async function planRestore(name: unknown): Promise<Plan & { file: string }> {
  const { file, match } = await archiveFor(name);
  const root = ensureDataRoot();
  const write = new Set<string>();
  const inBackup = new Set<string>();
  const units = new Map<string, boolean>();
  const paths: RestorePreview["paths"] = [];
  const counts = { added: 0, changed: 0, same: 0, settings: 0 };
  let manifest: BackupManifest | null = null;
  try {
    await readArchive(file, async (entry, body) => {
      if (entry.path === MANIFEST && !manifest) {
        manifest = parseManifest((await readBody(entry, body)).toString("utf8"));
        if (manifest && manifest.format > FORMAT) throw httpFail(409, "A newer NerdGram made this backup. Upgrade, then restore it.", "newer_backup");
        return;
      }
      if (!entry.path.startsWith(PREFIX)) return;
      const relative = entry.path.slice(PREFIX.length);
      if (!isBackedUp(relative)) return;
      const visible = isLibraryPath(relative);
      if (visible) {
        inBackup.add(relative);
        try {
          resolveSafePath(relative);
        } catch {
          return;
        }
      }
      const unit = unitOf(relative);
      if (unit) {
        if (!units.has(unit)) units.set(unit, await pathExists(path.join(root, ...unit.split("/"))));
        if (units.get(unit)) return;
      }
      const current = await fs.readFile(path.join(root, ...relative.split("/"))).catch((err: NodeJS.ErrnoException) => {
        if (err.code === "ENOENT") return null;
        throw httpFail(409, `${relative} could not be read. Nothing was changed.`, "unreadable");
      });
      const content = await readBody(entry, body);
      if (current && current.length === content.length && hash(current) === hash(content)) {
        if (visible) counts.same += 1;
        return;
      }
      write.add(relative);
      if (!visible) {
        counts.settings += 1;
        return;
      }
      const change = current ? "changed" : "added";
      counts[change] += 1;
      paths.push({ path: relative, change });
    });
  } catch (err) {
    if (err instanceof DamagedArchive) throw httpFail(409, "That backup is damaged. Nothing was changed. Choose another one.", "damaged");
    throw err;
  }
  if (!manifest) throw httpFail(409, "That file is not a NerdGram backup. Nothing was changed.", "damaged");
  const here = (await collect(root, [])).filter(isLibraryPath);
  const changed = new Set(paths.map((item) => item.path));
  const open = (await listEditing()).filter((lock) => !lock.stale && changed.has(lock.path)).map((lock) => lock.path);
  return {
    file,
    name: match[0],
    createdAt: createdAtOf(match),
    manifest,
    ...counts,
    onlyHere: here.filter((item) => !inBackup.has(item)).length,
    paths: paths.sort((a, b) => a.path.localeCompare(b.path)).slice(0, CHANGED_LIMIT),
    open: [...new Set(open)].sort(),
    write,
  };
}

export async function previewRestore(name: unknown): Promise<RestorePreview> {
  const { file: _file, write: _write, ...preview } = await planRestore(name);
  return preview;
}

export type RestoreResult = {
  mode: RestoreMode;
  /** Library files written. */
  written: number;
  /** The new folder, for a copy. */
  folder: string | null;
  /** The backup made just before a restore in place. */
  safetyBackup: string | null;
};

async function writeRestored(target: string, entry: TarEntry, body: TarBody): Promise<void> {
  await atomicWriteText(target, await readBody(entry, body));
  const at = new Date(entry.mtimeMs);
  await fs.utimes(target, at, at).catch(() => undefined);
}

/**
 * `copy` puts the backup's library files in a new folder and changes nothing
 * else. `replace` writes the files that are missing or different, after a
 * safety backup. Neither deletes anything.
 */
export async function restoreBackup(name: unknown, mode: unknown): Promise<RestoreResult> {
  if (mode !== "copy" && mode !== "replace") throw httpFail(400, "mode must be copy or replace", "invalid");
  assertDataWritable();
  return exclusive(async (signal) => {
    const plan = await planRestore(name);
    const root = ensureDataRoot();
    let written = 0;

    if (mode === "copy") {
      const folder = await resolveAvailablePath(`Restored ${plan.createdAt.slice(0, 10)}`, (candidate) => pathExists(resolveSafePath(candidate)));
      await readArchive(plan.file, async (entry, body) => {
        const relative = entry.path.startsWith(PREFIX) ? entry.path.slice(PREFIX.length) : "";
        if (!isBackedUp(relative) || !isLibraryPath(relative)) return;
        await writeRestored(resolveSafePath(`${folder}/${relative}`), entry, body);
        written += 1;
      });
      if (written > 0) noteSync({ kind: "structural", summary: "Restore files from a backup" });
      return { mode, written, folder: written > 0 ? folder : null, safetyBackup: null };
    }

    if (plan.open.length > 0) {
      throw httpFail(423, `Close ${plan.open.slice(0, 3).join(", ")}${plan.open.length > 3 ? " and the other open files" : ""}, then restore again. Nothing was changed.`, "locked");
    }
    let safetyBackup: string;
    try {
      const folder = path.dirname(plan.file);
      const made = await writeArchive(folder, true, signal);
      safetyBackup = made.name;
    } catch (err) {
      throw httpFail(500, `The safety backup failed, so nothing was changed. ${messageOf(err)}`, "backup_failed");
    }
    await readArchive(plan.file, async (entry, body) => {
      const relative = entry.path.startsWith(PREFIX) ? entry.path.slice(PREFIX.length) : "";
      if (!plan.write.has(relative)) return;
      const visible = isLibraryPath(relative);
      await writeRestored(visible ? resolveSafePath(relative) : path.join(root, ...relative.split("/")), entry, body);
      if (visible) written += 1;
    });
    if (written > 0) noteSync({ kind: "structural", summary: "Restore a backup" });
    return { mode, written, folder: null, safetyBackup };
  });
}
