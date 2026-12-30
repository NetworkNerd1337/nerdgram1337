/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CIRCUIT_TEMPLATES, circuitTemplateById } from "../../server/src/circuits/templates.ts";
import { emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { ApiError, api } from "../src/api";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { applyAppearance } from "../src/lib/appearance";
import { circuitEditorCommands } from "../src/lib/circuitCommands";
import { circuitGalleryCards, galleryKey, userCircuitGalleryCards } from "../src/lib/cableGallery";
import { circuitTemplatesHref } from "../src/lib/templateGallery";
import { templatePaletteCommands } from "../src/lib/templateCommands";
import { CircuitNewPage } from "../src/pages/CircuitNewPage";
import { TemplatesPage } from "../src/pages/TemplatesPage";

const savedTemplate = {
  id: "lab-circuits",
  title: "Lab circuits",
  description: "Our lab carriers",
  tags: ["lab"],
  category: "User created",
  summary: ["2 circuits", "DIA", "Example Telecom"],
  document: {
    ...emptyCircuitInventory("Lab circuits"),
    circuits: [
      { ...emptyCircuitInventory().circuits[0], id: "c1", circuitId: "LAB-1", carrier: "Example Telecom", serviceType: "DIA" },
      { ...emptyCircuitInventory().circuits[0], id: "c2", circuitId: "LAB-2", carrier: "Example Telecom", serviceType: "DIA" },
    ],
  },
};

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
      listCircuitInventories: vi.fn(async () => ({ inventories: [] })),
      listRunbooks: vi.fn(async () => ({ runbooks: [] })),
      listRackElevations: vi.fn(async () => ({ elevations: [] })),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
      cableTemplates: vi.fn(async () => ({ templates: [] })),
      circuitTemplates: vi.fn(async () => ({ templates: [savedTemplate] })),
      runbookTemplates: vi.fn(async () => ({ templates: [] })),
      readCircuitTemplate: vi.fn(async () => savedTemplate),
      renameCircuitTemplate: vi.fn(async () => savedTemplate),
      deleteCircuitTemplate: vi.fn(async () => undefined),
      writeCircuitInventory: vi.fn(async (path: string) => ({ path, hash: "h1", mtimeMs: 0 })),
      templates: vi.fn(async () => ({ templates: [] })),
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
  return <div id="where">{location.pathname}{location.search}</div>;
}

let root: Root | null = null;

async function render(entry: string) {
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
            <Routes>
              <Route path="/templates" element={<TemplatesPage />} />
              <Route path="/tools/circuits/new" element={<CircuitNewPage />} />
              <Route path="*" element={<p>elsewhere</p>} />
            </Routes>
          </PaletteContext.Provider>
        </UpdateContext.Provider>
      </MemoryRouter>,
    );
  });
  for (let index = 0; index < 3; index += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function where(): string {
  return document.getElementById("where")?.textContent ?? "";
}

function card(title: string, scope: ParentNode = document): HTMLElement {
  const found = [...scope.querySelectorAll(".template-card")].find((item) => item.querySelector("h3")?.textContent === title);
  if (!found) throw new Error(`Missing card ${title}`);
  return found as HTMLElement;
}

function button(label: string, scope: ParentNode = document): HTMLButtonElement {
  const found = [...scope.querySelectorAll("button")].find((item) => item.textContent === label);
  if (!found) throw new Error(`Missing button ${label}`);
  return found as HTMLButtonElement;
}

async function click(target: HTMLElement) {
  await act(async () => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await Promise.resolve();
  });
}

