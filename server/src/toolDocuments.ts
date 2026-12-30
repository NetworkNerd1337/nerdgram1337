/**
 * One table for the library's tool documents: cable maps, circuit inventories,
 * change runbooks, rack elevations, IP and VLAN plans, and site packages. `/api/v1` and both
 * MCP backends read and write them through the same stores the editors use, so
 * locks, write conflicts, size limits, and the IP plan overlap rule still apply.
 */
import fs from "node:fs/promises";
import { resolveSafePath } from "./paths.js";
import { httpFail } from "./storage.js";
import { moveToTrash } from "./trash.js";
import { toCsv } from "./cableMap/csv.js";
import { emptyCableMap, type CableMapDocument } from "./cableMap/model.js";
import { documentCsvRows, parseNetbox, parseScheduleCsv } from "./cableMap/parse.js";
import { listCableMaps, readCableMap, writeCableMap } from "./cableMap/store.js";
import { CABLE_TEMPLATES, cableTemplateById } from "./cableMap/templates.js";
import { listUserCableTemplates, readUserCableTemplate } from "./cableMap/userTemplates.js";
import { validateMap } from "./cableMap/grid.js";
import { traceStrand, validateFiber, type StrandHop } from "./cableMap/fiber.js";
import { cableRackWarnings, type LinkedElevation } from "./cableMap/rackCheck.js";
import { traceCable } from "./cableMap/views.js";
import { runCircuitWarnings, strandCircuitWarnings } from "./strandCircuits.js";
import { circuitCsvRows, importCircuitTable } from "./circuits/csv.js";
import { listCircuitInventories, readCircuitInventory, writeCircuitInventory } from "./circuits/store.js";
import { CIRCUIT_TEMPLATES, circuitTemplateById } from "./circuits/templates.js";
import { listUserCircuitTemplates, readUserCircuitTemplate } from "./circuits/userTemplates.js";
import { validateInventory } from "./circuits/grid.js";
import { importStepTable, runbookCsvRows } from "./runbooks/csv.js";
import { listRunbooks, readRunbook, writeRunbook } from "./runbooks/store.js";
import { RUNBOOK_TEMPLATES, runbookTemplateById } from "./runbooks/templates.js";
import { listUserRunbookTemplates, readUserRunbookTemplate } from "./runbooks/userTemplates.js";
import { validateRunbook } from "./runbooks/grid.js";
import { importRackTable, rackElevationCsvRows } from "./racks/csv.js";
import { listRackElevations, readRackElevation, writeRackElevation } from "./racks/store.js";
import { RACKS_TEMPLATES, racksTemplateById } from "./racks/templates.js";
import { listUserRacksTemplates, readUserRacksTemplate } from "./racks/userTemplates.js";
import { validateRackElevation } from "./racks/grid.js";
import type { RackElevationDocument, RackWarning } from "./racks/model.js";
import { rackElevationSvg, type ElevationFace } from "./racks/elevation.js";
import type { IpPlanDocument } from "./ipplans/model.js";
import { importIpPlanTable, ipPlanCsvRows } from "./ipplans/csv.js";
import { listIpPlans, readIpPlan, writeIpPlan } from "./ipplans/store.js";
import { IPPLAN_TEMPLATES, ipPlanTemplateById } from "./ipplans/templates.js";
import { listUserIpPlanTemplates, readUserIpPlanTemplate } from "./ipplans/userTemplates.js";
import { approveOverlaps, validateIpPlan } from "./ipplans/grid.js";
import { rackHostContext, type HostCheckContext } from "./ipplans/hosts.js";
import { rackPlanAddressWarnings, rackPlanVlanWarnings } from "./ipplans/rackAddresses.js";
import { emptySite, siteCsvRows } from "./sites/model.js";
import { siteWarnings } from "./sites/overview.js";
import { listSites, readSite, writeSite } from "./sites/store.js";
import type { CircuitInventoryDocument } from "./circuits/model.js";
import { circuitEndWarnings } from "./circuits/ends.js";
import { documentLibrary, type DocumentLibrary } from "./documentLibrary.js";
import { documentWarningsMuted, type MutableWarnings } from "./documentMute.js";

