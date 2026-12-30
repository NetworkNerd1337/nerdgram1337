import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { currentBootId } from "./bootId.js";
import { recordDataIssue } from "./dataHealth.js";
import { readInstanceBootSync, INSTANCE_LOCK_FRESH_MS } from "./instanceLock.js";
import { getInstanceIdentity, type InstanceIdentity } from "./instanceConfig.js";
import { getVersionInfo } from "./updates/versionInfo.js";
import {
  LOCK_HEARTBEAT_MS,
  LOCK_STALE_MS,
  assertSafeId,
  atomicWriteJson,
  createId,
  decodeStorageKey,
  getLocksRoot,
  safeStorageKey,
  httpFail,
  isProcessAlive,
  normalizeRelative,
  pathExists,
  readJsonFile,
  writeJsonInPlace,
} from "./storage.js";

export type LockRecord = {
  path: string;
  token: string;
  sessionId: string;
  pid: number;
  acquiredAt: string;
  heartbeatAt: string;
  /** Absent on locks written before instance ids. */
  instanceId?: string;
  instanceName?: string;
  hostname?: string;
  /** This process boot. A later boot of the same install does not keep the lock. */
  bootId?: string;
  /** Release of the install that holds the lock. Absent on 3.2.10 and earlier. */
  appVersion?: string;
};

export { currentBootId };

type LockFile = LockRecord & { stale: boolean };

function openFileNoun(relativePath: string): string {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith(".cablemap.json")) return "cable map";
  if (lower.endsWith(".circuits.json")) return "circuit inventory";
  if (lower.endsWith(".runbook.json")) return "change runbook";
  if (lower.endsWith(".racks.json")) return "rack elevation";
  if (lower.endsWith(".ipplan.json")) return "IP and VLAN plan";
  if (lower.endsWith(".site.json")) return "site package";
  return "diagram";
}

/**
 * Lock filenames stay under 255 bytes. A short path keeps the reversible
 * `p_` key. A longer path is `h_` plus a sha256 of the path, and the record
 * still stores the path.
 */
export function lockStorageKey(relativePath: string): string {
  return safeStorageKey(relativePath, ".json");
}

function lockFile(relativePath: string): string {
  return path.join(getLocksRoot(), `${lockStorageKey(relativePath)}.json`);
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function isLockRecord(value: unknown): value is LockRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<LockRecord>;
  return (
    typeof record.path === "string" &&
    typeof record.token === "string" &&
    typeof record.sessionId === "string" &&
    typeof record.pid === "number" &&
    typeof record.acquiredAt === "string" &&
    typeof record.heartbeatAt === "string"
  );
}

function normalizeLock(record: LockRecord): LockRecord {
  const instanceId = optionalText(record.instanceId);
  const instanceName = optionalText(record.instanceName);
  const hostname = optionalText(record.hostname);
  const bootId = optionalText(record.bootId);
  const appVersion = optionalText(record.appVersion);
  return {
    path: record.path,
    token: record.token,
    sessionId: record.sessionId,
    pid: record.pid,
    acquiredAt: record.acquiredAt,
    heartbeatAt: record.heartbeatAt,
    ...(instanceId ? { instanceId } : {}),
    ...(instanceName ? { instanceName } : {}),
    ...(hostname ? { hostname } : {}),
    ...(bootId ? { bootId } : {}),
    ...(appVersion ? { appVersion } : {}),
  };
}

export type BootHeartbeat =
  | { bootId?: string; instanceId?: string; heartbeatAt?: string }
  | null
  | "unreadable";

function instanceHeartbeatFresh(heartbeatAt: string | undefined, now: number): boolean {
  const age = now - Date.parse(heartbeatAt ?? "");
  return Number.isFinite(age) && age >= 0 && age < INSTANCE_LOCK_FRESH_MS;
}

/**
 * An earlier boot of this install is stale immediately only when that boot is
 * proven dead. Proof is this hostname and a dead pid, no fresh instance
 * heartbeat for that boot, or a fresh instance heartbeat that this process
 * holds for this instance id. claimInstanceLock gives a second live boot its
 * own id when it finds a fresh same-id lock it does not own, so a heartbeat
 * we hold means no other live boot still has this id. Anything else, including
 * an unreadable instance heartbeat, keeps the 90 second rule.
 */
