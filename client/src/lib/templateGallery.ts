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
  /** Optional subgroup inside the category, from `nerdgram.group`. */
  group?: string;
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
      template.group ?? "",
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

/** Categories filled by the tool template catalogs, not by `.mmd` files. */
const TOOL_CATEGORIES: readonly string[] = [
  CABLE_TEMPLATE_CATEGORY,
  CIRCUIT_TEMPLATE_CATEGORY,
  RUNBOOK_TEMPLATE_CATEGORY,
  RACKS_TEMPLATE_CATEGORY,
  IPPLAN_TEMPLATE_CATEGORY,
];

/** Gallery sections. Every category is listed even when it has no templates. */
export const TEMPLATE_CATEGORIES = [
  "Network",
  "Software",
  "Internet & Cloud",
  "Security",
  "OT & Industrial",
  "Data Center",
  "Operations & Planning",
  "Project Planning",
  "Workflows",
  "Data, Analytics & Frameworks",
  "AI & ML",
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

export const USER_TEMPLATE_CATEGORY = "User created";

/** Overview shelves. Every category in `TEMPLATE_CATEGORIES` sits on exactly one. */
export const TEMPLATE_SHELVES: readonly { id: string; title: string; categories: readonly string[] }[] = [
  {
    id: "diagrams",
    title: "Diagrams",
    categories: TEMPLATE_CATEGORIES.filter(
      (name) => !TOOL_CATEGORIES.includes(name) && name !== USER_TEMPLATE_CATEGORY,
    ),
  },
  { id: "tools", title: "Tools", categories: TOOL_CATEGORIES },
  { id: "yours", title: "Yours", categories: [USER_TEMPLATE_CATEGORY] },
];

/** One line for each category tile. A category with no line shows its count alone. */
export const CATEGORY_BLURBS: Readonly<Record<string, string>> = {
  Network: "Topologies, packet headers, requirements, and syntax diagrams.",
  Software: "Flowcharts, sequences, classes, states, and data models.",
  "Internet & Cloud": "WAN, internet edge, VPN, and cloud provider networks.",
  Security: "Firewall policy, segmentation, zero trust, and incident flow.",
  "OT & Industrial": "Purdue model, SCADA, and plant networks.",
  "Data Center": "Racks, fabrics, storage, power, and cooling.",
  "Operations & Planning": "Change windows, migrations, boards, and mind maps.",
  "Project Planning": "Gantt charts, boards, timelines, mindmaps, and trees.",
  Workflows: "Journeys, event models, agent flows, data cards, and Git graphs.",
  "Data, Analytics & Frameworks": "Charts, Sankey flows, and analysis frameworks.",
  "AI & ML": "Agent flows, model architectures, benchmarks, and training data.",
  [CABLE_TEMPLATE_CATEGORY]: "Patch panels, runs, and IDF layouts for the cable editor.",
  [CIRCUIT_TEMPLATE_CATEGORY]: "Carrier circuits with IDs, sites, and contacts.",
  [RUNBOOK_TEMPLATE_CATEGORY]: "Step-by-step change plans with checks and rollback.",
  [RACKS_TEMPLATE_CATEGORY]: "Rack layouts with devices, power, and space.",
  [IPPLAN_TEMPLATE_CATEGORY]: "Address blocks, subnets, and VLANs.",
  [USER_TEMPLATE_CATEGORY]: "Templates you saved with Create as template.",
};

/** The category a `#template-…` section link names, or null. */
export function categoryForHash(hash: string, extra: readonly string[] = []): string | null {
  let id = hash.replace(/^#/, "");
  try {
    id = decodeURIComponent(id);
  } catch {
    // Keep the raw text.
  }
  if (!id) return null;
  return [...TEMPLATE_CATEGORIES, ...extra].find((name) => templateSectionId(name) === id) ?? null;
}

/** The spelling a category has in the gallery, matched without case. Null when nothing has it. */
export function canonicalCategory(value: string, extra: readonly string[] = []): string | null {
  const wanted = value.trim().toLowerCase();
  if (!wanted) return null;
  return [...TEMPLATE_CATEGORIES, ...extra].find((name) => name.trim().toLowerCase() === wanted) ?? null;
}

export type TemplateSubgroup<T> = { group: string | null; templates: T[] };

/**
 * Subgroups inside one category, in the order they first appear. With no
 * group on any template there is one untitled subgroup. Templates without a
 * group go last, under "More templates", when the others have one.
 */
export function subgroupTemplates<T extends { group?: string }>(templates: readonly T[]): TemplateSubgroup<T>[] {
  const named = new Map<string, T[]>();
  const loose: T[] = [];
  for (const item of templates) {
    const group = item.group?.trim() ?? "";
    if (!group) {
      loose.push(item);
      continue;
    }
    const list = named.get(group) ?? [];
    list.push(item);
    named.set(group, list);
  }
  if (named.size === 0) return templates.length ? [{ group: null, templates: [...templates] }] : [];
  const out: TemplateSubgroup<T>[] = [...named].map(([group, list]) => ({ group, templates: list }));
  if (loose.length) out.push({ group: "More templates", templates: loose });
  return out;
}

export type CategorySummary<T> = { category: string; count: number; types: string[]; first: T | null };

/** Tile facts for each category: how many, which diagram types, and the first template for the preview. */
export function categorySummaries<T extends TemplateCardFields>(
  templates: readonly T[],
  categories: readonly string[],
): CategorySummary<T>[] {
  return categories.map((category) => {
    const key = category.trim().toLowerCase();
    const inside = templates.filter((item) => item.category.trim().toLowerCase() === key);
    return { category, count: inside.length, types: uniqueSorted(inside.map((item) => item.diagramType)), first: inside[0] ?? null };
  });
}

/** Categories that templates name but the gallery does not list, such as one dropped into `templates/`. */
export function extraCategories(templates: readonly TemplateCardFields[]): string[] {
  const known = new Set(TEMPLATE_CATEGORIES.map((name) => name.toLowerCase()));
  return uniqueSorted(templates.map((item) => item.category).filter((name) => name.trim() && !known.has(name.trim().toLowerCase())));
}