import { CABLE_IMPORT_FORMATS, TOOL_KIND_INFO, TOOL_KINDS, toolExtensionsText, toolKindOfPath, type ToolKind } from "./toolKinds.js";

export { TOOL_KINDS, isToolKind, toolKindExtension, toolKindOfPath, type ToolKind } from "./toolKinds.js";

export type ToolWriteOptions = { expectedHash?: string; force?: boolean; lockToken?: string | null };
export type ToolWriteResult = { path: string; hash: string; mtimeMs: number };

export type ToolTemplateSummary = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  summary: readonly string[];
  /** builtin ships with NerdGram. saved was made with Create as template. */
  source: "builtin" | "saved";
};

export type ToolImportOptions = {
  /** Cable maps only: csv (a cable schedule, the default) or netbox (a NetBox cable export). */
  format?: string;
  /** IP and VLAN plans only: approve every overlap in the imported subnets with this note. */
  overlapNote?: string;
};

export type ToolImport = {
  document: unknown;
  /** Header cells that matched no column. Their values are not imported. */
  ignored: string[];
  warnings: string[];
};

type Kind = {
  kind: ToolKind;
  /** Singular, lower case, for messages: "cable map". */
  label: string;
  /** Title case plural, for docs and OpenAPI tags. */
  title: string;
  ext: string;
  list: () => Promise<Record<string, unknown>[]>;
  read: (path: string) => Promise<{ path: string; hash: string; document: unknown }>;
  write: (path: string, document: unknown, options: ToolWriteOptions) => Promise<ToolWriteResult>;
  /** `filePath` is the document's library path, for checks that read the documents linking it. `library` reads those. */
  warnings: (document: never, filePath: string, library: DocumentLibrary) => unknown[] | Promise<unknown[]>;
  csvRows: (document: never) => string[][];
  importText: (text: string, name: string, options: ToolImportOptions) => ToolImport;
  builtinTemplates: readonly { id: string; title: string; description: string; tags: readonly string[]; summary: readonly string[] }[];
  builtinTemplate: (id: string) => unknown;
  savedTemplates: () => Promise<{ id: string; title: string; description: string; tags: readonly string[]; summary: readonly string[] }[]>;
  savedTemplate: (id: string) => Promise<{ document: unknown }>;
};

function ignoredOnly(result: { document: unknown; ignored: string[]; unterminated: boolean }): ToolImport {
  return {
    document: result.document,
    ignored: result.ignored,
    warnings: result.unterminated ? ["A quote was started and not closed. The rest of the file was read as one cell."] : [],
  };
}

