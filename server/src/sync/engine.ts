import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { writeDataFile } from "../diagramDataFiles.js";
import { withoutSightingNotes } from "../diagramSightings.js";
import { assertDataWritable } from "../dataHealth.js";
import { isReadableDocument } from "../documentDiagnostics.js";
import { snapshotPrevious } from "../history.js";
import { captureDiagramSightings, deleteItem, readFile, respellItem, writeFile } from "../fsStore.js";
import { assertWriteAllowed } from "../locks.js";
import { ensureDataRoot, getDataRoot, getMetaPath, resolveSafePath } from "../paths.js";
import { dropThumbnail } from "../thumbnails.js";
import { atomicWriteText, hashContent, httpFail, insertSuffix, resolveAvailablePath, pathExists } from "../storage.js";
import type { NetworkAccess } from "../networkAccess.js";
import { isLoopbackBindHost, remoteSyncConnectError } from "../security.js";
import { assertCommitEmail, assertCommitName, commitAuthor, type CommitAuthor } from "./author.js";
import type { SyncConfig } from "./configStore.js";
import { clientIdOf, emptyConfig, loadConfig, saveConfig, serverHost, type ServerSignIn } from "./configStore.js";
import {
  BRANCH,
  DEFAULT_REPO_NAME,
  GITHUB_DEVICE_URL,
  GITHUB_GRANT_SETTINGS_URL,
  STRUCTURAL_IDLE_MS,
  SYNC_DOCS_GUIDE,
  SYNC_DOCS_TEXT,
  SYNC_DOCS_URL,
  idleMs,
  reconcileMs,
  retryMs,
  watchEnabled,
} from "./constants.js";
import {
  assertCleanRemoteUrl,
  authorizationBlock,
  classifyNetworkError,
  createUserRepo,
  ensureAccessToken,
  getAuthenticatedUser,
  getRepo,
  pollDeviceToken,
  repoIsEmpty,
  requestDeviceCode,
  resetTokenRefreshForTests,
  revokeGrant,
  setDefaultBranch,
  serverApp,
  setGithubFetch,
  type GithubRepo,
  type IssuedToken,
  type SignInApp,
} from "./github.js";
import { openElsewhere, openFilesChanged, resetOpenNotesForTests, startOpenNotes, stopOpenNotes, withdrawOpenNote, type OpenElsewhere } from "./openNotes.js";
import { findNameClash, folderNameKey, respell, respellKeys, type Respelling } from "./names.js";
import { holdPlace, place } from "./place.js";
import { clearRememberedSecrets, redactText } from "./redact.js";
import {
  configPath,
  conflictsPath,
  type SyncProvider,
  countToolDocuments,
  isDataFile,
  isSyncableFile,
  listUserFilesDetailed,
  mirrorPath,
  removePrivateFile,
  syncFilter,
  toolDocumentKind,
  writePrivateFile,
  type SyncFilter,
} from "./layout.js";
import {
  commitMirror,
  copyDataToMirror,
  defaultUsername,
  fetchRemote,
  gitBasicAuthorization,
  headOid,
  initMirror,
  inspectRemote,
  isAncestor,
  keepOtherFiles,
  mergeBase,
  moveBranchTo,
  pushBranch,
  readUserFilesAt,
  remoteOid,
} from "./mirror.js";
import { deleteStoredToken, envToken, readToken, writeToken, type TokenSource } from "./secrets.js";

export type SyncChoice = "local" | "remote" | "both";

export type PublicConflict = {
  path: string;
  /**
   * `documents_missing`: every tool document left the repository at once, and
   * there were several, which is what an older release does. `damaged`: the server's copy cannot be opened.
   */
  reason: "both_changed" | "locked" | "remote_deleted" | "local_deleted" | "documents_missing" | "damaged";
  locked: boolean;
  localPreview: string | null;
  remotePreview: string | null;
};

export type SyncStatus = {
  enabled: boolean;
  /** Signed in, with nothing copied yet. The sidebar says so. */
  unfinished: boolean;
  /** `git` is any server other than github.com. */
  provider: SyncProvider;
  /** What to call the other side: "GitHub", or the server's host. */
  place: string;
  /** The connection to another Git server, or null for GitHub. */
  server: { url: string; branch: string; signIn: ServerSignIn; username: string | null; commitName: string | null; commitEmail: string | null } | null;
  login: string | null;
  /** The name and email the next commit carries. Null until someone signs in. */
  commitAuthor: CommitAuthor | null;
  clientId: string | null;
  clientIdSource: "env" | "config" | null;
  tokenSource: TokenSource | null;
  repo: { owner: string; name: string; private: boolean; htmlUrl: string } | null;
  /** Whether tool documents are synced. Null until someone chooses. */
  documents: boolean | null;
  /** Tool documents in the library that are not being synced. */
  documentsLeftOut: number;
  /** Whether changes from the server come in on their own. */
  autoPull: boolean;
  /** Whether to warn when a teammate has a file open. It does nothing while `autoPull` is off. */
  openWarnings: boolean;
  openElsewhere: OpenElsewhere;
  /** Set while other computers can open this NerdGram. Null when only this one can. */
  network: NetworkAccess | null;
  /** Open files an automatic pull is waiting for. They have no edits here, so they are not conflicts. */
  waiting: string[];
  lastSyncAt: string | null;
  /** When a pull last changed files here. */
  lastPullAt: string | null;
  pending: boolean;
  ahead: number;
  behind: number;
  idleMs: number;
  syncing: boolean;
  error: { code: string; message: string; docsUrl?: string } | null;
  conflicts: PublicConflict[];
  device: {
    userCode: string;
    verificationUri: string;
    expiresAt: string;
  } | null;
  docsUrl: string;
  /** Repo path for the guide. docsUrl is the route inside the app. */
  docsGuide: string;
  mirror: string;
};

/** What the sidebar and the dashboard show. It reads no library files, so a page can ask often. */
export type SyncSummary = {
  enabled: boolean;
  /** Signed in, with nothing copied yet: a repository is still to be chosen, or syncing started. */
  unfinished: boolean;
  place: string;
  autoPull: boolean;
  syncing: boolean;
  behind: number;
  conflicts: number;
  waiting: string[];
  openElsewhere: OpenElsewhere;
  /** Set while other computers can open this NerdGram. Null when only this one can. */
  network: NetworkAccess | null;
  error: { code: string; message: string } | null;
  lastSyncAt: string | null;
  lastPullAt: string | null;
};

type StoredConflict = {
  path: string;
  reason: PublicConflict["reason"];
  locked: boolean;
  localContent: string | null;
  remoteContent: string | null;
  /** The name an editor here knows the file by, when the server spells it with other capitals. */
  localPath?: string;
};

type ConflictFile = {
  remoteOid: string;
  localOid: string | null;
  conflicts: StoredConflict[];
  /** Paths already chosen for this GitHub commit, so they are not asked about again. */
  resolved?: string[];
};

type LocalChange = { kind: "content" | "structural"; summary: string };

type Failure = { code: string; message: string; status: number; docsUrl?: string };

const CLIENT_ID_RE = /^[A-Za-z0-9._-]{8,100}$/;
const REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const OWNER_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const DEVICE_HELP =
  "Create an OAuth app in your own GitHub account, enable Device flow, and paste that app's client ID. NerdGram does not ship a client ID or client secret. The Git sync page has the steps.";

let suppress = 0;
let noteGeneration = 0;
let timer: NodeJS.Timeout | null = null;
let reconcileTimer: NodeJS.Timeout | null = null;
let retryTimer: NodeJS.Timeout | null = null;
let watcher: fs.FSWatcher | null = null;
let watchedRoot: string | null = null;
let summaries: string[] = [];
let structuralPending = false;
let chain: Promise<unknown> = Promise.resolve();
let active = 0;
let maxActive = 0;
let testHook: (() => Promise<void>) | null = null;
let deviceGeneration = 0;

type DeviceSession = {
  generation: number;
  clientId: string;
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresAt: number;
  intervalMs: number;
  phase: "pending" | "error";
  /** Set for company sign-in on another Git server. */
  server: { app: SignInApp; config: SyncConfig } | null;
  error: { code: string; message: string } | null;
};

let device: DeviceSession | null = null;
let devicePoll: { resolve: () => void; timer: NodeJS.Timeout } | null = null;
let memoryError: Failure | null = null;
let network: NetworkAccess | null = null;
/** Open files the last automatic pull waited for. */
let waitingFor: string[] = [];
/** The token whose account was already looked up, so a refusal is not repeated on every sync. */
let accountCheckedFor: string | null = null;

function waitForDevicePoll(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (devicePoll?.timer === timer) devicePoll = null;
      resolve();
    }, ms);
    timer.unref?.();
    devicePoll = {
      resolve: () => {
        clearTimeout(timer);
        if (devicePoll?.timer === timer) devicePoll = null;
        resolve();
      },
      timer,
    };
  });
}

function cancelDevicePoll(): void {
  devicePoll?.resolve();
}

/** Decided once, when the server starts. */
export function setNetworkAccess(next: NetworkAccess | null): void {
  network = next;
}