export function previousBootProvenDead(
  record: LockRecord,
  heartbeat: BootHeartbeat,
  now = Date.now(),
  instanceId?: string,
): boolean {
  const host = optionalText(record.hostname);
  if (host === os.hostname() && record.pid !== process.pid && !isProcessAlive(record.pid)) return true;
  if (heartbeat === "unreadable") return false;
  if (heartbeat == null) return true;
  const beatBoot = optionalText(heartbeat.bootId);
  const lockBoot = optionalText(record.bootId);
  const ours = optionalText(instanceId);
  if (
    ours &&
    lockBoot &&
    lockBoot !== currentBootId() &&
    beatBoot === currentBootId() &&
    optionalText(heartbeat.instanceId) === ours &&
    optionalText(record.instanceId) === ours &&
    instanceHeartbeatFresh(heartbeat.heartbeatAt, now)
  ) {
    return true;
  }
  if (!beatBoot || beatBoot !== lockBoot) return false;
  return !instanceHeartbeatFresh(heartbeat.heartbeatAt, now);
}

/**
 * A fresh heartbeat is held. A pid is a liveness signal only for this
 * install on this computer. Another install is judged by heartbeat age alone,
 * even when both sides briefly share an instance id and that other boot is
 * still heartbeating.
 */
export function lockIsStale(
  record: LockRecord,
  now = Date.now(),
  instanceId?: string,
  bootHeartbeat?: BootHeartbeat,
): boolean {
  const heartbeat = Date.parse(record.heartbeatAt);
  if (!Number.isFinite(heartbeat) || now - heartbeat > LOCK_STALE_MS) return true;
  const sameInstance = Boolean(instanceId) && record.instanceId === instanceId;
  const boot = optionalText(record.bootId);
  if (sameInstance && boot && boot !== currentBootId()) {
    const beat = bootHeartbeat === undefined ? readInstanceBootSync() : bootHeartbeat;
    if (previousBootProvenDead(record, beat, now, instanceId)) return true;
  }
  const host = optionalText(record.hostname);
  if (host && host !== os.hostname()) return false;
  const legacy = !optionalText(record.instanceId);
  if ((sameInstance || legacy) && record.pid !== process.pid && !isProcessAlive(record.pid)) return true;
  return false;
}

function sameInstance(record: LockRecord, identity: InstanceIdentity): boolean {
  return !optionalText(record.instanceId) || record.instanceId === identity.instanceId;
}

function diagramLabel(relativePath: string): string {
  const base = relativePath.split("/").pop() || relativePath;
  return base.replace(/\.cablemap\.json$/i, "").replace(/\.circuits\.json$/i, "").replace(/\.runbook\.json$/i, "").replace(/\.racks\.json$/i, "").replace(/\.ipplan\.json$/i, "").replace(/\.site\.json$/i, "").replace(/\.mmd$/i, "") || base;
}

export function lockedMessage(record: LockRecord, identity: InstanceIdentity): string {
  if (sameInstance(record, identity)) return `This ${openFileNoun(record.path)} is open in another window.`;
  const name = record.instanceName || record.hostname || "another instance";
  const host =
    record.hostname && record.instanceName && record.hostname !== record.instanceName
      ? ` (${record.hostname})`
      : "";
  return `${diagramLabel(record.path)} is open on ${name}${host}. Try again when it's closed.`;
}

const LOCK_READ_ATTEMPTS = 4;
const LOCK_READ_DELAY_MS = 20;

function unreadableLock(relativePath: string): LockRecord {
  const now = new Date().toISOString();
  return {
    path: relativePath,
    token: "unreadable",
    sessionId: "unreadable",
    pid: 0,
    acquiredAt: now,
    heartbeatAt: now,
    instanceId: "unreadable-lock",
    instanceName: "an unreadable lock",
  };
}

