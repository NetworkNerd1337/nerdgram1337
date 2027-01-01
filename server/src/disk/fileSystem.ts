import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { classifyFreeBytes } from "../dataHealth.js";

/** Where a file system is, as far as a person cares: here, on a server, or lent to a container. */
export type FileSystemPlace = "local" | "network" | "host" | "container" | "memory" | "unknown";

export type FileSystemInfo = {
  /** What the operating system calls it, such as `ext4` or `cifs`. Null when it did not say. */
  type: string | null;
  /** The name a person knows, such as SMB or NTFS. */
  name: string;
  place: FileSystemPlace;
  /** The server and share, or the device. Never holds a user name or a password. */
  source: string | null;
  mountPoint: string | null;
};

export type DiskUse = {
  fileSystem: FileSystemInfo;
  /** Null when the file system does not report its size, as some cloud mounts do not. */
  space: {
    totalBytes: number;
    usedBytes: number;
    /** What NerdGram could still write. Less than total minus used when the system keeps some back. */
    freeBytes: number;
    reservedBytes: number;
    /** Low is under 200 MB free, and full is under 20 MB, where NerdGram stops saving. */
    level: "ok" | "low" | "full";
  } | null;
};

type Mount = { point: string; type: string; source: string };

type Known = { name: string; place: FileSystemPlace };

const KNOWN: Readonly<Record<string, Known>> = {
  ext2: { name: "ext2", place: "local" },
  ext3: { name: "ext3", place: "local" },
  ext4: { name: "ext4", place: "local" },
  xfs: { name: "XFS", place: "local" },
  btrfs: { name: "Btrfs", place: "local" },
  zfs: { name: "ZFS", place: "local" },
  f2fs: { name: "F2FS", place: "local" },
  bcachefs: { name: "bcachefs", place: "local" },
  apfs: { name: "APFS", place: "local" },
  hfs: { name: "Mac OS Extended (HFS+)", place: "local" },
  hfsplus: { name: "Mac OS Extended (HFS+)", place: "local" },
  ntfs: { name: "NTFS", place: "local" },
  ntfs3: { name: "NTFS", place: "local" },
  refs: { name: "ReFS", place: "local" },
  // ntfs-3g and older exFAT drivers both use this name.
  fuseblk: { name: "NTFS or exFAT (FUSE)", place: "local" },
  exfat: { name: "exFAT", place: "local" },
  vfat: { name: "FAT", place: "local" },
  msdos: { name: "FAT", place: "local" },
  fat: { name: "FAT", place: "local" },
  fat32: { name: "FAT32", place: "local" },
  cifs: { name: "SMB", place: "network" },
  smb3: { name: "SMB", place: "network" },
  smbfs: { name: "SMB", place: "network" },
  nfs: { name: "NFS", place: "network" },
  nfs4: { name: "NFS", place: "network" },
  afpfs: { name: "AFP", place: "network" },
  webdav: { name: "WebDAV", place: "network" },
  "fuse.davfs": { name: "WebDAV", place: "network" },
  "fuse.sshfs": { name: "SSHFS", place: "network" },
  "fuse.rclone": { name: "rclone", place: "network" },
  ceph: { name: "CephFS", place: "network" },
  "fuse.glusterfs": { name: "GlusterFS", place: "network" },
  // How a virtual machine, WSL, or Docker Desktop lends a folder of the computer it runs on.
  "9p": { name: "9P", place: "host" },
  virtiofs: { name: "VirtioFS", place: "host" },
  fakeowner: { name: "Docker Desktop file sharing", place: "host" },
  "fuse.grpcfuse": { name: "Docker Desktop file sharing", place: "host" },
  "fuse.osxfs": { name: "Docker Desktop file sharing", place: "host" },
  vboxsf: { name: "VirtualBox shared folder", place: "host" },
  "fuse.vmhgfs-fuse": { name: "VMware shared folder", place: "host" },
  overlay: { name: "OverlayFS", place: "container" },
  aufs: { name: "AUFS", place: "container" },
  tmpfs: { name: "tmpfs", place: "memory" },
  ramfs: { name: "ramfs", place: "memory" },
};

