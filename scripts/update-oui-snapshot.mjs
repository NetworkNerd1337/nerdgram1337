/**
 * Rebuild the offline IEEE OUI snapshot.
 *
 * Downloads the public MA-L, MA-M, MA-S, and CID registries and writes
 * server/data/oui.txt.gz plus server/data/oui-manifest.json.
 * The gzip is one assignment per line: code, assignment, organization, separated by tabs.
 * Codes are L (MA-L), M (MA-M), S (MA-S), and C (CID).
 * It does not run on its own. Refresh inside the app writes a separate local cache.
 *
 *   node scripts/update-oui-snapshot.mjs
 */

import { gzipSync } from "node:zlib";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCES = [
  ["L", "MA-L", "https://standards-oui.ieee.org/oui/oui.csv"],
  ["M", "MA-M", "https://standards-oui.ieee.org/oui28/mam.csv"],
  ["S", "MA-S", "https://standards-oui.ieee.org/oui36/oui36.csv"],
  ["C", "CID", "https://standards-oui.ieee.org/cid/cid.csv"],
];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "server/data");
const tablePath = path.join(outDir, "oui.txt.gz");
const manifestPath = path.join(outDir, "oui-manifest.json");

const rows = [];
const counts = { "MA-L": 0, "MA-M": 0, "MA-S": 0, CID: 0 };
for (const [code, registry, url] of SOURCES) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`IEEE download failed (${response.status}) for ${url}`);
  for (const row of parseOuiCsv(await response.text())) {
    if (row.registry !== registry) continue;
    rows.push(`${code}\t${row.assignment}\t${row.org.replace(/[\t\r\n]/g, " ")}`);
    counts[registry] += 1;
  }
}
if (rows.length === 0) throw new Error("IEEE download had no assignments.");

const generatedAt = new Date().toISOString().slice(0, 10);
const manifest = {
  generatedAt,
  source: "IEEE Registration Authority",
  counts,
};
await mkdir(outDir, { recursive: true });
const tableStaging = `${tablePath}.staging`;
const manifestStaging = `${manifestPath}.staging`;
await writeFile(tableStaging, gzipSync(Buffer.from(`${rows.join("\n")}\n`)));
await writeFile(manifestStaging, `${JSON.stringify(manifest, null, 2)}\n`);
await rename(tableStaging, tablePath);
await rename(manifestStaging, manifestPath);
console.log(`Wrote ${rows.length} assignments dated ${generatedAt}`);
console.log(counts);

function parseOuiCsv(text) {
  const parsed = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^registry,/i.test(line)) continue;
    const parts = splitCsv(line);
    const registry = (parts[0] ?? "").toUpperCase();
    const assignment = (parts[1] ?? "").replace(/[^0-9a-f]/gi, "").toUpperCase();
    const org = (parts[2] ?? "").trim();
    if (!org || !assignment) continue;
    if (registry !== "MA-L" && registry !== "MA-M" && registry !== "MA-S" && registry !== "CID") continue;
    parsed.push({ registry, assignment, org });
  }
  return parsed;
}

function splitCsv(line) {
  const parts = [];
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