/** Stop timers and wait for the sync already running. Used on SIGTERM. */
export async function stopSyncForShutdown(): Promise<void> {
  deviceGeneration += 1;
  device = null;
  cancelDevicePoll();
  stopLoops();
  await Promise.all([withdrawOpenNote(), chain]);
}

export function setSyncTestHook(hook: (() => Promise<void>) | null): void {
  testHook = hook;
}

export function syncConcurrency(): { active: number; maxActive: number } {
  return { active, maxActive };
}

export async function resetSyncForTests(): Promise<void> {
  holdPlace(null);
  deviceGeneration += 1;
  device = null;
  testHook = null;
  summaries = [];
  structuralPending = false;
  memoryError = null;
  waitingFor = [];
  accountCheckedFor = null;
  active = 0;
  maxActive = 0;
  suppress = 0;
  noteGeneration = 0;
  cancelDevicePoll();
  stopLoops();
  clearRememberedSecrets();
  setGithubFetch(null);
  resetTokenRefreshForTests();
  resetOpenNotesForTests();
  chain = Promise.resolve();
}

export function noteLocalChange(change: LocalChange): void {
  if (suppress > 0) return;
  void recordChange(change);
}

async function recordChange(change: LocalChange): Promise<void> {
  if (suppress > 0) return;
  const generation = noteGeneration;
  const config = await loadConfig();
  if (!config.enabled || suppress > 0) return;
  if (!(await workspaceDiffersFromHead())) return;
  if (suppress > 0) return;
  if (generation !== noteGeneration && !(await workspaceDiffersFromHead())) return;
  if (change.summary && !summaries.includes(change.summary)) summaries.push(change.summary);
  if (change.kind === "structural") {
    structuralPending = true;
    schedule(STRUCTURAL_IDLE_MS);
    return;
  }
  if (!structuralPending) schedule(idleMs());
}

/** Drop a queued autosave once a pull or resolve has left the workspace matching HEAD. */
async function discardCleanNotes(): Promise<void> {
  noteGeneration += 1;
  if (await workspaceDiffersFromHead()) {
    if (!timer) schedule(structuralPending ? STRUCTURAL_IDLE_MS : idleMs());
    return;
  }
  summaries = [];
  structuralPending = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}

async function workspaceDiffersFromHead(): Promise<boolean> {
  try {
    return await copyWouldChange(filterOf(await loadConfig()));
  } catch {
    return true;
  }
}

export async function withoutSyncNotes<T>(fn: () => Promise<T>): Promise<T> {
  suppress += 1;
  try {
    return await fn();
  } finally {
    await new Promise((resolve) => setImmediate(resolve));
    suppress -= 1;
  }
}

export async function getSyncStatus(): Promise<SyncStatus> {
  return publicStatus();
}

/**
 * Whether someone signed in and has not finished. A GitHub token from the
 * environment does not count: nobody signed in here, and Disconnect cannot remove it.
 */
function setupUnfinished(config: SyncConfig, source: TokenSource | null): boolean {
  return !config.enabled && (source === "file" || (source === "env" && config.provider === "git"));
}

export async function getSyncSummary(): Promise<SyncSummary> {
  const config = await loadConfig();
  const error = config.enabled ? await currentError() : null;
  return {
    enabled: config.enabled,
    unfinished: !config.enabled && setupUnfinished(config, (await readToken()).source),
    place: place(),
    autoPull: config.autoPull,
    syncing: active > 0,
    behind: config.behind,
    conflicts: config.enabled ? ((await loadConflicts())?.conflicts.length ?? 0) : 0,
    waiting: waitingFor,
    openElsewhere: openElsewhere(config),
    network,
    error: error ? { code: error.code, message: error.message } : null,
    lastSyncAt: config.lastSyncAt,
    lastPullAt: config.lastPullAt,
  };
}

export async function saveClientId(clientId: string): Promise<SyncStatus> {
  const trimmed = clientId.trim();
  const config = await loadConfig();
  assertGithubProvider(config);
  if (!trimmed) {
    config.clientId = null;
    await saveConfig(config);
    return publicStatus();
  }
  const id = assertClientId(trimmed);
  if (!process.env.NERDGRAM_GITHUB_CLIENT_ID?.trim()) config.clientId = id;
  await saveConfig(config);
  return publicStatus();
}

/** GitHub sign-in must not write over a connection to another server. */
function assertGithubProvider(config: SyncConfig): void {
  if (config.provider !== "git") return;
  throw httpFail(409, `Sync is set up with ${place()}. Disconnect it before you use GitHub.`, "invalid");
}

export async function startDeviceFlow(): Promise<SyncStatus> {
  const config = await loadConfig();
  assertGithubProvider(config);
  const client = clientIdOf(config);
  if (!client.id) {
    throw httpFail(400, `Add your GitHub OAuth app's client ID first. ${DEVICE_HELP} ${SYNC_DOCS_TEXT}`, "invalid_client");
  }
  const existing = await readToken();
  if (existing.source === "env") {
    throw httpFail(
      400,
      "NERDGRAM_GITHUB_TOKEN is already set. Connect with that token, or unset it to sign in with a device code.",
      "invalid",
    );
  }
  await beginDevice(client.id, null);
  return publicStatus();
}

async function beginDevice(clientId: string, server: DeviceSession["server"]): Promise<void> {
  const issued = await requestDeviceCode(clientId, server?.app);
  const generation = ++deviceGeneration;
  memoryError = null;
  device = {
    generation,
    clientId,
    deviceCode: issued.deviceCode,
    userCode: issued.userCode,
    verificationUri: issued.verificationUri || GITHUB_DEVICE_URL,
    expiresAt: Date.now() + issued.expiresIn * 1000,
    intervalMs: Math.max(issued.interval, 0) * 1000,
    phase: "pending",
    server,
    error: null,
  };
  holdPlace(server ? serverHost(server.config.remoteUrl) : null);
  void pollDevice(generation).finally(() => {
    if (deviceGeneration === generation) holdPlace(null);
  });
}

export type ServerInput = {
  url: string;
  /** Empty uses the repository's default branch. */
  branch?: string;
  signIn: ServerSignIn;
  username?: string;
  token?: string;
  clientId?: string;
  /** The name and email for commits. Empty uses the default. */
  commitName?: string;
  commitEmail?: string;
  /** The person accepted that the token travels unencrypted. */
  allowHttp?: boolean;
};

/**
 * Sign in to a Git server other than GitHub. Nothing is copied yet:
 * `connectRepo` does that. A token is tried against the repository before
 * anything is saved, so a wrong one leaves the settings as they were.
 */
export async function connectServer(input: ServerInput): Promise<SyncStatus> {
  return exclusive(async () => {
    const current = await loadConfig();
    if (current.enabled) throw httpFail(409, `Sync is already on with ${place()}. Disconnect it first.`, "invalid");
    const config = emptyConfig("git");
    config.remoteUrl = assertServerUrl(input.url, input.allowHttp === true);
    config.branch = assertBranch(input.branch ?? "");
    config.signIn = input.signIn;
    config.username = assertUsername(input.username ?? "");
    config.login = config.username;
    config.commitName = assertCommitName(input.commitName ?? "");
    config.commitEmail = assertCommitEmail(input.commitEmail ?? "");
    nameRepo(config);
    holdPlace(serverHost(config.remoteUrl));
    try {
      if (input.signIn === "token") {
        const token = input.token?.trim() || envToken("git");
        if (!token) throw httpFail(400, "An access token is required.", "invalid");
        if (/[\s\u0000-\u001f\u007f]/.test(token)) throw httpFail(400, "That access token is not valid.", "invalid");
        await readServerDetails(config, token);
        deviceGeneration += 1;
        device = null;
        cancelDevicePoll();
        await writeToken(token, undefined, "git");
        await saveConfig(config);
        memoryError = null;
      } else {
        if (envToken("git")) {
          throw httpFail(400, "NERDGRAM_GIT_TOKEN is set. Connect with an access token, or unset it to use company sign-in.", "invalid");
        }
        config.clientId = assertServerClientId(input.clientId ?? "");
        await beginDevice(config.clientId, { app: serverApp(input.signIn, config.remoteUrl), config });
      }
    } catch (err) {
      const failure = asFailure(err);
      const refused = failure.code === "auth_revoked" && failure.status === 401;
      throw httpFail(
        failure.status,
        refused ? `${place()} did not accept that user name and access token. Some servers need your user name. Check both, and try again.` : failure.message,
        failure.code,
      );
    } finally {
      if (!device?.server) holdPlace(null);
    }
    return publicStatus();
  });
}

/** Change the name and email for commits on another Git server. A part left out stays as it is, and an empty one is cleared. */
export async function setCommitAuthor(input: { name?: string; email?: string }): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (config.provider !== "git") {
      throw httpFail(409, "On GitHub, commits carry the signed-in account. A name and email are only for another Git server.", "invalid");
    }
    if (input.name !== undefined) config.commitName = assertCommitName(input.name);
    if (input.email !== undefined) config.commitEmail = assertCommitEmail(input.email);
    await saveConfig(config);
    return publicStatus();
  });
}

