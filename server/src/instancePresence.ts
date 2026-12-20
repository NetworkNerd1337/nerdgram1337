import fs from "node:fs/promises";
import path from "node:path";
import type { DataIssue } from "./dataHealth.js";
import { getInstanceIdentity } from "./instanceConfig.js";
import { INSTANCE_LOCK_FRESH_MS, readInstanceLockFile } from "./instanceLock.js";
import { listEditing } from "./locks.js";
import { atomicWriteJson, getInstancesRoot, writeJsonInPlace } from "./storage.js";
import { compareSemver, parseSemver } from "./updates/semver.js";
import { getVersionInfo } from "./updates/versionInfo.js";

/**
 * Each running install writes `.meta/instances/<instance-id>.json` with its
 * release, and refreshes it every minute. Every install reads the others to
 * warn when installs on one shared folder run different releases. Each
 * install writes only its own file, so this runs while background writers
 * are paused too.
 *
 * 3.2.10 and earlier write no presence file. A fresh instance lock or editor
 * lock from an install with no presence file is reported as an older release.
 */
export const PRESENCE_HEARTBEAT_MS = 60_000;
export const PRESENCE_STALE_MS = 180_000;
/** A newer install writes its presence file seconds after it claims the instance lock. */
const LEGACY_GRACE_MS = 2 * PRESENCE_HEARTBEAT_MS;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PresenceRecord = {
  instanceId: string;
  instanceName: string;
  hostname: string;
  appVersion: string;
  startedAt: string;
  seenAt: string;
};

/** Another install seen on this folder. A null release means it is older than 3.5.0. */
export type PresencePeer = {
  instanceId: string;
  instanceName: string;
  hostname: string;
  appVersion: string | null;
};

let timer: NodeJS.Timeout | null = null;
let startedAt = "";
let ownFileId: string | null = null;
let peers: PresencePeer[] = [];

function presenceFile(instanceId: string): string {
  return path.join(getInstancesRoot(), `${instanceId}.json`);
}

function text(value: unknown, max = 200): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function parseRecord(value: unknown): PresenceRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const instanceId = text(raw.instanceId);
  if (!UUID_RE.test(instanceId)) return null;
  const appVersion = text(raw.appVersion, 64);
  const seenAt = text(raw.seenAt, 64);
  if (!appVersion || !Number.isFinite(Date.parse(seenAt))) return null;
  return {
    instanceId,
    instanceName: text(raw.instanceName),
    hostname: text(raw.hostname),
    appVersion,
    startedAt: text(raw.startedAt, 64),
    seenAt,
  };
}

function isFresh(at: string, now: number, windowMs: number): boolean {
  const age = now - Date.parse(at);
  return Number.isFinite(age) && age >= -windowMs && age < windowMs;
}

/** Write or refresh this install's presence file. */
export async function writeOwnPresence(now = Date.now()): Promise<void> {
  const identity = await getInstanceIdentity();
  if (!startedAt) startedAt = new Date(now).toISOString();
  const record: PresenceRecord = {
    instanceId: identity.instanceId,
    instanceName: identity.instanceName,
    hostname: identity.hostname,
    appVersion: getVersionInfo().version,
    startedAt,
    seenAt: new Date(now).toISOString(),
  };
  if (ownFileId && ownFileId !== identity.instanceId) {
    // The instance id was regenerated. The old file would read as another install.
    await fs.rm(presenceFile(ownFileId), { force: true }).catch(() => undefined);
    ownFileId = null;
  }
  if (ownFileId === identity.instanceId) {
    // Same as lock heartbeats: refresh in place, so SMB does not see a rename a minute.
    await writeJsonInPlace(presenceFile(identity.instanceId), record);
  } else {
    await atomicWriteJson(presenceFile(identity.instanceId), record);
    ownFileId = identity.instanceId;
  }
}

/**
 * Settings > Instance name changed. Rewrite this install's presence file now,
 * so other installs name it the new way without waiting for the next minute.
 * Does nothing until presence has started.
 */
export async function presenceIdentityChanged(): Promise<void> {
  if (!ownFileId) return;
  await writeOwnPresence();
}

async function readPresenceFiles(): Promise<PresenceRecord[]> {
  let names: string[];
  try {
    names = await fs.readdir(getInstancesRoot());
  } catch {
    return [];
  }
  const records: PresenceRecord[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    if (!UUID_RE.test(name.slice(0, -".json".length))) continue;
    try {
      const parsed = parseRecord(JSON.parse(await fs.readFile(path.join(getInstancesRoot(), name), "utf8")));
      if (parsed) records.push(parsed);
    } catch {
      // A torn or unreadable presence file is skipped. The next refresh reads it again.
    }
  }
  return records;
}