function describe(type: string | null, source: string | null, mountPoint: string | null): FileSystemInfo {
  const known = type ? KNOWN[type.toLowerCase()] : undefined;
  return {
    type,
    name: known?.name ?? type ?? "Unknown file system",
    place: known?.place ?? "unknown",
    source: source ? withoutSignIn(source) : null,
    mountPoint,
  };
}

/** `//ann:secret@nas/maps` is how macOS lists a share. Only the server and the share are shown. */
export function withoutSignIn(source: string): string {
  return source.replace(/^([a-z][a-z0-9+.-]*:)?(\/\/)?[^/]*@/i, "$1$2");
}

function covers(point: string, target: string): boolean {
  return point === "/" || target === point || target.startsWith(`${point}/`);
}

/** The mount that holds a path. A later mount on the same point hides the earlier one. */
function mountOf(target: string, mounts: readonly Mount[]): Mount | null {
  let best: Mount | null = null;
  for (const mount of mounts) {
    if (covers(mount.point, target) && mount.point.length >= (best?.point.length ?? 0)) best = mount;
  }
  return best;
}

/** `/proc/self/mountinfo`, where a space in a name is written as an octal code. */
export function parseMountInfo(text: string): Mount[] {
  const plain = (value: string) => value.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
  return text.split("\n").flatMap((line) => {
    const [left, right] = line.split(" - ");
    const point = left?.split(" ")[4];
    const [type, source] = right?.split(" ") ?? [];
    return point && type ? [{ point: plain(point), type, source: plain(source ?? "") }] : [];
  });
}

/** What `mount` prints on macOS: `//ann@nas/maps on /Volumes/maps (smbfs, nodev, mounted by ann)`. */
export function parseMacMounts(text: string): Mount[] {
  return text.split("\n").flatMap((line) => {
    const match = /^(.*?) on (\/.*) \(([^,)]+)[^()]*\)$/.exec(line.trim());
    return match ? [{ source: match[1]!, point: match[2]!, type: match[3]!.trim() }] : [];
  });
}

/** One row of Win32_LogicalDisk as JSON. DriveType 4 is a network drive, and ProviderName is its share. */
export function parseWindowsDrive(text: string, drive: string): FileSystemInfo {
  let row: { FileSystem?: unknown; DriveType?: unknown; ProviderName?: unknown } = {};
  try {
    row = (JSON.parse(text) as typeof row | null) ?? {};
  } catch {
    // Windows did not say. The sizes are still right.
  }
  const share = typeof row.ProviderName === "string" && row.ProviderName ? row.ProviderName : null;
  // Windows gives the file system behind a share, so the drive type decides that it is a share.
  if (Number(row.DriveType) === 4) return { ...describe("smb3", share, drive), type: null, name: "Network drive" };
  return describe(typeof row.FileSystem === "string" && row.FileSystem ? row.FileSystem : null, null, drive);
}

export type FileSystemTools = {
  platform: NodeJS.Platform;
  readMountInfo: () => Promise<string>;
  /** The output of a program, or an empty string when it is missing, fails, or takes too long. */
  run: (command: string, args: readonly string[], env?: Record<string, string>) => Promise<string>;
};

const tools: FileSystemTools = {
  platform: process.platform,
  readMountInfo: () => fs.readFile("/proc/self/mountinfo", "utf8"),
  run: (command, args, env) =>
    new Promise((resolve) => {
      execFile(command, [...args], { timeout: 5_000, windowsHide: true, env: { ...process.env, ...env } }, (err, stdout) => resolve(err ? "" : stdout));
    }),
};

// The drive letter comes in by the environment, so nothing from a path becomes part of the command.
const WINDOWS_QUERY =
  "Get-CimInstance Win32_LogicalDisk | Where-Object DeviceID -eq $env:NERDGRAM_DRIVE | Select-Object FileSystem, DriveType, ProviderName | ConvertTo-Json -Compress";

const MAC_DATA = "/System/Volumes/Data";