/** Fill in the branch, the final address, and who can read the repository. Returns the branches it has. */
async function readServerDetails(config: SyncConfig, token: string): Promise<string[]> {
  const authorization = gitBasicAuthorization(token, config.username ?? defaultUsername(config.signIn));
  const details = await inspectRemote(config.remoteUrl ?? "", authorization, true);
  config.remoteUrl = details.url;
  nameRepo(config);
  config.branch = config.branch || details.defaultBranch || BRANCH;
  // A server that answers a stranger lets anyone who can reach it read the copy.
  config.private = await inspectRemote(details.url, null, false).then(
    () => false,
    () => true,
  );
  return details.branches;
}

function nameRepo(config: SyncConfig): void {
  const page = (config.remoteUrl ?? "").replace(/\.git$/, "");
  const parts = new URL(page).pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  config.repo = parts.pop() ?? null;
  config.owner = parts.join("/");
  config.htmlUrl = page;
}

/** A loop, because a pattern is slow on a long run of slashes. */
function withoutTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end -= 1;
  return text.slice(0, end);
}

function assertServerUrl(raw: string, allowHttp: boolean): string {
  const text = withoutTrailingSlashes(raw.trim());
  if (/^(ssh:|git:|git@)/i.test(text)) {
    throw httpFail(400, "Use the HTTPS address of the repository. NerdGram does not connect over SSH.", "invalid");
  }
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw httpFail(400, "Enter the full address of the repository, such as https://git.example.com/team/diagrams.git.", "invalid");
  }
  assertCleanRemoteUrl(text);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.search || url.pathname.length < 2) {
    throw httpFail(400, "Enter the full address of the repository, such as https://git.example.com/team/diagrams.git.", "invalid");
  }
  if (url.protocol === "http:" && !allowHttp && !isLoopbackBindHost(url.hostname)) {
    throw httpFail(
      400,
      `${url.host} is an http:// address, so the token and your documents would travel unencrypted. Use https://, or confirm that you accept this. From the terminal, pass --allow-http.`,
      "insecure_http",
    );
  }
  return withoutTrailingSlashes(url.href);
}

/** An empty branch means the repository's default one. */
function assertBranch(raw: string): string {
  const branch = raw.trim();
  if (!branch) return "";
  if (!/^[A-Za-z0-9_][A-Za-z0-9._/-]{0,199}$/.test(branch) || /\.\.|\/\/|\/\.|\/$|\.$|\.lock(\/|$)/.test(branch)) {
    throw httpFail(400, "That branch name is not valid.", "invalid");
  }
  return branch;
}

function assertUsername(raw: string): string | null {
  const username = raw.trim();
  if (!username) return null;
  // A colon ends the user name in the header Git sends.
  if (username.length > 200 || /[:\u0000-\u001f\u007f]/.test(username)) {
    throw httpFail(400, "That user name is not valid.", "invalid");
  }
  return username;
}

function assertServerClientId(raw: string): string {
  const id = raw.trim();
  if (!CLIENT_ID_RE.test(id) || /^(gh[pousr]_|github_pat_|gl[a-z]+-)/.test(id)) {
    throw httpFail(400, `That client ID is not valid. Copy it from the application on your Git server. ${SYNC_DOCS_TEXT}`, "invalid_client");
  }
  return id;
}

export async function connectRepo(input: {
  name?: string;
  private?: boolean;
  confirmNonEmpty?: boolean;
  /** Tool documents too. Defaults to true. */
  documents?: boolean;
  /** False when the TCP peer is not the machine that runs NerdGram. */
  local?: boolean;
}): Promise<SyncStatus> {
  return exclusive(async () => {
    try {
      return await connectRepoBody(input);
    } catch (err) {
      const failure = asFailure(err);
      if (failure.code !== "repo_not_empty") {
        memoryError = failure;
        logSyncFailure(failure);
      }
      throw err;
    }
  });
}

async function connectRepoBody(input: {
  name?: string;
  private?: boolean;
  confirmNonEmpty?: boolean;
  documents?: boolean;
  local?: boolean;
}): Promise<SyncStatus> {
  const config = await loadConfig();
  if (config.provider === "git") return connectServerRepo(config, input);
  const { owner, name } = parseRepoName(input.name?.trim() || DEFAULT_REPO_NAME);
  const refuseOther = (login: string | null) => {
    const blocked = remoteSyncConnectError({
      local: input.local !== false,
      configuredOwner: config.owner,
      configuredRepo: config.repo,
      requestedOwner: owner ?? login,
      requestedName: name,
      requestedPrivate: input.private,
    });
    if (blocked) throw httpFail(403, blocked, "local_only");
  };
  refuseOther(config.login ?? config.owner);
  const isPrivate = input.private !== false;
  config.documents = input.documents !== false;
  const synced = filterOf(config);
    const auth = await requireToken();
    const user = await getAuthenticatedUser(auth.token);
    // The token can belong to another account than the one saved here.
    refuseOther(user.login);
    config.login = user.login;
    config.accountId = user.id;
    accountCheckedFor = auth.token;
    let repo: GithubRepo;
    let created = false;
    if (owner) {
      const existing = await getRepo(auth.token, owner, name);
      if (!existing) {
        throw httpFail(
          404,
          `${owner}/${name} does not exist on GitHub, or ${user.login} cannot see it. Nothing was created. Check the name, and that this account has access. An organization may have to approve your OAuth app first.`,
          "repo_missing",
        );
      }
      await assertUsableRepo(auth.token, existing, user.login, config, input, true);
      repo = existing;
    } else {
      try {
        repo = await createUserRepo(auth.token, name, isPrivate);
        created = true;
      } catch (err) {
        if (asFailure(err).code !== "name_taken") throw err;
        const existing = await getRepo(auth.token, user.login, name);
        if (!existing) throw err;
        await assertUsableRepo(auth.token, existing, user.login, config, input, false);
        repo = existing;
      }
    }
    const mirror = mirrorPath();
    const combine = !created && !(await repoIsEmpty(auth.token, repo.owner, repo.name));
    try {
      // The local files start their own history. With no shared commit, the
      // merge below treats every file as new on both sides, so neither side
      // can delete the other's files.
      await initMirror(mirror, repo.cloneUrl);
      await copyDataToMirror(ensureDataRoot(), mirror, synced);
      await commitMirror(mirror, "Initial import of the NerdGram library", synced, commitAuthor(config));
      if (repo.cloneUrl.startsWith("http://") || repo.cloneUrl.startsWith("https://")) {
        const seen = await getRepo(auth.token, repo.owner, repo.name);
        if (!seen) throw httpFail(404, "That GitHub repository was not found.", "repo_missing");
      }
      if (combine) {
        await fetchRemote(mirror);
      } else {
        await pushBranch(mirror);
        await setDefaultBranch(auth.token, repo.owner, repo.name, BRANCH).catch(() => undefined);
      }
    } catch (err) {
      await fsp.rm(mirror, { recursive: true, force: true }).catch(() => undefined);
      config.enabled = false;
      config.owner = repo.owner;
      config.repo = repo.name;
      config.htmlUrl = repo.htmlUrl;
      config.private = repo.private;
      config.remoteUrl = null;
      config.login = user.login;
      await saveConfig(config);
      const failure = asFailure(err);
      const createdNote = created
        ? ` GitHub created ${repo.owner}/${repo.name}, but the first push did not finish, so sync is not on. The repository is still in your account.`
        : "";
      throw httpFail(
        failure.status,
        `Sync is not on.${createdNote} Your files were not changed. ${failure.message}`.replace(/\s+/g, " ").trim(),
        failure.code,
      );
    }
    config.enabled = true;
    config.login = user.login;
    config.owner = repo.owner;
    config.repo = repo.name;
    config.private = repo.private;
    config.htmlUrl = repo.htmlUrl;
    config.remoteUrl = repo.cloneUrl;
    config.branch = BRANCH;
    config.lastPushedOid = combine ? null : await headOid(mirror);
    config.lastSyncAt = combine ? null : new Date().toISOString();
    config.ahead = 0;
    config.behind = 0;
    await saveConfig(config);
    await clearConflicts();
    memoryError = null;
    // First, so a pull that stops on an error is tried again.
    ensureLoops();
    if (combine) await pullLocked(config);
    return publicStatus();
}

