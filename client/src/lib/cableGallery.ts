import {
  CABLE_TEMPLATE_CATEGORY,
  CABLE_TEMPLATES,
  cableTemplateById,
  isCableTemplateId,
} from "../../../server/src/cableMap/templates.ts";
import type { TemplateSummary } from "../types";

export type GalleryTemplate = TemplateSummary & {
  kind: "diagram" | "cable";
  preview: readonly string[];
  previewText?: string;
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

export function diagramGalleryCards(templates: readonly TemplateSummary[]): GalleryTemplate[] {
  return templates.map((item) => ({ ...item, kind: "diagram", preview: [] }));
}

export { cableTemplateById, CABLE_TEMPLATE_CATEGORY, isCableTemplateId };
