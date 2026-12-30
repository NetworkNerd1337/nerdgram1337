/** Read the library for the Impact view. A document that cannot be read is skipped. Only createImpactRunbook writes, and only a new file. */
import { findSubjects, impactOf, impactSubjects, IMPACT_KINDS, MAX_IMPACT_ITEMS, type ImpactKind, type ImpactReport, type ImpactSubject } from "./impact.js";
import { impactRunbook, impactTaken } from "./impactRunbook.js";
import { RUNBOOK_EXT } from "./runbooks/model.js";
import { httpFail } from "./storage.js";
import { createToolDocument, requireToolPath } from "./toolDocuments.js";
import { FIND_KINDS, MAX_FIND_QUERY, type FindSource } from "./valueFind.js";
import { readLibrarySources } from "./valueFindStore.js";

const NOUNS: Record<ImpactKind, string> = { device: "device", cable: "cable", fiber: "fiber cable", circuit: "circuit", pdu: "PDU" };

type ItemInput = { kind?: unknown; path?: unknown; id?: unknown };

function readItem(input: ItemInput, sources: readonly FindSource[]): ImpactSubject {
  const { kind, path, id } = parseItem(input);
  const found = findSubjects(sources, kind, path, id);
  const shown = id.slice(0, MAX_FIND_QUERY);
  if (found.length === 0) throw httpFail(404, `${path} has no ${NOUNS[kind]} named ${shown}.`, "not_found");
  if (found.length > 1) throw httpFail(400, `${path} has more than one ${NOUNS[kind]} named ${shown}. Send its row id.`, "ambiguous");
  return found[0]!;
}

function parseItem(input: ItemInput): { kind: ImpactKind; path: string; id: string } {
  const kind = IMPACT_KINDS.find((item) => item === input.kind);
  if (!kind) throw httpFail(400, `kind must be one of ${IMPACT_KINDS.join(", ")}.`, "invalid");
  const { path } = requireToolPath(input.path, kind === "device" || kind === "pdu" ? "racks" : kind === "circuit" ? "circuits" : "cablemaps");
  const id = typeof input.id === "string" ? input.id.trim() : "";
  if (!id) throw httpFail(400, "id is required: a row id or a name.", "invalid");
  return { kind, path, id };
}

/** What depends on these items, all out of service together. An item given twice counts once. */
async function reportOn(items: readonly ItemInput[]): Promise<ImpactReport> {
  if (items.length === 0) throw httpFail(400, "At least one item is required.", "invalid");
  if (items.length > MAX_IMPACT_ITEMS) throw httpFail(400, `Send at most ${MAX_IMPACT_ITEMS} items.`, "invalid");
  // A bad request is refused before the library is read.
  for (const item of items) parseItem(item);
  const sources = await readLibrarySources(FIND_KINDS);
  const chosen = new Map<string, ImpactSubject>();
  for (const item of items) {
    const subject = readItem(item, sources);
    chosen.set(`${subject.kind}\n${subject.path}\n${subject.id}`, subject);
  }
  return impactOf([...chosen.values()], sources);
}

/**
 * What depends on a device, PDU, cable, fiber cable, or circuit. `id` is its row id or its name.
 * In a query, `kind`, `path`, and `id` repeat for several items, in the same order.
 */
export async function readImpact(input: ItemInput): Promise<ImpactReport> {
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);
  const [kinds, paths, ids] = [list(input.kind), list(input.path), list(input.id)];
  if (kinds.length !== paths.length || kinds.length !== ids.length) throw httpFail(400, "Send kind, path, and id once for each item.", "invalid");
  return reportOn(kinds.map((kind, index) => ({ kind, path: paths[index], id: ids[index] })));
}

/** Create a change runbook draft from what depends on these items. It fails with 409 when the path is taken. */
export async function createImpactRunbook(input: { path?: unknown; items?: unknown }) {
  const { path } = requireToolPath(input.path, "runbooks");
  if (!Array.isArray(input.items) || !input.items.every((item) => item && typeof item === "object")) {
    throw httpFail(400, "items must be a list of {kind, path, id}.", "invalid");
  }
  const report = await reportOn(input.items as ItemInput[]);
  const document = impactRunbook(report, impactTaken(new Date()), path.split("/").pop()!.slice(0, -RUNBOOK_EXT.length));
  const { kind: _kind, ...written } = await createToolDocument({ path, document }, "runbooks");
  return { ...written, steps: document.steps.length, totals: report.totals, notes: report.notes };
}

/** Devices, PDUs, cables, fiber cables, and circuits that match a search. */
export async function searchImpactSubjects(text: unknown): Promise<{ subjects: ImpactSubject[]; more: number }> {
  const query = typeof text === "string" ? text.trim().slice(0, MAX_FIND_QUERY) : "";
  if (!query) return { subjects: [], more: 0 };
  return impactSubjects(await readLibrarySources(["racks", "cablemap", "circuits"]), query);
}