/** Refuse a repository that exists but cannot or should not be used, before anything is copied. */
async function assertUsableRepo(
  token: string,
  repo: GithubRepo,
  login: string,
  config: SyncConfig,
  input: { private?: boolean; confirmNonEmpty?: boolean; local?: boolean },
  named: boolean,
): Promise<void> {
  const full = `${repo.owner}/${repo.name}`;
  if (repo.archived) {
    throw httpFail(403, `${full} is archived on GitHub, so nothing can be sent to it. Unarchive it, or choose another repository.`, "push_rejected");
  }
  if (!repo.canPush) {
    throw httpFail(403, `${login} can read ${full} but cannot push to it. Ask its owner for write access. Nothing was copied.`, "push_rejected");
  }
  const configured = config.repo !== null && `${config.owner}/${config.repo}`.toLowerCase() === full.toLowerCase();
  if (!repo.private && !configured) {
    if (input.local === false) {
      throw httpFail(
        403,
        `${full} is public. A browser on another machine can only use a private repository. Open Settings on the NerdGram machine, or run nerdgram sync connect there.`,
        "local_only",
      );
    }
    if (named && input.private !== false) {
      throw httpFail(
        409,
        `${full} is public, so anyone can read what NerdGram sends to it. To use it anyway, clear Private repository in Settings, or pass --public from the terminal.`,
        "repo_public",
      );
    }
  }
  if (input.confirmNonEmpty === true || (await repoIsEmpty(token, repo.owner, repo.name))) return;
  throw httpFail(
    409,
    `The repository ${full} already has commits. NerdGram will not use it unless you confirm. In Settings, check the box. From the terminal, pass --confirm-non-empty. Confirming combines the two: files only on GitHub are copied to this computer, and files only on this computer are added to GitHub. When both have a different file with the same name, you choose. Nothing is force-pushed.`,
    "repo_not_empty",
    { htmlUrl: repo.htmlUrl, repo: full },
  );
}

/** Start copying to the repository `connectServer` signed in to. */
async function connectServerRepo(
  config: SyncConfig,
  input: { confirmNonEmpty?: boolean; documents?: boolean; local?: boolean },
): Promise<SyncStatus> {
  if (config.enabled) throw httpFail(409, `Sync is already on with ${place()}.`, "invalid");
  const token = await ensureAccessToken();
  if (!token || !config.remoteUrl) throw httpFail(401, "Sign in to the Git server first.", "not_connected");
  const branches = await readServerDetails(config, token);
  if (input.local === false && !config.private) {
    throw httpFail(
      403,
      "Anyone can read this repository without signing in. Open Settings on the NerdGram machine, or run nerdgram sync connect there, to use it.",
      "local_only",
    );
  }
  const combine = branches.includes(config.branch);
  if (combine && input.confirmNonEmpty !== true) {
    throw httpFail(
      409,
      `The branch ${config.branch} on ${place()} already has commits. NerdGram will not use it unless you confirm. In Settings, check the box. From the terminal, pass --confirm-non-empty. Confirming combines the two: files only on the server are copied to this computer, and files only on this computer are added to the server. When both have a different file with the same name, you choose. Nothing is force-pushed.`,
      "repo_not_empty",
      { htmlUrl: config.htmlUrl, repo: [config.owner, config.repo].filter(Boolean).join("/") },
    );
  }
  config.documents = input.documents !== false;
  const synced = filterOf(config);
  const mirror = mirrorPath();
  try {
    await initMirror(mirror, config.remoteUrl, config.branch);
    await copyDataToMirror(ensureDataRoot(), mirror, synced);
    await commitMirror(mirror, "Initial import of the NerdGram library", synced, commitAuthor(config));
    if (combine) await fetchRemote(mirror);
    else await pushBranch(mirror);
  } catch (err) {
    await fsp.rm(mirror, { recursive: true, force: true }).catch(() => undefined);
    const failure = asFailure(err);
    throw httpFail(failure.status, `Sync is not on. Your files were not changed. ${failure.message}`, failure.code);
  }
  config.enabled = true;
  config.lastPushedOid = combine ? null : await headOid(mirror);
  config.lastSyncAt = combine ? null : new Date().toISOString();
  await saveConfig(config);
  await clearConflicts();
  memoryError = null;
  ensureLoops();
  if (combine) await pullLocked(config);
  return publicStatus();
}

export async function syncNow(): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    await pushLocal(config, true);
    return publicStatus();
  });
}

export async function pullFromRemote(): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    await pushLocal(config, false);
    const fresh = await loadConfig();
    if (!fresh.enabled) return publicStatus();
    await pullLocked(fresh);
    return publicStatus();
  });
}

export async function resolveConflicts(choices: { path: string; choice: SyncChoice }[]): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    const file = await loadConflicts();
    if (!file || file.conflicts.length === 0) {
      throw httpFail(409, "There are no conflicts to resolve.", "invalid");
    }
    const byPath = new Map(file.conflicts.map((conflict) => [conflict.path, conflict]));
    for (const choice of choices) {
      const conflict = byPath.get(choice.path);
      if (!conflict) throw httpFail(400, "That path is not in the conflict list.", "invalid");
      if (choice.choice !== "local" && choice.choice !== "remote" && choice.choice !== "both") {
        throw httpFail(400, "Choose local, remote, or both.", "invalid");
      }
      if (choice.choice === "remote" && (await isLocked(conflict.localPath ?? conflict.path))) {
        throw httpFail(
          423,
          `This file is open in an editor. Close it before replacing it with the ${place()} copy.`,
          "locked",
          { path: conflict.path },
        );
      }
      if (choice.choice === "both" && conflict.remoteContent == null) {
        throw httpFail(400, `The file was deleted on ${place()}, so there is no second copy to keep.`, "invalid");
      }
    }
    await withoutSyncNotes(async () => {
      for (const choice of choices) {
        const conflict = byPath.get(choice.path);
        if (!conflict) continue;
        if (choice.choice === "local") continue;
        if (choice.choice === "remote") {
          if (conflict.remoteContent == null) await deleteWorkspaceFile(conflict.path);
          else await writeWorkspaceFile(conflict.path, conflict.remoteContent, { force: true });
          if (conflict.remoteContent != null && conflict.path.toLowerCase().endsWith(".mmd")) await invalidateDiagram(conflict.path);
          continue;
        }
        const desired = remoteCopyPath(conflict.path, config);
        const taken = async (candidate: string) => pathExists(resolveSafePath(candidate));
        const dest = await resolveAvailablePath(desired, taken);
        await writeWorkspaceFile(dest, conflict.remoteContent ?? "", {});
        if (dest.toLowerCase().endsWith(".mmd")) await invalidateDiagram(dest);
      }
    });
    const remaining = file.conflicts.filter((conflict) => !choices.some((choice) => choice.path === conflict.path));
    const resolved = [...new Set([...(file.resolved ?? []), ...choices.map((choice) => choice.path)])];
    if (remaining.length > 0) {
      await saveConflicts({ ...file, conflicts: remaining, resolved });
      return publicStatus();
    }
    // The pull stopped before it applied anything, so the rest of it runs now.
    await mergeRemote(config, file.remoteOid, new Set(resolved));
    return publicStatus();
  });
}

export async function disableSync(confirm: boolean): Promise<SyncStatus & {
  disconnected: boolean;
  repoRemains: boolean;
  grantRevoked: boolean;
  revokeUrl: string;
}> {
  if (confirm !== true) {
    const kept = (await loadConfig()).provider === "git" ? `The repository on ${place()} is not deleted.` : "The GitHub repository is not deleted.";
    throw httpFail(
      400,
      `Disconnecting removes the local mirror and the saved authorization on this computer. ${kept} Confirm to continue.`,
      "invalid",
    );
  }
  return exclusive(async () => {
    deviceGeneration += 1;
    device = null;
    holdPlace(null);
    stopLoops();
    // Before the token goes, so the server still accepts it.
    await withdrawOpenNote(true);
    const config = await loadConfig();
    const mirror = mirrorPath();
    const dataRoot = path.resolve(ensureDataRoot());
    const resolvedMirror = path.resolve(mirror);
    if (resolvedMirror !== dataRoot) {
      await fsp.rm(resolvedMirror, { recursive: true, force: true });
    }
    const auth = await readToken();
    const client = clientIdOf(config);
    let grantRevoked = false;
    if (config.provider === "github" && auth.token && client.id && auth.source === "file") {
      try {
        grantRevoked = await revokeGrant(client.id, auth.token);
      } catch {
        grantRevoked = false;
      }
    }
    await deleteStoredToken();
    await clearConflicts();
    await removePrivateFile(configPath());
    const metaLeft = await fsp.readdir(getMetaPath()).catch(() => null);
    if (metaLeft && metaLeft.length === 0) await fsp.rmdir(getMetaPath()).catch(() => undefined);
    summaries = [];
    structuralPending = false;
    memoryError = null;
    const status = await publicStatus();
    return {
      ...status,
      disconnected: true,
      repoRemains: true,
      grantRevoked,
      revokeUrl: config.provider === "github" ? GITHUB_GRANT_SETTINGS_URL : "",
    };
  });
}

/**
 * Turn automatic pull on or off. It has no timer of its own: every sync looks
 * for changes on the server, and this decides whether they are brought in.
 */
export async function setAutoPull(on: boolean): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    if (config.autoPull === on) return publicStatus();
    config.autoPull = on;
    await saveConfig(config);
    if (on) {
      await pushLocal(config, true);
      openFilesChanged();
      return publicStatus();
    }
    await withdrawOpenNote();
    waitingFor = [];
    if (config.behind > 0 && !memoryError) memoryError = await behindFailure();
    return publicStatus();
  });
}

/**
 * Turn open file warnings on or off. They need automatic pull: without it, a
 * file that a teammate has closed looks safe while this computer still has the
 * old copy.
 */
