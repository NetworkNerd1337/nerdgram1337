/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CABLE_TEMPLATES, cableTemplateById } from "../../server/src/cableMap/templates.ts";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { applyAppearance } from "../src/lib/appearance";
import { CATEGORY_BLURBS, TEMPLATE_SHELVES, cableTemplatesHref } from "../src/lib/templateGallery";
import { TemplatesPage } from "../src/pages/TemplatesPage";
import { api } from "../src/api";
import { downloadSchedulePdf, gridSvg, labelsAsSvgText, pdfColumnGroups, rackSvg } from "../src/cable/download";
import { toCsv } from "../../server/src/cableMap/csv.ts";
import { documentCsvRows, labelRows } from "../../server/src/cableMap/parse.ts";
import { rackLayout } from "../../server/src/cableMap/views.ts";

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
      setBookmarks: vi.fn(async (value: unknown) => value),
      listCableMaps: vi.fn(async () => ({ maps: [] })),
      writeCableMap: vi.fn(async (_path: string, _document: unknown) => ({
        path: _path,
        hash: "h1",
        mtimeMs: 0,
      })),
      cableTemplates: vi.fn(async () => ({ templates: [] })),
      templates: vi.fn(async () => ({
        templates: [
          {
            id: "network-topology",
            title: "Network topology",
            description: "A campus access path for the lab",
            tags: ["network"],
            category: "Network",
            theme: "neutral",
            diagramType: "Flowchart",
            cacheKey: "abc:1",
            malformed: false,
            error: null,
            source: "flowchart LR\n  A-->B",
            origin: "builtin",
          },
        ],
      })),
      syncStatus: vi.fn(async () => {
        throw new Error("offline");
      }),
      stylePresets: vi.fn(async () => ({ version: 1, defaultId: null, presets: [] })),
    },
  };
});

vi.mock("../src/components/MermaidThumbnail", () => ({
  SourceThumbnail: () => <div className="card-thumb">diagram preview</div>,
}));

vi.mock("jspdf", async () => {
  const actual = await vi.importActual<typeof import("jspdf")>("jspdf");
  const Real = actual.jsPDF;
  function QuietPdf(this: InstanceType<typeof Real>, ...args: ConstructorParameters<typeof Real>) {
    const doc = new Real(...args);
    doc.save = () => doc;
    return doc;
  }
  return { ...actual, jsPDF: QuietPdf as unknown as typeof actual.jsPDF };
});

const updates = {
  status: null,
  versionInfo: null,
  updateError: null,
  job: null,
  busy: false,
  checking: false,
  checkFeedback: null,
  notice: null,
  panel: null,
  actionError: null,
  openAbout: () => undefined,
  closePanel: () => undefined,
  checkNow: async () => undefined,
  later: async () => undefined,
  skip: async () => undefined,
  clearSkipped: async () => undefined,
  setAutomatic: async () => undefined,
  setPrerelease: async () => undefined,
  openNotes: () => undefined,
  openUpgrade: () => undefined,
  startApply: async () => undefined,
  reload: () => undefined,
  dismissNotice: () => undefined,
} as UpdateContextValue;

function Where() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>Go back</button>
      <div id="where">{location.pathname}{location.search}{location.hash}|{JSON.stringify(location.state)}</div>
    </>
  );
}

