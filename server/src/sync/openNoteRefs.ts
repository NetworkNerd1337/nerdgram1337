import git from "isomorphic-git";
import { assertCleanRemoteUrl } from "./github.js";
import { DEFAULT_AUTHOR } from "./author.js";
import { gitFetchHttp, gitHttp } from "./mirror.js";

/**
 * Reads and writes the hidden refs that hold open file notes. Git needs a
 * repository to work in, so each call gets an empty one in memory. Nothing is
 * written to the library, to the mirror, or to a temporary folder.
 */
export const OPEN_REF_PREFIX = "refs/nerdgram/open/";

const DIR = "/notes";
const NOTE_FILE = "open.json";
const ZERO = "0".repeat(40);

type Entry = { data: Buffer | null };

function fsError(code: string, file: string): Error {
  return Object.assign(new Error(`${code}: ${file}`), { code });
}

/** The part of `fs.promises` that git needs, over a Map. A null entry is a folder. */
function memoryFs() {
  const entries = new Map<string, Entry>([["/", { data: null }]]);
  const clean = (file: string) => `/${file.split("/").filter((part) => part && part !== ".").join("/")}`;
  const parent = (file: string) => file.slice(0, file.lastIndexOf("/")) || "/";
  const find = (file: string): Entry => {
    const entry = entries.get(clean(file));
    if (!entry) throw fsError("ENOENT", file);
    return entry;
  };
  const children = (file: string) => {
    const start = clean(file) === "/" ? "/" : `${clean(file)}/`;
    return [...entries.keys()].filter((key) => key !== "/" && key.startsWith(start) && !key.slice(start.length).includes("/"));
  };
  const stat = async (file: string) => {
    const { data } = find(file);
    return {
      type: data ? "file" : "dir",
      mode: data ? 0o100644 : 0o040000,
      size: data?.length ?? 0,
      ino: 0,
      dev: 0,
      uid: 0,
      gid: 0,
      ctimeMs: 0,
      mtimeMs: 0,
      isFile: () => data !== null,
      isDirectory: () => data === null,
      isSymbolicLink: () => false,
    };
  };
  const promises = {
    readFile: async (file: string, options?: { encoding?: string } | string) => {
      const { data } = find(file);
      if (!data) throw fsError("EISDIR", file);
      const encoding = typeof options === "string" ? options : options?.encoding;
      return encoding ? data.toString(encoding as BufferEncoding) : Buffer.from(data);
    },
    writeFile: async (file: string, data: string | Uint8Array) => {
      const key = clean(file);
      if (!entries.has(parent(key))) throw fsError("ENOENT", file);
      if (entries.get(key)?.data === null) throw fsError("EISDIR", file);
      entries.set(key, { data: Buffer.from(data as Uint8Array) });
    },
    unlink: async (file: string) => {
      find(file);
      entries.delete(clean(file));
    },
    readdir: async (file: string) => {
      if (find(file).data) throw fsError("ENOTDIR", file);
      return children(file).map((key) => key.slice(key.lastIndexOf("/") + 1));
    },
    mkdir: async (file: string) => {
      const key = clean(file);
      if (entries.has(key)) throw fsError("EEXIST", file);
      if (!entries.has(parent(key))) throw fsError("ENOENT", file);
      entries.set(key, { data: null });
    },
    rmdir: async (file: string) => {
      find(file);
      if (children(file).length > 0) throw fsError("ENOTEMPTY", file);
      entries.delete(clean(file));
    },
    stat,
    lstat: stat,
    readlink: async (file: string) => {
      throw fsError("EINVAL", file);
    },
    symlink: async (_target: string, file: string) => {
      throw fsError("EPERM", file);
    },
  };
  return { promises };
}

async function scratch(url: string) {
  assertCleanRemoteUrl(url);
  const fs = memoryFs();
  await fs.promises.mkdir(DIR);
  await git.init({ fs, dir: DIR, defaultBranch: "main" });
  await git.addRemote({ fs, dir: DIR, remote: "origin", url });
  return fs;
}

/** Every note on the server: the last part of its ref, and the commit it points at. */
export async function listNoteRefs(url: string): Promise<Map<string, string>> {
  assertCleanRemoteUrl(url);
  const refs = await git.listServerRefs({ http: gitHttp, url, prefix: OPEN_REF_PREFIX, protocolVersion: 1 });
  const out = new Map<string, string>();
  for (const item of refs) {
    if (item.ref.startsWith(OPEN_REF_PREFIX)) out.set(item.ref.slice(OPEN_REF_PREFIX.length), item.oid);
  }
  return out;
}

/** The text of one note, or null when the ref holds something else. */
export async function readNoteRef(url: string, id: string): Promise<string | null> {
  const fs = await scratch(url);
  const fetched = await git.fetch({
    fs,
    http: gitFetchHttp,
    dir: DIR,
    remote: "origin",
    ref: `${OPEN_REF_PREFIX}${id}`,
    singleBranch: true,
    depth: 1,
    tags: false,
  });
  if (!fetched.fetchHead) return null;
  try {
    const { blob } = await git.readBlob({ fs, dir: DIR, oid: fetched.fetchHead, filepath: NOTE_FILE });
    return Buffer.from(blob).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * Replace this install's note. The commit has no parent, so old notes are not
 * kept. `force` is needed for that, and it only ever applies to this one ref.
 * `onCommit` hears the commit before it is sent, because an answer can be lost.
 */
export async function writeNoteRef(url: string, id: string, text: string, onCommit: (oid: string) => void): Promise<void> {
  const fs = await scratch(url);
  const ref = `${OPEN_REF_PREFIX}${id}`;
  const blob = await git.writeBlob({ fs, dir: DIR, blob: Buffer.from(text, "utf8") });
  const tree = await git.writeTree({ fs, dir: DIR, tree: [{ mode: "100644", path: NOTE_FILE, oid: blob, type: "blob" }] });
  const oid = await git.commit({ fs, dir: DIR, message: "Open files", author: DEFAULT_AUTHOR, committer: DEFAULT_AUTHOR, tree, parent: [], ref });
  onCommit(oid);
  await git.push({ fs, http: gitHttp, dir: DIR, remote: "origin", ref, remoteRef: ref, force: true });
}

/**
 * Delete a note, only while its ref still points at `expected`. The server
 * compares it again, so a note refreshed at the same moment stays.
 */
export async function deleteNoteRef(url: string, id: string, expected: string): Promise<boolean> {
  const fs = await scratch(url);
  const ref = `${OPEN_REF_PREFIX}${id}`;
  await git.writeRef({ fs, dir: DIR, ref, value: expected });
  let same = true;
  try {
    await git.push({
      fs,
      http: gitHttp,
      dir: DIR,
      remote: "origin",
      ref,
      remoteRef: ref,
      delete: true,
      onPrePush: ({ remoteRef }) => {
        same = remoteRef.oid === expected && remoteRef.oid !== ZERO;
        return same;
      },
    });
    return true;
  } catch (err) {
    if (!same) return false;
    throw err;
  }
}
