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
import { CABLE_TEMPLATES } from "../../server/src/cableMap/templates.ts";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { applyAppearance } from "../src/lib/appearance";
import { cableTemplatesHref } from "../src/lib/templateGallery";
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
      expect(document.getElementById("template-cable-maps")).toBeTruthy();
      for (const item of CABLE_TEMPLATES) {
        const node = card(item.title);
        expect(node.textContent).toContain(item.description);
        expect(node.querySelectorAll(".template-meta")).toHaveLength(1);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[0]);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[2]);
        expect(node.querySelector(".cable-template-preview")?.textContent).toContain(item.summary[1]);
        expect(node.querySelector(".cable-template-preview")?.textContent).not.toContain(item.summary[0]);
        expect(node.textContent).not.toContain("Cable maps");
        expect(node.querySelector("a[href^='/templates/present/']")).toBeNull();
      }
      const diagram = card("Network topology");
      expect(diagram.querySelector("a[href='/templates/present/network-topology']")).toBeTruthy();
      expect(diagram.querySelector(".cable-template-preview")).toBeNull();
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
    const css = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    expect(css).toContain(".card-thumb.cable-template-preview");
    expect(css).toContain("var(--bg-elevated)");
    expect(css).toContain("var(--ink)");
  });

  it("opens and scrolls to Cable maps when that section was collapsed", async () => {
    localStorage.setItem("nerdgram.templateSection.Cable maps", "0");
    const scrolls: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scroll() {
      if (this instanceof HTMLElement) scrolls.push(this.id);
    };
    try {
      await render("/templates?category=Cable%20maps#template-cable-maps");
      const section = document.getElementById("template-cable-maps");
      expect(section).toBeTruthy();
      expect(section?.querySelector("button.tree-chevron")?.getAttribute("aria-expanded")).toBe("true");
      expect(section?.querySelector(".template-card")).toBeTruthy();
      expect(scrolls).toContain("template-cable-maps");
    } finally {
      Element.prototype.scrollIntoView = original;
      localStorage.removeItem("nerdgram.templateSection.Cable maps");
    }
  });

  it("searches and filters cable templates, and the deep link survives the address", async () => {
    await render("/templates?category=Cable%20maps#template-cable-maps");
    expect(document.querySelector("select[aria-label='Filter by category']")).toBeTruthy();
    const select = document.querySelector<HTMLSelectElement>("select[aria-label='Filter by category']");
    expect(select?.value).toBe("Cable maps");
    expect(document.getElementById("template-cable-maps")).toBeTruthy();
    expect(document.querySelector("#template-network")).toBeNull();
    expect(card("Branch office")).toBeTruthy();
    const scrolls: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scroll() {
      scrolls.push(this.id);
    };
    try {
      await render("/templates?category=Cable%20maps#template-cable-maps");
      const search = document.querySelector<HTMLInputElement>("input[aria-label='Search templates']");
      await act(async () => {
        const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        proto?.set?.call(search, "oak");
        search?.dispatchEvent(new Event("input", { bubbles: true }));
        search?.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(card("Branch office")).toBeTruthy();
      expect(scrolls.filter((id) => id === "template-cable-maps").length).toBeLessThanOrEqual(1);
    } finally {
      Element.prototype.scrollIntoView = original;
    }

    await render();
    const search = document.querySelector<HTMLInputElement>("input[aria-label='Search templates']");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(search, "riser");
      search?.dispatchEvent(new Event("input", { bubbles: true }));
      search?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(card("Multi-floor riser")).toBeTruthy();
    expect(document.querySelectorAll(".template-card")).toHaveLength(1);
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
    await render();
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
    await render();
    const diagram = card("Network topology");
    await act(async () => {
      diagram.querySelector("button")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(document.getElementById("template-name")).not.toBeNull();
    expect(document.body.textContent).toContain("Create diagram");
    expect(document.querySelector('[aria-label="Style preset"]')).not.toBeNull();
    expect(document.getElementById("where")?.textContent?.startsWith("/templates")).toBe(true);
  });

  it("jumps to a collapsed category without changing the others", async () => {
    localStorage.setItem("nerdgram.templateSection.Network", "0");
    localStorage.setItem("nerdgram.templateSection.Security", "0");
    const scrolls: string[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function scroll() {
      scrolls.push(this.id);
    };
    try {
      await render();
      const links = [...document.querySelectorAll<HTMLAnchorElement>(".template-category-links a")];
      const network = links.find((link) => link.textContent === "Network");
      expect(network).toBeTruthy();
      expect(document.querySelector("#template-network button.tree-chevron")?.getAttribute("aria-expanded")).toBe("false");
      expect(document.querySelector("#template-security button.tree-chevron")?.getAttribute("aria-expanded")).toBe("false");
      await act(async () => {
        network?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      });
      expect(document.querySelector("#template-network")?.classList.contains("is-active")).toBe(true);
      expect(network?.getAttribute("aria-current")).toBe("true");
      expect(document.querySelector("#template-network button.tree-chevron")?.getAttribute("aria-expanded")).toBe("true");
      expect(document.querySelector("#template-security button.tree-chevron")?.getAttribute("aria-expanded")).toBe("false");
      expect(localStorage.getItem("nerdgram.templateSection.Network")).toBe("1");
      expect(localStorage.getItem("nerdgram.templateSection.Security")).toBe("0");
      const before = scrolls.filter((id) => id === "template-network").length;
      await act(async () => {
        network?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
      });
      expect(scrolls.filter((id) => id === "template-network").length).toBeGreaterThan(before);
      expect(network?.getAttribute("aria-current")).toBe("true");
    } finally {
      Element.prototype.scrollIntoView = original;
      localStorage.removeItem("nerdgram.templateSection.Network");
      localStorage.removeItem("nerdgram.templateSection.Security");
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
      const userCard = card("My closet");
      expect(userCard.textContent).toContain("A closet patch panel");
      expect(userCard.closest("#template-user-created")).toBeTruthy();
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
