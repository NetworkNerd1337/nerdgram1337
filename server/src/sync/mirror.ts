import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import git from "isomorphic-git";
import http from "isomorphic-git/http/node";
import type { GitHttpRequest } from "isomorphic-git/http/node";
import { httpFail } from "../storage.js";
import { BRANCH, githubTimeoutMs } from "./constants.js";
import {
  AUTH_FORBIDDEN_MESSAGE,
  AUTH_REVOKED_MESSAGE,
  assertCleanRemoteUrl,
  classifyNetworkError,
  ensureAccessToken,
  refreshAfterUnauthorized,
} from "./github.js";
import { listUserFilesDetailed, type SyncFilter } from "./layout.js";
import { rememberSecret, scrubError } from "./redact.js";

const nodeFs = fs;
const PERSON = { name: "NerdGram1337", email: "nerdgram@localhost" };

const gitHttp = {
  async request(request: GitHttpRequest) {
    try {
      return await gitRequest(request, true);
    } catch (err) {
      throw classifyNetworkError(scrubError(err));
    }
  },
};

/**
 * Git smart HTTP on GitHub rejects a Device Flow token sent as Bearer.
 * Basic `x-access-token:<token>` is the form that git-receive-pack accepts.
 * The token stays out of the remote URL.
 */
export function gitBasicAuthorization(token: string): string {
  rememberSecret(token);
  return `Basic ${Buffer.from(`x-access-token:${token}`, "utf8").toString("base64")}`;
}

async function gitRequest(
  request: GitHttpRequest,
  allowRefresh: boolean,
): Promise<Awaited<ReturnType<typeof http.request>>> {
  assertCleanRemoteUrl(request.url);
  const token = await ensureAccessToken();
  const headers = { ...(request.headers ?? {}) };
  if (token) headers.Authorization = gitBasicAuthorization(token);
  const timeout = AbortSignal.timeout(githubTimeoutMs());
  const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
  const response = await http.request({ ...request, headers, signal });
  if (response.statusCode === 401 && allowRefresh) {
    await drainBody(response.body);
    const next = await refreshAfterUnauthorized();
    if (next) return gitRequest(request, false);
  }
  if (response.statusCode === 401 || response.statusCode === 403) {
    await drainBody(response.body);
    throw response.statusCode === 401
      ? httpFail(401, AUTH_REVOKED_MESSAGE, "auth_revoked")
      : httpFail(403, AUTH_FORBIDDEN_MESSAGE, "auth_revoked");
  }
  return response;
}

async function drainBody(body: AsyncIterable<Uint8Array> | undefined): Promise<void> {
  if (!body) return;
  try {
    for await (const _chunk of body) {
      /* discard */
    }
  } catch {
    /* The status is what the caller needs. */
  }
}

export async function initMirror(dir: string, remoteUrl: string): Promise<void> {
  assertCleanRemoteUrl(remoteUrl);
  await fsp.rm(dir, { recursive: true, force: true });
  await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  await git.init({ fs: nodeFs, dir, defaultBranch: BRANCH });
  await git.addRemote({ fs: nodeFs, dir, remote: "origin", url: remoteUrl });
  await fsp.chmod(dir, 0o700);
}

export async function setRemoteUrl(dir: string, remoteUrl: string): Promise<void> {
  assertCleanRemoteUrl(remoteUrl);
  await git.setConfig({ fs: nodeFs, dir, path: "remote.origin.url", value: remoteUrl });
}