/** Missing is null. A torn or empty file is retried, then treated as held. */
async function readLockRecord(file: string): Promise<LockRecord | null | "unreadable"> {
  for (let attempt = 0; attempt < LOCK_READ_ATTEMPTS; attempt += 1) {
    try {
      const raw = await fs.readFile(file, "utf8");
      if (!raw.trim()) throw new Error("empty lock");
      const parsed = JSON.parse(raw) as unknown;
      if (!isLockRecord(parsed)) throw new Error("lock shape");
      return normalizeLock(parsed);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      if (attempt < LOCK_READ_ATTEMPTS - 1) {
        await new Promise((resolve) => setTimeout(resolve, LOCK_READ_DELAY_MS));
        continue;
      }
      return "unreadable";
    }
  }
  return "unreadable";
}

function noteUnreadableLock(name: string): void {
  recordDataIssue({
    code: "lock-unreadable",
    severity: "warn",
    file: name,
    message: `NerdGram checked ${name}, one of its own lock files (not your diagrams), and could not read it after retrying. NerdGram is treating that lock as held so it is not taken over. Stop every NerdGram, then delete that lock file if no editor has the diagram open.`,
  });
}

async function readLock(relativePath: string): Promise<LockFile | null> {
  const file = lockFile(relativePath);
  const parsed = await readLockRecord(file);
  if (parsed === "unreadable") {
    noteUnreadableLock(`locks/${path.basename(file)}`);
    const record = unreadableLock(relativePath);
    return { ...record, stale: false };
  }
  if (!parsed) return null;
  const identity = await getInstanceIdentity();
  return { ...parsed, stale: lockIsStale(parsed, Date.now(), identity.instanceId) };
}

function holderDetails(record: LockRecord, identity: InstanceIdentity) {
  return {
    acquiredAt: record.acquiredAt,
    heartbeatAt: record.heartbeatAt,
    staleAfterMs: LOCK_STALE_MS,
    instanceId: record.instanceId ?? null,
    instanceName: record.instanceName ?? null,
    hostname: record.hostname ?? null,
    sameInstance: sameInstance(record, identity),
  };
}

async function lockedError(record: LockRecord): Promise<Error> {
  const identity = await getInstanceIdentity();
  if (record.token === "unreadable") {
    return httpFail(423, "The lock file could not be read. NerdGram is treating it as held.", "locked", {
      lock: holderDetails(record, identity),
    });
  }
  return httpFail(423, lockedMessage(record, identity), "locked", {
    lock: holderDetails(record, identity),
  });
}

function stampIdentity(record: LockRecord, identity: InstanceIdentity): LockRecord {
  return {
    ...record,
    instanceId: identity.instanceId,
    instanceName: identity.instanceName,
    hostname: identity.hostname,
    bootId: currentBootId(),
    appVersion: getVersionInfo().version,
  };
}

function publicLock(record: LockRecord) {
  return {
    path: record.path,
    token: record.token,
    sessionId: record.sessionId,
    heartbeatAt: record.heartbeatAt,
    acquiredAt: record.acquiredAt,
    heartbeatEveryMs: LOCK_HEARTBEAT_MS,
    staleAfterMs: LOCK_STALE_MS,
  };
}

const queues = new Map<string, Promise<unknown>>();

/**
 * Run lock changes for one file in order. A heartbeat reads the lock and then
 * writes it, so a release or a new holder in between would be undone.
 */
async function inOrder<T>(relativePath: string, run: () => Promise<T>): Promise<T> {
  const key = lockStorageKey(relativePath);
  const before = queues.get(key) ?? Promise.resolve();
  const mine = before.then(run, run);
  queues.set(key, mine);
  try {
    return await mine;
  } finally {
    if (queues.get(key) === mine) queues.delete(key);
  }
}

/** How long a cancel waits for a request that is still on its way. */
const CANCEL_KEEP_MS = 60_000;
const CANCEL_KEEP_MAX = 1000;
/** Request ids cancelled before their request arrived, with when to forget them. */
const cancelled = new Map<string, number>();
/** The latest request that was given each lock, by lock token. */
const grantedTo = new Map<string, string>();

function noteCancelled(requestId: string): void {
  const now = Date.now();
  for (const [id, until] of cancelled) {
    if (until > now && cancelled.size < CANCEL_KEEP_MAX) break;
    cancelled.delete(id);
  }
  cancelled.set(requestId, now + CANCEL_KEEP_MS);
}