export async function setOpenWarnings(on: boolean): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    if (on && !config.autoPull) {
      throw httpFail(409, "Turn on automatic pull first. Without it, this computer can have an old copy of a file that a teammate has closed.", "invalid");
    }
    if (config.openWarnings === on) return publicStatus();
    config.openWarnings = on;
    await saveConfig(config);
    if (on) openFilesChanged();
    else await withdrawOpenNote();
    return publicStatus();
  });
}

/**
 * Turn tool documents on or off. Turning them off leaves the copies already on
 * GitHub as they are. Turning them on compares them with GitHub first, so an
 * older local copy never replaces a newer one there.
 */
export async function setDocuments(include: boolean, local = true): Promise<SyncStatus> {
  return exclusive(async () => {
    const config = await loadConfig();
    if (!config.enabled) throw httpFail(409, "Sync is not on.", "invalid");
    if (include && !config.private && !local) {
      throw httpFail(
        403,
        "This repository is public. Tool documents can only be added to it from the NerdGram machine, with Settings or nerdgram sync documents on.",
        "local_only",
      );
    }
    if (config.documents === include) return publicStatus();
    if (!include) {
      config.documents = false;
      await saveConfig(config);
      openFilesChanged();
      const mirror = mirrorPath();
      const local = await headOid(mirror);
      if (config.remoteUrl && local !== (await remoteOid(mirror))) {
        // A commit that has not been pushed can hold tool documents. Drop it, so they are never uploaded.
        await initMirror(mirror, config.remoteUrl, config.branch);
        await clearConflicts();
        memoryError = null;
        await pushLocal(config, false);
        await pullLocked(config);
      }
      return publicStatus();
    }
    await pushLocal(config, false);
    await pullLocked(config);
    if (memoryError) throw httpFail(409, `Finish the current sync first. ${memoryError.message}`, memoryError.code);
    if (waitingFor.length > 0) {
      throw httpFail(409, `Finish the current sync first. ${waitingFor[0]} is open in an editor, and ${place()} has a newer version. Close it, then try again.`, "locked");
    }
    const next = await loadConfig();
    next.documents = true;
    await saveConfig(next);
    openFilesChanged();
    const mirror = mirrorPath();
    const head = await remoteOid(mirror);
    const onGithub = head ? await readUserFilesAt(mirror, head, syncFilter(true)) : new Map<string, string>();
    if (hasToolDocument(onGithub)) {
      // Start the mirror again. With no shared commit, both sides count as new and neither can delete the other's.
      await initMirror(mirror, next.remoteUrl ?? "", next.branch);
      await pushLocal(next, false);
      await pullLocked(next);
    } else {
      await pushLocal(next, true);
    }
    return publicStatus();
  });
}

/**
 * Ask GitHub which account signs the commits, when a connection from an older
 * release has no account number or the token comes from the environment and can
 * have changed. A failure is left for the sync itself to report.
 */
async function learnAccount(config: SyncConfig): Promise<void> {
  if (config.provider !== "github") return;
  const auth = await readToken();
  if (!auth.token || auth.token === accountCheckedFor) return;
  if (config.accountId != null && auth.source !== "env") return;
  try {
    const user = await getAuthenticatedUser(auth.token);
    accountCheckedFor = auth.token;
    if (user.login === config.login && user.id === config.accountId) return;
    config.login = user.login;
    config.accountId = user.id;
    await saveConfig(config);
  } catch (err) {
    const { code } = asFailure(err);
    if (code !== "offline" && code !== "rate_limit") accountCheckedFor = auth.token;
  }
}

async function pushLocal(config: SyncConfig, push: boolean): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const mirror = mirrorPath();
  await rebuildMissingMirror(mirror, config);
  const synced = filterOf(config);
  const changed = await copyDataToMirror(ensureDataRoot(), mirror, synced);
  await learnAccount(config);
  await commitMirror(mirror, commitMessage(changed), synced, commitAuthor(config));
  if (!push) return;
  try {
    await probeIfHttp(config);
    await fetchRemote(mirror);
  } catch (err) {
    const failure = asFailure(err);
    memoryError = failure;
    const head = await headOid(mirror);
    config.ahead = head && head !== config.lastPushedOid ? 1 : 0;
    await saveConfig(config);
    logSyncFailure(failure);
    return;
  }
  const compared = await compare(mirror);
  config.ahead = compared.ahead;
  config.behind = compared.behind;
  await saveConfig(config);
  if (compared.remote && compared.behind > 0) {
    if (config.autoPull) {
      await mergeFetched(config, compared.remote);
      return;
    }
    memoryError = await behindFailure();
    logSyncFailure(memoryError);
    return;
  }
  // Nothing is left to bring in, so an earlier wait or conflict is over.
  if (config.autoPull) await clearConflicts();
  await pushIfForward(config);
}

async function pullLocked(config: SyncConfig): Promise<void> {
  const mirror = mirrorPath();
  try {
    await probeIfHttp(config);
    await fetchRemote(mirror);
  } catch (err) {
    memoryError = asFailure(err);
    logSyncFailure(memoryError);
    return;
  }
  const compared = await compare(mirror);
  config.ahead = compared.ahead;
  config.behind = compared.behind;
  await saveConfig(config);
  if (!compared.remote || compared.behind === 0) {
    await clearConflicts();
    // Nothing to bring in. Send what is waiting, so a push that failed before is tried again and not reported as done.
    await pushIfForward(config);
    return;
  }
  await mergeFetched(config, compared.remote);
}

/** Merge a commit that was just fetched, with the choices already made for it. */
async function mergeFetched(config: SyncConfig, remoteCommit: string): Promise<void> {
  await mergeRemote(config, remoteCommit, new Set(await choicesStillValid(config, remoteCommit)));
}

/** A choice holds until the server changes that file again. A newer commit to another file does not undo it. */
async function choicesStillValid(config: SyncConfig, remoteCommit: string): Promise<string[]> {
  const earlier = await loadConflicts();
  const resolved = earlier?.resolved ?? [];
  if (!earlier || resolved.length === 0 || earlier.remoteOid === remoteCommit) return resolved;
  try {
    const synced = filterOf(config);
    const before = await readUserFilesAt(mirrorPath(), earlier.remoteOid, synced);
    const now = await readUserFilesAt(mirrorPath(), remoteCommit, synced);
    return resolved.filter((filePath) => before.get(filePath) === now.get(filePath));
  } catch {
    return [];
  }
}

/**
 * Bring one GitHub commit into the workspace, then push the result. Nothing is
 * written while a conflict is open. `resolved` names files the person has
 * already chosen, which keep the content they have now. An automatic pull also
 * waits, without a conflict, for a changed file that is only open in an editor.
 */
async function mergeRemote(config: SyncConfig, remoteCommit: string, resolved: ReadonlySet<string>): Promise<void> {
  const mirror = mirrorPath();
  const synced = filterOf(config);
  const localCommit = await headOid(mirror);
  const base = localCommit ? await mergeBase(mirror, localCommit, remoteCommit) : null;
  const agreedFiles = base ? await readUserFilesAt(mirror, base, synced) : new Map<string, string>();
  const remoteFiles = await readUserFilesAt(mirror, remoteCommit, synced);
  const listed = await listUserFilesDetailed(ensureDataRoot(), synced);
  const nameKey = await folderNameKey();
  const clash = nameKey ? findNameClash(remoteFiles.keys(), nameKey) : null;
  if (clash) {
    memoryError = asFailure(
      httpFail(
        409,
        `${place()} has both ${clash[0]} and ${clash[1]}. This computer treats them as one file, so nothing was changed. Rename one of them on ${place()} or on another computer, then pull again.`,
        "name_clash",
      ),
    );
    logSyncFailure(memoryError);
    return;
  }
  const spelling: Respelling = nameKey
    ? respell([...listed.files.keys(), ...listed.unreadable.map((item) => item.path)], agreedFiles.keys(), remoteFiles.keys(), nameKey)
    : { files: new Map(), steps: [] };
  const nameOf = (filePath: string) => spelling.files.get(filePath) ?? filePath;
  const baseFiles = respellKeys(agreedFiles, spelling.files);
  const localFiles = respellKeys(listed.files, spelling.files);
  const unreadable = listed.unreadable.find((item) => remoteFiles.get(nameOf(item.path)) !== baseFiles.get(nameOf(item.path)));
  if (unreadable) {
    memoryError = asFailure(
      httpFail(
        409,
        `${place()} changed ${unreadable.path}, but NerdGram cannot read that file on this computer. Nothing was changed. Fix the file's permissions, then pull again.`,
        "unreadable",
      ),
    );
    logSyncFailure(memoryError);
    return;
  }
  const skip = new Set([...listed.unreadable.map((item) => nameOf(item.path)), ...resolved]);
  const oldNames = new Map([...spelling.files].map(([from, to]) => [to, from]));
  const plan = await planMerge(baseFiles, localFiles, remoteFiles, skip, config.autoPull, oldNames);
  waitingFor = [];
  if (plan.conflicts.length > 0) {
    await saveConflicts({
      remoteOid: remoteCommit,
      localOid: localCommit,
      conflicts: plan.conflicts,
      resolved: [...resolved],
    });
    memoryError = await behindFailure();
    return;
  }
  if (plan.waiting.length > 0) {
    await saveConflicts({ remoteOid: remoteCommit, localOid: localCommit, conflicts: [], resolved: [...resolved] });
    waitingFor = plan.waiting;
    memoryError = null;
    return;
  }
  await learnAccount(config);
  await captureDiagramSightings();
  await withoutSyncNotes(async () => {
    for (const step of spelling.steps) await respellItem(step.from, step.to);
    await withoutSightingNotes(async () => {
      await applyPlan(plan.actions);
    });
    await captureDiagramSightings();
    const afterListed = await listUserFilesDetailed(ensureDataRoot(), synced);
    for (const item of afterListed.unreadable) remoteFiles.delete(item.path);
    const same = mapsEqual(afterListed.files, remoteFiles);
    // With no shared commit, matching files mean this computer has nothing to add.
    const nothingToAdd = !localCommit || !base || (await isAncestor(mirror, localCommit, remoteCommit));
    if (same && nothingToAdd) {
      await moveBranchTo(mirror, remoteCommit);
    } else {
      await copyDataToMirror(ensureDataRoot(), mirror, synced);
      await keepOtherFiles(mirror, remoteCommit, synced);
      const parents = localCommit ? [localCommit, remoteCommit] : [remoteCommit];
      await commitMirror(mirror, `Merge ${place()} changes`, synced, commitAuthor(config), parents);
    }
  });
  await clearConflicts();
  memoryError = null;
  const merged = await loadConfig();
  if (plan.actions.some((action) => action.type !== "invalidate")) merged.lastPullAt = new Date().toISOString();
  await pushIfForward(merged);
  await discardCleanNotes();
}