describe("cable templates in the gallery", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function render(entry = "/templates") {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[entry]}>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <Where />
              <TemplatesPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    return host;
  }

  async function type(value: string) {
    const search = document.querySelector<HTMLInputElement>("input[aria-label='Search templates']");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, value);
      search?.dispatchEvent(new Event("input", { bubbles: true }));
      search?.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  async function click(node: Element | null | undefined) {
    if (!node) throw new Error("Nothing to click");
    await act(async () => {
      node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
  }

  function where(): string {
    return document.getElementById("where")?.textContent ?? "";
  }

  function card(title: string): HTMLElement {
    const found = [...document.querySelectorAll(".template-card")].find((item) => item.querySelector("h3")?.textContent === title);
    if (!found) throw new Error(`Missing card ${title}`);
    return found as HTMLElement;
  }

  it("lists cable templates beside diagram templates, in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      await render();
      expect(document.documentElement.dataset.theme).toBe(theme);
      const tile = [...document.querySelectorAll<HTMLAnchorElement>(".template-tile")].find((item) => item.querySelector("h3")?.textContent === "Cable maps");
      expect(tile?.getAttribute("href")).toBe("/templates?category=Cable+maps");
      expect(tile?.querySelector(".template-tile-count")?.textContent).toBe(`${CABLE_TEMPLATES.length} templates`);
      expect(tile?.getAttribute("aria-label")).toBe(`Cable maps, ${CABLE_TEMPLATES.length} templates`);
      // A category is a folder: no template preview and no type chips.
      expect(tile?.querySelector(".card-thumb, .template-type-chip, img")).toBeNull();
      expect(tile?.querySelector(".template-tile-papers")).toBeTruthy();
      expect(document.querySelector(".template-card")).toBeNull();
      await render("/templates?category=Cable%20maps");
      expect(document.getElementById("template-cable-maps")).toBeTruthy();
      for (const item of CABLE_TEMPLATES) {
        const node = card(item.title);
        expect(node.textContent).toContain(item.description);
        expect(node.querySelectorAll(".template-meta")).toHaveLength(1);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[0]);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[1]);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[2]);
        // The thumbnail is a picture of the template's runs, not its summary text.
        expect(node.querySelector(".tool-template-preview svg.tool-thumb[data-kind='cable']")).toBeTruthy();
        expect(node.querySelector(".tool-template-preview svg")?.textContent).not.toContain(item.summary[0]);
        expect(node.textContent).not.toContain("Cable maps");
        expect(node.querySelector("a[href^='/templates/present/']")).toBeNull();
      }
      await render("/templates?category=Network");
      const diagram = card("Network topology");
      expect(diagram.querySelector("a[href='/templates/present/network-topology']")).toBeTruthy();
      expect(diagram.querySelector(".tool-template-preview")).toBeNull();
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
    const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    expect(css).toContain(".card-thumb.tool-template-preview");
    expect(css).toContain("var(--bg-elevated)");
    expect(css).toContain("var(--ink)");
  });

  it("opens Cable maps from its old section link, with or without the category", async () => {
    for (const entry of ["/templates?category=Cable%20maps#template-cable-maps", "/templates#template-cable-maps", "/templates?category=cable%20MAPS"]) {
      await render(entry);
      const section = document.getElementById("template-cable-maps");
      expect(section, entry).toBeTruthy();
      expect(section?.querySelector("h2")?.textContent, entry).toBe("Cable maps");
      expect(section?.querySelectorAll(".template-card").length, entry).toBe(CABLE_TEMPLATES.length);
      expect(document.querySelector(".template-rail a[aria-current='page']")?.textContent, entry).toContain("Cable maps");
      expect(document.querySelector(".template-crumbs [aria-current='page']")?.textContent, entry).toBe("Cable maps");
      expect(document.querySelector(".template-tile"), entry).toBeNull();
    }
  });

  it("searches every category from the overview and from inside a category", async () => {
    await render("/templates?category=Cable%20maps#template-cable-maps");
    expect(document.querySelector("select[aria-label='Filter by category']")).toBeNull();
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Search templates']")?.placeholder).toBe("Search all templates");
    expect(document.querySelector("#template-network")).toBeNull();
    expect(card("Branch office")).toBeTruthy();
    // Every type in the gallery is offered, not only the ones in this category.
    const types = [...document.querySelectorAll("select[aria-label='Filter by diagram type'] option")].map((item) => item.textContent);
    expect(types).toEqual(expect.arrayContaining(["Cable map", "Flowchart"]));

    // A search inside a category still covers every category, with this one first.
    await type("a");
    const order = [...document.querySelectorAll(".template-results .template-section h2")].map((item) => item.firstChild?.textContent?.trim());
    expect(order[0]).toBe("Cable maps");
    expect(order).toContain("Network");
    expect(document.querySelector("#template-cable-maps .template-section-here")?.textContent).toBe("This category");
    expect(document.querySelector("#template-cable-maps .template-section-open")).toBeNull();
    expect(document.querySelector("#template-network .template-section-open")?.getAttribute("href")).toBe("/templates?category=Network");
    expect(document.querySelector(".template-rail a[aria-current='page']")?.textContent).toContain("Cable maps");
    expect(document.querySelector(".template-crumbs [aria-current='page']")?.textContent).toBe("Cable maps");

    await type("topology");
    expect(card("Network topology").closest("#template-network")).toBeTruthy();
    expect(document.querySelector(".template-result-count")?.textContent).toBe("1 template matches across the gallery.");
    expect(where().startsWith("/templates?category=Cable%20maps")).toBe(true);

    await type("no such template");
    expect(document.querySelector(".template-card")).toBeNull();
    expect(document.body.textContent).toContain("No templates match that search.");
    await click([...document.querySelectorAll("button")].find((button) => button.textContent === "Clear search and filters"));
    expect(document.getElementById("template-cable-maps")?.querySelectorAll(".template-card").length).toBe(CABLE_TEMPLATES.length);
    expect(document.querySelector(".template-results")).toBeNull();

    // The overview searches the same way, and opening a category starts browsing it.
    await render();
    await type("riser");
    expect(card("Multi-floor riser")).toBeTruthy();
    expect(document.querySelectorAll(".template-card")).toHaveLength(1);
    expect(document.querySelector(".template-tile")).toBeNull();
    expect(document.querySelector(".template-result-count")?.textContent).toBe("1 template matches across the gallery.");
    const open = document.querySelector<HTMLAnchorElement>("#template-cable-maps .template-section-open");
    expect(open?.getAttribute("href")).toBe("/templates?category=Cable+maps");
    await click(open);
    expect(where().startsWith("/templates?category=Cable+maps|")).toBe(true);
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Search templates']")?.value).toBe("");
    expect(document.querySelectorAll("#template-cable-maps .template-card").length).toBe(CABLE_TEMPLATES.length);
  });

  it("keeps a search across the gallery when the rail opens another category, and clears it", async () => {
    await render("/templates?category=Network");
    await type("riser");
    expect(card("Multi-floor riser").closest("#template-cable-maps")).toBeTruthy();
    const rail = [...document.querySelectorAll<HTMLAnchorElement>(".template-rail a")];
    await click(rail.find((link) => link.textContent?.startsWith("Cable maps")));
    expect(where().startsWith("/templates?category=Cable+maps|")).toBe(true);
    expect(document.querySelector<HTMLInputElement>("input[aria-label='Search templates']")?.value).toBe("");
    expect(document.querySelector(".template-results")).toBeNull();
    expect(document.querySelectorAll("#template-cable-maps .template-card").length).toBe(CABLE_TEMPLATES.length);
  });

  it("replaces a template link so Back leaves the draft", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/templates", "/templates?use=cable-multi-floor"]} initialIndex={1}>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <Where />
              <TemplatesPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.getElementById("where")?.textContent?.startsWith("/tools/cables/new")).toBe(true);
    await act(async () => {
      document.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.getElementById("where")?.textContent?.startsWith("/templates|")).toBe(true);
  });

  it("saves a cable map from the Use template dialog and opens the editor", async () => {
    await render("/templates?category=Cable%20maps");
    let cable = card("Single IDF");
    await act(async () => {
      cable.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // The cable-map save dialog opens; the cable editor is not opened yet.
    expect(document.getElementById("template-name")).not.toBeNull();
    expect(document.body.textContent).toContain("Use Single IDF");
    expect(document.body.textContent).toContain("Create Cable Map");
    expect(document.body.textContent).not.toContain("Create diagram");
    expect(document.querySelector('[aria-label="Style preset"]')).toBeNull();
    expect(document.getElementById("where")?.textContent?.startsWith("/templates")).toBe(true);

    // Cancel closes the dialog and stays in the gallery.
    await act(async () => {
      document
        .querySelectorAll("button")
        .forEach((button) => { if (button.textContent === "Cancel") button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    });
    expect(document.getElementById("template-name")).toBeNull();
    expect(document.getElementById("where")?.textContent?.startsWith("/templates")).toBe(true);

    // Confirm saves the cable map file in the chosen folder and opens the editor.
    cable = card("Single IDF");
    await act(async () => {
      cable.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const input = document.getElementById("template-name") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, "My single IDF");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await act(async () => {
      document
        .querySelectorAll("button")
        .forEach((button) => { if (button.textContent === "Create Cable Map") button.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(api.writeCableMap).toHaveBeenCalledTimes(1);
    const calls = (api.writeCableMap as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0][0]).toBe("My single IDF.cablemap.json");
    expect(calls[0][1]).toMatchObject({ name: "My single IDF" });
    const where = document.getElementById("where")?.textContent ?? "";
    expect(where.startsWith("/tools/cables/edit/")).toBe(true);
    expect(where).toContain("My single IDF.cablemap.json");
  });

  it("keeps diagram use on the file dialog", async () => {
    await render("/templates?category=Network");
    const diagram = card("Network topology");
    await act(async () => {
      diagram.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.getElementById("template-name")).not.toBeNull();
    expect(document.body.textContent).toContain("Create diagram");
    expect(document.querySelector('[aria-label="Style preset"]')).not.toBeNull();
    expect(document.getElementById("where")?.textContent?.startsWith("/templates")).toBe(true);
  });

  it("opens a category from its tile and returns from the breadcrumb, keeping the folder", async () => {
    await render("/templates?folder=Lab");
    const tile = [...document.querySelectorAll<HTMLAnchorElement>(".template-tile")].find((item) => item.querySelector("h3")?.textContent === "Network");
    expect(tile?.getAttribute("href")).toBe("/templates?folder=Lab&category=Network");
    expect(tile?.textContent).toContain("1 template");
    expect(tile?.textContent).not.toContain("Flowchart");
    await click(tile);
    expect(where().startsWith("/templates?folder=Lab&category=Network|")).toBe(true);
    expect(card("Network topology")).toBeTruthy();
    const rail = [...document.querySelectorAll<HTMLAnchorElement>(".template-rail a")];
    expect(rail.find((link) => link.getAttribute("aria-current") === "page")?.textContent).toBe("Network1");
    expect(rail.map((link) => link.querySelector("span")?.textContent)).toContain("Data, Analytics & Frameworks");
    await click(rail.find((link) => link.textContent?.startsWith("Security")));
    expect(where().startsWith("/templates?folder=Lab&category=Security|")).toBe(true);
    expect(document.body.textContent).toContain("No templates here yet");
    await click(document.querySelector(".template-crumbs a"));
    expect(where().startsWith("/templates?folder=Lab|")).toBe(true);
    expect(document.querySelector(".template-tile")).toBeTruthy();
    expect(document.querySelector(".template-rail")).toBeNull();
  });

  it("splits a category under its nerdgram.group headings, loose templates last", async () => {
    const base = { tags: [], theme: "neutral", cacheKey: "k:1", malformed: false, error: null, source: "flowchart LR\n  A-->B", origin: "builtin" as const };
    const templates = [
      { ...base, id: "packet-one", title: "Packet one", description: "Header", category: "Network", group: "Protocols & specifications", diagramType: "Packet" },
      { ...base, id: "topo-one", title: "Topology one", description: "Campus", category: "Network", group: "Topologies", diagramType: "Flowchart" },
      { ...base, id: "loose-one", title: "Loose one", description: "No group", category: "Network", group: "", diagramType: "Flowchart" },
      { ...base, id: "packet-two", title: "Packet two", description: "Header", category: "Network", group: "Protocols & specifications", diagramType: "Packet" },
    ];
    vi.mocked(api.templates).mockResolvedValue({ templates });
    try {
      await render("/templates?category=Network");
      const section = document.getElementById("template-network");
      expect([...(section?.querySelectorAll(".template-subgroup-title") ?? [])].map((item) => item.textContent)).toEqual(["Protocols & specifications 2", "Topologies 1", "More templates 1"]);
      expect([...(section?.querySelectorAll(".template-card h3") ?? [])].map((item) => item.textContent)).toEqual(["Packet one", "Packet two", "Topology one", "Loose one"]);
      await type("protocols");
      expect([...document.querySelectorAll("#template-network .template-card h3")].map((item) => item.textContent)).toEqual(["Packet one", "Packet two"]);
      expect(document.querySelector<HTMLSelectElement>("select[aria-label='Filter by diagram type']")?.textContent).toContain("Packet");

      await render();
      const tile = [...document.querySelectorAll(".template-tile")].find((item) => item.querySelector("h3")?.textContent === "Network");
      expect(tile?.querySelector(".template-tile-count")?.textContent).toBe("4 templates");
      expect(tile?.querySelector(".template-type-chip")).toBeNull();
      const empty = [...document.querySelectorAll(".template-tile")].find((item) => item.querySelector("h3")?.textContent === "Project Planning");
      expect(empty?.classList.contains("is-empty")).toBe(true);
      expect(empty?.querySelector(".template-tile-papers")).toBeNull();
      expect(empty?.querySelector(".template-tile-count")?.textContent).toBe("No templates yet");
    } finally {
      vi.mocked(api.templates).mockReset();
      vi.mocked(api.templates).mockImplementation(async () => ({
        templates: [
          {
            id: "network-topology",
            title: "Network topology",
            description: "A campus access path for the lab",
            tags: ["network"],
            category: "Network",
            theme: "neutral",
            diagramType: "Flowchart",
            cacheKey: "abc:1",
            malformed: false,
            error: null,
            source: "flowchart LR\n  A-->B",
            origin: "builtin",
          },
        ],
      }));
    }
  });

  async function choose(label: string, value: string) {
    const select = document.querySelector<HTMLSelectElement>(`select[aria-label='${label}']`);
    if (!select) throw new Error(`Missing select ${label}`);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(select, value);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  function viewButton(name: "Grid" | "List"): HTMLButtonElement | undefined {
    const toggle = document.querySelector("[role='group'][aria-label='View mode']");
    return [...(toggle?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((button) => button.textContent === name);
  }

  it("keeps the Grid or List choice for the whole gallery after a reload, named as on the dashboard", async () => {
    localStorage.removeItem("nerdgram.templates.view");
    try {
      await render("/templates?category=Network");
      expect(document.querySelector(".card-grid .template-card")).toBeTruthy();
      expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
      const list = viewButton("List");
      expect(list?.getAttribute("aria-pressed")).toBe("false");
      expect(document.body.textContent).not.toContain("Cards");
      await click(list);
      expect(localStorage.getItem("nerdgram.templates.view")).toBe("list");
      expect(document.querySelector(".card-grid")).toBeNull();
      const row = document.querySelector(".template-list .template-row");
      expect(row?.querySelector("h3")?.textContent).toBe("Network topology");
      expect(row?.querySelector(".template-type-chip")?.textContent).toBe("Flowchart");
      expect(row?.querySelector("a[href='/templates/present/network-topology']")).toBeTruthy();

      await render("/templates?category=Cable%20maps");
      expect(document.querySelectorAll(".template-list .template-row").length).toBe(CABLE_TEMPLATES.length);
      expect(card("Single IDF").querySelector(".template-type-chip")?.textContent).toBe("Cable map");
      await render();
      await type("topology");
      expect(document.querySelector(".template-list .template-row")).toBeTruthy();

      await render("/templates?category=Network");
      await click(viewButton("Grid"));
      expect(localStorage.getItem("nerdgram.templates.view")).toBe("grid");
      expect(document.querySelector(".card-grid .template-card")).toBeTruthy();

      // A choice an older release saved as "cards" opens the grid.
      localStorage.setItem("nerdgram.templates.view", "cards");
      await render("/templates?category=Network");
      expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
    } finally {
      localStorage.removeItem("nerdgram.templates.view");
    }
  });

  it("lays out the overview's categories as folders for Grid and as rows for List", async () => {
    localStorage.removeItem("nerdgram.templates.view");
    try {
      await render();
      expect(document.querySelectorAll(".template-tiles .template-tile").length).toBeGreaterThan(0);
      expect(document.querySelector(".template-category-list")).toBeNull();

      await click(viewButton("List"));
      expect(localStorage.getItem("nerdgram.templates.view")).toBe("list");
      expect(document.querySelector(".template-tile")).toBeNull();
      const rows = [...document.querySelectorAll<HTMLAnchorElement>(".template-category-list .template-category-row")];
      expect(rows.length).toBe(TEMPLATE_SHELVES.reduce((total, shelf) => total + shelf.categories.length, 0));
      const network = rows.find((row) => row.querySelector(".template-category-row-name")?.textContent === "Network");
      expect(network?.getAttribute("aria-label")).toBe("Network, 1 template");
      expect(network?.querySelector(".template-category-row-blurb")?.textContent).toBe(CATEGORY_BLURBS.Network);
      expect(network?.querySelector(".template-category-row-count")?.textContent).toBe("1 template");
      const empty = rows.find((row) => row.querySelector(".template-category-row-name")?.textContent === "AI & ML");
      expect(empty?.classList.contains("is-empty")).toBe(true);
      expect(empty?.querySelector(".template-category-row-count")?.textContent).toBe("No templates yet");
      // Every shelf heading stays, each above its own rows.
      expect([...document.querySelectorAll(".template-shelf-title")].map((item) => item.textContent)).toEqual(["Diagrams", "Tools", "Yours"]);

      await click(network);
      expect(where().startsWith("/templates?category=Network|")).toBe(true);
      expect(document.querySelector(".template-list .template-row h3")?.textContent).toBe("Network topology");

      await render();
      await click(viewButton("Grid"));
      expect(document.querySelector(".template-category-list")).toBeNull();
      expect(document.querySelector(".template-tiles .template-tile")).toBeTruthy();
    } finally {
      localStorage.removeItem("nerdgram.templates.view");
    }
  });

  it("sorts categories on the overview, keeps the choice, and orders the rail the same way", async () => {
    localStorage.removeItem("nerdgram.templates.categorySort");
    const shelfNames = (id: string) =>
      [...document.querySelectorAll(`#template-shelf-${id} ~ * .template-tile h3, #template-shelf-${id} ~ * .template-category-row-name`)].map(
        (item) => item.textContent,
      );
    try {
      await render();
      const select = document.querySelector<HTMLSelectElement>("select[aria-label='Sort categories']");
      expect(select?.value).toBe("gallery");
      expect([...(select?.options ?? [])].map((item) => item.textContent)).toEqual([
        "Gallery order",
        "Name, A to Z",
        "Name, Z to A",
        "Most templates",
        "Fewest templates",
      ]);
      const gallery = TEMPLATE_SHELVES[0]?.categories ?? [];
      expect(shelfNames("diagrams")).toEqual([...gallery]);

      await choose("Sort categories", "name-asc");
      expect(localStorage.getItem("nerdgram.templates.categorySort")).toBe("name-asc");
      const az = [...gallery].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
      expect(shelfNames("diagrams")).toEqual(az);
      expect(shelfNames("diagrams")[0]).toBe("AI & ML");
      // Tool categories sort inside their own shelf; shelves keep their order.
      expect(shelfNames("tools")).toEqual(["Cable maps", "Change runbooks", "Circuit inventories", "IP and VLAN plans", "Rack elevations"]);

      await choose("Sort categories", "most");
      // Network holds the only diagram template here, so it leads; the empty categories follow by name.
      expect(shelfNames("diagrams")[0]).toBe("Network");
      expect(shelfNames("diagrams").slice(1)).toEqual(az.filter((name) => name !== "Network"));

      await choose("Sort categories", "name-desc");
      await render();
      expect(document.querySelector<HTMLSelectElement>("select[aria-label='Sort categories']")?.value).toBe("name-desc");
      expect(shelfNames("diagrams")).toEqual([...az].reverse());

      await render("/templates?category=Network");
      // Inside a category the rail follows the same order, and there is no sort control.
      expect(document.querySelector("select[aria-label='Sort categories']")).toBeNull();
      const rail = [...document.querySelectorAll(".template-rail-shelf")][0];
      expect([...(rail?.querySelectorAll("a > span:first-child") ?? [])].map((item) => item.textContent)).toEqual([...az].reverse());
    } finally {
      localStorage.removeItem("nerdgram.templates.categorySort");
    }
  });

  it("exports every cable template as SVG, PDF, and labels", async () => {
    for (const item of CABLE_TEMPLATES) {
        const doc = item.build();
        const grid = gridSvg(doc);
        const racks = rackSvg(doc, rackLayout(doc));
        expect(grid).toContain("<svg");
        expect(grid).not.toContain("var(--");
        expect(racks).toContain("<svg");
        expect(racks).not.toContain("var(--");
        expect(labelsAsSvgText(grid, "light")).toContain("<svg");
        expect(labelsAsSvgText(racks, "dark")).toContain("<svg");
        expect(toCsv(labelRows(doc))).toContain(doc.runs[0]?.label ?? "");
        expect(pdfColumnGroups(documentCsvRows(doc)).length).toBeGreaterThan(0);
        await downloadSchedulePdf(doc);
      }
    expect(cableTemplatesHref()).toBe("/templates?category=Cable%20maps#template-cable-maps");
  });

  it("shows user cable templates under User created, not Cable maps, in light and dark", async () => {
    vi.mocked(api.cableTemplates).mockResolvedValue({
      templates: [
        {
          id: "user-cable-closet",
          title: "My closet",
          description: "A closet patch panel",
          tags: ["closet"],
          category: "User created",
          document: {},
        },
      ],
    });
    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      await render();
      expect(document.documentElement.dataset.theme).toBe(theme);
      const tile = [...document.querySelectorAll(".template-tile")].find((item) => item.querySelector("h3")?.textContent === "User created");
      expect(tile?.querySelector(".template-tile-count")?.textContent).toBe("1 template");
      await render("/templates?category=User%20created");
      const userCard = card("My closet");
      expect(userCard.textContent).toContain("A closet patch panel");
      expect(userCard.closest("#template-user-created")).toBeTruthy();
      await render("/templates?category=Cable%20maps");
      expect(document.getElementById("template-cable-maps")).toBeTruthy();
      const cableCards = [
        ...document.querySelectorAll("#template-cable-maps .template-card"),
      ].map((c) => c.querySelector("h3")?.textContent);
      expect(cableCards).not.toContain("My closet");
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
    vi.mocked(api.cableTemplates).mockReset();
  });

  it("draws each tool template's thumbnail in List rows, and keeps the label when a user template has nothing to draw", async () => {
    vi.mocked(api.cableTemplates).mockResolvedValue({
      templates: [
        { id: "user-cable-empty", title: "Empty map", description: "Nothing yet", tags: [], category: "User created", document: {} },
        { id: "user-cable-riser", title: "My riser", description: "Riser fiber", tags: [], category: "User created", document: cableTemplateById("cable-multi-floor") },
      ],
    });
    localStorage.setItem("nerdgram.templates.view", "list");
    try {
      for (const theme of ["light", "dark"] as const) {
        applyAppearance(theme);
        await render("/templates?category=Cable%20maps");
        for (const item of CABLE_TEMPLATES) {
          const row = card(item.title);
          const thumb = row.querySelector(".template-row-thumb .tool-template-preview");
          expect(thumb?.querySelector("svg.tool-thumb[data-kind='cable']")).toBeTruthy();
          // The small List picture has no text: it is too small to read.
          expect(thumb?.querySelectorAll("svg text")).toHaveLength(0);
          expect(row.querySelector(".template-meta")?.textContent).toContain(item.summary[1]);
        }
        await render("/templates?category=User%20created");
        const empty = card("Empty map").querySelector(".tool-template-preview");
        expect(empty?.querySelector("svg")).toBeNull();
        expect(empty?.querySelector(".tool-template-fallback")?.textContent).toBe("Cable map");
        expect(card("My riser").querySelector(".tool-template-preview svg.tool-thumb")).toBeTruthy();
        act(() => root?.unmount());
        root = null;
        document.body.innerHTML = "";
      }
    } finally {
      localStorage.removeItem("nerdgram.templates.view");
      vi.mocked(api.cableTemplates).mockReset();
    }
  });

  it("filters user cable templates by the User created category", async () => {
    vi.mocked(api.cableTemplates).mockResolvedValue({
      templates: [
        {
          id: "user-cable-closet",
          title: "My closet",
          description: "A closet patch panel",
          tags: ["closet"],
          category: "User created",
          document: {},
        },
      ],
    });
    await render("/templates?category=User%20created");
    expect(card("My closet")).toBeTruthy();
    expect(document.getElementById("template-user-created")).toBeTruthy();
    vi.mocked(api.cableTemplates).mockReset();
  });
});
