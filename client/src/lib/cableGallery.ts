import {
  CABLE_TEMPLATE_CATEGORY,
  CABLE_TEMPLATES,
  cableTemplateById,
  isCableTemplateId,
} from "../../../server/src/cableMap/templates.ts";
import {
  CIRCUIT_TEMPLATE_CATEGORY,
  CIRCUIT_TEMPLATES,
  circuitTemplateById,
  isCircuitTemplateId,
} from "../../../server/src/circuits/templates.ts";
import {
  RUNBOOK_TEMPLATE_CATEGORY,
  RUNBOOK_TEMPLATES,
  isRunbookTemplateId,
  runbookTemplateById,
} from "../../../server/src/runbooks/templates.ts";
import {
  RACKS_TEMPLATE_CATEGORY,
  RACKS_TEMPLATES,
  isRacksTemplateId,
  racksTemplateById,
} from "../../../server/src/racks/templates.ts";
import {
  IPPLAN_TEMPLATE_CATEGORY,
  IPPLAN_TEMPLATES,
  isIpPlanTemplateId,
  ipPlanTemplateById,
} from "../../../server/src/ipplans/templates.ts";
import type { CircuitTemplateRecord, IpPlanTemplateRecord, RacksTemplateRecord, RunbookTemplateRecord } from "../api";
import type { TemplateSummary } from "../types";

export type GalleryTemplate = TemplateSummary & {
  kind: "diagram" | "cable" | "circuit" | "runbook" | "racks" | "ipplan";
  preview: readonly string[];
  previewText?: string;
  /** A user template's saved document, for its thumbnail. Built-in templates build theirs on demand. */
  document?: unknown;
};

export function cableGalleryCards(): GalleryTemplate[] {
  return CABLE_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: CABLE_TEMPLATE_CATEGORY,
    theme: null,
    diagramType: "Cable map",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "builtin",
    kind: "cable",
    preview: item.summary,
    previewText: item.summary.join("\n"),
  }));
}

export function circuitGalleryCards(): GalleryTemplate[] {
  return CIRCUIT_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: CIRCUIT_TEMPLATE_CATEGORY,
    theme: null,
    diagramType: "Circuit inventory",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "builtin",
    kind: "circuit",
    preview: item.summary,
    previewText: item.summary.join("\n"),
  }));
}

/** Cards for circuit templates saved with Create as template. They sit in User created. */
export function userCircuitGalleryCards(templates: readonly CircuitTemplateRecord[]): GalleryTemplate[] {
  return templates.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: item.category,
    theme: null,
    diagramType: "Circuit inventory",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "user",
    kind: "circuit",
    preview: item.summary ?? [],
    previewText: (item.summary ?? []).join("\n"),
    document: item.document,
  }));
}

export function runbookGalleryCards(): GalleryTemplate[] {
  return RUNBOOK_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: RUNBOOK_TEMPLATE_CATEGORY,
    theme: null,
    diagramType: "Change runbook",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "builtin",
    kind: "runbook",
    preview: item.summary,
    previewText: item.summary.join("\n"),
  }));
}

/** Cards for change runbook templates saved with Create as template. They sit in User created. */
export function userRunbookGalleryCards(templates: readonly RunbookTemplateRecord[]): GalleryTemplate[] {
  return templates.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: item.category,
    theme: null,
    diagramType: "Change runbook",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "user",
    kind: "runbook",
    preview: item.summary ?? [],
    previewText: (item.summary ?? []).join("\n"),
    document: item.document,
  }));
}

export function racksGalleryCards(): GalleryTemplate[] {
  return RACKS_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: RACKS_TEMPLATE_CATEGORY,
    theme: null,
    diagramType: "Rack elevation",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "builtin",
    kind: "racks",
    preview: item.summary,
    previewText: item.summary.join("\n"),
  }));
}

export function ipPlanGalleryCards(): GalleryTemplate[] {
  return IPPLAN_TEMPLATES.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: IPPLAN_TEMPLATE_CATEGORY,
    theme: null,
    diagramType: "IP and VLAN plan",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "builtin",
    kind: "ipplan",
    preview: [...item.summary],
    previewText: item.summary.join("\n"),
  }));
}

/** Cards for IP and VLAN plan templates saved with Create as template. They sit in User created. */
export function userIpPlanGalleryCards(templates: readonly IpPlanTemplateRecord[]): GalleryTemplate[] {
  return templates.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: item.category,
    theme: null,
    diagramType: "IP and VLAN plan",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "user",
    kind: "ipplan",
    preview: item.summary ?? [],
    previewText: (item.summary ?? []).join("\n"),
    document: item.document,
  }));
}

/** Cards for rack elevation templates saved with Create as template. They sit in User created. */
export function userRacksGalleryCards(templates: readonly RacksTemplateRecord[]): GalleryTemplate[] {
  return templates.map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description,
    tags: [...item.tags],
    category: item.category,
    theme: null,
    diagramType: "Rack elevation",
    cacheKey: item.id,
    malformed: false,
    error: null,
    source: "",
    origin: "user",
    kind: "racks",
    preview: item.summary ?? [],
    previewText: (item.summary ?? []).join("\n"),
    document: item.document,
  }));
}

const builtDocuments = new Map<string, unknown>();

/**
 * The document a built-in tool template makes, for its thumbnail. Built once
 * per template and kept, so the gallery does not rebuild it on each render.
 */
export function builtinToolDocument(template: Pick<GalleryTemplate, "id" | "kind" | "origin">): unknown {
  if (template.origin !== "builtin" || template.kind === "diagram") return undefined;
  const key = galleryKey(template);
  if (builtDocuments.has(key)) return builtDocuments.get(key);
  const document: unknown =
    template.kind === "cable"
      ? cableTemplateById(template.id)
      : template.kind === "circuit"
        ? circuitTemplateById(template.id)
        : template.kind === "runbook"
          ? runbookTemplateById(template.id)
          : template.kind === "racks"
            ? racksTemplateById(template.id)
            : ipPlanTemplateById(template.id);
  builtDocuments.set(key, document ?? undefined);
  return document ?? undefined;
}

/** The document a tool template's thumbnail is drawn from. */
export function toolTemplateDocument(template: GalleryTemplate): unknown {
  return template.document ?? builtinToolDocument(template);
}

/** Gallery cards of different kinds can share an id, so a pick is kind and id. */
export function galleryKey(template: Pick<GalleryTemplate, "id" | "kind">): string {
  return `${template.kind}:${template.id}`;
}

export function diagramGalleryCards(templates: readonly TemplateSummary[]): GalleryTemplate[] {
  return templates.map((item) => ({ ...item, kind: "diagram", preview: [] }));
}

export {
  cableTemplateById,
  CABLE_TEMPLATE_CATEGORY,
  circuitTemplateById,
  CIRCUIT_TEMPLATE_CATEGORY,
  isCableTemplateId,
  isCircuitTemplateId,
  isRunbookTemplateId,
  runbookTemplateById,
  RUNBOOK_TEMPLATE_CATEGORY,
  isRacksTemplateId,
  racksTemplateById,
  RACKS_TEMPLATE_CATEGORY,
  isIpPlanTemplateId,
  ipPlanTemplateById,
  IPPLAN_TEMPLATE_CATEGORY,
};
