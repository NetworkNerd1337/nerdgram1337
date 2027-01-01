/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { readDashboardPageSize } from "../src/components/DashboardSection";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { DASHBOARD_REFRESH_KEY } from "../src/lib/dashboardRefresh";
import { DashboardPage } from "../src/pages/DashboardPage";
import type { UpdateStatus } from "../src/types";
import { pickFromMore } from "./libraryMenuHelp";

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

function maps(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    path: `QueryMap${String(index).padStart(2, "0")}.cablemap.json`,
    name: `QueryMap${String(index).padStart(2, "0")}`,
    mtimeMs: index,
    runs: 1,
    labels: ["QueryMap"],
    tags: [],
  }));
}

function searchHit(index: number) {
  return {
    path: `Hit${String(index).padStart(2, "0")}.mmd`,
    name: `Hit${String(index).padStart(2, "0")}.mmd`,
    title: null,
    rank: index,
    field: "text",
    element: null,
    label: "Text",
    line: 1,
    snippet: "QueryMap",
    matchStart: 0,
    matchLength: 8,
  };
}

describe("dashboard section pager", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({
      tree: [
        ...files(25),
        {
          name: "Examples",
          path: "Examples",
          type: "folder",
          children: files(2, "Examples"),
        },
      ],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "A00.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "A00.mmd", content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({ maps: maps(25) });
    deleteItem.mockResolvedValue({ message: "Moved to trash." });
    search.mockImplementation(async (query: string, options?: { limit?: number; cursor?: string | null; namesOnly?: boolean }) => {
      const all = Array.from({ length: 45 }, (_, index) => searchHit(index));
      const matches = options?.namesOnly ? all.slice(0, 3) : all;
      const limit = options?.limit ?? matches.length;
      const start = options?.cursor ? Number(options.cursor) : 0;
      const hits = matches.slice(start, start + limit);
      const next = start + limit < matches.length ? String(start + limit) : null;
      return { query, truncated: false, hits, total: matches.length, nextCursor: next };
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    vi.useRealTimers();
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

  function pager(label: string) {
    return document.querySelector<HTMLElement>(`nav[aria-label='${label}']`);
  }

  function sectionText(id: string) {
    return document.getElementById(id)?.textContent ?? "";
  }

  function clickPager(label: string, word: string) {
    const button = pager(label)?.querySelector<HTMLButtonElement>(`[aria-label='${word} page']`);
    act(() => button?.click());
  }

  it("pages diagrams in grid and list, remembers the size, and skips a short section", async () => {
    render();
    await flush();
    expect(document.body.textContent).toContain("Diagrams (25)");
    expect(sectionText("dashboard-diagrams")).toContain("A00");
    expect(sectionText("dashboard-diagrams")).not.toContain("A20");
    expect(pager("Diagram pages")?.textContent).toContain("Showing 1–20 of 25");
    const current = pager("Diagram pages")?.querySelector("[aria-current='page']");
    expect(current?.textContent).toBe("Page 1 of 2");
    expect(current?.className).toContain("visually-hidden");
    expect(pager("Diagram pages")?.querySelector(".history-page-status")?.hasAttribute("aria-current")).toBe(false);
    expect(document.querySelector(".card-grid")).toBeTruthy();
    expect(pager("Folder pages")).toBeNull();
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    clickPager("Diagram pages", "Next");
    expect(sectionText("dashboard-diagrams")).toContain("A20");
    expect(sectionText("dashboard-diagrams")).not.toContain("A00");
    expect(pager("Diagram pages")?.textContent).toContain("Page 2 of 2");
    expect(scrollTo).toHaveBeenCalled();
    const list = [...document.querySelectorAll(".view-toggle button")].find((button) => button.textContent === "List");
    act(() => list?.click());
    expect(sectionText("dashboard-diagrams")).toContain("A20");
    expect(document.querySelector("#dashboard-diagrams .list-view")).toBeTruthy();
    const select = pager("Diagram pages")?.querySelector("select");
    act(() => {
      if (select) select.value = "50";
      select?.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(localStorage.getItem("nerdgram.dashboard.diagramsPageSize")).toBe("50");
    expect(sectionText("dashboard-diagrams")).toContain("A00");
    expect(sectionText("dashboard-diagrams")).toContain("A24");
    expect(pager("Diagram pages")?.querySelector("select")?.value).toBe("50");
    expect(pager("Diagram pages")?.querySelector(".history-page-nav")).toBeNull();
    expect(pager("Diagram pages")?.querySelector(".history-page-status")).toBeNull();
    expect(readDashboardPageSize({ getItem: () => "nope" }, "nerdgram.dashboard.diagramsPageSize")).toBe(20);
  });

  it("returns to the first page when the folder changes and clamps after a delete", async () => {
    render();
    await flush();
    clickPager("Diagram pages", "Next");
    expect(document.body.textContent).toContain("A20");
    act(() => document.querySelector<HTMLButtonElement>("[data-testid='folder-link-Examples']")?.click());
    await flush();
    expect(document.querySelector("h1")?.textContent).toBe("Examples");
    expect(document.body.textContent).toContain("Diagrams (2)");
    expect(pager("Diagram pages")).toBeNull();
    act(() => document.querySelector<HTMLButtonElement>("[data-testid='library-root']")?.click());
    await flush();
    expect(sectionText("dashboard-diagrams")).toContain("A00");
    expect(sectionText("dashboard-diagrams")).not.toContain("A20");
    clickPager("Diagram pages", "Last");
    expect(sectionText("dashboard-diagrams")).toContain("A24");
    tree.mockResolvedValue({ tree: files(4) });
    pickFromMore("Delete", document.querySelector("#dashboard-diagrams [data-path]"));
    await flush();
    const confirm = [...document.querySelectorAll("[data-confirm-accept]")].find((button) => button.textContent === "Move to trash");
    await act(async () => {
      (confirm as HTMLButtonElement | undefined)?.click();
      await Promise.resolve();
    });
    await flush();
    expect(document.body.textContent).toContain("Diagrams (4)");
    expect(pager("Diagram pages")).toBeNull();
    expect(document.body.textContent).toContain("A00");
  });

  it("keeps the page when auto-refresh reloads the same list", async () => {
    vi.useFakeTimers();
    localStorage.setItem(DASHBOARD_REFRESH_KEY, "30s");
    render();
    await flush();
    clickPager("Diagram pages", "Next");
    expect(pager("Diagram pages")?.textContent).toContain("Page 2 of 2");
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await flush();
    expect(pager("Diagram pages")?.textContent).toContain("Page 2 of 2");
    expect(document.body.textContent).toContain("A20");
    const jumped = scrollTo.mock.calls.some((call) => {
      const top = (call[0] as { top?: number } | undefined)?.top;
      return typeof top === "number" && top > 0;
    });
    expect(jumped).toBe(false);
  });

  it("pages search results past 40 and resets when the query changes", async () => {
    render();
    await flush();
    const input = document.querySelector<HTMLInputElement>("[aria-label='Search']");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "QueryMap");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await flush();
    expect(search).toHaveBeenCalledWith("QueryMap", expect.objectContaining({ limit: 20 }));
    expect(document.body.textContent).not.toContain("Showing the first matches");
    expect(document.body.textContent).toContain("Diagrams (45)");
    expect(document.body.textContent).toContain("Cable maps (25)");
    expect(pager("Search diagram pages")?.textContent).toContain("Showing 1–20 of 45");
    expect(pager("Search cable map pages")?.textContent).toContain("Showing 1–20 of 25");
    expect(sectionText("dashboard-diagrams-search")).toContain("Hit00");
    expect(sectionText("dashboard-diagrams-search")).not.toContain("Hit20");
    clickPager("Search diagram pages", "Next");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    await flush();
    expect(search).toHaveBeenCalledWith("QueryMap", expect.objectContaining({ limit: 20, cursor: "20" }));
    expect(sectionText("dashboard-diagrams-search")).toContain("Hit20");
    expect(pager("Search cable map pages")?.textContent).toContain("Page 1 of 2");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "QueryMap again");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await flush();
    expect(pager("Search diagram pages")?.textContent).toContain("Page 1 of 3");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".dashboard-section .history-pager.dashboard-pager"));
    expect(rule.slice(0, 80)).toMatch(/margin:\s*1rem 0 0/);
    expect(rule.slice(0, 120)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    const narrow = css.slice(css.indexOf("@media (max-width: 480px) {\n  .history-pager"));
    expect(narrow.slice(0, 200)).toMatch(/flex-wrap:\s*nowrap/);
  });
});