/** Read the other installs on this folder. Self and stale files are left out. */
export async function refreshPresence(now = Date.now()): Promise<PresencePeer[]> {
  const identity = await getInstanceIdentity();
  const known = new Set<string>([identity.instanceId]);
  const next: PresencePeer[] = [];
  for (const record of await readPresenceFiles()) {
    if (record.instanceId === identity.instanceId) continue;
    if (!isFresh(record.seenAt, now, PRESENCE_STALE_MS)) continue;
    known.add(record.instanceId);
    next.push({
      instanceId: record.instanceId,
      instanceName: record.instanceName || record.hostname || "Another install",
      hostname: record.hostname,
      appVersion: record.appVersion,
    });
  }

  const lock = await readInstanceLockFile().catch(() => null);
  if (
    lock &&
    lock !== "unreadable" &&
    lock.instanceId &&
    !known.has(lock.instanceId) &&
    isFresh(lock.heartbeatAt, now, INSTANCE_LOCK_FRESH_MS) &&
    now - Date.parse(lock.startedAt) >= LEGACY_GRACE_MS
  ) {
    known.add(lock.instanceId);
    next.push({
      instanceId: lock.instanceId,
      instanceName: lock.hostname || "Another install",
      hostname: lock.hostname,
      appVersion: null,
    });
  }

  for (const row of await listEditing().catch(() => [])) {
    if (row.stale || !row.instanceId || known.has(row.instanceId)) continue;
    if (row.appVersion) continue;
    if (now - Date.parse(row.acquiredAt) < LEGACY_GRACE_MS) continue;
    known.add(row.instanceId);
    next.push({
      instanceId: row.instanceId,
      instanceName: row.instanceName || row.hostname || "Another install",
      hostname: row.hostname,
      appVersion: null,
    });
  }

  peers = next.sort((a, b) => a.instanceName.localeCompare(b.instanceName) || a.instanceId.localeCompare(b.instanceId));
  return peers.map((peer) => ({ ...peer }));
}

export function presencePeers(): PresencePeer[] {
  return peers.map((peer) => ({ ...peer }));
}

function label(peer: PresencePeer): string {
  if (peer.hostname && peer.hostname !== peer.instanceName) return `${peer.instanceName} (${peer.hostname})`;
  return peer.instanceName;
}

/**
 * Warnings for installs on this folder that run another release. The message
 * names the releases, so dismissing it lasts until a release changes.
 */
export function versionIssues(ownVersion = getVersionInfo().version, list: readonly PresencePeer[] = peers): DataIssue[] {
  const own = parseSemver(ownVersion);
  const issues: DataIssue[] = [];
  for (const peer of list) {
    const name = label(peer);
    if (peer.appVersion === null) {
      issues.push({
        code: "older-peer",
        severity: "warn",
        message: `${name} is using this shared folder with an older NerdGram release that does not record its version (3.2.10 or earlier). This install runs ${ownVersion}. Every install on a shared folder must run the same release. Upgrade ${peer.instanceName} to ${ownVersion}.`,
      });
      continue;
    }
    if (peer.appVersion === ownVersion) continue;
    const theirs = parseSemver(peer.appVersion);
    const order = own && theirs ? compareSemver(own, theirs) : 0;
    if (order < 0) {
      issues.push({
        code: "older-than-peer",
        severity: "warn",
        message: `This install runs ${ownVersion}. ${name} on this shared folder runs ${peer.appVersion}. Every install on a shared folder must run the same release. Upgrade this install to ${peer.appVersion}.`,
      });
    } else if (order > 0) {
      issues.push({
        code: "older-peer",
        severity: "warn",
        message: `${name} on this shared folder runs ${peer.appVersion}, older than this install (${ownVersion}). Every install on a shared folder must run the same release. Upgrade ${peer.instanceName} to ${ownVersion}.`,
      });
    } else {
      issues.push({
        code: "mixed-release",
        severity: "warn",
        message: `${name} on this shared folder runs ${peer.appVersion}. This install runs ${ownVersion}. Every install on a shared folder must run the same release.`,
      });
    }
  }
  return issues;
}

async function tick(): Promise<void> {
  try {
    await writeOwnPresence();
    await refreshPresence();
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    console.warn(`Could not refresh this install's presence on the data folder (${code ?? "error"}).`);
  }
}

/** Write presence now and every minute. Tests call the functions above directly. */
export async function startPresence(): Promise<void> {
  if (timer) return;
  await tick();
  if (process.env.VITEST) return;
  timer = setInterval(() => void tick(), PRESENCE_HEARTBEAT_MS);
  timer.unref();
}

/** Stop the heartbeat and remove this install's presence file. */
export async function stopPresence(): Promise<void> {
  if (timer) clearInterval(timer);
  timer = null;
  const id = ownFileId;
  ownFileId = null;
  startedAt = "";
  peers = [];
  if (id) await fs.rm(presenceFile(id), { force: true }).catch(() => undefined);
}

export function resetPresenceForTests(): void {
  if (timer) clearInterval(timer);
  timer = null;
  ownFileId = null;
  startedAt = "";
  peers = [];
}