const KINDS: Record<ToolKind, Kind> = {
  cablemaps: {
    kind: "cablemaps",
    ...TOOL_KIND_INFO.cablemaps,
    list: listCableMaps,
    read: readCableMap,
    write: writeCableMap,
    warnings: async (document, _filePath, library) => {
      const doc = document as Parameters<typeof validateMap>[0];
      return [
        ...validateMap(doc),
        ...validateFiber(doc).map((warning) => ({ fiberId: warning.id, message: warning.message })),
        ...(await linkedRackWarnings(doc, library)),
        ...(await unknownCircuitWarnings(doc, library)),
      ];
    },
    csvRows: (document) => documentCsvRows(document),
    importText: (text, name, options) => {
      const format = options.format ?? "csv";
      if (!(CABLE_IMPORT_FORMATS as readonly string[]).includes(format)) throw httpFail(400, `format must be ${CABLE_IMPORT_FORMATS.join(" or ")}`, "invalid");
      const parsed = format === "netbox" ? parseNetbox(text) : parseScheduleCsv(text);
      if (parsed.errors.length > 0) throw httpFail(400, parsed.errors.join(" "), "invalid");
      return { document: { ...emptyCableMap(name), runs: parsed.runs, trunks: parsed.trunks }, ignored: [], warnings: parsed.warnings };
    },
    builtinTemplates: CABLE_TEMPLATES,
    builtinTemplate: cableTemplateById,
    savedTemplates: listUserCableTemplates,
    savedTemplate: readUserCableTemplate,
  },
  circuits: {
    kind: "circuits",
    ...TOOL_KIND_INFO.circuits,
    list: listCircuitInventories,
    read: readCircuitInventory,
    write: writeCircuitInventory,
    warnings: async (document: CircuitInventoryDocument, _filePath, library) => [
      ...validateInventory(document),
      ...circuitEndWarnings(document, await library.circuitEnds()).map(({ circuitId, message }) => ({ circuitId, message })),
    ],
    csvRows: (document) => circuitCsvRows(document),
    importText: (text, name) => ignoredOnly(importCircuitTable(text, name)),
    builtinTemplates: CIRCUIT_TEMPLATES,
    builtinTemplate: circuitTemplateById,
    savedTemplates: listUserCircuitTemplates,
    savedTemplate: readUserCircuitTemplate,
  },
  runbooks: {
    kind: "runbooks",
    ...TOOL_KIND_INFO.runbooks,
    list: listRunbooks,
    read: readRunbook,
    write: writeRunbook,
    warnings: (document) => validateRunbook(document),
    csvRows: (document) => runbookCsvRows(document),
    importText: (text, name) => ignoredOnly(importStepTable(text, name)),
    builtinTemplates: RUNBOOK_TEMPLATES,
    builtinTemplate: runbookTemplateById,
    savedTemplates: listUserRunbookTemplates,
    savedTemplate: readUserRunbookTemplate,
  },
  racks: {
    kind: "racks",
    ...TOOL_KIND_INFO.racks,
    list: listRackElevations,
    read: readRackElevation,
    write: writeRackElevation,
    warnings: async (document: RackElevationDocument, filePath, library) => [
      ...validateRackElevation(document),
      ...(await linkedPlanWarnings(document, filePath, library)),
      ...(await portLinkWarnings(document, filePath, library)),
    ],
    csvRows: (document) => rackElevationCsvRows(document),
    importText: (text, name) => ignoredOnly(importRackTable(text, name)),
    builtinTemplates: RACKS_TEMPLATES,
    builtinTemplate: racksTemplateById,
    savedTemplates: listUserRacksTemplates,
    savedTemplate: readUserRacksTemplate,
  },
  ipplans: {
    kind: "ipplans",
    ...TOOL_KIND_INFO.ipplans,
    list: listIpPlans,
    read: readIpPlan,
    write: writeIpPlan,
    warnings: async (document: IpPlanDocument, _filePath, library) => validateIpPlan(document, await linkedRackContext(document, library)),
    csvRows: (document) => ipPlanCsvRows(document),
    importText: (text, name, options) => {
      const result = importIpPlanTable(text, name);
      let document: IpPlanDocument = result.document;
      const note = options.overlapNote?.trim();
      if (note && result.overlaps.length > 0) document = approveOverlaps(document, result.overlaps, note);
      return { ...ignoredOnly({ ...result, document }), document };
    },
    builtinTemplates: IPPLAN_TEMPLATES,
    builtinTemplate: ipPlanTemplateById,
    savedTemplates: listUserIpPlanTemplates,
    savedTemplate: readUserIpPlanTemplate,
  },
  // A package is a list of references, so there is nothing to start one from and no table to import.
  sites: {
    kind: "sites",
    ...TOOL_KIND_INFO.sites,
    list: listSites,
    read: readSite,
    write: writeSite,
    warnings: (document) => siteWarnings(document),
    csvRows: (document) => siteCsvRows(document),
    importText: () => {
      throw httpFail(400, "A site package cannot be made from a table.", "invalid");
    },
    builtinTemplates: [],
    builtinTemplate: () => null,
    savedTemplates: async () => [],
    savedTemplate: async (id) => {
      throw httpFail(404, `No site package template has the id ${id}.`, "not_found");
    },
  },
};

/**
 * Device names and management addresses in the rack elevations a plan
 * links, for the host checks. A link that cannot be read is a warning of its
 * own. When the plan links no readable rack the device checks are left out, as
 * in the editor.
 */
