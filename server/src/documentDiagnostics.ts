/**
 * Check results for a tool document as Diagram health lists them: the message,
 * the part of the document, and what a link opens. No store and no disk, so
 * the CLI can check a file on its own.
 */
import { validateFiber } from "./cableMap/fiber.js";
import { validateMap } from "./cableMap/grid.js";
import { normalizeDocument, type CableMapDocument } from "./cableMap/model.js";
import { validateInventory } from "./circuits/grid.js";
import { normalizeCircuitInventory } from "./circuits/model.js";
import { documentWarningsMuted } from "./documentMute.js";
import { validateIpPlan } from "./ipplans/grid.js";
import { normalizeIpPlan } from "./ipplans/model.js";
import { normalizeSite } from "./sites/model.js";
import type { UnreadableDiagram } from "./readError.js";
import { validateRackElevation } from "./racks/grid.js";
import { normalizeRackElevation } from "./racks/model.js";
import { validateRunbook } from "./runbooks/grid.js";
import { normalizeRunbook } from "./runbooks/model.js";
import { TOOL_KIND_INFO, type ToolKind } from "./toolKinds.js";
import type { FindTarget } from "./valueFind.js";

export type DocumentDiagnostic = {
  /** An error is a file that is not the document its name says. Every check result is a warning. */
  severity: "error" | "warning";
  message: string;
  /** The part of the document it is about, such as `Devices` or `Schedule`. Blank for the whole file. */
  where: string;
  /** What a link opens to show it. */
  target?: FindTarget;
};

export type DocumentFindings = { path: string; kind: ToolKind; diagnostics: DocumentDiagnostic[] };

export type DocumentHealthPass = {
  checked: number;
  /** Documents that were read and checked on this pass. The rest came from memory. */
  relinted: number;
  items: DocumentFindings[];
  unreadable: UnreadableDiagram[];
  /** Documents whose warnings are muted. Paths only. */
  muted: string[];
};

export type DocumentHealthSummary = {
  checked: number;
  errors: number;
  warnings: number;
  unreadable: number;
  muted: number;
  items: { path: string; errors: number; warnings: number; muted: boolean }[];
};

/** The fields the checks put on a warning, across the kinds. */
export type RawWarning = {
  message: string;
  runId?: string;
  fiberId?: string;
  circuitId?: string;
  linkPath?: string;
  stepId?: string | null;
  field?: string;
  table?: string | null;
  rowId?: string | null;
  column?: string;
};

const TABLE_NAMES: Readonly<Record<string, string>> = {
  racks: "Racks",
  devices: "Devices",
  ports: "Ports",
  pdus: "Power",
  subnets: "Subnets",
  vlans: "VLANs",
  hosts: "Hosts",
};

function cablePlace(document: CableMapDocument, raw: RawWarning): Pick<DocumentDiagnostic, "where" | "target"> {
  if (raw.fiberId !== undefined) {
    const splice = (document.splices ?? []).find((item) => item.id === raw.fiberId);
    if (splice) return { where: "Splices", target: { splicePoint: splice.closureId } };
    const cable = document.trunks.find((item) => item.id === raw.fiberId);
    return { where: "Fiber strands", ...(cable ? { target: { fiberCable: cable.id } } : {}) };
  }
  const label = document.runs.find((run) => run.id === raw.runId)?.label.trim();
  return { where: "Schedule", ...(label ? { target: { cable: label } } : {}) };
}

function place(kind: ToolKind, document: unknown, raw: RawWarning): Pick<DocumentDiagnostic, "where" | "target"> {
  switch (kind) {
    case "cablemaps":
      return cablePlace(document as CableMapDocument, raw);
    case "circuits":
      return { where: "Circuits", ...(raw.circuitId ? { target: { row: raw.circuitId } } : {}) };
    case "runbooks":
      if (raw.stepId) return { where: "Steps", target: { view: "steps", row: raw.stepId } };
      return raw.field ? { where: "Change record", target: { view: "record", field: raw.field } } : { where: "Steps", target: { view: "steps" } };
    case "sites":
      return { where: "Documents", ...(raw.linkPath ? { target: { row: raw.linkPath } } : {}) };
    default: {
      const form = kind === "racks" ? { name: "Site", view: "site" } : { name: "Plan", view: "plan" };
      const target: FindTarget = { view: raw.table ?? form.view };
      if (raw.rowId) target.row = raw.rowId;
      if (raw.column) target.field = raw.column;
      return { where: raw.table ? (TABLE_NAMES[raw.table] ?? raw.table) : form.name, target };
    }
  }
}

export function documentDiagnostics(kind: ToolKind, document: unknown, warnings: readonly RawWarning[]): DocumentDiagnostic[] {
  return warnings.map((item) => ({ severity: "warning", message: item.message, ...place(kind, document, item) }));
}

/** A file that opened but is not the document its name says. */
export function invalidDocument(message: string): DocumentDiagnostic {
  return { severity: "error", message, where: "" };
}

/** The checks that need only the document itself. */
function ownChecks(kind: ToolKind, value: unknown): { document: { warningsMuted?: true }; warnings: RawWarning[] } | null {
  switch (kind) {
    case "cablemaps": {
      const document = normalizeDocument(value);
      if (!document) return null;
      return { document, warnings: [...validateMap(document), ...validateFiber(document).map(({ id, message }) => ({ fiberId: id, message }))] };
    }
    case "circuits": {
      const document = normalizeCircuitInventory(value);
      return document && { document, warnings: validateInventory(document) };
    }
    case "runbooks": {
      const document = normalizeRunbook(value);
      return document && { document, warnings: validateRunbook(document) };
    }
    case "racks": {
      const document = normalizeRackElevation(value);
      return document && { document, warnings: validateRackElevation(document) };
    }
    case "ipplans": {
      const document = normalizeIpPlan(value);
      return document && { document, warnings: validateIpPlan(document) };
    }
    case "sites": {
      const document = normalizeSite(value);
      return document && { document, warnings: [] };
    }
  }
}

/** False when the text is damaged, or is not the kind of document its file name says. */
export function isReadableDocument(kind: ToolKind, text: string): boolean {
  try {
    return ownChecks(kind, JSON.parse(text)) !== null;
  } catch {
    return false;
  }
}

/** Check a document's text with no library, as `nerdgram lint` does for a file on disk. Links to other documents are not checked. */
export function lintDocumentText(kind: ToolKind, text: string): { diagnostics: DocumentDiagnostic[]; muted: boolean } {
  const { label } = TOOL_KIND_INFO[kind];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { diagnostics: [invalidDocument(`That ${label} file is not valid JSON.`)], muted: false };
  }
  const checked = ownChecks(kind, value);
  if (!checked) return { diagnostics: [invalidDocument(`That file is not ${/^[aeiou]/i.test(label) ? "an" : "a"} ${label}.`)], muted: false };
  if (documentWarningsMuted(checked.document)) return { diagnostics: [], muted: true };
  return { diagnostics: documentDiagnostics(kind, checked.document, checked.warnings), muted: false };
}
