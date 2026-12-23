import fs from "node:fs/promises";
import path from "node:path";
import { addFavorites } from "../favorites.js";
import { ensureDataRoot, resolveSafePath, toRelativePath } from "../paths.js";
import { readRevision, snapshotPrevious } from "../history.js";
import { atomicWriteText, hashContent, httpFail } from "../storage.js";
import { assertWriteAllowed } from "../locks.js";
import { moveToTrash } from "../trash.js";
import { ipPlanPreviewSvg } from "./preview.js";
import { overlapSentence, pruneApprovals, unapprovedOverlaps } from "./grid.js";
import {
  IPPLAN_EXT,
  ipPlanStem,
  emptyIpPlan,
  isIpPlanPath,
  normalizeIpPlan,
  type IpPlanDocument,
  ipPlanFileText,
} from "./model.js";
import { noteSync } from "../sync/note.js";

export type IpPlanSummary = {
  path: string;
  name: string;
  mtimeMs: number;
  subnets: number;
  vlans: number;
  site: string;
  owner: string;
  /** Prefixes, gateways, and subnet names, for dashboard search. */
  subnetNames: string[];
  /** VLAN IDs and names, for dashboard search. */
  vlanNames: string[];
  preview: string;
  tags: string[];
};

const MAX_BYTES = 8_000_000;
const SEARCH_CAP = 200;

export async function listIpPlans(): Promise<IpPlanSummary[]> {
  const root = ensureDataRoot();
  const found: IpPlanSummary[] = [];
  await walk(root, "", found);
  found.sort((a, b) => a.path.localeCompare(b.path));
  return found;
}

function uniqueValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push(value);
    if (out.length >= SEARCH_CAP) break;
  }
  return out;
}

async function walk(dir: string, prefix: string, out: IpPlanSummary[]): Promise<void> {
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return;
    throw err;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(abs, rel, out);
      continue;
    }
    if (!entry.isFile() || !isIpPlanPath(entry.name)) continue;
    const fileTitle = ipPlanStem(entry.name);
    try {
      const stat = await fs.stat(abs);
      const raw = await fs.readFile(abs, "utf8");
      const document = normalizeIpPlan(JSON.parse(raw) as unknown);
      out.push({
        path: rel,
        name: document?.name || entry.name,
        mtimeMs: stat.mtimeMs,
        subnets: document?.subnets.length ?? 0,
        vlans: document?.vlans.length ?? 0,
        site: document?.fields.site.trim() ?? "",
        owner: document?.fields.owner.trim() ?? "",
        subnetNames: uniqueValues((document?.subnets ?? []).flatMap((subnet) => [subnet.prefix, subnet.name, subnet.gateway])),
        vlanNames: uniqueValues((document?.vlans ?? []).flatMap((vlan) => [vlan.vlanId, vlan.name])),
        preview: ipPlanPreviewSvg(document ? { ...document, name: fileTitle } : emptyIpPlan(fileTitle)),
        tags: document?.tags ?? [],
      });
    } catch {
      out.push({
        path: rel,
        name: entry.name,
        mtimeMs: (await fs.stat(abs).catch(() => null))?.mtimeMs ?? 0,
        subnets: 0,
        vlans: 0,
        site: "",
        owner: "",
        subnetNames: [],
        vlanNames: [],
        preview: ipPlanPreviewSvg(emptyIpPlan(fileTitle)),
        tags: [],
      });
    }
  }
}

export async function readIpPlan(relativePath: string): Promise<{
  path: string;
  hash: string;
  document: IpPlanDocument;
}> {
  const normalized = requireIpPlan(relativePath);
  const abs = resolveSafePath(normalized);
  let raw: string;
  try {
    raw = await fs.readFile(abs, "utf8");
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") throw httpFail(404, "IP and VLAN plan not found", "not_found");
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw httpFail(400, "That IP and VLAN plan file is not valid JSON.", "invalid");
  }
  const document = normalizeIpPlan(parsed);
  if (!document) throw httpFail(400, "That file is not an IP and VLAN plan.", "invalid");
  return { path: toRelativePath(abs), hash: hashContent(raw), document };
}

/**
 * Write an IP and VLAN plan. A new file needs no hash. Replacing a file needs the hash
 * the editor last read, or force, which moves the previous file to the trash.
 * Approvals for overlaps that no longer exist are dropped. A plan with an
 * overlap that has no approval is refused, whoever sends it.
 */