async function linkedRackContext(document: IpPlanDocument, library: DocumentLibrary): Promise<HostCheckContext> {
  const racks = [];
  const missingRacks: string[] = [];
  for (const link of document.rackElevations) {
    try {
      racks.push((await library.read("racks", link)).document);
    } catch {
      missingRacks.push(link);
    }
  }
  return { ...rackHostContext(racks), missingRacks };
}

/**
 * Device management addresses checked against the plans that link this rack
 * elevation, as the Devices table shows them.
 */
async function linkedPlanWarnings(document: RackElevationDocument, filePath: string, library: DocumentLibrary): Promise<RackWarning[]> {
  const plans = await library.plansForRack(filePath);
  if (plans.length === 0) return [];
  return [...rackPlanAddressWarnings(document.devices, plans), ...rackPlanVlanWarnings(document.ports, plans)].map((warning) => ({
    table: warning.portId ? "ports" : "devices",
    rowId: warning.portId ?? warning.deviceId,
    message: warning.message,
  }));
}

/** Cable runs and circuits that do not fit the elevation's device ports, as the Ports table shows them. */
async function portLinkWarnings(document: RackElevationDocument, filePath: string, library: DocumentLibrary): Promise<RackWarning[]> {
  return (await library.portLinks(filePath, document)).warnings.map((warning) => ({ table: "ports", rowId: "", message: warning.message }));
}

/**
 * A cable map's runs checked against the rack elevations it links, as the
 * schedule shows them. A link that cannot be read is a warning of its own.
 */
async function linkedRackWarnings(document: CableMapDocument, library: DocumentLibrary): Promise<{ runId: string; message: string }[]> {
  const links = document.rackElevations ?? [];
  if (links.length === 0) return [];
  const elevations: LinkedElevation[] = [];
  const missing: { runId: string; message: string }[] = [];
  for (const link of links) {
    try {
      elevations.push({ path: link, document: (await library.read("racks", link)).document });
    } catch {
      missing.push({ runId: "", message: `Linked rack elevation ${link} could not be read.` });
    }
  }
  return [...missing, ...cableRackWarnings(document, elevations)];
}

/**
 * Runs and strands whose circuit no inventory lists, as the schedule and the
 * strand table show them. A library with no circuit inventory is not checked.
 */
async function unknownCircuitWarnings(
  document: CableMapDocument,
  library: DocumentLibrary,
): Promise<{ runId?: string; fiberId?: string; message: string }[]> {
  const known = await library.circuitIds();
  if (!known) return [];
  return [...runCircuitWarnings(document, known), ...strandCircuitWarnings(document, known)];
}

/** The kind of a path, which must end in that kind's extension when a kind is given. */
export function requireToolPath(filePath: unknown, kind?: ToolKind): { kind: ToolKind; path: string } {
  if (typeof filePath !== "string" || !filePath.trim()) throw httpFail(400, "path is required", "invalid");
  const found = toolKindOfPath(filePath);
  if (kind && found !== kind) {
    throw httpFail(400, `A ${KINDS[kind].label} path ends in ${KINDS[kind].ext}.`, "invalid");
  }
  if (!found) {
    throw httpFail(400, `path must end in ${toolExtensionsText()}. Use the diagram tools for .mmd files.`, "invalid");
  }
  return { kind: found, path: filePath };
}

export type ToolListQuery = { q?: string; folder?: string };

function summaryMatches(summary: Record<string, unknown>, needle: string): boolean {
  for (const [key, value] of Object.entries(summary)) {
    if (key === "preview") continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if ((typeof item === "string" || typeof item === "number") && String(item).toLowerCase().includes(needle)) return true;
    }
  }
  return false;
}

function inFolder(filePath: string, folder: string): boolean {
  const clean = folder.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  if (!clean) return true;
  return filePath.toLowerCase().startsWith(`${clean.toLowerCase()}/`);
}

/** Every document of one kind, without the dashboard preview SVG. q matches any listed field, case ignored. folder keeps that folder and its subfolders. */
export async function listToolDocuments(kind: ToolKind, query: ToolListQuery = {}): Promise<Record<string, unknown>[]> {
  const needle = query.q?.trim().toLowerCase() ?? "";
  const folder = query.folder ?? "";
  const items = await KINDS[kind].list();
  return items
    .filter((item) => inFolder(String(item.path), folder))
    .filter((item) => !needle || summaryMatches(item, needle))
    .map((item) => {
      const { preview: _preview, ...rest } = item;
      return { kind, ...rest };
    });
}

