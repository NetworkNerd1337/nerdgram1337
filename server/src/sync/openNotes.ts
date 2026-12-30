import { randomBytes } from "node:crypto";
import fsp from "node:fs/promises";
import path from "node:path";
import { listEditing } from "../locks.js";
import { getMetaPath } from "../paths.js";
import { commitAuthor, DEFAULT_AUTHOR } from "./author.js";
import { loadConfig, type SyncConfig } from "./configStore.js";
import { OPEN_NOTE_ID_FILE_NAME, reconcileMs } from "./constants.js";
import { isSyncableFile, removePrivateFile, syncFilter, writePrivateFile } from "./layout.js";
import { deleteNoteRef, listNoteRefs, readNoteRef, writeNoteRef } from "./openNoteRefs.js";
import { redactText } from "./redact.js";

/**
 * Open file warnings. Each connected library keeps one note on the Git server
 * that says which of its files are open, and reads the others' notes to warn.
 * It only reads the editor locks, and nothing here stops a save or a sync.
 */

/** How often the notes are compared with the server. */
export const NOTE_CHECK_MS = 60_000;
/** A note is sent again after this long, a little under two checks. */
const NOTE_REFRESH_MS = 110_000;
/** A note that has not changed for this long is no longer believed. */
export const NOTE_STALE_MS = 5 * 60_000;
/** After this long without an answer from the server, the last one is no longer believed. */
const NOTE_UNKNOWN_MS = 3 * 60_000;
/**
 * Anyone deletes a note that is this old. Its own time is not enough, because
 * clocks differ, so it must also have been seen not changing for a while.
 */
export const NOTE_ABANDONED_MS = 60 * 60_000;
const NOTE_WATCHED_MS = 10 * 60_000;
/** Wait before sending again to a server that refused a note. */
const REFUSED_RETRY_MS = 10 * 60_000;
/** Opening several files in a row is one update. */
const SETTLE_MS = 1_500;
const WITHDRAW_TIMEOUT_MS = 4_000;
const MAX_NOTES = 100;
const MAX_FILES = 200;
const MAX_NOTE_CHARS = 200_000;
const MAX_SWEEP = 5;
const ID_RE = /^[0-9a-f]{16}$/;

/** What the browser is told. */
export type OpenElsewhere = {
  /** `unknown`: the server cannot be reached, so nobody can say who has a file open. */
  state: "off" | "ok" | "unknown";
  /** The server did not accept this install's note, so the others are not warned. */
  refused: boolean;
  files: { path: string; people: string[]; you: boolean }[];
};

type Note = { name: string; at: number; files: string[] };

type Peer = {
  oid: string;
  note: Note | null;
  /** When this ref was first seen at this commit. */
  since: number;
  /** When the note was last known to be fresh, by this computer's clock. Null: not known to be. */
  freshAt: number | null;
};

let timer: NodeJS.Timeout | null = null;
let settle: NodeJS.Timeout | null = null;
let chain: Promise<unknown> = Promise.resolve();
let queued = false;
let stopping = false;
let peers = new Map<string, Peer>();
let remoteSeen = "";
/** Commits this library sent. Another one on its ref means a second install has the same id. */
let sent: string[] = [];
/** Whether the note an earlier run may have left was looked for. */
let adopted = false;
let lastSent: { key: string; at: number } | null = null;
let onServer = false;
let checkedAt: number | null = null;
let failing = false;
let refusedAt: number | null = null;
let now: () => number = Date.now;

function active(config: SyncConfig): boolean {
  return config.enabled && config.autoPull && config.openWarnings && Boolean(config.remoteUrl);
}

function idFile(): string {
  return path.join(getMetaPath(), OPEN_NOTE_ID_FILE_NAME);
}

async function newId(): Promise<string> {
  const id = randomBytes(8).toString("hex");
  await writePrivateFile(idFile(), `${id}\n`);
  return id;
}

/** This library's id. It is random, so the ref names neither the person nor the computer. */
async function noteId(): Promise<string> {
  const saved = (await fsp.readFile(idFile(), "utf8").catch(() => "")).trim();
  return ID_RE.test(saved) ? saved : newId();
}

function cleanName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 100);
}

