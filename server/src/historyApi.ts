import { isCableMapPath } from "./cableMap/model.js";
import { readCableMap } from "./cableMap/store.js";
import { diffCableText } from "./cableMap/diff.js";
import { diffCircuitText } from "./circuits/diff.js";
import { isCircuitInventoryPath } from "./circuits/model.js";
import { readCircuitInventory } from "./circuits/store.js";
import { diffRunbookText } from "./runbooks/diff.js";
import { isRunbookPath } from "./runbooks/model.js";
import { readRunbook } from "./runbooks/store.js";
import { diffRackElevationText } from "./racks/diff.js";
import { isRacksPath } from "./racks/model.js";
import { readRackElevation } from "./racks/store.js";
import { diffIpPlanText } from "./ipplans/diff.js";
import { isIpPlanPath } from "./ipplans/model.js";
import { readIpPlan } from "./ipplans/store.js";
import { diffSiteText } from "./sites/diff.js";
import { isSitePath } from "./sites/model.js";
import { readSite } from "./sites/store.js";
import { diffDiagrams, type DiagramDiff } from "./diagramDiff.js";
import * as store from "./fsStore.js";
import {
  baselineCap,
  captureBaseline,
  clearBaseline,
  isNamedRevision,
  listRevisions,
  nameRevision,
  publicRevision,
  readRevision,
  updateBaseline,
  type PublicRevision,
} from "./history.js";
import { REVISION_RETENTION, httpFail, normalizeRelative } from "./storage.js";

/**
 * History listing, named baselines, and revision diffs for `/api` and `/api/v1`.
 * Baselines live in the existing `.meta` revision index. A diff never writes
 * the diagram.
 */

export type HistoryList = {
  path: string;
  retention: number;
  baselineCap: number;
  baselineCount: number;
  revisions: PublicRevision[];
};

export type HistoryEndpoint = {
  ref: string;
  id: string | null;
  name: string | null;
  label: string;
  /** Revision time, or the current file's modification time. Null when unknown. */
  createdAt: string | null;
};

export type HistoryComparison = DiagramDiff & {
  path: string;
  from: HistoryEndpoint;
  to: HistoryEndpoint;
};

export async function listHistory(filePath: string): Promise<HistoryList> {
  if (!String(filePath || "").trim()) throw httpFail(400, "path is required", "invalid");
  await historyFile(filePath);
  const revisions = await listRevisions(filePath);
  const published = revisions.map(publicRevision);
  return {
    path: normalizeRelative(filePath),
    retention: REVISION_RETENTION,
    baselineCap: baselineCap(),
    baselineCount: revisions.filter((revision) => isNamedRevision(revision)).length,
    revisions: published,
  };
}

function requirePath(filePath: string): string {
  if (!filePath.trim()) throw httpFail(400, "path is required", "invalid");
  return filePath;
}

async function historyFile(filePath: string): Promise<{ path: string; content: string; mtimeMs: number; size: number; hash: string }> {
  if (isSitePath(filePath)) {
    const loaded = await readSite(filePath);
    const content = `${JSON.stringify(loaded.document)}\n`;
    return { path: loaded.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: loaded.hash };
  }
  if (isIpPlanPath(filePath)) {
    const loaded = await readIpPlan(filePath);
    const content = `${JSON.stringify(loaded.document)}\n`;
    return { path: loaded.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: loaded.hash };
  }
  if (isRacksPath(filePath)) {
    const loaded = await readRackElevation(filePath);
    const content = `${JSON.stringify(loaded.document)}\n`;
    return { path: loaded.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: loaded.hash };
  }
  if (isRunbookPath(filePath)) {
    const runbook = await readRunbook(filePath);
    const content = `${JSON.stringify(runbook.document)}\n`;
    return { path: runbook.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: runbook.hash };
  }
  if (isCircuitInventoryPath(filePath)) {
    const inventory = await readCircuitInventory(filePath);
    const content = `${JSON.stringify(inventory.document)}\n`;
    return { path: inventory.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: inventory.hash };
  }
  if (!isCableMapPath(filePath)) return store.readFile(filePath);
  const loaded = await readCableMap(filePath);
  const content = `${JSON.stringify(loaded.document)}\n`;
  return { path: loaded.path, content, mtimeMs: Date.now(), size: Buffer.byteLength(content), hash: loaded.hash };
}