export async function identifyFileSystem(target: string, use: FileSystemTools = tools): Promise<FileSystemInfo> {
  if (use.platform === "win32") {
    const root = path.win32.parse(target).root;
    if (root.startsWith("\\\\")) return { ...describe("smb3", root.replace(/\\+$/, ""), null), type: null };
    const drive = root.slice(0, 2).toUpperCase();
    if (!/^[A-Z]:$/.test(drive)) return describe(null, null, null);
    return parseWindowsDrive(await use.run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_QUERY], { NERDGRAM_DRIVE: drive }), drive);
  }
  const mounts =
    use.platform === "linux" ? parseMountInfo(await use.readMountInfo().catch(() => "")) : parseMacMounts(await use.run("/sbin/mount", []));
  let mount = mountOf(target, mounts);
  // macOS shows its data volume as part of `/`, which is a read-only volume that no library can be on.
  if (use.platform === "darwin" && mount?.point === "/") mount = mounts.find((item) => item.point === MAC_DATA) ?? mount;
  return mount ? describe(mount.type, mount.source, mount.point) : describe(null, null, null);
}

/** Asking macOS or Windows starts a program, so the answer is kept for a while. A disk seldom changes its type. */
const KEEP_MS = 5 * 60_000;
const kept = new Map<string, { at: number; info: Promise<FileSystemInfo> }>();

function knownFileSystem(target: string): Promise<FileSystemInfo> {
  if (tools.platform === "linux") return identifyFileSystem(target);
  const earlier = kept.get(target);
  if (earlier && Date.now() - earlier.at < KEEP_MS) return earlier.info;
  const info = identifyFileSystem(target);
  kept.set(target, { at: Date.now(), info });
  return info;
}

type Blocks = { total: number; free: number; available: number };

/** The numbers from `df -Pk`: size, used, and available, in KB. The name before them can hold spaces. */
export function parseDf(text: string): Blocks | null {
  const match = /\s(\d+)\s+(\d+)\s+(\d+)\s+(?:\d+%|-)\s/.exec(text.trim().split("\n").at(-1) ?? "");
  if (!match) return null;
  const [total, used, available] = match.slice(1).map((value) => Number(value) * 1024) as [number, number, number];
  return { total, free: Math.max(0, total - used), available };
}

/**
 * Node.js multiplies blocks by the preferred transfer size. On FUSE and host
 * folders in Linux that is not the block size, and the result can be 256 times
 * too large, so `df` is asked there.
 */
function sizeNeedsDf(type: string | null): boolean {
  return type !== null && (type.startsWith("fuse") || ["virtiofs", "9p", "fakeowner"].includes(type));
}

async function readBlocks(target: string, type: string | null): Promise<Blocks | null> {
  if (tools.platform === "linux" && sizeNeedsDf(type)) {
    const answer = parseDf(await tools.run("df", ["-Pk", "--", target], { LC_ALL: "C" }));
    if (answer) return answer;
  }
  const stats = await fs.statfs(target).catch(() => null);
  if (!stats) return null;
  const size = Number(stats.bsize);
  return { total: Number(stats.blocks) * size, free: Number(stats.bfree) * size, available: Number(stats.bavail) * size };
}

export function spaceOf(blocks: Blocks | null): DiskUse["space"] {
  if (!blocks || !(blocks.total > 0)) return null;
  const freeBytes = Math.min(blocks.available, blocks.free);
  const severity = classifyFreeBytes(freeBytes)?.severity;
  return {
    totalBytes: blocks.total,
    usedBytes: Math.max(0, blocks.total - blocks.free),
    freeBytes,
    reservedBytes: Math.max(0, blocks.free - freeBytes),
    level: severity === "degraded" ? "full" : severity ? "low" : "ok",
  };
}

/** The disk under a folder. */
export async function readDisk(folder: string): Promise<DiskUse> {
  const target = await fs.realpath(folder).catch(() => path.resolve(folder));
  const fileSystem = await knownFileSystem(target);
  return { fileSystem, space: spaceOf(await readBlocks(target, fileSystem.type)) };
}