function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  vi.mocked(api.writeCircuitInventory).mockClear();
  vi.mocked(api.renameCircuitTemplate).mockClear();
  vi.mocked(api.deleteCircuitTemplate).mockClear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("circuit inventory templates in the gallery", () => {
  it("lists the shipped templates in their own section, in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      await render("/templates");
      expect(document.documentElement.dataset.theme).toBe(theme);
      const tiles = [...document.querySelectorAll(".template-tile")].map((item) => item.querySelector("h3")?.textContent);
      expect(tiles.indexOf("Circuit inventories")).toBe(tiles.indexOf("Cable maps") + 1);
      await render("/templates?category=Circuit%20inventories");
      const section = document.getElementById("template-circuit-inventories");
      expect(section).toBeTruthy();
      expect(section?.querySelector("h2")?.textContent).toBe("Circuit inventories");
      expect(section?.querySelector(".template-count")?.textContent).toBe(`${CIRCUIT_TEMPLATES.length} templates`);
      const order = [...document.querySelectorAll(".template-rail a")].map((item) => item.getAttribute("href"));
      expect(order.indexOf("/templates?category=Circuit+inventories")).toBe(order.indexOf("/templates?category=Cable+maps") + 1);
      for (const item of CIRCUIT_TEMPLATES) {
        const node = card(item.title, section!);
        expect(node.textContent).toContain(item.description);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[0]);
        expect(node.querySelector(".template-meta")?.textContent).toContain(item.summary[1]);
        expect(node.querySelector(".tool-template-preview svg.tool-thumb[data-kind='circuit']")).toBeTruthy();
        expect(node.querySelector("a[href^='/templates/present/']")).toBeNull();
        expect([...node.querySelectorAll("button")].map((item) => item.textContent)).toEqual(["Use template"]);
      }
    }
  });

  it("puts a saved circuit template in User created with Rename and Delete", async () => {
    await render("/templates?category=User%20created");
    const user = document.getElementById("template-user-created")!;
    const saved = card("Lab circuits", user);
    expect(saved.textContent).toContain("2 circuits");
    expect(saved.querySelector("a")).toBeNull();
    expect([...saved.querySelectorAll("button")].map((item) => item.textContent)).toEqual(["Use template", "Rename", "Delete"]);

    await click(button("Rename", saved));
    const input = document.getElementById("rename-template") as HTMLInputElement;
    type(input, "Lab WAN");
    await click(button("Rename", document.querySelector(".modal")!));
    expect(api.renameCircuitTemplate).toHaveBeenCalledWith("lab-circuits", "Lab WAN");

    await click(button("Delete", card("Lab circuits", document.getElementById("template-user-created")!)));
    expect(document.body.textContent).toContain("Delete this circuit inventory template?");
    await click(button("Delete", document.querySelector(".modal")!));
    expect(api.deleteCircuitTemplate).toHaveBeenCalledWith("lab-circuits");
  });

  it("creates a circuit inventory from Use template and opens the editor", async () => {
    await render("/templates?category=Circuit%20inventories");
    const template = CIRCUIT_TEMPLATES[0];
    await click(button("Use template", card(template.title, document.getElementById("template-circuit-inventories")!)));
    expect(document.body.textContent).toContain(`Use ${template.title}`);
    expect(document.body.textContent).toContain("If a circuit inventory with that name already exists");
    expect(document.querySelector('[aria-label="Style preset"]')).toBeNull();
    type(document.getElementById("template-name") as HTMLInputElement, "Store 7");
    await click(button("Create circuit inventory"));
    const calls = vi.mocked(api.writeCircuitInventory).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("Store 7.circuits.json");
    expect(calls[0][1]).toMatchObject({ name: "Store 7" });
    expect(calls[0][1].circuits).toHaveLength(circuitTemplateById(template.id)!.circuits.length);
    expect(where()).toBe("/tools/circuits/edit/Store 7.circuits.json");
  });

  it("uses a saved template, and keeps the dialog open on a name clash", async () => {
    vi.mocked(api.writeCircuitInventory).mockRejectedValueOnce(new ApiError(409, { error: "exists", code: "exists" }));
    await render("/templates?category=User%20created");
    await click(button("Use template", card("Lab circuits", document.getElementById("template-user-created")!)));
    await click(button("Create circuit inventory"));
    expect(document.body.textContent).toContain("A circuit inventory with that name already exists in this folder.");
    expect(where()).toBe("/templates?category=User%20created");
    await click(button("Create circuit inventory"));
    const last = vi.mocked(api.writeCircuitInventory).mock.calls.at(-1)!;
    expect(last[0]).toBe("Lab circuits.circuits.json");
    expect(last[1].circuits.map((circuit) => circuit.circuitId)).toEqual(["LAB-1", "LAB-2"]);
    expect(where()).toBe("/tools/circuits/edit/Lab circuits.circuits.json");
  });

  it("sends a shipped circuit template link to the new inventory page", async () => {
    await render("/templates?use=circuit-voice-trunks");
    expect(where()).toBe("/tools/circuits/new?template=circuit-voice-trunks");
    expect(document.body.textContent).toContain("It starts from the Voice trunks template, with 3 circuits.");
    expect((document.getElementById("circuit-inventory-name") as HTMLInputElement).value).toBe("Voice trunks");
    await click(button("Create"));
    const call = vi.mocked(api.writeCircuitInventory).mock.calls.at(-1)!;
    expect(call[0]).toBe("Voice trunks.circuits.json");
    expect(call[1].circuits).toHaveLength(3);
  });

  it("starts the new inventory page from a saved template, or says it is missing", async () => {
    await render("/tools/circuits/new?template=lab-circuits");
    expect(document.body.textContent).toContain("It starts from the Lab circuits template, with 2 circuits.");
    vi.mocked(api.readCircuitTemplate).mockRejectedValueOnce(new ApiError(404, { error: "Template not found", code: "not_found" }));
    await render("/tools/circuits/new?template=gone");
    expect(document.body.textContent).toContain("That circuit inventory template was not found.");
  });
});