async function behindFailure(): Promise<Failure> {
  const open = (await loadConflicts())?.conflicts.length ?? 0;
  return asFailure(
    open > 0
      ? httpFail(
          409,
          `The same file changed on ${place()} and on this computer, or is open in an editor. Choose which copy to keep. NerdGram did not force-push.`,
          "conflicts",
        )
      : httpFail(
          409,
          `${place()} has changes that are not on this computer yet. Pull to bring them in. NerdGram did not force-push.`,
          "not_fast_forward",
        ),
  );
}

/**
 * The mirror is a hidden cache, so a backup or a cleanup can leave it out.
 * Start a new one. The next pull compares every file with GitHub again.
 */
async function rebuildMissingMirror(mirror: string, config: SyncConfig): Promise<void> {
  if (!config.remoteUrl || (await headOid(mirror))) return;
  const left = await fsp.readdir(mirror).catch(() => []);
  if (left.length > 0) return;
  await initMirror(mirror, config.remoteUrl, config.branch);
}

async function pushIfForward(config: SyncConfig): Promise<void> {
  const mirror = mirrorPath();
  let compared: Awaited<ReturnType<typeof compare>>;
  try {
    await probeIfHttp(config);
    await fetchRemote(mirror);
    compared = await compare(mirror);
  } catch (err) {
    memoryError = asFailure(err);
    logSyncFailure(memoryError);
    await saveConfig(config);
    return;
  }
  config.ahead = compared.ahead;
  config.behind = compared.behind;
  if (compared.behind > 0) {
    if (config.autoPull) {
      // Someone else sent a change just now. The next sync brings it in.
      memoryError = null;
      await saveConfig(config);
      return;
    }
    memoryError = await behindFailure();
    await saveConfig(config);
    logSyncFailure(memoryError);
    return;
  }
  const head = await headOid(mirror);
  if (head && compared.remote === head) {
    config.lastPushedOid = head;
    config.lastSyncAt = new Date().toISOString();
    config.ahead = 0;
    config.behind = 0;
    memoryError = null;
    await saveConfig(config);
    return;
  }
  try {
    await pushBranch(mirror);
  } catch (err) {
    memoryError = asFailure(err);
    await saveConfig(config);
    logSyncFailure(memoryError);
    return;
  }
  const pushed = await headOid(mirror);
  config.lastPushedOid = pushed;
  config.lastSyncAt = new Date().toISOString();
  config.ahead = 0;
  config.behind = 0;
  memoryError = null;
  await saveConfig(config);
}

type MergeAction =
  | { type: "write"; path: string; content: string; local: string | null }
  | { type: "delete"; path: string; local: string | null }
  | { type: "invalidate"; path: string };

async function planMerge(
  base: Map<string, string>,
  local: Map<string, string>,
  remote: Map<string, string>,
  hold: ReadonlySet<string>,
  waitForOpen: boolean,
  /** Files about to take the server's spelling, with the name they have now. */
  oldNames: ReadonlyMap<string, string>,
): Promise<{ actions: MergeAction[]; conflicts: StoredConflict[]; waiting: string[] }> {
  const paths = new Set([...base.keys(), ...local.keys(), ...remote.keys()]);
  const actions: MergeAction[] = [];
  const conflicts: StoredConflict[] = [];
  const waiting: string[] = [];
  // One missing document is an ordinary delete, and Trash keeps it. Several at once is what an older release does.
  const documentsGone = [...base.keys()].filter((name) => toolDocumentKind(name)).length > 1 && !hasToolDocument(remote);
  for (const filePath of [...paths].sort()) {
    const baseContent = base.get(filePath) ?? null;
    const localContent = local.get(filePath) ?? null;
    const remoteContent = remote.get(filePath) ?? null;
    const localPath = oldNames.get(filePath);
    const nameOnly = hold.has(filePath) || localContent === remoteContent || remoteContent === baseContent;
    if (localPath !== undefined && nameOnly && (await isLocked(localPath))) {
      // Only the name changes, and an open editor would lose the file. There is nothing to choose.
      waiting.push(localPath);
      continue;
    }
    if (hold.has(filePath)) continue;
    if (localContent === remoteContent) {
      if (remoteContent !== baseContent && localContent !== null) {
        actions.push({ type: "invalidate", path: filePath });
      }
      continue;
    }
    if (remoteContent === baseContent) continue;
    if (localContent === baseContent) {
      if (await isLocked(localPath ?? filePath)) {
        if (waitForOpen) waiting.push(localPath ?? filePath);
        else conflicts.push({ path: filePath, reason: "locked", locked: true, localContent, remoteContent, localPath });
        continue;
      }
      const kind = toolDocumentKind(filePath);
      if (kind && remoteContent === null && documentsGone) {
        conflicts.push({ path: filePath, reason: "documents_missing", locked: false, localContent, remoteContent });
        continue;
      }
      if (kind && remoteContent !== null && localContent !== null && !isReadableDocument(kind, remoteContent) && isReadableDocument(kind, localContent)) {
        conflicts.push({ path: filePath, reason: "damaged", locked: false, localContent, remoteContent });
        continue;
      }
      if (remoteContent === null) actions.push({ type: "delete", path: filePath, local: localContent });
      else actions.push({ type: "write", path: filePath, content: remoteContent, local: localContent });
      continue;
    }
    const locked = localContent !== null && (await isLocked(localPath ?? filePath));
    const reason = remoteContent === null ? "remote_deleted" : localContent === null ? "local_deleted" : "both_changed";
    conflicts.push({
      path: filePath,
      reason: locked ? "locked" : reason,
      locked,
      localContent,
      remoteContent,
      localPath,
    });
  }
  return { actions, conflicts, waiting };
}

function hasToolDocument(files: Map<string, string>): boolean {
  for (const filePath of files.keys()) if (toolDocumentKind(filePath)) return true;
  return false;
}

/** Stop when a file was saved after the plan was made, so a pull never replaces text it has not compared. */
async function assertUnchanged(relativePath: string, planned: string | null): Promise<void> {
  const current = await fsp.readFile(resolveSafePath(relativePath), "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return null;
    throw err;
  });
  if (current === planned) return;
  throw httpFail(409, `${relativePath} changed on this computer during the pull, so the pull stopped. Your change is kept. Pull again.`, "changed_during_pull");
}

async function applyPlan(actions: MergeAction[]): Promise<void> {
  await withoutSyncNotes(async () => {
    for (const action of actions) {
      if (action.type !== "invalidate") await assertUnchanged(action.path, action.local);
      if (action.type === "delete") {
        await deleteWorkspaceFile(action.path);
        continue;
      }
      if (action.type === "write") {
        if (isDataFile(action.path) || toolDocumentKind(action.path)) {
          await writeWorkspaceFile(action.path, action.content);
          continue;
        }
        let expectedHash: string | undefined;
        try {
          expectedHash = (await readFile(action.path)).hash;
        } catch (err) {
          if (!isMissing(err)) throw err;
        }
        await writeFile(action.path, action.content, expectedHash ? { expectedHash } : {});
        await invalidateDiagram(action.path);
        continue;
      }
      await invalidateDiagram(action.path);
    }
  });
}