function noteGranted(token: string, requestId: string | undefined): void {
  grantedTo.delete(token);
  if (!requestId) return;
  const oldest = grantedTo.size >= CANCEL_KEEP_MAX ? grantedTo.keys().next().value : undefined;
  if (oldest !== undefined) grantedTo.delete(oldest);
  grantedTo.set(token, requestId);
}

/**
 * A window closed before it heard back, so it has no token. Drop the lock its
 * request was given, or refuse the request when it arrives. A later request
 * that was given the same lock, such as a reload of that tab, keeps it.
 */
export async function cancelLockRequest(relativePath: string, requestId: string): Promise<void> {
  assertSafeId(requestId);
  const normalized = normalizeRelative(relativePath);
  await inOrder(normalized, async () => {
    noteCancelled(requestId);
    const existing = await readLock(normalized);
    if (!existing || grantedTo.get(existing.token) !== requestId) return;
    grantedTo.delete(existing.token);
    await fs.rm(lockFile(normalized), { force: true });
  });
}

export async function acquireLock(
  relativePath: string,
  sessionId: string,
  requestId?: string,
): Promise<ReturnType<typeof publicLock>> {
  if (requestId) assertSafeId(requestId);
  return inOrder(normalizeRelative(relativePath), async () => {
    if (requestId && cancelled.has(requestId)) {
      throw httpFail(423, "The window that asked for this lock has closed.", "locked");
    }
    const lock = await acquireNow(relativePath, sessionId);
    noteGranted(lock.token, requestId);
    return lock;
  });
}

async function acquireNow(relativePath: string, sessionId: string): Promise<ReturnType<typeof publicLock>> {
  const normalized = normalizeRelative(relativePath);
  if (!sessionId || sessionId.length > 80) {
    throw httpFail(400, "sessionId is required", "invalid");
  }
  assertSafeId(sessionId);
  await fs.mkdir(getLocksRoot(), { recursive: true });
  const file = lockFile(normalized);
  const identity = await getInstanceIdentity();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await readLock(normalized);
    if (existing && !existing.stale) {
      // Same tab (same session id, same server process) can take its token back
      // after a refresh. A different tab has a different session id.
      if (
        existing.sessionId === sessionId &&
        existing.pid === process.pid &&
        sameInstance(existing, identity)
      ) {
        const refreshed = stampIdentity(
          {
            path: existing.path,
            token: existing.token,
            sessionId: existing.sessionId,
            pid: existing.pid,
            acquiredAt: existing.acquiredAt,
            heartbeatAt: new Date().toISOString(),
          },
          identity,
        );
        await atomicWriteJson(file, refreshed);
        const confirmed = await readLock(normalized);
        if (confirmed?.token === refreshed.token) return publicLock(refreshed);
        continue;
      }
      throw await lockedError(existing);
    }

    const now = new Date().toISOString();
    const record = stampIdentity(
      {
        path: normalized,
        token: createId(),
        sessionId,
        pid: process.pid,
        acquiredAt: now,
        heartbeatAt: now,
      },
      identity,
    );
    await atomicWriteJson(file, record);
    const confirmed = await readLock(normalized);
    if (confirmed?.token === record.token) return publicLock(record);
  }

  throw httpFail(409, "Could not acquire the editor lock", "lock_busy");
}

export async function heartbeatLock(relativePath: string, token: string): Promise<ReturnType<typeof publicLock>> {
  return inOrder(normalizeRelative(relativePath), () => heartbeatNow(relativePath, token));
}