describe("circuit template helpers", () => {
  it("links to the Circuit inventories section and keys cards by kind", () => {
    expect(circuitTemplatesHref()).toBe("/templates?category=Circuit%20inventories#template-circuit-inventories");
    const builtin = circuitGalleryCards()[0];
    const saved = userCircuitGalleryCards([savedTemplate])[0];
    expect(builtin.kind).toBe("circuit");
    expect(saved).toMatchObject({ kind: "circuit", origin: "user", category: "User created", diagramType: "Circuit inventory" });
    expect(galleryKey(saved)).toBe("circuit:lab-circuits");
    expect(galleryKey({ id: "lab-circuits", kind: "cable" })).not.toBe(galleryKey(saved));
  });

  it("names palette commands for circuit templates and opens the new inventory page", () => {
    const navigate = vi.fn();
    const commands = templatePaletteCommands([
      { id: "lab-circuits", title: "Lab circuits", description: "", category: "User created", diagramType: "Circuit inventory", tags: [], kind: "circuit" },
      { id: "lab-circuits", title: "Lab closet", description: "", category: "User created", diagramType: "Cable map", tags: [], kind: "cable" },
    ]);
    const circuit = commands.find((command) => command.title === "New circuit inventory from template: Lab circuits");
    const cable = commands.find((command) => command.title === "New cable map from template: Lab closet");
    expect(circuit?.id).not.toBe(cable?.id);
    circuit?.run({ navigate } as never);
    expect(navigate).toHaveBeenCalledWith("/tools/circuits/new?template=lab-circuits");
  });

  it("offers Create as template in the circuit editor commands", () => {
    const onCreateTemplate = vi.fn();
    const commands = circuitEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: () => undefined,
      onCreateTemplate,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onAddRow: () => undefined,
    });
    const create = commands.find((command) => command.id === "circuits.createTemplate");
    expect(create?.title).toBe("Create as template");
    expect(create?.when?.({ route: "circuits", readOnly: false, conflictOpen: false } as never)).toBe(true);
    expect(create?.when?.({ route: "cable", readOnly: false, conflictOpen: false } as never)).toBe(false);
    create?.run({} as never);
    expect(onCreateTemplate).toHaveBeenCalled();
  });
});