export async function readRemoteUrl(dir: string): Promise<string | null> {
  try {
    const value = await git.getConfig({ fs: nodeFs, dir, path: "remote.origin.url" });
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

const README = `# NerdGram library

This repository is a copy of a NerdGram1337 library.

| File | What it is |
| --- | --- |
| \`.mmd\` | Mermaid diagram |
| \`.csv\`, \`.json\`, \`.cdp\`, \`.lldp\`, \`.route\`, \`.arpmac\` | Data a diagram was made from |
| \`.cablemap.json\` | Cable map |
| \`.circuits.json\` | Circuit inventory |
| \`.runbook.json\` | Change runbook |
| \`.racks.json\` | Rack elevation |
| \`.ipplan.json\` | IP and VLAN plan |

An edit made here reaches NerdGram when someone selects **Pull** in Settings. NerdGram never force-pushes, and it leaves other files in this repository alone. You can change this README.

Bookmarks, Trash, version history, and the GitHub token stay on the computer that runs NerdGram.
`;

const GITIGNORE = `# Tokens, trash, history, and caches are not copied into this repository.
.meta/
`;

const GITATTRIBUTES = `*.mmd text eol=lf
*.csv text eol=lf
*.json text eol=lf
*.cdp text eol=lf
*.lldp text eol=lf
*.route text eol=lf
*.arpmac text eol=lf
`;

const STARTER_FILES: readonly { path: string; text: string }[] = [
  { path: "README.md", text: README },
  { path: ".gitignore", text: GITIGNORE },
  { path: ".gitattributes", text: GITATTRIBUTES },
];

/**
 * Add the README and git settings to a repository NerdGram starts. They are
 * written once. After that they belong to the person who owns the repository,
 * so an edit or a delete on GitHub stays.
 */
async function addStarterFiles(dir: string): Promise<void> {
  if (await headOid(dir)) return;
  for (const file of STARTER_FILES) {
    const oid = await git.writeBlob({ fs: nodeFs, dir, blob: Buffer.from(file.text, "utf8") });
    await git.updateIndex({ fs: nodeFs, dir, filepath: file.path, oid, add: true });
  }
}

/**
 * Point the index entries that `include` accepts at the files in one commit.
 * Only the index changes. Nothing from the repository is written to disk, so a
 * file NerdGram does not own, a symlink included, never reaches the data folder.
 */
export async function loadIndex(dir: string, commit: string, include: (filepath: string) => boolean): Promise<void> {
  const set: { filepath: string; oid: string; mode: number }[] = [];
  const drop: string[] = [];
  await git.walk({
    fs: nodeFs,
    dir,
    trees: [git.TREE({ ref: commit }), git.STAGE()],
    map: async (filepath, [target, staged]) => {
      if (filepath === ".") return undefined;
      const targetType = target ? await target.type() : null;
      const stagedType = staged ? await staged.type() : null;
      if (!include(filepath)) return undefined;
      if (target && targetType !== "tree") {
        const oid = await target.oid();
        const mode = await target.mode();
        const same = staged && stagedType !== "tree" && (await staged.oid()) === oid && (await staged.mode()) === mode;
        if (oid && !same) set.push({ filepath, oid, mode });
      } else if (staged && stagedType !== "tree") {
        drop.push(filepath);
      }
      return undefined;
    },
  });
  // Drops go first, so a folder can take the name of a file that is gone.
  for (const filepath of drop) await git.remove({ fs: nodeFs, dir, filepath });
  for (const item of set) await git.updateIndex({ fs: nodeFs, dir, ...item, add: true });
}

/** Take the files NerdGram does not sync from `commit`, so a merge keeps them as they are on GitHub. */
export async function keepOtherFiles(dir: string, commit: string, synced: SyncFilter): Promise<void> {
  await loadIndex(dir, commit, (filepath) => !synced(filepath));
}

/** Copy synced files into the mirror and delete the ones that are gone locally. */
export async function copyDataToMirror(dataRoot: string, dir: string, synced: SyncFilter): Promise<string[]> {
  const listed = await listUserFilesDetailed(dataRoot, synced);
  const desired = listed.files;
  const preserve = new Set(listed.unreadable.map((item) => item.path));
  await addStarterFiles(dir);
  const changed: string[] = [];
  for (const [rel, content] of desired) {
    const abs = path.join(dir, ...rel.split("/"));
    const current = await readTextIfFile(abs);
    if (current === content) continue;
    await fsp.mkdir(path.dirname(abs), { recursive: true });
    await fsp.writeFile(abs, content, "utf8");
    changed.push(rel);
  }
  await deleteExtra(dir, dir, desired, preserve);
  return changed;
}

export async function commitMirror(
  dir: string,
  message: string,
  synced: SyncFilter,
  parents?: string[],
): Promise<string | null> {
  // Other files in the repository are not in the working folder. They stay as the index has them.
  const matrix = await git.statusMatrix({ fs: nodeFs, dir, filter: synced });
  for (const [filepath, inHead, workdir, stage] of matrix) {
    if (inHead === 1 && workdir === 1 && stage === 1) continue;
    if (inHead === 0 && workdir === 0 && stage === 0) continue;
    if (workdir === 0) await git.remove({ fs: nodeFs, dir, filepath });
    else await git.add({ fs: nodeFs, dir, filepath });
  }

  const head = await headOid(dir);
  const parentOids = parents && parents.length > 0 ? parents : head ? [head] : [];
  const text = message.trim() || "Update library";
  // A one-parent commit whose tree matches that parent is an empty commit.
  // A merge still records both parents when the tree matches one side.
  const onlyParentIsHead = parentOids.length === 1 && parentOids[0] === head;
  if (!parents || onlyParentIsHead) {
    try {
      return await git.commit({
        fs: nodeFs,
        dir,
        message: text,
        author: PERSON,
        committer: PERSON,
        parent: parents,
        disallowEmpty: parentOids.length === 1,
      });
    } catch (err) {
      if (isEmptyCommit(err)) return null;
      throw err;
    }
  }

  const oid = await git.commit({
    fs: nodeFs,
    dir,
    message: text,
    author: PERSON,
    committer: PERSON,
    parent: parents,
    noUpdateBranch: true,
  });
  if (parentOids.length === 1) {
    const [created, parentCommit] = await Promise.all([
      git.readCommit({ fs: nodeFs, dir, oid }),
      git.readCommit({ fs: nodeFs, dir, oid: parentOids[0] }),
    ]);
    if (created.commit.tree === parentCommit.commit.tree) return null;
  }
  const branch = await git.currentBranch({ fs: nodeFs, dir, fullname: true });
  await git.writeRef({
    fs: nodeFs,
    dir,
    ref: typeof branch === "string" ? branch : "HEAD",
    value: oid,
    force: true,
  });
  return oid;
}

function isEmptyCommit(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = "code" in err ? String(err.code) : "";
  const name = "name" in err ? String(err.name) : "";
  return code === "EmptyCommitError" || name === "EmptyCommitError";
}

export async function fetchRemote(dir: string): Promise<void> {
  try {
    await git.fetch({
      fs: nodeFs,
      http: gitHttp,
      dir,
      remote: "origin",
      ref: BRANCH,
      singleBranch: true,
      tags: false,
      headers: await authHeaders(),
    });
  } catch (err) {
    throw classifyNetworkError(scrubError(err));
  }
}

export async function pushBranch(dir: string): Promise<void> {
  let result: Awaited<ReturnType<typeof git.push>>;
  try {
    result = await git.push({
      fs: nodeFs,
      http: gitHttp,
      dir,
      remote: "origin",
      ref: BRANCH,
      remoteRef: BRANCH,
      // Never force-push. A rejected update stays rejected.
      force: false,
      headers: await authHeaders(),
    });
  } catch (err) {
    throw classifyNetworkError(scrubError(err));
  }
  if (!result.ok) {
    const detail = result.error || Object.values(result.refs ?? {})[0]?.error || "";
    throw classifyNetworkError(new Error(detail || "push rejected"));
  }
}

/** Move the local branch to a commit whose files the workspace already matches. */
export async function moveBranchTo(dir: string, commit: string): Promise<void> {
  await git.writeRef({ fs: nodeFs, dir, ref: `refs/heads/${BRANCH}`, value: commit, force: true });
  await loadIndex(dir, commit, () => true);
}

export async function headOid(dir: string): Promise<string | null> {
  try {
    return await git.resolveRef({ fs: nodeFs, dir, ref: "HEAD" });
  } catch {
    return null;
  }
}

export async function remoteOid(dir: string): Promise<string | null> {
  try {
    return await git.resolveRef({ fs: nodeFs, dir, ref: `refs/remotes/origin/${BRANCH}` });
  } catch {
    return null;
  }
}

export async function mergeBase(dir: string, local: string, remote: string): Promise<string | null> {
  try {
    const bases = await git.findMergeBase({ fs: nodeFs, dir, oids: [local, remote] });
    return bases[0] ?? null;
  } catch {
    return null;
  }
}

export async function isAncestor(dir: string, ancestor: string, oid: string): Promise<boolean> {
  if (ancestor === oid) return true;
  try {
    return await git.isDescendent({ fs: nodeFs, dir, oid, ancestor });
  } catch {
    return false;
  }
}

export async function readUserFilesAt(dir: string, ref: string, include: SyncFilter): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  let oid = ref;
  try {
    oid = await git.resolveRef({ fs: nodeFs, dir, ref });
  } catch {
    return out;
  }
  let files: string[] = [];
  try {
    files = await git.listFiles({ fs: nodeFs, dir, ref: oid });
  } catch {
    return out;
  }
  for (const filepath of files) {
    if (!include(filepath)) continue;
    const { blob } = await git.readBlob({ fs: nodeFs, dir, oid, filepath });
    out.set(filepath, Buffer.from(blob).toString("utf8"));
  }
  return out;
}

export async function listHeadFiles(dir: string): Promise<string[]> {
  try {
    const files = await git.listFiles({ fs: nodeFs, dir, ref: "HEAD" });
    return files;
  } catch {
    return [];
  }
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await ensureAccessToken();
  if (!token) return {};
  return { Authorization: gitBasicAuthorization(token) };
}

async function readTextIfFile(file: string): Promise<string | null> {
  try {
    return await fsp.readFile(file, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw err;
  }
}

/** Clear the mirror's working folder of files that are not synced. The index keeps the repository's other files. */
async function deleteExtra(
  mirror: string,
  dir: string,
  desired: Map<string, string>,
  preserve: ReadonlySet<string>,
): Promise<void> {
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name === ".git") continue;
    const abs = path.join(dir, entry.name);
    const rel = path.relative(mirror, abs).split(path.sep).join("/");
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".")) {
        await fsp.rm(abs, { recursive: true, force: true });
        continue;
      }
      await deleteExtra(mirror, abs, desired, preserve);
      const left = await fsp.readdir(abs).catch(() => ["keep"]);
      if (left.length === 0) await fsp.rmdir(abs).catch(() => undefined);
      continue;
    }
    if (preserve.has(rel)) continue;
    if (!desired.has(rel)) {
      await fsp.rm(abs, { force: true });
    }
  }
}