/** Anyone who can push can write a note, so only the expected shape gets through. */
export function parseNote(text: string | null): Note | null {
  if (!text || text.length > MAX_NOTE_CHARS) return null;
  try {
    const raw = JSON.parse(text) as { version?: unknown; name?: unknown; at?: unknown; files?: unknown } | null;
    if (!raw || raw.version !== 1 || typeof raw.at !== "string" || !Array.isArray(raw.files)) return null;
    const at = Date.parse(raw.at);
    if (!Number.isFinite(at)) return null;
    const files = raw.files.filter((file): file is string => typeof file === "string" && isSyncableFile(file)).slice(0, MAX_FILES);
    return { name: cleanName(raw.name), at, files };
  } catch {
    return null;
  }
}

/** The name in this install's notes. Empty when nobody entered one. */
function ownName(config: SyncConfig): string {
  const { name } = commitAuthor(config);
  return name === DEFAULT_AUTHOR.name ? "" : name;
}

/** Files open in an editor on this library, without the ones sync leaves out. */
async function openFiles(config: SyncConfig): Promise<string[]> {
  const synced = syncFilter(config.documents === true);
  const open = (await listEditing()).filter((lock) => !lock.stale && synced(lock.path)).map((lock) => lock.path);
  return [...new Set(open)].sort().slice(0, MAX_FILES);
}

function forgetServer(): void {
  peers = new Map();
  sent = [];
  adopted = false;
  lastSent = null;
  onServer = false;
  checkedAt = null;
  failing = false;
  refusedAt = null;
}

async function publish(config: SyncConfig, url: string, refs: Map<string, string>): Promise<void> {
  let id = await noteId();
  let mine = refs.get(id);
  // The first check takes over what an earlier run left, such as after a crash.
  if (mine && !adopted) sent = [mine];
  adopted = true;
  if (mine && !sent.includes(mine)) {
    // A copy of this data folder uses the same id. Leave that ref to it.
    id = await newId();
    mine = undefined;
    sent = [];
    lastSent = null;
  }
  refs.delete(id);
  onServer = Boolean(mine);
  const files = await openFiles(config);
  if (files.length === 0) {
    lastSent = null;
    if (mine) await deleteNoteRef(url, id, mine);
    onServer = false;
    return;
  }
  const name = ownName(config);
  const key = JSON.stringify([name, files]);
  if (mine && lastSent?.key === key && now() - lastSent.at < NOTE_REFRESH_MS) return;
  if (refusedAt !== null && now() - refusedAt < REFUSED_RETRY_MS) return;
  const text = `${JSON.stringify({ version: 1, name, at: new Date(now()).toISOString(), files })}\n`;
  await writeNoteRef(url, id, text, (oid) => {
    sent = [...sent.slice(-9), oid];
    onServer = true;
  });
  lastSent = { key, at: now() };
  refusedAt = null;
}

/**
 * A ref that changed is fresh now, whatever its clock says. One seen for the
 * first time has only its own time to go by. When that time is far off, the
 * note waits for its next refresh.
 */
function freshness(note: Note | null, changed: boolean): number | null {
  if (!note) return null;
  if (changed) return now();
  return Math.abs(now() - note.at) < NOTE_STALE_MS ? Math.min(now(), note.at) : null;
}

async function readPeers(url: string, refs: Map<string, string>): Promise<void> {
  for (const id of peers.keys()) if (!refs.has(id)) peers.delete(id);
  for (const [id, oid] of [...refs].slice(0, MAX_NOTES)) {
    const known = peers.get(id);
    if (known?.oid === oid || !ID_RE.test(id)) continue;
    try {
      const note = parseNote(await readNoteRef(url, id));
      peers.set(id, { oid, note, since: now(), freshAt: freshness(note, Boolean(known)) });
    } catch {
      // Replaced or deleted since the list was read. The next check reads it again.
    }
  }
}

/** Delete notes whose computer never came back. Losing a race with another install is fine. */
async function sweep(url: string): Promise<void> {
  const gone = [...peers].filter(([, peer]) => {
    const watched = now() - peer.since;
    if (watched > NOTE_ABANDONED_MS) return true;
    return peer.note !== null && now() - peer.note.at > NOTE_ABANDONED_MS && watched > NOTE_WATCHED_MS;
  });
  for (const [id, peer] of gone.slice(0, MAX_SWEEP)) {
    if (await deleteNoteRef(url, id, peer.oid).catch(() => false)) peers.delete(id);
  }
}

function isFresh(peer: Peer): boolean {
  const age = peer.freshAt === null ? Infinity : now() - peer.freshAt;
  return Math.abs(age) < NOTE_STALE_MS;
}

function wasRefused(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: string }).code === "GitPushError");
}

