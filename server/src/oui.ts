/**
 * Offline OUI lookup. A bundled IEEE snapshot works with no network.
 * Refresh from IEEE is explicit and writes a local cache. It never runs on its own.
 *
 * The snapshot is server/data/oui.txt.gz, one assignment per line:
 * code, assignment, organization, separated by tabs.
 * Codes are L (MA-L), M (MA-M), S (MA-S), and C (CID).
 * scripts/update-oui-snapshot.mjs writes that file.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import { getDataRoot } from "./paths.js";

export type OuiRegistry = "MA-L" | "MA-M" | "MA-S" | "CID";

export type OuiRow = {
  registry: OuiRegistry;
  assignment: string;
  org: string;
};

export type OuiKind = "vendor" | "private" | "multicast" | "broadcast" | "virtual" | "unknown";

export type OuiHit = {
  vendor: string;
  kind: OuiKind;
  /** A hint such as phone, camera, printer, hypervisor, or protocol. Empty when there is none. */
  hint: string;
};

export type OuiCounts = Record<OuiRegistry, number>;

export type OuiManifest = {
  generatedAt: string;
  source: string;
  counts: OuiCounts;
};

export type OuiStatus = {
  source: "snapshot" | "cache" | "missing";
  generatedAt: string;
  counts: OuiCounts;
  rows: number;
  /** Set when the bundled snapshot cannot be read. The view still opens. */
  status?: string;
};

export const MISSING_OUI_SNAPSHOT = "bundled OUI snapshot missing";

const VIRTUAL: { prefix: string; vendor: string; hint: string }[] = [
  { prefix: "00000C07AC", vendor: "HSRP", hint: "protocol" },
  { prefix: "00005E0001", vendor: "VRRP", hint: "protocol" },
  { prefix: "005056", vendor: "VMware", hint: "hypervisor" },
];

const IEEE_SOURCES: { registry: OuiRegistry; url: string }[] = [
  { registry: "MA-L", url: "https://standards-oui.ieee.org/oui/oui.csv" },
  { registry: "MA-M", url: "https://standards-oui.ieee.org/oui28/mam.csv" },
  { registry: "MA-S", url: "https://standards-oui.ieee.org/oui36/oui36.csv" },
  { registry: "CID", url: "https://standards-oui.ieee.org/cid/cid.csv" },
];

const CODE: Record<string, OuiRegistry> = { L: "MA-L", M: "MA-M", S: "MA-S", C: "CID" };
const MARK: Record<OuiRegistry, string> = { "MA-L": "L", "MA-M": "M", "MA-S": "S", CID: "C" };
const PREFIX_LENGTHS = [9, 7, 6];

const dataDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data");
const bundledTable = path.join(dataDir, "oui.txt.gz");
const bundledManifestPath = path.join(dataDir, "oui-manifest.json");

let bundledRows: OuiRow[] | null = null;

export function parseOuiCsv(text: string): OuiRow[] {
  const rows: OuiRow[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || /^registry,/i.test(line)) continue;
    const parts = splitCsv(line);
    const registry = (parts[0] ?? "").toUpperCase();
    const assignment = (parts[1] ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
    const org = (parts[2] ?? "").trim();
    if (!org || !assignment) continue;
    if (registry !== "MA-L" && registry !== "MA-M" && registry !== "MA-S" && registry !== "CID") continue;
    rows.push({ registry, assignment, org });
  }
  return rows;
}

export function encodeOuiTable(rows: readonly OuiRow[]): string {
  return `${rows
    .map((row) => `${MARK[row.registry]}\t${row.assignment}\t${row.org.replace(/[\t\r\n]/g, " ")}`)
    .join("\n")}\n`;
}

export function decodeOuiTable(text: string): OuiRow[] {
  const rows: OuiRow[] = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const [mark, assignment, ...rest] = line.split("\t");
    const registry = CODE[mark ?? ""];
    const org = rest.join("\t").trim();
    if (!registry || !assignment || !org) continue;
    rows.push({ registry, assignment, org });
  }
  return rows;
}

export function indexOui(rows: readonly OuiRow[]): Map<string, OuiRow> {
  const index = new Map<string, OuiRow>();
  for (const row of rows) {
    const current = index.get(row.assignment);
    if (!current || row.registry !== "CID") index.set(row.assignment, row);
  }
  return index;
}