async function invalidateDiagram(relativePath: string): Promise<void> {
  const { invalidateDiagramLint } = await import("../diagramLintCache.js");
  invalidateDiagramLint([relativePath]);
  await dropThumbnail(relativePath);
  const search = await import("../search.js");
  await search.removeSearchEntries(relativePath, false);
  try {
    const now = new Date();
    await fsp.utimes(resolveSafePath(relativePath), now, now);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw err;
  }
}

async function compare(dir: string): Promise<{
  local: string | null;
  remote: string | null;
  base: string | null;
  ahead: number;
  behind: number;
}> {
  const local = await headOid(dir);
  const remote = await remoteOid(dir);
  if (!local || !remote) return { local, remote, base: null, ahead: local && local !== remote ? 1 : 0, behind: 0 };
  if (local === remote) return { local, remote, base: local, ahead: 0, behind: 0 };
  const base = await mergeBase(dir, local, remote);
  if (!base) return { local, remote, base: null, ahead: 1, behind: 1 };
  if (base === remote) return { local, remote, base, ahead: 1, behind: 0 };
  if (base === local) return { local, remote, base, ahead: 0, behind: 1 };
  return { local, remote, base, ahead: 1, behind: 1 };
}

function commitMessage(changed: string[]): string {
  const named = summaries.filter((summary) => summary.trim().length > 0);
  summaries = [];
  structuralPending = false;
  if (named.length === 1) return named[0] ?? "Update library";
  if (named.length > 1 && named.length <= 4) return named.join("; ");
  if (named.length > 4) return `Update ${named.length} files`;
  if (changed.length === 1) return `Update ${changed[0]}`;
  if (changed.length > 1 && changed.length <= 3) return `Update ${changed.join(", ")}`;
  if (changed.length > 3) {
    return `Update ${changed.slice(0, 3).join(", ")} and ${changed.length - 3} more`;
  }
  return "Update library";
}

/** The sign-in problem, the last sync problem, or a reason the saved token cannot be used. */
async function currentError(): Promise<SyncStatus["error"]> {
  if (device?.phase === "error" && device.error) {
    const { code, message } = device.error;
    return { code, message, docsUrl: code === "invalid_client" || code === "device_flow_disabled" ? SYNC_DOCS_URL : undefined };
  }
  if (memoryError) return { code: memoryError.code, message: memoryError.message, docsUrl: memoryError.docsUrl };
  const blocked = await authorizationBlock();
  return blocked ? { code: blocked.code, message: blocked.message, docsUrl: SYNC_DOCS_URL } : null;
}

async function publicStatus(): Promise<SyncStatus> {
  const config = await loadConfig();
  const client = clientIdOf(config);
  const auth = await readToken();
  const conflicts = await loadConflicts();
  const pending = await hasPending(config);
  const deviceView =
    device && device.phase === "pending"
      ? {
          userCode: device.userCode,
          verificationUri: device.verificationUri,
          expiresAt: new Date(device.expiresAt).toISOString(),
        }
      : null;
  const error = await currentError();
  return {
    enabled: config.enabled,
    unfinished: setupUnfinished(config, auth.source),
    provider: config.provider,
    place: place(),
    server:
      config.provider === "git" && config.remoteUrl
        ? { url: config.remoteUrl, branch: config.branch, signIn: config.signIn ?? "token", username: config.username, commitName: config.commitName, commitEmail: config.commitEmail }
        : null,
    login: config.login,
    commitAuthor: auth.source ? commitAuthor(config) : null,
    clientId: client.id,
    clientIdSource: client.source,
    tokenSource: auth.source,
    repo:
      config.repo && (config.owner || config.provider === "git")
        ? {
            owner: config.owner ?? "",
            name: config.repo,
            private: config.private,
            htmlUrl: config.htmlUrl || `https://github.com/${config.owner}/${config.repo}`,
          }
        : null,
    documents: config.documents,
    documentsLeftOut: config.enabled && config.documents !== true ? await countToolDocuments(ensureDataRoot()) : 0,
    autoPull: config.autoPull,
    openWarnings: config.openWarnings,
    openElsewhere: openElsewhere(config),
    network,
    waiting: waitingFor,
    lastSyncAt: config.lastSyncAt,
    lastPullAt: config.lastPullAt,
    pending,
    ahead: config.ahead,
    behind: config.behind,
    idleMs: idleMs(),
    syncing: active > 0,
    error,
    conflicts: await Promise.all((conflicts?.conflicts ?? []).map(async (conflict) => {
      const [localPreview, remotePreview] = previewPair(conflict.path, conflict.localContent, conflict.remoteContent);
      return { path: conflict.path, reason: conflict.reason, locked: conflict.locked && (await isLocked(conflict.localPath ?? conflict.path)), localPreview, remotePreview };
    })),
    device: deviceView,
    docsUrl: SYNC_DOCS_URL,
    docsGuide: SYNC_DOCS_GUIDE,
    mirror: process.env.NERDGRAM_SYNC_MIRROR?.trim() ? "custom" : ".nerdgram-git",
  };
}

async function hasPending(config: SyncConfig): Promise<boolean> {
  if (timer) return true;
  if (!config.enabled) return false;
  try {
    const head = await headOid(mirrorPath());
    if (head && head !== config.lastPushedOid) return true;
    return await copyWouldChange(filterOf(config));
  } catch {
    return false;
  }
}

async function copyWouldChange(synced: SyncFilter): Promise<boolean> {
  const mirror = mirrorPath();
  try {
    await fsp.access(mirror);
  } catch {
    return false;
  }
  const listed = await listUserFilesDetailed(ensureDataRoot(), synced);
  const committed = await readUserFilesAt(mirror, "HEAD", synced);
  for (const item of listed.unreadable) committed.delete(item.path);
  return !mapsEqual(listed.files, committed);
}

function mapsEqual(left: Map<string, string>, right: Map<string, string>): boolean {
  if (left.size !== right.size) return false;
  for (const [key, value] of left) {
    if (right.get(key) !== value) return false;
  }
  return true;
}

async function probeIfHttp(config: SyncConfig): Promise<void> {
  const remote = config.remoteUrl;
  // Only GitHub has this API. Any other server answers through Git itself.
  if (config.provider !== "github") return;
  if (!remote || (!remote.startsWith("https://") && !remote.startsWith("http://"))) return;
  if (!config.owner || !config.repo) return;
  const auth = await readToken();
  if (!auth.token) {
    throw httpFail(401, "GitHub rejected the saved authorization. It may have been revoked. Connect again.", "auth_revoked");
  }
  const repo = await getRepo(auth.token, config.owner, config.repo);
  if (!repo) throw httpFail(404, "That GitHub repository was not found.", "repo_missing");
}

async function requireToken(): Promise<{ token: string; source: TokenSource }> {
  const auth = await readToken();
  if (!auth.token || !auth.source) {
    throw httpFail(401, "Connect a GitHub account before creating a repository.", "not_connected");
  }
  return { token: auth.token, source: auth.source };
}

function assertClientId(value: string): string {
  const id = value.trim();
  if (/^(ghp_|gho_|ghu_|ghs_|ghr_|github_pat_)/.test(id) || !CLIENT_ID_RE.test(id)) {
    throw httpFail(400, `That client ID is not valid. ${DEVICE_HELP} ${SYNC_DOCS_TEXT}`, "invalid_client");
  }
  return id;
}

/** `repo` is one in the signed-in account. `owner/repo` names a repository that already exists. */
function parseRepoName(value: string): { owner: string | null; name: string } {
  const slash = value.indexOf("/");
  if (slash < 0) return { owner: null, name: assertRepoName(value) };
  const owner = value.slice(0, slash);
  if (!OWNER_RE.test(owner)) {
    throw httpFail(400, "Enter a repository name, or owner/repo for one that belongs to an organization or a teammate.", "invalid");
  }
  return { owner, name: assertRepoName(value.slice(slash + 1)) };
}

function assertRepoName(value: string): string {
  if (!REPO_RE.test(value) || value === "." || value === ".." || value.toLowerCase().endsWith(".git")) {
    throw httpFail(400, "Repository names can use letters, numbers, dots, dashes, and underscores.", "invalid");
  }
  return value;
}

function logSyncFailure(failure: Failure): void {
  const message = redactText(failure.message).replace(/\s+/g, " ").trim();
  console.error(`${place()} sync: ${failure.code} ${message}`);
}

function asFailure(err: unknown): Failure {
  if (err && typeof err === "object" && "status" in err && "code" in err && err instanceof Error) {
    const code = String((err as { code: string }).code);
    const docs =
      code === "invalid_client" || code === "device_flow_disabled" || code === "repo_not_empty" || code === "auth_expired"
        ? SYNC_DOCS_URL
        : undefined;
    return {
      code,
      message: err.message,
      status: (err as { status: number }).status,
      docsUrl: docs,
    };
  }
  const wrapped = classifyNetworkError(err);
  if (wrapped instanceof Error && "code" in wrapped) {
    return asFailure(wrapped);
  }
  return { code: "github", message: `${place()} sync failed.`, status: 502 };
}

