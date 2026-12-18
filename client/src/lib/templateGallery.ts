import { CABLE_TEMPLATE_CATEGORY } from "../../../server/src/cableMap/templates.ts";
import { CIRCUIT_TEMPLATE_CATEGORY } from "../../../server/src/circuits/templates.ts";
import { RUNBOOK_TEMPLATE_CATEGORY } from "../../../server/src/runbooks/templates.ts";
import { RACKS_TEMPLATE_CATEGORY } from "../../../server/src/racks/templates.ts";
import { IPPLAN_TEMPLATE_CATEGORY } from "../../../server/src/ipplans/templates.ts";
import type { TreeNode } from "../types";

export type TemplateCardFields = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  category: string;
  diagramType: string;
  /** Extra card text, such as a cable map preview, included in search. */
  previewText?: string;
};

export type TemplateFilters = {
  query?: string;
  category?: string;
  diagramType?: string;
  tag?: string;
};

/** Case-insensitive unique labels, sorted for filter menus. */
export function uniqueSorted(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  out.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return out;
}

/**
 * Gallery search. The query matches the name, description, tags, category,
 * diagram type, and id. Category, type, and tag filters are exact (ignoring
 * case) and stack with the query.
 */
export function filterTemplates<T extends TemplateCardFields>(
  templates: readonly T[],
  filters: TemplateFilters,
): T[] {
  const needle = filters.query?.trim().toLowerCase() ?? "";
  const category = filters.category?.trim().toLowerCase() ?? "";
  const diagramType = filters.diagramType?.trim().toLowerCase() ?? "";
  const tag = filters.tag?.trim().toLowerCase() ?? "";
  return templates.filter((template) => {
    if (category && template.category.trim().toLowerCase() !== category) return false;
    if (diagramType && template.diagramType.trim().toLowerCase() !== diagramType) return false;
    if (tag && !template.tags.some((item) => item.trim().toLowerCase() === tag)) return false;
    if (!needle) return true;
    const haystack = [
      template.title,
      template.description,
      template.category,
      template.diagramType,
      template.id,
      template.previewText ?? "",
      ...template.tags,
    ]
      .join("\n")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function folderInTree(nodes: readonly TreeNode[], target: string): boolean {
  if (!target) return true;
  const walk = (list: readonly TreeNode[]): boolean => {
    for (const node of list) {
      if (node.type === "folder" && node.path === target) return true;
      if (node.children && walk(node.children)) return true;
    }
    return false;
  };
  return walk(nodes);
}

export function templatePresentHref(id: string): string {
  return `/templates/present/${encodeURIComponent(id)}`;
}

/** Section anchor used by the gallery jump links and the cable map shortcut. */
export function templateSectionId(category: string): string {
  const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `template-${slug}`;
}

/** Gallery address that lands on the Cable maps section after a reload. */
export function cableTemplatesHref(): string {
  return `/templates?category=${encodeURIComponent(CABLE_TEMPLATE_CATEGORY)}#${templateSectionId(CABLE_TEMPLATE_CATEGORY)}`;
}

/** Gallery address that lands on the Circuit inventories section after a reload. */
export function circuitTemplatesHref(): string {
  return `/templates?category=${encodeURIComponent(CIRCUIT_TEMPLATE_CATEGORY)}#${templateSectionId(CIRCUIT_TEMPLATE_CATEGORY)}`;
}

/** Gallery address that lands on the Change runbooks section after a reload. */
export function runbookTemplatesHref(): string {
  return `/templates?category=${encodeURIComponent(RUNBOOK_TEMPLATE_CATEGORY)}#${templateSectionId(RUNBOOK_TEMPLATE_CATEGORY)}`;
}

/** Gallery address that lands on the Rack elevations section after a reload. */
export function racksTemplatesHref(): string {
  return `/templates?category=${encodeURIComponent(RACKS_TEMPLATE_CATEGORY)}#${templateSectionId(RACKS_TEMPLATE_CATEGORY)}`;
}

/** Gallery address that lands on the IP and VLAN plans section after a reload. */
export function ipPlanTemplatesHref(): string {
  return `/templates?category=${encodeURIComponent(IPPLAN_TEMPLATE_CATEGORY)}#${templateSectionId(IPPLAN_TEMPLATE_CATEGORY)}`;
}

export function templateEditHref(id: string): string {
  return `/templates/edit/${encodeURIComponent(id)}`;
}

/** Gallery sections. Every category is listed even when it has no templates. */
export const TEMPLATE_CATEGORIES = [
  "Network",
  "Software",
  "Internet & Cloud",
  "Security",
  "OT & Industrial",
  "Data Center",
  "Operations & Planning",
  CABLE_TEMPLATE_CATEGORY,
  CIRCUIT_TEMPLATE_CATEGORY,
  RUNBOOK_TEMPLATE_CATEGORY,
  RACKS_TEMPLATE_CATEGORY,
  IPPLAN_TEMPLATE_CATEGORY,
  "User created",
] as const;

export type TemplateSection<T> = {
  category: string;
  templates: T[];
};

/**
 * Group templates into the fixed category order. With no search and no
 * filters, every category is present, including empty ones. While a search
 * or filter is active, sections with no matches are left out.
 */
export function groupTemplateSections<T extends TemplateCardFields>(
  templates: readonly T[],
  filters: TemplateFilters,
): TemplateSection<T>[] {
  const narrowing = Boolean(filters.query?.trim() || filters.diagramType?.trim() || filters.tag?.trim());
  const shown = filterTemplates(templates, filters);
  const wanted = filters.category?.trim();
  const categories = wanted
    ? TEMPLATE_CATEGORIES.filter((name) => name.toLowerCase() === wanted.toLowerCase())
    : [...TEMPLATE_CATEGORIES];
  const sections: TemplateSection<T>[] = categories.map((category) => ({
    category,
    templates: shown.filter((item) => item.category.trim().toLowerCase() === category.toLowerCase()),
  }));
  const known = new Set(TEMPLATE_CATEGORIES.map((name) => name.toLowerCase()));
  if (!wanted) {
    const extras = uniqueSorted(
      shown.map((item) => item.category).filter((name) => !known.has(name.trim().toLowerCase())),
    );
    for (const category of extras) {
      sections.push({
        category,
        templates: shown.filter((item) => item.category.trim().toLowerCase() === category.toLowerCase()),
      });
    }
  }
  if (!narrowing) return sections;
  return sections.filter((section) => section.templates.length > 0);
}
