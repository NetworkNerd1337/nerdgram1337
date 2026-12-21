import { describe, expect, it } from "vitest";
import {
  CATEGORY_BLURBS,
  TEMPLATE_CATEGORIES,
  TEMPLATE_SHELVES,
  canonicalCategory,
  categoryForHash,
  categorySummaries,
  extraCategories,
  filterTemplates,
  folderInTree,
  groupTemplateSections,
  subgroupTemplates,
  templateSectionId,
  uniqueSorted,
} from "../src/lib/templateGallery";
import { TEMPLATE_VIEW_KEY, readTemplateView, writeTemplateView } from "../src/lib/templateView";
import type { TreeNode } from "../src/types";

const cards = [
  {
    id: "network-topology",
    title: "Network topology",
    description: "A campus access path",
    tags: ["network", "vlan"],
    category: "Network",
    diagramType: "Flowchart",
  },
  {
    id: "home-lab",
    title: "Home lab",
    description: "Hypervisor and storage",
    tags: ["lab", "nas"],
    category: "Lab",
    diagramType: "Architecture",
  },
  {
    id: "sequence-starter",
    title: "Sequence starter",
    description: "A few participants",
    tags: ["sequence", "starter"],
    category: "Starter",
    diagramType: "Sequence",
  },
];

const tree: TreeNode[] = [
  {
    name: "Lab",
    path: "Lab",
    type: "folder",
    mtimeMs: 0,
    children: [
      { name: "Notes.mmd", path: "Lab/Notes.mmd", type: "file", mtimeMs: 0 },
      { name: "Nested", path: "Lab/Nested", type: "folder", mtimeMs: 0, children: [] },
    ],
  },
];

