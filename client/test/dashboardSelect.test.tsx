/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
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
const search = vi.hoisted(() => vi.fn());
const deleteItem = vi.hoisted(() => vi.fn());
const move = vi.hoisted(() => vi.fn());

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
      search,
      delete: deleteItem,
      move,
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

function file(name: string, folder = "") {
  const path = folder ? `${folder}/${name}` : name;
  return { name, path, type: "file" as const, mtimeMs: 1, size: 10 };
}

function files(count: number, folder = "") {
  return Array.from({ length: count }, (_, index) => file(`A${String(index).padStart(2, "0")}.mmd`, folder));
}

describe("dashboard multi-select", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({
      tree: [
        ...files(21),
        { name: "Examples", path: "Examples", type: "folder", children: files(2, "Examples") },
        { name: "Lab", path: "Lab", type: "folder", children: [] },
      ],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [{ tag: "core", count: 1 }] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "A00.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "A00.mmd", content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({
      maps: [
        { path: "Map.cablemap.json", name: "Map", mtimeMs: 1, runs: 1, labels: ["Map"], tags: [] },
        { path: "Spare.cablemap.json", name: "Spare", mtimeMs: 2, runs: 1, labels: ["Spare"], tags: [] },
      ],
    });
    deleteItem.mockImplementation(async (path: string) => {
      if (path === "A00.mmd") throw new ApiError(423, { error: "locked", code: "locked" });
      return { message: "Moved to trash." };
    });
    move.mockImplementation(async (path: string, toFolder: string) => ({ path: `${toFolder}/${path.split("/").pop()}`, linksUpdated: 0 }));
    search.mockImplementation(async (query: string, options?: { limit?: number; cursor?: string | null }) => {
      const all = Array.from({ length: 25 }, (_, index) => ({
        path: `Hit${String(index).padStart(2, "0")}.mmd`,
        name: `Hit${String(index).padStart(2, "0")}.mmd`,
        title: null,
        rank: index,
        field: "text",
        element: null,
        label: "Text",
        line: 1,
        snippet: "core",
        matchStart: 0,
        matchLength: 4,
      }));
      const limit = options?.limit ?? all.length;
      const start = options?.cursor ? Number(options.cursor) : 0;
      const hits = all.slice(start, start + limit);
      return { query, truncated: false, hits, total: all.length, nextCursor: start + limit < all.length ? String(start + limit) : null };
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <DashboardPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  async function flush() {
    for (let i = 0; i < 8; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  }

  function click(label: string) {
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
    act(() => button?.click());
  }

  function checkbox(label: string) {
    return document.querySelector<HTMLInputElement>(`input[aria-label='${label}']`);
  }

  it("selects a range, every diagram across pages, and clears on Escape and folder change", async () => {
    render();
    await flush();
    expect(checkbox("Select diagram A00")).toBeNull();
    click("Select");
    expect(checkbox("Select diagram A00")).toBeTruthy();
    expect(document.body.textContent).toContain("Select all 21");
    expect(document.body.textContent).toContain("Select all 2");
    const first = document.querySelector<HTMLElement>("[data-path='A00.mmd']");
    const third = document.querySelector<HTMLElement>("[data-path='A02.mmd']");
    act(() => first?.dispatchEvent(new MouseEvent("click", { bubbles: true, ctrlKey: true })));
    act(() => third?.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true })));
    expect(checkbox("Select diagram A00")?.checked).toBe(true);
    expect(checkbox("Select diagram A01")?.checked).toBe(true);
    expect(checkbox("Select diagram A02")?.checked).toBe(true);
    expect(document.querySelector(".selection-bar [aria-live='polite']")?.textContent).toContain("3 selected");
    click("Select all 21");
    expect(document.body.textContent).toContain("21 selected");
    const next = document.querySelector<HTMLButtonElement>("nav[aria-label='Diagram pages'] [aria-label='Next page']");
    act(() => next?.click());
    expect(checkbox("Select diagram A20")?.checked).toBe(true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(checkbox("Select diagram A20")).toBeNull();
    expect(document.querySelector(".selection-bar")).toBeNull();
    click("Select");
    act(() => checkbox("Select diagram A20")?.click());
    expect(document.querySelector(".selection-bar")?.textContent).toContain("1 selected");
    act(() => document.querySelector<HTMLButtonElement>("[data-path='Examples'] .folder-open")?.click());
    await flush();
    expect(document.querySelector(".selection-bar")).toBeNull();
  });

  it("trashes the selection after one confirm and keeps a locked item", async () => {
    render();
    await flush();
    click("Select");
    checkbox("Select diagram A00")?.click();
    checkbox("Select diagram A01")?.click();
    await flush();
    click("Move to trash");
    await flush();
    const confirm = document.querySelector<HTMLButtonElement>("[data-confirm-accept]");
    expect(confirm?.textContent).toBe("Move to trash");
    expect(document.body.textContent).toContain("2 diagrams");
    await act(async () => {
      confirm?.click();
      await Promise.resolve();
    });
    await flush();
    expect(deleteItem).toHaveBeenCalledWith("A01.mmd", false);
    expect(document.body.textContent).toContain("Trashed 1 of 2");
    expect(document.body.textContent).toContain("open in an editor");
    expect(checkbox("Select diagram A00")?.checked).toBe(true);
    expect(checkbox("Select diagram A01")?.checked).toBe(false);
  });

  it("selects every search match, including matches on later pages", async () => {
    render();
    await flush();
    const input = document.querySelector<HTMLInputElement>("[aria-label='Search']");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "core");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await flush();
    click("Select");
    expect(document.body.textContent).toContain("Select all 25");
    click("Select all 25");
    await flush();
    expect(search).toHaveBeenCalledWith("core", expect.objectContaining({ limit: 100 }));
    expect(document.body.textContent).toContain("25 selected");
    expect(document.body.textContent).toContain("25 diagrams");
  });
});