export async function createBaseline(
  filePath: string,
  body: { id?: unknown; name?: unknown; note?: unknown },
  noteProvided: boolean,
): Promise<PublicRevision> {
  const file = await historyFile(requirePath(filePath));
  if (body.id != null && body.id !== "") {
    if (typeof body.id !== "string") throw httpFail(400, "id must be a string", "invalid");
    return nameRevision(file.path, body.id, body.name, body.note, noteProvided);
  }
  return captureBaseline(
    file.path,
    { content: file.content, mtimeMs: file.mtimeMs, size: file.size, hash: file.hash },
    body.name,
    body.note,
    noteProvided,
  );
}

export async function patchBaseline(
  filePath: string,
  body: { id?: unknown; name?: unknown; note?: unknown },
  fields: { name: boolean; note: boolean },
): Promise<PublicRevision> {
  const file = await historyFile(requirePath(filePath));
  if (typeof body.id !== "string" || !body.id.trim()) throw httpFail(400, "id is required", "invalid");
  return updateBaseline(file.path, body.id, { name: body.name, note: body.note }, fields);
}

export async function deleteBaseline(
  filePath: string,
  id: unknown,
): Promise<{ path: string; id: string; pruned: boolean; revision: PublicRevision | null }> {
  const file = await historyFile(requirePath(filePath));
  if (typeof id !== "string" || !id.trim()) throw httpFail(400, "id is required", "invalid");
  const cleared = await clearBaseline(file.path, id);
  return { path: file.path, id, pruned: cleared.pruned, revision: cleared.revision };
}

export async function diffHistory(filePath: string, fromRef: unknown, toRef: unknown): Promise<HistoryComparison> {
  const toText = typeof toRef === "string" && toRef.trim() ? toRef.trim() : "current";
  if (!String(filePath || "").trim() || typeof fromRef !== "string" || !fromRef.trim()) {
    throw httpFail(400, "path and from are required", "invalid");
  }
  if (isSitePath(String(filePath))) {
    const loaded = await readSite(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diffSiteText(from.content, to.content) };
  }
  if (isIpPlanPath(String(filePath))) {
    const loaded = await readIpPlan(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diffIpPlanText(from.content, to.content) };
  }
  if (isRacksPath(String(filePath))) {
    const loaded = await readRackElevation(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diffRackElevationText(from.content, to.content) };
  }
  if (isRunbookPath(String(filePath))) {
    const loaded = await readRunbook(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diffRunbookText(from.content, to.content) };
  }
  if (isCircuitInventoryPath(String(filePath))) {
    const loaded = await readCircuitInventory(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diffCircuitText(from.content, to.content) };
  }
  if (isCableMapPath(String(filePath))) {
    const loaded = await readCableMap(String(filePath));
    const file = { path: loaded.path, content: `${JSON.stringify(loaded.document)}\n` };
    const from = await resolveEndpoint(file, fromRef.trim());
    const to = await resolveEndpoint(file, toText);
    const diff = diffCableText(from.content, to.content);
    return { path: file.path, from: from.endpoint, to: to.endpoint, ...diff };
  }
  const file = await store.readFile(filePath);
  const from = await resolveEndpoint(file, fromRef.trim());
  const to = await resolveEndpoint(file, toText);
  const diff = diffDiagrams(from.content, to.content, { from: from.endpoint.label, to: to.endpoint.label });
  return { path: file.path, from: from.endpoint, to: to.endpoint, ...diff };
}

function endpointStamp(mtimeMs: number | undefined): string | null {
  if (mtimeMs == null || !Number.isFinite(mtimeMs)) return null;
  const date = new Date(mtimeMs);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function resolveEndpoint(
  file: { path: string; content: string; mtimeMs?: number },
  ref: string,
): Promise<{ content: string; endpoint: HistoryEndpoint }> {
  if (ref.toLowerCase() === "current") {
    return {
      content: file.content,
      endpoint: { ref, id: null, name: null, label: "Current", createdAt: endpointStamp(file.mtimeMs) },
    };
  }
  const revisions = await listRevisions(file.path);
  const byId = revisions.find((revision) => revision.id === ref);
  const byName = revisions.find((revision) => isNamedRevision(revision) && revision.name === ref);
  const match = byId ?? byName;
  if (!match) throw httpFail(404, "Revision not found", "not_found");
  const stored = await readRevision(file.path, match.id);
  const published = publicRevision(match);
  const label = published.name ?? `Revision ${published.createdAt}`;
  return {
    content: stored.content,
    endpoint: { ref, id: published.id, name: published.name, label, createdAt: published.createdAt },
  };
}