export async function readToolDocument(filePath: unknown, kind?: ToolKind) {
  const target = requireToolPath(filePath, kind);
  const read = await KINDS[target.kind].read(target.path);
  return { kind: target.kind, ...read };
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await fs.lstat(resolveSafePath(filePath));
    return true;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw err;
  }
}

function stemOf(filePath: string, kind: ToolKind): string {
  const base = filePath.replace(/\\/g, "/").split("/").pop() ?? "";
  return base.slice(0, base.length - KINDS[kind].ext.length).trim();
}

/** Built-in first, then saved. An unknown id is 404. */
export async function toolTemplateDocument(kind: ToolKind, id: unknown): Promise<unknown> {
  if (typeof id !== "string" || !id.trim()) throw httpFail(400, "template must be a template id", "invalid");
  const builtin = KINDS[kind].builtinTemplate(id.trim());
  if (builtin) return builtin;
  try {
    return (await KINDS[kind].savedTemplate(id.trim())).document;
  } catch (err) {
    const status = err && typeof err === "object" && "status" in err ? (err as { status: unknown }).status : undefined;
    if (status === 400 || status === 404) throw httpFail(404, `No ${KINDS[kind].label} template has the id ${id.trim()}.`, "not_found");
    throw err;
  }
}

export async function listToolTemplates(kind: ToolKind): Promise<ToolTemplateSummary[]> {
  const pick = (item: { id: string; title: string; description: string; tags: readonly string[]; summary: readonly string[] }, source: ToolTemplateSummary["source"]): ToolTemplateSummary => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    summary: [...item.summary],
    source,
  });
  const saved = await KINDS[kind].savedTemplates();
  return [...KINDS[kind].builtinTemplates.map((item) => pick(item, "builtin")), ...saved.map((item) => pick(item, "saved"))];
}

function withName(document: unknown, name: string): unknown {
  if (!name || !document || typeof document !== "object" || Array.isArray(document)) return document;
  return { ...(document as Record<string, unknown>), name };
}

export type CreateToolInput = {
  path: unknown;
  document?: unknown;
  template?: unknown;
  name?: unknown;
  lockToken?: string | null;
};

/**
 * Create a document. It fails with 409 exists when the path is taken. With a template id and no document, the
 * template is copied. name defaults to the file name without its extension, the way Use template names a copy.
 */
export async function createToolDocument(input: CreateToolInput, kind?: ToolKind): Promise<ToolWriteResult & { kind: ToolKind }> {
  const target = requireToolPath(input.path, kind);
  if (input.document != null && input.template != null) throw httpFail(400, "Send document or template, not both.", "invalid");
  if (input.name != null && typeof input.name !== "string") throw httpFail(400, "name must be a string", "invalid");
  let document = input.document;
  if (document == null && input.template == null && target.kind === "sites") {
    // A package can start empty and have its documents added later.
    document = emptySite((input.name as string | undefined)?.trim() || stemOf(target.path, target.kind));
  }
  if (document == null) {
    if (input.template == null) throw httpFail(400, "document or template is required", "invalid");
    document = await toolTemplateDocument(target.kind, input.template);
    document = withName(document, (input.name as string | undefined)?.trim() || stemOf(target.path, target.kind));
  } else if (typeof input.name === "string" && input.name.trim()) {
    document = withName(document, input.name.trim());
  }
  if (await pathExists(target.path)) {
    throw httpFail(409, `A ${KINDS[target.kind].label} already exists at that path.`, "exists", { path: target.path });
  }
  const written = await KINDS[target.kind].write(target.path, document, { lockToken: input.lockToken ?? null });
  return { kind: target.kind, ...written };
}

export type PutToolInput = {
  path: unknown;
  document: unknown;
  expectedHash?: unknown;
  force?: unknown;
  lockToken?: string | null;
};

