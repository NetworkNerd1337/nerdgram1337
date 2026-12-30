import fsp from "node:fs/promises";
import path from "node:path";
import { getDataRoot, META_DIR_NAME } from "../paths.js";

/** Two names with the same key are one file on this computer. */
export type NameKey = (name: string) => string;

/**
 * How this data folder compares names, or null when every spelling is its own
 * file. macOS and Windows usually ignore capitals, and macOS also ignores how
 * an accent is stored. The app state folder is always there to try.
 */
export async function folderNameKey(): Promise<NameKey | null> {
  const root = getDataRoot();
  try {
    const [usual, other] = await Promise.all([
      fsp.stat(path.join(root, META_DIR_NAME)),
      fsp.stat(path.join(root, META_DIR_NAME.toUpperCase())),
    ]);
    if (usual.ino !== other.ino || usual.dev !== other.dev) return null;
  } catch {
    return null;
  }
  return process.platform === "darwin" ? (name) => name.normalize("NFC").toLowerCase() : (name) => name.toLowerCase();
}

/** Two repository paths this computer cannot hold side by side. */
export function findNameClash(paths: Iterable<string>, key: NameKey): [string, string] | null {
  const seen = new Map<string, string>();
  for (const filePath of paths) {
    const id = key(filePath);
    const other = seen.get(id);
    if (other !== undefined) return [other, filePath];
    seen.set(id, filePath);
  }
  return null;
}

/** Every file path and every folder above it. */
function withFolders(paths: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const filePath of paths) {
    let at = filePath;
    while (at && !out.has(at)) {
      out.add(at);
      at = at.slice(0, Math.max(0, at.lastIndexOf("/")));
    }
  }
  return out;
}

export type Respelling = {
  /** Library path to the repository's spelling, for each file whose path differs. */
  files: Map<string, string>;
  /** Renames that get there, a folder before what is in it. */
  steps: { from: string; to: string }[];
};

/**
 * Give library files the spelling the repository uses for the same name. A
 * spelling this computer changed since the last sync stays, so it is sent.
 */
export function respell(local: Iterable<string>, base: Iterable<string>, remote: Iterable<string>, key: NameKey): Respelling {
  const inBase = withFolders(base);
  const inRemote = withFolders(remote);
  const byFolder = new Map<string, string>();
  const idOf = (folder: string, name: string) => `${folder}/${key(name)}`;
  for (const item of [...inRemote].sort()) {
    const cut = item.lastIndexOf("/");
    const id = idOf(item.slice(0, Math.max(0, cut)), item.slice(cut + 1));
    if (!byFolder.has(id)) byFolder.set(id, item.slice(cut + 1));
  }
  const files = new Map<string, string>();
  const steps = new Map<string, string>();
  for (const filePath of local) {
    let now = "";
    let next = "";
    for (const name of filePath.split("/")) {
      const folder = next;
      now = now ? `${now}/${name}` : name;
      const kept = folder ? `${folder}/${name}` : name;
      const theirName = inRemote.has(kept) ? name : byFolder.get(idOf(folder, name));
      const theirs = theirName === undefined ? kept : folder ? `${folder}/${theirName}` : theirName;
      const renamedHere = inBase.has(theirs) && !inBase.has(now);
      next = renamedHere ? kept : theirs;
      if (next !== kept) steps.set(kept, next);
    }
    if (next !== filePath) files.set(filePath, next);
  }
  return { files, steps: [...steps].map(([from, to]) => ({ from, to })) };
}

/** The same map under the new spellings. */
export function respellKeys(files: Map<string, string>, names: ReadonlyMap<string, string>): Map<string, string> {
  if (names.size === 0) return files;
  const out = new Map<string, string>();
  for (const [filePath, content] of files) {
    const next = names.get(filePath);
    out.set(next !== undefined && !files.has(next) ? next : filePath, content);
  }
  return out;
}
