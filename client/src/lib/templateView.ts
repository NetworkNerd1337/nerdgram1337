/**
 * Template gallery layout and category order. One choice each for the whole gallery, kept in this
 * browser the same way the dashboard keeps its Grid or List choice.
 */
export const TEMPLATE_VIEW_KEY = "nerdgram.templates.view";
export const TEMPLATE_SORT_KEY = "nerdgram.templates.categorySort";

/** Grid or List, the same names the dashboard uses. */
export type TemplateView = "grid" | "list";

export function readTemplateView(storage: Pick<Storage, "getItem"> | null): TemplateView {
  try {
    const raw = storage?.getItem(TEMPLATE_VIEW_KEY);
    // Older releases stored "cards" for the grid. Anything but "list" is the grid.
    return raw === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

export function writeTemplateView(storage: Pick<Storage, "setItem"> | null, view: TemplateView): void {
  try {
    storage?.setItem(TEMPLATE_VIEW_KEY, view);
  } catch {
    // Private mode still switches the layout for this visit.
  }
}

/** How categories are ordered on the overview, in the side rail, and in search results. */
export type CategorySort = "gallery" | "name-asc" | "name-desc" | "most" | "fewest";

export const CATEGORY_SORTS: readonly { value: CategorySort; label: string }[] = [
  { value: "gallery", label: "Gallery order" },
  { value: "name-asc", label: "Name, A to Z" },
  { value: "name-desc", label: "Name, Z to A" },
  { value: "most", label: "Most templates" },
  { value: "fewest", label: "Fewest templates" },
];

export function isCategorySort(value: unknown): value is CategorySort {
  return CATEGORY_SORTS.some((item) => item.value === value);
}

export function readCategorySort(storage: Pick<Storage, "getItem"> | null): CategorySort {
  try {
    const raw = storage?.getItem(TEMPLATE_SORT_KEY);
    return isCategorySort(raw) ? raw : "gallery";
  } catch {
    return "gallery";
  }
}

export function writeCategorySort(storage: Pick<Storage, "setItem"> | null, sort: CategorySort): void {
  try {
    storage?.setItem(TEMPLATE_SORT_KEY, sort);
  } catch {
    // Private mode still sorts for this visit.
  }
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true });

/**
 * Order categories. Gallery order keeps the order given. Count ties fall back to the name, so the
 * order never depends on how the list arrived.
 */
export function sortCategories<T extends { category: string; count: number }>(items: readonly T[], sort: CategorySort): T[] {
  const out = [...items];
  switch (sort) {
    case "name-asc":
      return out.sort((a, b) => byName(a.category, b.category));
    case "name-desc":
      return out.sort((a, b) => byName(b.category, a.category));
    case "most":
      return out.sort((a, b) => b.count - a.count || byName(a.category, b.category));
    case "fewest":
      return out.sort((a, b) => a.count - b.count || byName(a.category, b.category));
    default:
      return out;
  }
}