/**
 * Create or replace a document. Replacing needs expectedHash from a read, or force. A hash that does not match
 * is 409 conflict and nothing is written. The previous file becomes a revision.
 */
export async function putToolDocument(input: PutToolInput, kind?: ToolKind): Promise<ToolWriteResult & { kind: ToolKind }> {
  const target = requireToolPath(input.path, kind);
  if (input.document == null) throw httpFail(400, "document is required", "invalid");
  if (input.expectedHash != null && typeof input.expectedHash !== "string") {
    throw httpFail(400, "expectedHash must be a string", "invalid");
  }
  if (input.force != null && typeof input.force !== "boolean") throw httpFail(400, "force must be a boolean", "invalid");
  const written = await KINDS[target.kind].write(target.path, input.document, {
    expectedHash: typeof input.expectedHash === "string" ? input.expectedHash : undefined,
    force: input.force === true,
    lockToken: input.lockToken ?? null,
  });
  return { kind: target.kind, ...written };
}

export async function trashToolDocument(filePath: unknown, kind?: ToolKind, lockToken?: string | null) {
  const target = requireToolPath(filePath, kind);
  const item = await moveToTrash(target.path, { lockToken });
  return { kind: target.kind, path: target.path, trashed: true, trashId: item.id };
}

export async function checkToolDocument(filePath: unknown, kind?: ToolKind) {
  const read = await readToolDocument(filePath, kind);
  const muted = documentWarningsMuted(read.document as MutableWarnings);
  const warnings = muted ? [] : await documentWarnings(read.kind, read.document, read.path, documentLibrary());
  return { kind: read.kind, path: read.path, hash: read.hash, warnings, muted };
}

/** The warnings for a document already in hand, muted or not. */
export async function documentWarnings(kind: ToolKind, document: unknown, filePath: string, library: DocumentLibrary): Promise<unknown[]> {
  return KINDS[kind].warnings(document as never, filePath, library);
}

export async function toolDocumentCsv(filePath: unknown, kind?: ToolKind) {
  const read = await readToolDocument(filePath, kind);
  return { kind: read.kind, path: read.path, csv: toCsv(KINDS[read.kind].csvRows(read.document as never)) };
}

export type ImportToolInput = {
  path: unknown;
  text: unknown;
  name?: unknown;
  format?: unknown;
  overlapNote?: unknown;
  force?: unknown;
};

const MAX_IMPORT_CHARS = 8_000_000;

/** Build a document from CSV or tab-separated text with the editor's importer, then create it. force replaces an existing file. */
export async function importToolDocument(input: ImportToolInput, kind?: ToolKind) {
  const target = requireToolPath(input.path, kind);
  if (typeof input.text !== "string" || !input.text.trim()) throw httpFail(400, "text is required", "invalid");
  if (input.text.length > MAX_IMPORT_CHARS) throw httpFail(413, "That table is larger than 8 MB.", "too_large");
  if (input.name != null && typeof input.name !== "string") throw httpFail(400, "name must be a string", "invalid");
  if (input.format != null && typeof input.format !== "string") throw httpFail(400, "format must be a string", "invalid");
  if (input.format != null && target.kind !== "cablemaps") throw httpFail(400, "format applies to cable maps only.", "invalid");
  if (input.overlapNote != null && typeof input.overlapNote !== "string") throw httpFail(400, "overlapNote must be a string", "invalid");
  if (input.overlapNote != null && target.kind !== "ipplans") throw httpFail(400, "overlapNote applies to IP and VLAN plans only.", "invalid");
  if (input.force != null && typeof input.force !== "boolean") throw httpFail(400, "force must be a boolean", "invalid");
  const name = (typeof input.name === "string" && input.name.trim()) || stemOf(target.path, target.kind);
  const imported = KINDS[target.kind].importText(input.text, name, {
    format: typeof input.format === "string" ? input.format : undefined,
    overlapNote: typeof input.overlapNote === "string" ? input.overlapNote : undefined,
  });
  const written = input.force === true
    ? await KINDS[target.kind].write(target.path, imported.document, { force: true })
    : await createToolDocument({ path: target.path, document: imported.document }, target.kind);
  return { kind: target.kind, ...written, ignored: imported.ignored, warnings: imported.warnings };
}