async function heartbeatNow(relativePath: string, token: string): Promise<ReturnType<typeof publicLock>> {
  const existing = await readLock(relativePath);
  if (!existing || existing.stale || existing.token !== token) {
    if (existing && existing.token !== "unreadable" && existing.token !== token) throw await lockedError(existing);
    throw httpFail(423, "The editor lock is no longer held by this window.", "locked");
  }
  const identity = await getInstanceIdentity();
  const next = stampIdentity(
    {
      path: existing.path,
      token: existing.token,
      sessionId: existing.sessionId,
      pid: existing.pid,
      acquiredAt: existing.acquiredAt,
      heartbeatAt: new Date().toISOString(),
    },
    identity,
  );
  try {
    await writeJsonInPlace(lockFile(normalizeRelative(relativePath)), next, false);
  } catch (err) {
    // Released or removed since the read, maybe by another install. Do not bring it back.
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  const confirmed = await readLock(relativePath);
  if (!confirmed || confirmed.token !== token) {
    throw httpFail(423, "The editor lock is no longer held by this window.", "locked");
  }
  return publicLock(next);
}

/**
 * Replace a missing or stale lock after the reader confirms. A lock that is
 * still being refreshed by another window is left alone.
 */
export async function takeoverLock(
  relativePath: string,
  sessionId: string,
  requestId?: string,
): Promise<ReturnType<typeof publicLock>> {
  const normalized = normalizeRelative(relativePath);
  const existing = await readLock(normalized);
  const identity = await getInstanceIdentity();
  if (
    existing &&
    !existing.stale &&
    !(existing.sessionId === sessionId && existing.pid === process.pid && sameInstance(existing, identity))
  ) {
    throw await lockedError(existing);
  }
  return acquireLock(relativePath, sessionId, requestId);
}

export async function releaseLock(relativePath: string, token: string): Promise<void> {
  const normalized = normalizeRelative(relativePath);
  await inOrder(normalized, async () => {
    const existing = await readLock(normalized);
    if (!existing) return;
    if (existing.token !== token) {
      throw await lockedError(existing);
    }
    grantedTo.delete(token);
    await fs.rm(lockFile(normalized), { force: true });
  });
}

/**
 * A live lock blocks every other writer. A missing or stale lock does not,
 * so dashboard creates and local scripts keep working until an editor is open.
 */
export async function assertWriteAllowed(
  relativePath: string,
  token: string | null | undefined,
): Promise<void> {
  const existing = await readLock(relativePath);
  if (!existing || existing.stale) return;
  if (token && existing.token === token) return;
  throw await lockedError(existing);
}

async function eachLock(): Promise<LockFile[]> {
  let names: string[] = [];
  try {
    names = await fs.readdir(getLocksRoot());
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return [];
    throw err;
  }
  const locks: LockFile[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const decoded = decodeStorageKey(name.slice(0, -".json".length));
    const parsed = await readLockRecord(path.join(getLocksRoot(), name));
    if (parsed === "unreadable") {
      noteUnreadableLock(`locks/${name}`);
      const itemPath = decoded;
      if (!itemPath) {
        locks.push({ ...unreadableLock(name), stale: false });
        continue;
      }
      locks.push({ ...unreadableLock(itemPath), stale: false });
      continue;
    }
    if (!parsed) continue;
    const itemPath = decoded ?? parsed.path;
    if (!itemPath) continue;
    const record = normalizeLock({ ...parsed, path: itemPath });
    const identity = await getInstanceIdentity();
    locks.push({ ...record, stale: lockIsStale(record, Date.now(), identity.instanceId) });
  }
  return locks;
}

function covers(lockPath: string, relativePath: string, isDir: boolean): boolean {
  const target = normalizeRelative(relativePath);
  return lockPath === target || (isDir && lockPath.startsWith(`${target}/`));
}

/** The editor that already holds the lock. Dashboard renames send neither field. */
export type LockHolder = {
  token?: string | null;
  sessionId?: string | null;
};

function heldBy(lock: LockFile, holder: LockHolder | null | undefined, identity: InstanceIdentity): boolean {
  if (!holder) return false;
  if (holder.token && lock.token === holder.token) return true;
  return Boolean(
    holder.sessionId &&
      lock.sessionId === holder.sessionId &&
      lock.pid === process.pid &&
      sameInstance(lock, identity),
  );
}

export async function isPathLocked(
  relativePath: string,
  isDir: boolean,
  holder?: LockHolder | null,
): Promise<boolean> {
  try {
    await assertUnlocked(relativePath, isDir, holder);
    return false;
  } catch (err) {
    if (err && typeof err === "object" && (err as { code?: string }).code === "locked") return true;
    throw err;
  }
}

export async function assertUnlocked(
  relativePath: string,
  isDir: boolean,
  holder?: LockHolder | null,
): Promise<void> {
  const identity = holder?.token || holder?.sessionId ? await getInstanceIdentity() : null;
  for (const lock of await eachLock()) {
    if (lock.stale || !covers(lock.path, relativePath, isDir)) continue;
    if (identity && heldBy(lock, holder, identity)) continue;
    throw await lockedError(lock);
  }
}

export async function discardLocks(relativePath: string, isDir: boolean): Promise<void> {
  for (const lock of await eachLock()) {
    if (!covers(lock.path, relativePath, isDir)) continue;
    await inOrder(lock.path, () => fs.rm(lockFile(lock.path), { force: true }));
  }
}

export async function relocateLocks(
  fromPath: string,
  toPath: string,
  isDir: boolean,
): Promise<void> {
  const locks = await eachLock();
  for (const lock of locks) {
    if (!covers(lock.path, fromPath, isDir)) continue;
    const from = normalizeRelative(fromPath);
    const nextPath =
      lock.path === from ? normalizeRelative(toPath) : `${normalizeRelative(toPath)}${lock.path.slice(from.length)}`;
    const next: LockRecord = {
      path: nextPath,
      token: lock.token,
      sessionId: lock.sessionId,
      pid: lock.pid,
      acquiredAt: lock.acquiredAt,
      heartbeatAt: lock.heartbeatAt,
      ...(lock.instanceId ? { instanceId: lock.instanceId } : {}),
      ...(lock.instanceName ? { instanceName: lock.instanceName } : {}),
      ...(lock.hostname ? { hostname: lock.hostname } : {}),
      ...(lock.bootId ? { bootId: lock.bootId } : {}),
      ...(lock.appVersion ? { appVersion: lock.appVersion } : {}),
    };
    await inOrder(lock.path, () => fs.rm(lockFile(lock.path), { force: true }));
    if (!(await pathExists(lockFile(nextPath)))) {
      await atomicWriteJson(lockFile(nextPath), next);
    }
  }
}

export type EditorPresence = {
  path: string;
  instanceName: string;
  hostname: string;
  instanceId: string;
  /** Empty for a lock written by 3.2.10 or earlier. */
  appVersion: string;
  acquiredAt: string;
  stale: boolean;
};

/** Read-only list of editor locks. Tokens and process ids stay on disk. */
function rowInstanceName(lock: LockFile, identity: { instanceId: string; instanceName: string }): string {
  const named = lock.instanceName?.trim() ?? "";
  if (named && named !== "This computer") return named;
  if (lock.instanceId && lock.instanceId === identity.instanceId) return identity.instanceName;
  const host = lock.hostname?.trim() ?? "";
  if (host) return host;
  return identity.instanceName;
}

export async function listEditing(): Promise<EditorPresence[]> {
  const identity = await getInstanceIdentity();
  const locks = await eachLock();
  return locks
    .filter(
      (lock) =>
        lock.token !== "unreadable" &&
        (lock.path.endsWith(".mmd") ||
          lock.path.toLowerCase().endsWith(".cablemap.json") ||
          lock.path.toLowerCase().endsWith(".circuits.json") ||
          lock.path.toLowerCase().endsWith(".runbook.json") ||
          lock.path.toLowerCase().endsWith(".racks.json") ||
          lock.path.toLowerCase().endsWith(".ipplan.json") ||
          lock.path.toLowerCase().endsWith(".site.json")),
    )
    .map((lock) => ({
      path: lock.path,
      instanceName: rowInstanceName(lock, identity),
      hostname: lock.hostname || "",
      instanceId: lock.instanceId || "",
      appVersion: lock.appVersion || "",
      acquiredAt: lock.acquiredAt,
      stale: lock.stale,
    }))
    .sort((a, b) => a.path.localeCompare(b.path) || a.instanceName.localeCompare(b.instanceName));
}

/** Startup audit. Uses the same lock parser as a lock read. */
export async function auditLockState(): Promise<void> {
  await eachLock();
}