async function check(): Promise<void> {
  const config = await loadConfig();
  if (stopping || !active(config) || !config.remoteUrl) return;
  const url = config.remoteUrl;
  if (url !== remoteSeen) {
    // Another repository is in use now. Leave nothing on the last one.
    await deleteOwn().catch(() => undefined);
    forgetServer();
    remoteSeen = url;
  }
  try {
    const refs = await listNoteRefs(url);
    try {
      await publish(config, url, refs);
    } catch (err) {
      if (!wasRefused(err)) throw err;
      if (refusedAt === null) console.error(`Git sync: the server did not accept an open file note: ${redactText((err as Error).message).replace(/\s+/g, " ").trim()}`);
      refusedAt = now();
    }
    await readPeers(url, refs);
    checkedAt = now();
    failing = false;
    await sweep(url);
  } catch {
    // Sync reports a connection or sign-in problem. Here it only means that nobody can say who has a file open.
    failing = true;
  }
}

function enqueue<T>(run: () => Promise<T>): Promise<T> {
  const mine = chain.then(run);
  chain = mine.catch(() => undefined);
  return mine;
}

/** Compare the notes now. Calls made while one waits are the same check. */
export function checkOpenNotes(): Promise<void> {
  if (queued) return chain.then(() => undefined);
  queued = true;
  return enqueue(() => {
    queued = false;
    return check();
  }).catch(() => {
    console.error("Git sync: the open file notes could not be checked");
  });
}

/** An editor opened or closed a file, or a setting changed. */
export function openFilesChanged(): void {
  if (!timer || settle) return;
  settle = setTimeout(() => {
    settle = null;
    void checkOpenNotes();
  }, SETTLE_MS);
  settle.unref?.();
}

/** Runs beside the sync loops, so only the install that syncs a shared folder writes a note for it. */
export function startOpenNotes(): void {
  stopping = false;
  if (timer || reconcileMs() === 0) return;
  timer = setInterval(() => void checkOpenNotes(), NOTE_CHECK_MS);
  timer.unref?.();
  openFilesChanged();
}

export function stopOpenNotes(): void {
  if (timer) clearInterval(timer);
  if (settle) clearTimeout(settle);
  timer = null;
  settle = null;
}

async function deleteOwn(): Promise<void> {
  if (!onServer || !remoteSeen) return;
  const id = await noteId();
  const current = (await listNoteRefs(remoteSeen)).get(id);
  if (current && sent.includes(current)) await deleteNoteRef(remoteSeen, id, current);
}

/**
 * Take this install's note off the server, for a stop, a disconnect, or the
 * switch. It gives up quickly: the others stop believing the note in minutes.
 */
export async function withdrawOpenNote(forever = false): Promise<void> {
  stopping = true;
  let limit: NodeJS.Timeout | undefined;
  const done = enqueue(async () => {
    await deleteOwn().catch(() => undefined);
    forgetServer();
  });
  await Promise.race([done, new Promise<void>((resolve) => (limit = setTimeout(resolve, WITHDRAW_TIMEOUT_MS)))]);
  clearTimeout(limit);
  forgetServer();
  if (forever) await removePrivateFile(idFile());
  else stopping = false;
}

export function openElsewhere(config: SyncConfig): OpenElsewhere {
  const nothing = { refused: false, files: [] };
  if (!active(config) || (!timer && checkedAt === null)) return { state: "off", ...nothing };
  const refused = refusedAt !== null;
  if (failing && (checkedAt === null || now() - checkedAt > NOTE_UNKNOWN_MS)) return { state: "unknown", refused, files: [] };
  const synced = syncFilter(config.documents === true);
  const mine = config.provider === "github" ? ownName(config) : "";
  const files = new Map<string, OpenElsewhere["files"][number]>();
  for (const peer of peers.values()) {
    if (!peer.note || !isFresh(peer)) continue;
    for (const file of peer.note.files) {
      if (!synced(file)) continue;
      const entry = files.get(file) ?? { path: file, people: [], you: false };
      if (mine && peer.note.name === mine) entry.you = true;
      else if (!entry.people.includes(peer.note.name)) entry.people.push(peer.note.name);
      files.set(file, entry);
    }
  }
  return { state: "ok", refused, files: [...files.values()].sort((a, b) => a.path.localeCompare(b.path)) };
}

export function resetOpenNotesForTests(clock: () => number = Date.now): void {
  stopOpenNotes();
  forgetServer();
  chain = Promise.resolve();
  queued = false;
  stopping = false;
  remoteSeen = "";
  now = clock;
}