export async function writeIpPlan(
  relativePath: string,
  value: unknown,
  options: { expectedHash?: string; force?: boolean; lockToken?: string | null } = {},
): Promise<{ path: string; hash: string; mtimeMs: number }> {
  const normalizedDocument = normalizeIpPlan(value);
  if (!normalizedDocument) throw httpFail(400, "That IP and VLAN plan is not valid.", "invalid");
  const document = pruneApprovals(normalizedDocument);
  const overlaps = unapprovedOverlaps(document);
  if (overlaps.length > 0) {
    const first = overlaps[0]!;
    const rest = overlaps.length - 1;
    const more = rest > 0 ? ` ${rest} more ${rest === 1 ? "overlap needs" : "overlaps need"} approval too.` : "";
    throw httpFail(400, `${overlapSentence(first)} Allow the overlap or change a prefix.${more}`, "overlap", {
      overlaps: overlaps.map((item) => ({ vrf: item.vrf, prefixes: item.prefixes })),
    });
  }
  const normalized = requireIpPlan(relativePath);
  await assertWriteAllowed(normalized, options.lockToken);
  const text = ipPlanFileText(document);
  if (Buffer.byteLength(text) > MAX_BYTES) throw httpFail(413, "That IP and VLAN plan is larger than 8 MB.", "too_large");
  const abs = resolveSafePath(normalized);
  let existing = "";
  let exists = false;
  try {
    existing = await fs.readFile(abs, "utf8");
    exists = true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw err;
  }
  if (exists) {
    const current = hashContent(existing);
    const statBefore = await fs.stat(abs);
    if (current === hashContent(text)) return { path: toRelativePath(abs), hash: current, mtimeMs: statBefore.mtimeMs };
    const replacing = options.force || (options.expectedHash != null && options.expectedHash === current);
    if (replacing) {
      await snapshotPrevious(normalized, {
        content: existing,
        mtimeMs: statBefore.mtimeMs,
        size: Buffer.byteLength(existing),
        hash: current,
      });
    }
    if (!options.force && options.expectedHash && options.expectedHash !== current) {
      throw httpFail(409, "This IP and VLAN plan changed on disk.", "conflict", { currentHash: current });
    }
    if (!options.force && !options.expectedHash) {
      throw httpFail(409, "An IP and VLAN plan already exists at that path. Choose a different name.", "exists", {
        path: toRelativePath(abs),
        suggestedPath: await nextFreeIpPlanPath(normalized),
      });
    }
    if (options.force) {
      const trashed = await moveToTrash(normalized, { lockToken: options.lockToken, keepLock: true });
      if (trashed.favorites.length > 0) await addFavorites(trashed.favorites);
    }
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await atomicWriteText(abs, text);
  const stat = await fs.stat(abs);
  noteSync({ kind: "content", summary: `Update ${toRelativePath(abs)}` });
  return { path: toRelativePath(abs), hash: hashContent(text), mtimeMs: stat.mtimeMs };
}

export async function restoreIpPlanRevision(relativePath: string, id: string, lockToken?: string | null) {
  const revision = await readRevision(relativePath, id);
  let parsed: unknown;
  try {
    parsed = JSON.parse(revision.content);
  } catch {
    throw httpFail(400, "That revision is not an IP and VLAN plan.", "invalid");
  }
  const document = normalizeIpPlan(parsed);
  if (!document) throw httpFail(400, "That revision is not an IP and VLAN plan.", "invalid");
  const current = await readIpPlan(relativePath);
  const written = await writeIpPlan(relativePath, document, { expectedHash: current.hash, lockToken });
  const content = ipPlanFileText(document);
  return { ...written, content, size: Buffer.byteLength(content) };
}

export async function trashIpPlan(relativePath: string, lockToken?: string | null) {
  const normalized = requireIpPlan(relativePath);
  return moveToTrash(normalized, { lockToken });
}

function requireIpPlan(relativePath: string): string {
  const normalized = relativePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized) throw httpFail(400, "path is required", "invalid");
  if (normalized.toLowerCase().endsWith(".mmd")) throw httpFail(400, "IP and VLAN plans are not .mmd files.", "invalid");
  if (/\.cablemap\.json$/i.test(normalized)) throw httpFail(400, "IP and VLAN plans are not cable maps.", "invalid");
  if (/\.circuits\.json$/i.test(normalized)) throw httpFail(400, "IP and VLAN plans are not circuit inventories.", "invalid");
  if (/\.runbook\.json$/i.test(normalized)) throw httpFail(400, "IP and VLAN plans are not change runbooks.", "invalid");
  if (/\.racks\.json$/i.test(normalized)) throw httpFail(400, "IP and VLAN plans are not rack elevations.", "invalid");
  const withExt = isIpPlanPath(normalized) ? normalized : `${normalized}${IPPLAN_EXT}`;
  if (!isIpPlanPath(withExt)) throw httpFail(400, "IP and VLAN plans use the .ipplan.json extension.", "invalid");
  return withExt;
}

export async function nextFreeIpPlanPath(desired: string): Promise<string> {
  const base = requireIpPlan(desired);
  if (!(await exists(base))) return base;
  const stem = base.replace(/\.ipplan\.json$/i, "");
  for (let suffix = 2; suffix < 200; suffix += 1) {
    const candidate = `${stem} ${suffix}${IPPLAN_EXT}`;
    if (!(await exists(candidate))) return candidate;
  }
  throw httpFail(409, "Could not find a free IP and VLAN plan name.", "collision");
}

async function exists(relativePath: string): Promise<boolean> {
  try {
    await fs.lstat(resolveSafePath(relativePath));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}
