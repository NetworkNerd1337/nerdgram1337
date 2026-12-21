/** Read the library for the Impact view. A document that cannot be read is skipped. Nothing is written. */
import { findSubjects, impactOf, impactSubjects, IMPACT_KINDS, type ImpactKind, type ImpactReport, type ImpactSubject } from "./impact.js";
import { httpFail } from "./storage.js";
import { requireToolPath } from "./toolDocuments.js";
import { FIND_KINDS, MAX_FIND_QUERY } from "./valueFind.js";
import { readLibrarySources } from "./valueFindStore.js";

const NOUNS: Record<ImpactKind, string> = { device: "device", cable: "cable", fiber: "fiber cable", circuit: "circuit", pdu: "PDU" };

/** What depends on one device, PDU, cable, fiber cable, or circuit. `id` is its row id or its name. */
export async function readImpact(input: { kind?: unknown; path?: unknown; id?: unknown }): Promise<ImpactReport> {
  const kind = IMPACT_KINDS.find((item) => item === input.kind);
  if (!kind) throw httpFail(400, `kind must be one of ${IMPACT_KINDS.join(", ")}.`, "invalid");
  const { path } = requireToolPath(input.path, kind === "device" || kind === "pdu" ? "racks" : kind === "circuit" ? "circuits" : "cablemaps");
  const id = typeof input.id === "string" ? input.id.trim() : "";
  if (!id) throw httpFail(400, "id is required: a row id or a name.", "invalid");
  const sources = await readLibrarySources(FIND_KINDS);
  const found = findSubjects(sources, kind, path, id);
  const shown = id.slice(0, MAX_FIND_QUERY);
  if (found.length === 0) throw httpFail(404, `${path} has no ${NOUNS[kind]} named ${shown}.`, "not_found");
  if (found.length > 1) throw httpFail(400, `${path} has more than one ${NOUNS[kind]} named ${shown}. Send its row id.`, "ambiguous");
  return impactOf(found[0]!, sources);
}

/** Devices, PDUs, cables, fiber cables, and circuits that match a search. */
export async function searchImpactSubjects(text: unknown): Promise<{ subjects: ImpactSubject[]; more: number }> {
  const query = typeof text === "string" ? text.trim().slice(0, MAX_FIND_QUERY) : "";
  if (!query) return { subjects: [], more: 0 };
  return impactSubjects(await readLibrarySources(["racks", "cablemap", "circuits"]), query);
}