describe("template gallery filters", () => {
  it("matches name, description, tags, category, and diagram type", () => {
    expect(filterTemplates(cards, { query: "campus" }).map((item) => item.id)).toEqual([
      "network-topology",
    ]);
    expect(filterTemplates(cards, { query: "nas" }).map((item) => item.id)).toEqual(["home-lab"]);
    expect(filterTemplates(cards, { query: "starter" }).map((item) => item.id)).toEqual([
      "sequence-starter",
    ]);
    expect(filterTemplates(cards, { query: "architecture" }).map((item) => item.id)).toEqual([
      "home-lab",
    ]);
    expect(filterTemplates(cards, { query: "network" }).map((item) => item.id)).toEqual([
      "network-topology",
    ]);
    expect(filterTemplates(cards, {}).map((item) => item.id)).toEqual(cards.map((item) => item.id));
  });

  it("stacks category, type, and tag filters with the query", () => {
    expect(filterTemplates(cards, { category: "starter", diagramType: "Sequence" }).map((item) => item.id)).toEqual([
      "sequence-starter",
    ]);
    expect(filterTemplates(cards, { tag: "VLAN", query: "path" }).map((item) => item.id)).toEqual([
      "network-topology",
    ]);
    expect(filterTemplates(cards, { category: "Lab", query: "campus" })).toEqual([]);
    expect(uniqueSorted(["Starter", " lab ", "Lab", ""])).toEqual(["lab", "Starter"]);
  });

  it("recognizes folders in the workspace tree", () => {
    expect(folderInTree(tree, "")).toBe(true);
    expect(folderInTree(tree, "Lab")).toBe(true);
    expect(folderInTree(tree, "Lab/Nested")).toBe(true);
    expect(folderInTree(tree, "Lab/Notes.mmd")).toBe(false);
    expect(folderInTree(tree, "Missing")).toBe(false);
  });

  it("keeps every category, including empty ones, until a search is active", () => {
    const sections = groupTemplateSections(cards, {});
    expect(sections.map((section) => section.category)).toEqual([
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
      "Cable maps",
      "Circuit inventories",
      "Change runbooks",
      "Rack elevations",
      "IP and VLAN plans",
      "User created",
      "Lab",
      "Starter",
    ]);
    expect(sections.find((section) => section.category === "User created")?.templates).toEqual([]);
    expect(sections.find((section) => section.category === "Network")?.templates.map((item) => item.id)).toEqual([
      "network-topology",
    ]);
    const filtered = groupTemplateSections(cards, { query: "campus" });
    expect(filtered.map((section) => section.category)).toEqual(["Network"]);
  });

  it("puts every category on exactly one overview shelf, with a blurb", () => {
    const shelved = TEMPLATE_SHELVES.flatMap((shelf) => shelf.categories);
    expect([...shelved].sort()).toEqual([...TEMPLATE_CATEGORIES].sort());
    expect(new Set(shelved).size).toBe(shelved.length);
    expect(TEMPLATE_SHELVES.map((shelf) => shelf.title)).toEqual(["Diagrams", "Tools", "Yours"]);
    expect(TEMPLATE_SHELVES[0]?.categories).toContain("Data, Analytics & Frameworks");
    expect(TEMPLATE_SHELVES[1]?.categories).toEqual([
      "Cable maps",
      "Circuit inventories",
      "Change runbooks",
      "Rack elevations",
      "IP and VLAN plans",
    ]);
    expect(TEMPLATE_SHELVES[2]?.categories).toEqual(["User created"]);
    for (const category of TEMPLATE_CATEGORIES) expect(CATEGORY_BLURBS[category], category).toBeTruthy();
  });

  it("reads a category from a section link and from any spelling", () => {
    expect(categoryForHash("#template-cable-maps")).toBe("Cable maps");
    expect(categoryForHash("#template-data-analytics-frameworks")).toBe("Data, Analytics & Frameworks");
    expect(categoryForHash(`#${templateSectionId("Lab")}`, ["Lab"])).toBe("Lab");
    expect(categoryForHash("#somewhere-else")).toBeNull();
    expect(categoryForHash("")).toBeNull();
    expect(categoryForHash("#%E0%A4%A")).toBeNull();
    expect(canonicalCategory("project planning")).toBe("Project Planning");
    expect(canonicalCategory(" WORKFLOWS ")).toBe("Workflows");
    expect(canonicalCategory("lab", ["Lab"])).toBe("Lab");
    expect(canonicalCategory("Nowhere")).toBeNull();
    expect(extraCategories(cards)).toEqual(["Lab", "Starter"]);
  });

  it("groups a category by subgroup in first-seen order, with loose templates last", () => {
    const items = [
      { id: "a", group: "Charts & Flows" },
      { id: "b", group: "Analysis Models" },
      { id: "c", group: "Charts & Flows" },
      { id: "d" },
      { id: "e", group: " " },
    ];
    expect(subgroupTemplates(items).map((entry) => [entry.group, entry.templates.map((item) => item.id)])).toEqual([
      ["Charts & Flows", ["a", "c"]],
      ["Analysis Models", ["b"]],
      ["More templates", ["d", "e"]],
    ]);
    expect(subgroupTemplates([{ id: "x" }, { id: "y" }])).toEqual([{ group: null, templates: [{ id: "x" }, { id: "y" }] }]);
    expect(subgroupTemplates([])).toEqual([]);
  });

  it("summarizes each category for its tile, and searches the subgroup name", () => {
    const grouped = [
      ...cards,
      { id: "gantt", title: "Rollout", description: "", tags: [], category: "Project Planning", diagramType: "Gantt", group: "Schedules & Boards" },
      { id: "board", title: "Board", description: "", tags: [], category: "Project Planning", diagramType: "Kanban", group: "Schedules & Boards" },
    ];
    const [planning, empty] = categorySummaries(grouped, ["Project Planning", "User created"]);
    expect(planning).toMatchObject({ category: "Project Planning", count: 2, types: ["Gantt", "Kanban"] });
    expect(planning?.first?.id).toBe("gantt");
    expect(empty).toMatchObject({ count: 0, types: [], first: null });
    expect(filterTemplates(grouped, { query: "schedules" }).map((item) => item.id)).toEqual(["gantt", "board"]);
  });

  it("keeps the Cards or List choice in this browser, and falls back to Cards", () => {
    const store = new Map<string, string>();
    const storage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
    expect(readTemplateView(storage)).toBe("cards");
    writeTemplateView(storage, "list");
    expect(store.get(TEMPLATE_VIEW_KEY)).toBe("list");
    expect(readTemplateView(storage)).toBe("list");
    store.set(TEMPLATE_VIEW_KEY, "grid");
    expect(readTemplateView(storage)).toBe("cards");
    expect(readTemplateView(null)).toBe("cards");
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readTemplateView(broken)).toBe("cards");
    expect(() => writeTemplateView(broken, "list")).not.toThrow();
  });
});
