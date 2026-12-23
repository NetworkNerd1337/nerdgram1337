import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getDataRoot } from "./paths.js";

const MAX_SUGGESTIONS = 20;
const MAX_ENTRIES = 5000;
/** A folder on a share that stopped answering must not hold the reply. */
const PATIENCE_MS = 1500;

export type FolderSuggestion = { name: string; path: string };

let active: Promise<FolderSuggestion[]> | null = null;

/**
 * Folders that continue a typed path, as a shell does for Tab. Folder names
 * only, never files, and nothing about a folder that cannot be opened.
 * One lookup runs at a time, so a dead network share can hold one at most.
 */
export async function suggestFolders(typed: unknown): Promise<FolderSuggestion[]> {
  if (typeof typed !== "string" || typed.length > 4096 || /[\u0000-\u001f]/.test(typed)) return [];
  if (active) await patient(active);
  if (active) return [];
  const mine = lookUp(typed.trimStart()).catch(() => []);
  active = mine;
  void mine.finally(() => {
    active = null;
  });
  return patient(mine);
}

async function patient(work: Promise<FolderSuggestion[]>): Promise<FolderSuggestion[]> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<FolderSuggestion[]>((resolve) => {
    timer = setTimeout(() => resolve([]), PATIENCE_MS);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

async function lookUp(typed: string): Promise<FolderSuggestion[]> {
  const home = os.homedir();
  if (!typed) {
    const root = path.parse(home).root || path.sep;
    return [...new Set([home, root])].map((item) => ({ name: item, path: item }));
  }
  const full = typed === "~" ? home + path.sep : /^~[\\/]/.test(typed) ? path.join(home, typed.slice(2)) : typed;
  if (!path.isAbsolute(full)) return [];
  const open = /[\\/]$/.test(full) && (path.sep === "\\" || full.endsWith("/"));
  const parent = open ? full : path.dirname(full);
  const start = open ? "" : path.basename(full).toLowerCase();
  const library = getDataRoot();

  const found: FolderSuggestion[] = [];
  let seen = 0;
  for await (const entry of await fs.opendir(parent)) {
    if (++seen > MAX_ENTRIES) break;
    if (!entry.name.toLowerCase().startsWith(start) || (entry.name.startsWith(".") && !start.startsWith("."))) continue;
    const target = path.join(parent, entry.name);
    if (target === library) continue;
    if (entry.isDirectory() || (entry.isSymbolicLink() && (await fs.stat(target).catch(() => null))?.isDirectory())) {
      found.push({ name: entry.name, path: target });
    }
  }
  return found
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }))
    .slice(0, MAX_SUGGESTIONS);
}
