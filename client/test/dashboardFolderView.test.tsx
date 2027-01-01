/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { DashboardPage } from "../src/pages/DashboardPage";
import type { UpdateStatus } from "../src/types";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());
const diagramMeta = vi.hoisted(() => vi.fn());
const tags = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());
const thumbnail = vi.hoisted(() => vi.fn());
const readFile = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree,
      bookmarks,
      trash,
      diagramMeta,
      tags,
      diagramLintSummary,
      thumbnail,
      readFile,
      listCableMaps,
      listCircuitInventories: async () => ({ inventories: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      listRackElevations: async () => ({ elevations: [] }),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
    },
  };
});

vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: vi.fn(async () => ({ svg: "<svg></svg>", id: "ok" })),
}));

const updateStatus: UpdateStatus = {
  enabled: false,
  automatic: false,
  includePrerelease: false,
  installKind: "git",
  currentVersion: "3.5.10",
  codename: "Horizon",
  commit: null,
  phase: "disabled",
  updateAvailable: false,
  skipped: false,
  dismissed: false,
  skippedVersions: [],
  latest: null,
  checkedAt: null,
  error: null,
  canApply: false,
  matchesLatest: true,
  docker: null,
};

const updates: UpdateContextValue = {
  status: updateStatus,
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
};

function meta(path: string, tags: string[]) {
  return {
    path,
    title: null,
    description: "",
    notes: "",
    tags,
    theme: null,
    look: null,
    layout: null,
    malformed: false,
    error: null,
    errorLine: null,
    cacheKey: path,
  };
}

