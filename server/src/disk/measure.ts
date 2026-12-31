import fs from "node:fs/promises";
import path from "node:path";
import { backupStatus } from "../backup/backups.js";
import { isDataFileName } from "../dataFiles.js";
import { ensureDataRoot, getMetaPath, META_DIR_NAME } from "../paths.js";
import { TRASH_DIR_NAME, VERSIONS_DIR_NAME } from "../storage.js";
import { loadConfig, serverHost } from "../sync/configStore.js";
import { MIRROR_DIR_NAME } from "../sync/constants.js";
import { mirrorPath } from "../sync/layout.js";
import { THUMBS_DIR_NAME } from "../thumbnails.js";
import { toolKindOfPath, type ToolKind } from "../toolKinds.js";
import { detectInstallKind } from "../updates/installKind.js";
import { readDisk, type DiskUse } from "./fileSystem.js";

/** What a file in the library is. `data` is a file that a generated diagram keeps beside it. */
export type DocumentGroup = "diagrams" | ToolKind | "data" | "other";
/** What NerdGram keeps for the library, in folders the dashboard does not show. */
export type KeptGroup = "history" | "trash" | "previews" | "sync" | "settings";

export type Amount = { bytes: number; files: number };

export type StorageReport = {
  measuredAt: string;
  /** False when a clean-up would fail, such as on a read-only share. */
  canCleanUp: boolean;
  docker: boolean;
  disk: DiskUse;
  library: {
    folder: string;
    total: Amount;
    /** The room the files take in whole disk blocks. Null when the file system does not say. */
    onDiskBytes: number | null;
    documents: Record<DocumentGroup, Amount>;
    kept: Record<KeptGroup, Amount>;
    largest: { path: string; bytes: number }[];
    /** Files and folders that could not be read, so they are not counted. */
    unreadable: number;
  };
  /** Null while Git sync is off. */
  sync: {
    place: string;
    repository: string | null;
    htmlUrl: string | null;
    /** The working copy that is compared with the library, and Git's own record of every version. */
    files: Amount;
    history: Amount;
    /** Set when the copy is on another disk than the library. */
    disk: DiskUse | null;
  } | null;
  /** Null until a backup folder is chosen. */
  backups: {
    folder: string;
    total: Amount;
    error: string | null;
    disk: DiskUse | null;
    /** A backup on the library's own disk is lost with it. */
    sameDisk: boolean;
  } | null;
};

const TEMPLATES_DIR = ".templates";
const LARGEST = 8;
/** Enough to hide the wait on a network share, without crowding out a save. */
const AT_ONCE = 32;

type Walked = Amount & { diskBytes: number; unreadable: number };

const nothing = (): Walked => ({ bytes: 0, files: 0, diskBytes: 0, unreadable: 0 });

/** Visit every file under a folder. A link is not followed, so nothing outside the folder is counted. */
async function walk(
  folder: string,
  options: { skipHidden?: boolean; onFile?: (relative: string, bytes: number) => void } = {},
): Promise<Walked> {
  const sum = nothing();
  const pending = [""];
  for (let relative = pending.pop(); relative !== undefined; relative = pending.pop()) {
    const dir = path.join(folder, relative);
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") sum.unreadable += 1;
      return [];
    });
    const files: string[] = [];
    for (const entry of entries) {
      if (options.skipHidden && entry.name.startsWith(".")) continue;
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) pending.push(child);
      else if (entry.isFile()) files.push(child);
    }
    for (let at = 0; at < files.length; at += AT_ONCE) {
      const batch = files.slice(at, at + AT_ONCE);
      const stats = await Promise.all(
        batch.map((file) => fs.lstat(path.join(folder, file)).catch((err: NodeJS.ErrnoException) => (err.code === "ENOENT" ? null : err.code ?? "error"))),
      );
      stats.forEach((stat, index) => {
        // A file that was deleted since the folder was listed is gone, not unreadable.
        if (stat === null) return;
        if (typeof stat === "string") {
          sum.unreadable += 1;
          return;
        }
        sum.files += 1;
        sum.bytes += stat.size;
        sum.diskBytes += (stat.blocks ?? 0) * 512;
        options.onFile?.(batch[index]!, stat.size);
      });
    }
  }
  return sum;
}

function groupOf(relative: string): DocumentGroup {
  if (relative.toLowerCase().endsWith(".mmd")) return "diagrams";
  return toolKindOfPath(relative) ?? (isDataFileName(relative) ? "data" : "other");
}

function keptGroupOf(relative: string): KeptGroup {
  const top = relative.split("/")[0];
  if (top === VERSIONS_DIR_NAME) return "history";
  if (top === TRASH_DIR_NAME) return "trash";
  return top === THUMBS_DIR_NAME ? "previews" : "settings";
}

function add(to: Amount, bytes: number, files = 1): void {
  to.bytes += bytes;
  to.files += files;
}

const amount = (): Amount => ({ bytes: 0, files: 0 });