export function lookupOui(mac: string, rows: readonly OuiRow[] | ReadonlyMap<string, OuiRow>): OuiHit {
  const hex = mac.replace(/[^0-9a-f]/gi, "").toUpperCase();
  if (hex.length < 6) return { vendor: "Unknown vendor", kind: "unknown", hint: "" };
  if (/^F{12}/.test(hex)) return { vendor: "Broadcast", kind: "broadcast", hint: "protocol" };
  const virtual = VIRTUAL.filter((item) => hex.startsWith(item.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  if (virtual) return { vendor: virtual.vendor, kind: "virtual", hint: virtual.hint };
  const index = ouiMap(rows);
  const first = Number.parseInt(hex.slice(0, 2), 16);
  if (Number.isFinite(first) && (first & 0x01) === 0x01) return { vendor: "Multicast", kind: "multicast", hint: "protocol" };
  if (Number.isFinite(first) && (first & 0x02) === 0x02) {
    const cid = matchPrefix(index, hex, "CID");
    if (cid) return { vendor: cid.org, kind: "vendor", hint: hintFor(cid.org) };
    return { vendor: "Private/random", kind: "private", hint: "" };
  }
  const best = matchPrefix(index, hex);
  if (!best) return { vendor: "Unknown vendor", kind: "unknown", hint: "" };
  return { vendor: best.org, kind: "vendor", hint: hintFor(best.org) };
}

export function hintFor(org: string): string {
  const text = org.toLowerCase();
  if (/phone|polycom|yealink/.test(text)) return "phone";
  if (/camera|axis|hikvision/.test(text)) return "camera";
  if (/printer|lexmark|xerox/.test(text)) return "printer";
  if (/vmware|hypervisor|proxmox/.test(text)) return "hypervisor";
  if (/\bplc\b|siemens|rockwell|schneider/.test(text)) return "plc";
  return "";
}

export function bundledManifest(): OuiManifest {
  const parsed = readManifest(bundledManifestPath);
  if (!parsed) throw new Error(MISSING_OUI_SNAPSHOT);
  return parsed;
}

export function bundledOui(): OuiRow[] {
  if (bundledRows) return bundledRows;
  const rows = readGzipTable(bundledTable);
  if (!rows) return [];
  bundledRows = rows;
  return rows;
}

/** Read one snapshot file. An empty result means the file is missing or unreadable. */
export function readSnapshotRows(tablePath: string): OuiRow[] {
  return readGzipTable(tablePath) ?? [];
}

/** Status for one snapshot. A missing or unreadable file does not throw. */
export function snapshotStatus(tablePath: string, manifestPath: string): OuiStatus {
  const rows = readGzipTable(tablePath);
  if (!rows) return missingSnapshot();
  const manifest = readManifest(manifestPath);
  return {
    source: "snapshot",
    generatedAt: manifest?.generatedAt ?? "",
    counts: manifest?.counts ?? countsOf(rows),
    rows: rows.length,
  };
}

export function ouiCachePaths(): { table: string; manifest: string } {
  const dir = path.join(getDataRoot(), ".meta");
  return { table: path.join(dir, "oui.txt.gz"), manifest: path.join(dir, "oui-manifest.json") };
}

export function loadOuiRows(): OuiRow[] {
  const cache = ouiCachePaths();
  return readGzipTable(cache.table) ?? readGzipTable(bundledTable) ?? [];
}

export function ouiStatus(): OuiStatus {
  const cache = ouiCachePaths();
  const cachedRows = readGzipTable(cache.table);
  const cachedManifest = readManifest(cache.manifest);
  if (cachedRows && cachedManifest) {
    return { source: "cache", generatedAt: cachedManifest.generatedAt, counts: cachedManifest.counts, rows: cachedRows.length };
  }
  return snapshotStatus(bundledTable, bundledManifestPath);
}

export function countsOf(rows: readonly OuiRow[]): OuiCounts {
  const counts: OuiCounts = { "MA-L": 0, "MA-M": 0, "MA-S": 0, CID: 0 };
  for (const row of rows) counts[row.registry] += 1;
  return counts;
}

export async function syncOui(fetchImpl: typeof fetch = fetch): Promise<{ rows: number; syncedAt: string; counts: OuiCounts }> {
  const parsed: OuiRow[] = [];
  for (const source of IEEE_SOURCES) {
    const response = await fetchImpl(source.url);
    if (!response.ok) throw new Error(`IEEE OUI download failed (${response.status}) for ${source.url}. The existing library was left unchanged.`);
    for (const row of parseOuiCsv(await response.text())) {
      if (row.registry === source.registry) parsed.push(row);
    }
  }
  if (parsed.length === 0) throw new Error("IEEE OUI download had no assignments. The existing library was left unchanged.");
  const syncedAt = new Date().toISOString();
  const manifest: OuiManifest = { generatedAt: syncedAt, source: "IEEE Registration Authority", counts: countsOf(parsed) };
  const cache = ouiCachePaths();
  await fs.promises.mkdir(path.dirname(cache.table), { recursive: true });
  const tableStaging = `${cache.table}.staging`;
  const manifestStaging = `${cache.manifest}.staging`;
  await fs.promises.writeFile(tableStaging, gzipSync(Buffer.from(encodeOuiTable(parsed))));
  await fs.promises.writeFile(manifestStaging, `${JSON.stringify(manifest)}\n`);
  await fs.promises.rename(tableStaging, cache.table);
  await fs.promises.rename(manifestStaging, cache.manifest);
  return { rows: parsed.length, syncedAt, counts: manifest.counts };
}

function ouiMap(rows: readonly OuiRow[] | ReadonlyMap<string, OuiRow>): ReadonlyMap<string, OuiRow> {
  if ("get" in rows) return rows;
  return indexOui(rows);
}

function emptyCounts(): OuiCounts {
  return { "MA-L": 0, "MA-M": 0, "MA-S": 0, CID: 0 };
}

function missingSnapshot(): OuiStatus {
  return { source: "missing", generatedAt: "", counts: emptyCounts(), rows: 0, status: MISSING_OUI_SNAPSHOT };
}

function readGzipTable(file: string): OuiRow[] | null {
  try {
    const rows = decodeOuiTable(gunzipSync(fs.readFileSync(file)).toString("utf8"));
    return rows.length > 0 ? rows : null;
  } catch {
    return null;
  }
}

function readManifest(file: string): OuiManifest | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as OuiManifest;
    if (!parsed || typeof parsed.generatedAt !== "string" || !parsed.counts) return null;
    return parsed;
  } catch {
    return null;
  }
}

function matchPrefix(index: ReadonlyMap<string, OuiRow>, hex: string, only?: OuiRegistry): OuiRow | undefined {
  for (const length of PREFIX_LENGTHS) {
    if (hex.length < length) continue;
    const row = index.get(hex.slice(0, length));
    if (row && (!only || row.registry === only)) return row;
  }
  return undefined;
}

function splitCsv(line: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index] ?? "";
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else quoted = !quoted;
      continue;
    }
    if (char === "," && !quoted) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}