function section(title: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll("button.section-toggle")].find((button) =>
    button.textContent?.startsWith(title),
  ) as HTMLButtonElement | undefined;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("dashboard folder sections and tags", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({
      tree: [
        { name: "Root.mmd", path: "Root.mmd", type: "file", mtimeMs: 1, size: 10 },
        {
          name: "Examples",
          path: "Examples",
          type: "folder",
          children: [
            { name: "Nested", path: "Examples/Nested", type: "folder", children: [] },
            { name: "Core.mmd", path: "Examples/Core.mmd", type: "file", mtimeMs: 2, size: 10 },
            { name: "Edge.mmd", path: "Examples/Edge.mmd", type: "file", mtimeMs: 3, size: 10 },
          ],
        },
      ],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({
      diagrams: [meta("Root.mmd", ["wan"]), meta("Examples/Core.mmd", ["industrial"]), meta("Examples/Edge.mmd", ["lab"])],
    });
    tags.mockResolvedValue({ tags: [{ tag: "wan", count: 1 }, { tag: "industrial", count: 1 }, { tag: "lab", count: 2 }] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "Root.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "Root.mmd", content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({
      maps: [{ path: "Examples/Edge.cablemap.json", name: "Edge", mtimeMs: 4, runs: 1, labels: [], tags: ["lab"] }],
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function render(entry = "/"): void {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter initialEntries={[entry]}>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <DashboardPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  it("uses counted section headers inside a folder and shares Expand all", async () => {
    render("/?folder=Examples");
    await flush();
    expect(section("Folders")?.textContent).toContain("Folders (1)");
    expect(section("Diagrams")?.textContent).toContain("Diagrams (2)");
    expect(section("Cable maps")?.textContent).toContain("Cable maps (1)");
    expect(section("Diagrams")?.getAttribute("aria-expanded")).toBe("true");
    const bar = document.querySelector("[aria-label='Dashboard sections']");
    const collapse = [...(bar?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Collapse all");
    act(() => collapse?.click());
    expect(section("Folders")?.getAttribute("aria-expanded")).toBe("false");
    expect(section("Diagrams")?.getAttribute("aria-expanded")).toBe("false");
    expect(section("Cable maps")?.getAttribute("aria-expanded")).toBe("false");
    expect(localStorage.getItem("nerdgram.dashboard.diagramsOpen")).toBe("0");
    const expand = [...(bar?.querySelectorAll("button") ?? [])].find((button) => button.textContent === "Expand all");
    act(() => expand?.click());
    expect(section("Diagrams")?.getAttribute("aria-expanded")).toBe("true");
  });

  it("lists only the current folder's tags and drops a tag the next folder does not use", async () => {
    render();
    await flush();
    const chips = () =>
      [...document.querySelectorAll(".tag-filter button")]
        .map((button) => button.textContent?.replace(/\s+/g, " ").trim())
        .filter((text) => text && text !== "All tags");
    expect(chips().some((text) => text?.startsWith("wan"))).toBe(true);
    expect(chips().some((text) => text?.startsWith("industrial"))).toBe(false);
    const wan = [...document.querySelectorAll(".tag-filter button")].find((button) => button.textContent?.includes("wan"));
    act(() => wan?.click());
    expect(section("Diagrams")?.textContent).toContain("Diagrams (1)");
    const open = document.querySelector<HTMLButtonElement>(".folder-open");
    act(() => open?.click());
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Examples");
    expect(chips().some((text) => text?.startsWith("wan"))).toBe(false);
    expect(chips().some((text) => text?.startsWith("industrial"))).toBe(true);
    expect(chips().some((text) => text?.startsWith("lab"))).toBe(true);
    const nested = [...document.querySelectorAll(".folder-open")].find((button) => button.textContent?.includes("Nested"));
    act(() => nested?.click());
    await flush();
    expect(document.body.textContent).toContain("No tags in this folder");
    expect(document.querySelector(".tag-filter")).toBeNull();
  });

  function viewButton(label: "Grid" | "List"): HTMLButtonElement | undefined {
    return [...document.querySelectorAll(".view-toggle button")].find((button) => button.textContent === label) as
      | HTMLButtonElement
      | undefined;
  }

  it("starts on Grid when nothing is stored and marks the pressed button", async () => {
    render();
    await flush();
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBeNull();
    expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("false");
    expect(viewButton("Grid")?.className).toContain("active");
    expect(document.querySelector(".card-grid")).toBeTruthy();
    expect(document.querySelector(".list-view")).toBeNull();
  });

  it("restores a stored List and writes the next choice", async () => {
    localStorage.setItem("nerdgram.dashboard.view", "list");
    render();
    await flush();
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("true");
    expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".list-view")).toBeTruthy();
    act(() => viewButton("Grid")?.click());
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBe("grid");
    expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".card-grid")).toBeTruthy();
    act(() => viewButton("List")?.click());
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBe("list");
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("falls back to Grid when the stored choice is invalid", async () => {
    localStorage.setItem("nerdgram.dashboard.view", "columns");
    render();
    await flush();
    expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("false");
    expect(document.querySelector(".card-grid")).toBeTruthy();
  });

  it("keeps List when the folder changes", async () => {
    render();
    await flush();
    act(() => viewButton("List")?.click());
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBe("list");
    const open = document.querySelector<HTMLButtonElement>(".folder-open");
    act(() => open?.click());
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Examples");
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".list-view")).toBeTruthy();
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBe("list");
  });

  it("keeps List after opening and leaving Trash", async () => {
    render();
    await flush();
    act(() => viewButton("List")?.click());
    const trash = [...document.querySelectorAll("button.nav-link")].find((button) => button.textContent === "Trash");
    act(() => trash?.click());
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Trash");
    expect(document.querySelector(".view-toggle")).toBeNull();
    act(() => document.querySelector<HTMLButtonElement>("[data-testid='folder-link-Examples']")?.click());
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Examples");
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".list-view")).toBeTruthy();
    expect(localStorage.getItem("nerdgram.dashboard.view")).toBe("list");
  });

  it("keeps working when storage throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    render();
    await flush();
    expect(viewButton("Grid")?.getAttribute("aria-pressed")).toBe("true");
    act(() => viewButton("List")?.click());
    expect(viewButton("List")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector(".list-view")).toBeTruthy();
  });
});
