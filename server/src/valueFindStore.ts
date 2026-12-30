/**
 * Find a value across the library, on disk. It reads every diagram and tool
 * document of the kinds asked for, the way Where used does, and changes
 * nothing. A file that cannot be read is skipped. There is no index file.
 */
import { listCableMaps, readCableMap } from "./cableMap/store.js";
import { listCircuitInventories, readCircuitInventory } from "./circuits/store.js";
import { parseDiagram } from "./frontMatter.js";
import { readDiagramSourcesWithHash } from "./fsStore.js";
import { listIpPlans, readIpPlan } from "./ipplans/store.js";
import { listSites, readSite } from "./sites/store.js";
import { listRackElevations, readRackElevation } from "./racks/store.js";
import { warnUnreadable, type UnreadableDiagram } from "./readError.js";
import { listRunbooks, readRunbook } from "./runbooks/store.js";
import { httpFail } from "./storage.js";
import {
  MAX_FIND_QUERY,
  findValue,
  parseFindKinds,
  parseFindQuery,
  type FindKind,
  type FindQuery,
  type FindResult,
  type FindSource,
} from "./valueFind.js";

/** Read `q` and `kinds` from a request's query string. */
export function readFindRequest(query: Record<string, unknown>): { query: FindQuery; kinds: FindKind[] } {
  const raw = typeof query.q === "string" ? query.q : "";
  if (!raw.trim()) throw httpFail(400, "q is required", "invalid");
  if (raw.length > MAX_FIND_QUERY) throw httpFail(400, `q is at most ${MAX_FIND_QUERY} characters.`, "invalid");
  const parsed = parseFindQuery(raw);
  if (!parsed) throw httpFail(400, "q needs at least two characters.", "invalid");
  const kinds = parseFindKinds(query.kinds);
  if (!kinds) throw httpFail(400, "kinds must list diagram, cablemap, circuits, runbook, racks, ipplan, or site.", "invalid");
  return { query: parsed, kinds };
}

function diagramName(path: string, source: string): string {
  let title = "";
  try {
    title = parseDiagram(source).title?.trim() ?? "";
  } catch {
    // A diagram whose front matter does not parse is still searched by its text.
  }
  return title || path.split("/").pop()?.replace(/\.mmd$/i, "") || path;
}

/** Read each tool document in a list, skipping one that cannot be read. */
async function readEach<T>(paths: readonly string[], read: (path: string) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (const path of paths) {
    try {
      out.push(await read(path));
    } catch {
      // An unreadable document is reported where it is listed. It holds no value here.
    }
  }
  return out;
}

/** A loaded document with the hash of the text it was read from. */
export type LoadedSource = FindSource & { hash: string };

/** Read every document of these kinds, skipping one that cannot be read. */
export async function readLibrarySources(kinds: readonly FindKind[]): Promise<LoadedSource[]> {
  const sources: LoadedSource[] = [];
  const wanted = new Set(kinds);
  if (wanted.has("diagram")) {
    const unreadable: UnreadableDiagram[] = [];
    const files = await readDiagramSourcesWithHash(unreadable);
    warnUnreadable(unreadable);
    for (const file of files) sources.push({ kind: "diagram", path: file.path, name: diagramName(file.path, file.content), source: file.content, hash: file.hash });
  }
  if (wanted.has("cablemap")) {
    const maps = await readEach((await listCableMaps()).map((item) => item.path), readCableMap);
    for (const map of maps) sources.push({ kind: "cablemap", path: map.path, name: map.document.name, document: map.document, hash: map.hash });
  }
  if (wanted.has("circuits")) {
    const inventories = await readEach((await listCircuitInventories()).map((item) => item.path), readCircuitInventory);
    for (const item of inventories) sources.push({ kind: "circuits", path: item.path, name: item.document.name, document: item.document, hash: item.hash });
  }
  if (wanted.has("runbook")) {
    const runbooks = await readEach((await listRunbooks()).map((item) => item.path), readRunbook);
    for (const item of runbooks) sources.push({ kind: "runbook", path: item.path, name: item.document.name, document: item.document, hash: item.hash });
  }
  if (wanted.has("racks")) {
    const elevations = await readEach((await listRackElevations()).map((item) => item.path), readRackElevation);
    for (const item of elevations) sources.push({ kind: "racks", path: item.path, name: item.document.name, document: item.document, hash: item.hash });
  }
  if (wanted.has("ipplan")) {
    const plans = await readEach((await listIpPlans()).map((item) => item.path), readIpPlan);
    for (const item of plans) sources.push({ kind: "ipplan", path: item.path, name: item.document.name, document: item.document, hash: item.hash });
  }
  if (wanted.has("site")) {
    const sites = await readEach((await listSites()).map((item) => item.path), readSite);
    for (const item of sites) sources.push({ kind: "site", path: item.path, name: item.document.name, document: item.document, hash: item.hash });
  }
  return sources;
}

/** Every document of these kinds that holds the value. */
export async function findValueInLibrary(query: FindQuery, kinds: readonly FindKind[]): Promise<FindResult> {
  return findValue(query, await readLibrarySources(kinds));
}