async function measureLibrary(root: string): Promise<StorageReport["library"]> {
  const documents: Record<DocumentGroup, Amount> = {
    diagrams: amount(),
    cablemaps: amount(),
    circuits: amount(),
    runbooks: amount(),
    racks: amount(),
    ipplans: amount(),
    sites: amount(),
    data: amount(),
    other: amount(),
  };
  const kept: Record<KeptGroup, Amount> = { history: amount(), trash: amount(), previews: amount(), sync: amount(), settings: amount() };
  let largest: { path: string; bytes: number }[] = [];
  // Other hidden folders are not NerdGram's. A NAS can keep whole snapshots of the share in one.
  const parts = await Promise.all([
    walk(root, {
      skipHidden: true,
      onFile: (relative, bytes) => {
        const group = groupOf(relative);
        add(documents[group], bytes);
        if (group === "data" || group === "other") return;
        largest.push({ path: relative, bytes });
        if (largest.length > 500) largest = biggest(largest);
      },
    }),
    walk(path.join(root, META_DIR_NAME), { onFile: (relative, bytes) => add(kept[keptGroupOf(relative)], bytes) }),
    walk(path.join(root, TEMPLATES_DIR), { onFile: (_, bytes) => add(kept.settings, bytes) }),
    walk(path.join(root, MIRROR_DIR_NAME), { onFile: (_, bytes) => add(kept.sync, bytes) }),
  ]);
  const sum = parts.reduce((all, part) => ({
    bytes: all.bytes + part.bytes,
    files: all.files + part.files,
    diskBytes: all.diskBytes + part.diskBytes,
    unreadable: all.unreadable + part.unreadable,
  }), nothing());
  return {
    folder: root,
    total: { bytes: sum.bytes, files: sum.files },
    onDiskBytes: sum.diskBytes > 0 ? sum.diskBytes : null,
    documents,
    kept,
    largest: biggest(largest),
    unreadable: sum.unreadable,
  };
}

function biggest(files: { path: string; bytes: number }[]): { path: string; bytes: number }[] {
  return files.sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path)).slice(0, LARGEST);
}

async function deviceOf(folder: string): Promise<number | null> {
  return fs.stat(folder).then((stat) => stat.dev, () => null);
}

async function measureSync(root: string): Promise<StorageReport["sync"]> {
  const config = await loadConfig();
  if (!config.enabled) return null;
  const mirror = mirrorPath();
  const [files, history, here, there] = [amount(), amount(), await deviceOf(root), await deviceOf(mirror)];
  await walk(mirror, { onFile: (relative, bytes) => add(relative.startsWith(".git/") ? history : files, bytes) });
  const github = config.provider === "github";
  return {
    place: github ? "GitHub" : serverHost(config.remoteUrl) || "The Git server",
    repository: github && config.owner && config.repo ? `${config.owner}/${config.repo}` : null,
    htmlUrl: github ? config.htmlUrl : null,
    files,
    history,
    disk: there !== null && there !== here ? await readDisk(mirror) : null,
  };
}

async function measureBackups(root: string): Promise<StorageReport["backups"]> {
  const status = await backupStatus();
  if (!status.folder) return null;
  const total = amount();
  for (const backup of status.backups) add(total, backup.sizeBytes);
  const [here, there] = await Promise.all([deviceOf(root), deviceOf(status.folder)]);
  const reachable = !status.folderError && there !== null;
  return {
    folder: status.folder,
    total,
    error: status.folderError,
    disk: reachable ? await readDisk(status.folder) : null,
    sameDisk: reachable && here === there,
  };
}

/** A full disk can still be cleaned up, so this asks about permission, not about room. */
export async function canCleanUp(): Promise<boolean> {
  for (const folder of [getMetaPath(), ensureDataRoot()]) {
    try {
      await fs.access(folder, fs.constants.W_OK);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
  }
  return true;
}

async function measure(): Promise<StorageReport> {
  const root = ensureDataRoot();
  const [disk, library, sync, backups, clean] = await Promise.all([
    readDisk(root),
    measureLibrary(root),
    measureSync(root),
    measureBackups(root),
    canCleanUp(),
  ]);
  return {
    measuredAt: new Date().toISOString(),
    canCleanUp: clean,
    docker: detectInstallKind() === "docker",
    disk,
    library,
    sync,
    backups,
  };
}

let last: { root: string; report: StorageReport; until: number } | null = null;
let running: Promise<StorageReport> | null = null;

/** After a clean-up, or in a test. */
export function forgetStorageReport(): void {
  last = null;
  running = null;
}

/**
 * The report for the sidebar and the Storage page. Pages that ask together
 * share one measurement. The answer is kept for a moment, and for longer where
 * measuring is slow, so a big library on a network share is not read all the time.
 */
export async function storageReport(fresh = false): Promise<StorageReport> {
  const root = ensureDataRoot();
  if (!fresh && last && last.root === root && Date.now() < last.until) return last.report;
  if (running) {
    if (!fresh) return running;
    // The one under way may have read the folder before the change that the caller wants to see.
    await running.catch(() => undefined);
  }
  if (fresh) last = null;
  const started = Date.now();
  const mine = measure();
  running = mine;
  try {
    const report = await mine;
    last = { root, report, until: Date.now() + Math.min(5 * 60_000, Math.max(2_000, (Date.now() - started) * 20)) };
    return report;
  } finally {
    if (running === mine) running = null;
  }
}