async function isLocked(relativePath: string): Promise<boolean> {
  try {
    await assertWriteAllowed(relativePath, null);
    return false;
  } catch (err) {
    if (err && typeof err === "object" && (err as { code?: string }).code === "locked") return true;
    throw err;
  }
}

function isMissing(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { status?: number }).status === 404);
}

function filterOf(config: SyncConfig): SyncFilter {
  return syncFilter(config.documents === true);
}

const PREVIEW_CHARS = 1500;
const PREVIEW_LEAD_LINES = 3;

/** Both sides of a conflict, starting just above the first line that differs. JSON is shown with line breaks. */
export function previewPair(filePath: string, local: string | null, remote: string | null): [string | null, string | null] {
  const sides = [local, remote].map((content) => (content == null ? null : previewLines(filePath, content)));
  const [left, right] = sides;
  let start = 0;
  if (left && right) {
    while (start < left.length && start < right.length && left[start] === right[start]) start += 1;
    start = Math.max(0, start - PREVIEW_LEAD_LINES);
  }
  const cut = (lines: string[] | null | undefined): string | null => {
    if (!lines) return null;
    const text = `${start > 0 ? "…\n" : ""}${lines.slice(start).join("\n")}`;
    return text.length > PREVIEW_CHARS ? `${text.slice(0, PREVIEW_CHARS)}\n…` : text;
  };
  return [cut(left), cut(right)];
}

function previewLines(filePath: string, content: string): string[] {
  if (filePath.toLowerCase().endsWith(".json")) {
    try {
      return JSON.stringify(JSON.parse(content), null, 2).split("\n");
    } catch {
      /* A damaged file is shown as it is. */
    }
  }
  return content.split("\n");
}

function remoteCopyPath(relativePath: string, config: SyncConfig): string {
  return insertSuffix(relativePath, config.provider === "git" ? " (from server)" : " (from GitHub)");
}

async function writeWorkspaceFile(
  relativePath: string,
  content: string,
  options?: { expectedHash?: string; force?: boolean },
): Promise<void> {
  if (isDataFile(relativePath)) {
    await writeDataFile(relativePath, content);
    return;
  }
  if (toolDocumentKind(relativePath)) {
    await writeToolDocument(relativePath, content);
    return;
  }
  await writeFile(relativePath, content, options ?? {});
}

/** Write GitHub's exact bytes, so the two sides match, and keep the previous text in History. */
async function writeToolDocument(relativePath: string, content: string): Promise<void> {
  assertDataWritable();
  await assertWriteAllowed(relativePath, null);
  const abs = resolveSafePath(relativePath);
  const previous = await fsp.readFile(abs, "utf8").catch((err: NodeJS.ErrnoException) => {
    if (err.code === "ENOENT") return null;
    throw err;
  });
  if (previous === content) return;
  if (previous !== null) {
    await snapshotPrevious(relativePath, {
      content: previous,
      mtimeMs: (await fsp.stat(abs)).mtimeMs,
      size: Buffer.byteLength(previous),
      hash: hashContent(previous),
    });
  }
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  await atomicWriteText(abs, content);
}

async function deleteWorkspaceFile(relativePath: string): Promise<void> {
  if (isDataFile(relativePath)) {
    await fsp.rm(resolveSafePath(relativePath), { force: true });
    return;
  }
  // GitHub decided this delete. Links and data files beside it are not a reason to stop halfway.
  await deleteItem(relativePath, { confirmLinks: true, deleteData: false });
}

async function loadConflicts(): Promise<ConflictFile | null> {
  try {
    const parsed = JSON.parse(await fsp.readFile(conflictsPath(), "utf8")) as ConflictFile;
    if (!parsed || !Array.isArray(parsed.conflicts)) return null;
    return parsed;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    return null;
  }
}

async function saveConflicts(file: ConflictFile): Promise<void> {
  await writePrivateFile(conflictsPath(), `${JSON.stringify(file)}\n`);
}

async function clearConflicts(): Promise<void> {
  waitingFor = [];
  await removePrivateFile(conflictsPath());
}

function schedule(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncNow().catch((err) => {
      memoryError = asFailure(err);
      logSyncFailure(memoryError);
    });
  }, ms);
  timer.unref?.();
}

/** Resume watcher, reconcile, and retry timers for a workspace that is already syncing. */
export async function startSyncLoopsIfEnabled(): Promise<void> {
  const { backgroundWritersPaused } = await import("../instanceLock.js");
  if (backgroundWritersPaused()) return;
  try {
    const config = await loadConfig();
    if (!config.enabled) return;
    ensureLoops();
    // Start from the latest version instead of waiting for the first check.
    if (config.autoPull) schedule(STRUCTURAL_IDLE_MS);
  } catch {
    console.error("Git sync: background loops did not start");
  }
}

export function syncLoopsActive(): { reconcile: boolean; retry: boolean; watch: boolean } {
  return {
    reconcile: reconcileTimer != null,
    retry: retryTimer != null,
    watch: watcher != null,
  };
}

function ensureLoops(): void {
  const root = getDataRoot();
  if (watchedRoot === root && (reconcileTimer || retryTimer || watcher)) return;
  stopLoops();
  watchedRoot = root;
  startOpenNotes();
  const reconcileEvery = reconcileMs();
  if (reconcileEvery > 0) {
    reconcileTimer = setInterval(() => {
      void syncNow().catch((err) => {
        memoryError = asFailure(err);
        logSyncFailure(memoryError);
      });
    }, reconcileEvery);
    reconcileTimer.unref?.();
  }
  const retryEvery = retryMs();
  if (retryEvery > 0) {
    retryTimer = setInterval(() => {
      if (memoryError?.code !== "offline") return;
      void syncNow().catch((err) => {
        memoryError = asFailure(err);
        logSyncFailure(memoryError);
      });
    }, retryEvery);
    retryTimer.unref?.();
  }
  if (watchEnabled()) startWatch(root);
}

function startWatch(root: string): void {
  try {
    watcher = fs.watch(root, { recursive: true }, (_event, filename) => {
      if (filename) {
        const rel = String(filename).split(path.sep).join("/");
        if (rel.split("/").some((part) => part.startsWith("."))) return;
        if (!isSyncableFile(rel)) return;
      }
      noteLocalChange({ kind: "content", summary: "" });
    });
    watcher.on("error", () => {
      watcher?.close();
      watcher = null;
    });
  } catch {
    watcher = null;
  }
}

function stopLoops(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (reconcileTimer) clearInterval(reconcileTimer);
  reconcileTimer = null;
  if (retryTimer) clearInterval(retryTimer);
  retryTimer = null;
  stopOpenNotes();
  watcher?.close();
  watcher = null;
  watchedRoot = null;
}

async function finishServerSignIn(config: SyncConfig, issued: IssuedToken): Promise<void> {
  await readServerDetails(config, issued.token);
  await writeToken(
    issued.token,
    {
      refreshToken: issued.refreshToken,
      expiresIn: issued.expiresIn,
      refreshExpiresIn: issued.refreshExpiresIn,
      deviceFlow: true,
    },
    "git",
  );
  await saveConfig(config);
}

async function pollDevice(generation: number): Promise<void> {
  while (device && device.generation === generation && device.phase === "pending") {
    if (Date.now() >= device.expiresAt) {
      device.phase = "error";
      device.error = { code: "invalid_client", message: `The sign-in code expired. Start again. ${SYNC_DOCS_TEXT}` };
      return;
    }
    await waitForDevicePoll(device?.intervalMs ?? 1000);
    if (!device || device.generation !== generation || device.phase !== "pending") return;
    try {
      const result = await pollDeviceToken(device.clientId, device.deviceCode, device.server?.app);
      if (!device || device.generation !== generation) return;
      if (result.status === "pending") continue;
      if (result.status === "slow_down") {
        device.intervalMs += 5000;
        continue;
      }
      if (result.status === "success" && device.server) {
        await finishServerSignIn(device.server.config, result);
        if (device?.generation === generation) device = null;
        return;
      }
      if (result.status === "success") {
        await writeToken(result.token, {
          refreshToken: result.refreshToken,
          expiresIn: result.expiresIn,
          refreshExpiresIn: result.refreshExpiresIn,
          deviceFlow: true,
        });
        const user = await getAuthenticatedUser(result.token);
        const config = await loadConfig();
        config.login = user.login;
        config.accountId = user.id;
        await saveConfig(config);
        if (device?.generation === generation) device = null;
        return;
      }
      device.phase = "error";
      device.error = {
        code: "auth_revoked",
        message: result.status === "denied" ? `The sign-in was denied on ${place()}.` : "The sign-in code expired. Start again.",
      };
      return;
    } catch (err) {
      if (!device || device.generation !== generation) return;
      const failure = asFailure(err);
      if (failure.code === "offline") {
        device.intervalMs = Math.min(device.intervalMs + 2000, 15_000);
        continue;
      }
      device.phase = "error";
      device.error = { code: failure.code, message: failure.message };
      return;
    }
  }
}

async function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    try {
      if (testHook) await testHook();
      return await fn();
    } finally {
      active -= 1;
    }
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export { openFilesChanged, setGithubFetch };