const FACES: readonly ElevationFace[] = ["front", "rear", "both"];

/** The rack elevation picture the editor exports, as SVG text. */
export async function rackElevationPicture(
  filePath: unknown,
  options: { face?: unknown; row?: unknown; rack?: unknown; background?: unknown } = {},
): Promise<string> {
  const read = await readToolDocument(filePath, "racks");
  if (options.face != null && !FACES.includes(options.face as ElevationFace)) {
    throw httpFail(400, "face must be front, rear, or both", "invalid");
  }
  for (const key of ["row", "rack", "background"] as const) {
    if (options[key] != null && typeof options[key] !== "string") throw httpFail(400, `${key} must be a string`, "invalid");
  }
  // face and background are written into the SVG, so neither is passed through from the
  // request: face is one of the constants and background is rebuilt from its parsed number.
  const face = FACES.find((choice) => choice === options.face) ?? "front";
  return rackElevationSvg(read.document as Parameters<typeof rackElevationSvg>[0], {
    face,
    row: typeof options.row === "string" ? options.row : undefined,
    rackId: typeof options.rack === "string" ? options.rack : undefined,
    background: hexColor(options.background),
  });
}

/** A #rgb to #rrggbbaa color rebuilt from its digits, or null when none was sent. */
function hexColor(value: unknown): string | null {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  const match = /^#([0-9a-fA-F]{3,8})$/.exec(raw);
  if (!match || match[1].length === 5 || match[1].length === 7) {
    throw httpFail(400, "background must be a hex color, such as #ffffff", "invalid");
  }
  const digits = match[1].length;
  return `#${Number.parseInt(match[1], 16).toString(16).padStart(digits, "0")}`;
}

/** A hop for the API. `colors` names the tube and fiber, so the drawing colors are left out. */
function plainHop(hop: StrandHop) {
  if (hop.kind !== "strand") return hop;
  const { tube: _tube, fiber: _fiber, ...rest } = hop;
  return rest;
}

/** Follow one strand of a fiber cable through its splices, as the Fiber strands view does. */
function traceFiberStrand(document: CableMapDocument, query: string, strandValue: unknown) {
  const strand = typeof strandValue === "number" ? strandValue : /^\d{1,6}$/.test(String(strandValue).trim()) ? Number(strandValue) : NaN;
  if (!Number.isInteger(strand)) throw httpFail(400, "strand must be a whole number", "invalid");
  const wanted = query.trim().toLowerCase();
  const byId = document.trunks.find((trunk) => trunk.id === query.trim());
  const named = byId ? [byId] : document.trunks.filter((trunk) => trunk.label.trim().toLowerCase() === wanted);
  if (named.length === 0) throw httpFail(404, `That cable map has no fiber cable named ${query.trim()}.`, "not_found");
  if (named.length > 1) throw httpFail(400, `${named.length} fiber cables are named ${query.trim()}. Send its row id.`, "ambiguous");
  const trunk = named[0]!;
  const trace = traceStrand(document, trunk.id, strand);
  if (trace.hops.length === 0) throw httpFail(400, trace.warning, "invalid");
  return {
    cable: trunk.label || trunk.id,
    cableId: trunk.id,
    strand,
    hops: trace.hops.map(plainHop),
    splices: trace.splices,
    totalLoss: trace.totalLoss,
    lossCount: trace.lossCount,
    warning: trace.warning || null,
  };
}

/** Follow one cable or port through the patch panels in a cable map, or one fiber strand through its splices. */
export async function traceCableMap(filePath: unknown, query: unknown, strand?: unknown) {
  if (typeof query !== "string" || !query.trim()) throw httpFail(400, "cable is required", "invalid");
  const read = await readToolDocument(filePath, "cablemaps");
  if (strand !== undefined) {
    return { kind: read.kind, path: read.path, ...traceFiberStrand(read.document as CableMapDocument, query, strand) };
  }
  const trace = traceCable(read.document as Parameters<typeof traceCable>[0], query);
  return { kind: read.kind, path: read.path, cable: query, steps: trace.steps, warning: trace.warning || null };
}
