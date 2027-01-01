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
import { ITEM_DRAG_TYPE } from "../src/lib/drag";
import { DashboardPage } from "../src/pages/DashboardPage";
import type { TreeNode, UpdateStatus } from "../src/types";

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

function file(name: string, folder = ""): TreeNode {
  const path = folder ? `${folder}/${name}` : name;
  return { name, path, type: "file", mtimeMs: 1, size: 10 };
}

function files(count: number, folder: string): TreeNode[] {
  return Array.from({ length: count }, (_, index) => file(`D${String(index).padStart(3, "0")}.mmd`, folder));
}

function folder(name: string, children: TreeNode[] = [], parent = ""): TreeNode {
  const path = parent ? `${parent}/${name}` : name;
  return { name, path, type: "folder", mtimeMs: 1, children };
}

function library(): TreeNode[] {
  const side = Array.from({ length: 40 }, (_, index) => folder(`Fold${String(index).padStart(2, "0")}`));
  return [folder("Lab", [folder("Dest", [], "Lab"), folder("Bin", [], "Lab"), ...files(130, "Lab")]), ...side];
}

function transfer() {
  const store = new Map<string, string>();
  const types: string[] = [];
  return {
    dropEffect: "move",
    effectAllowed: "move",
    files: [] as File[],
    items: [] as DataTransferItem[],
    types,
    setData(type: string, value: string) {
      store.set(type, value);
      if (!types.includes(type)) types.push(type);
    },
    getData(type: string) {
      return store.get(type) ?? "";
    },
  };
}

function fire(target: Element, type: string, clientY: number, data: ReturnType<typeof transfer>) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clientY", { value: clientY });
  Object.defineProperty(event, "clientX", { value: 80 });
  Object.defineProperty(event, "dataTransfer", { value: data });
  act(() => {
    target.dispatchEvent(event);
  });
}

function armWindow(scrollTop: number) {
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => 800 });
  const root = document.scrollingElement;
  if (!(root instanceof HTMLElement)) throw new Error("missing scroller");
  Object.defineProperty(root, "scrollHeight", { configurable: true, get: () => 6000 });
  Object.defineProperty(root, "clientHeight", { configurable: true, get: () => 800 });
  root.scrollTop = scrollTop;
  return root;
}

async function frame() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });
}

async function flush() {
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("dashboard drag auto-scroll", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({ tree: library() });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "D000.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "Lab/D000.mmd", content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({
      maps: [{ path: "Lab/Spine.cablemap.json", name: "Spine", mtimeMs: 1, runs: 1, labels: [], tags: [] }],
    });
    move.mockResolvedValue({ path: "Lab/Dest/D019.mmd" });
    search.mockImplementation(async (query: string) => {
      const hits = Array.from({ length: 8 }, (_, index) => ({
        path: `Hit${index}.mmd`,
        name: `Hit${index}.mmd`,
        title: null,
        rank: index,
        field: "text",
        element: null,
        label: "Text",
        line: 1,
        snippet: "Query",
        matchStart: 0,
        matchLength: 5,
      }));
      return { query, truncated: false, hits, total: hits.length, nextCursor: null };
    });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
    Reflect.deleteProperty(window, "innerHeight");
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

  async function openLab() {
    render();
    await flush();
    act(() => document.querySelector<HTMLButtonElement>("[data-testid='folder-link-Lab']")?.click());
    await flush();
  }

  it("drags the bottom card of page 1 onto a folder, then the other way", async () => {
    await openLab();
    expect(document.body.textContent).toContain("Diagrams (130)");
    expect(document.querySelector(".card-grid")).toBeTruthy();
    expect(document.querySelector("[data-path='Lab/D019.mmd']")).toBeTruthy();
    expect(document.querySelector("[data-path='Lab/D020.mmd']")).toBeNull();
    const rootButton = document.querySelector<HTMLElement>("[data-testid='library-root']");
    expect(rootButton?.getAttribute("draggable")).toBe("false");

    const scroller = armWindow(480);
    const bottom = document.querySelector<HTMLElement>("[data-path='Lab/D019.mmd']");
    const dest = [...document.querySelectorAll(".folder-card")].find((card) => card.textContent?.includes("Dest"));
    if (!bottom || !dest) throw new Error("missing page 1 card or folder");
    const idle = transfer();
    idle.setData(ITEM_DRAG_TYPE, JSON.stringify({ path: "Lab/D019.mmd", type: "file" }));
    fire(bottom, "dragover", 4, idle);
    await frame();
    expect(scroller.scrollTop).toBe(480);

    const data = transfer();
    fire(bottom, "dragstart", 400, data);
    fire(dest, "dragover", 4, data);
    await frame();
    expect(scroller.scrollTop).toBeLessThan(480);
    expect(dest.className).toContain("drop-valid");
    await frame();
    expect(dest.className).toContain("drop-valid");
    fire(dest, "drop", 4, data);
    await flush();
    expect(move).toHaveBeenCalledWith("Lab/D019.mmd", "Lab/Dest");
    fire(bottom, "dragend", 4, data);

    move.mockClear();
    const topCard = document.querySelector<HTMLElement>("[data-path='Lab/D000.mmd']");
    const bin = [...document.querySelectorAll(".folder-card")].find((card) => card.textContent?.includes("Bin"));
    if (!topCard || !bin) throw new Error("missing top card");
    scroller.scrollTop = 40;
    const down = transfer();
    fire(topCard, "dragstart", 400, down);
    fire(document.querySelector(".main") ?? document.body, "dragover", 790, down);
    await frame();
    expect(scroller.scrollTop).toBeGreaterThan(40);
    fire(bin, "dragover", 790, down);
    expect(bin.className).toContain("drop-valid");
    fire(bin, "drop", 790, down);
    await flush();
    expect(move).toHaveBeenCalledWith("Lab/D000.mmd", "Lab/Bin");
  });

  it("scrolls from page 2, list view, a cable card, and a search hit", async () => {
    await openLab();
    const scroller = armWindow(300);
    const next = document.querySelector<HTMLButtonElement>("nav[aria-label='Diagram pages'] [aria-label='Next page']");
    act(() => next?.click());
    expect(document.querySelector("[data-path='Lab/D020.mmd']")).toBeTruthy();
    const pageTwo = document.querySelector<HTMLElement>("[data-path='Lab/D020.mmd']");
    if (!pageTwo) throw new Error("missing page 2 card");
    const data = transfer();
    fire(pageTwo, "dragstart", 200, data);
    fire(pageTwo, "dragover", 4, data);
    await frame();
    expect(scroller.scrollTop).toBeLessThan(300);
    fire(pageTwo, "dragend", 4, data);

    const cable = document.querySelector<HTMLElement>("[data-path='Lab/Spine.cablemap.json']");
    if (!cable) throw new Error("missing cable card");
    scroller.scrollTop = 220;
    const cableDrag = transfer();
    fire(cable, "dragstart", 200, cableDrag);
    fire(cable, "dragover", 4, cableDrag);
    await frame();
    expect(scroller.scrollTop).toBeLessThan(220);
    fire(cable, "dragend", 4, cableDrag);

    const list = [...document.querySelectorAll(".view-toggle button")].find((button) => button.textContent === "List");
    act(() => (list as HTMLButtonElement | undefined)?.click());
    const row = document.querySelector<HTMLElement>("#dashboard-diagrams .list-row");
    if (!row) throw new Error("missing list row");
    scroller.scrollTop = 80;
    const listDrag = transfer();
    fire(row, "dragstart", 200, listDrag);
    fire(row, "dragover", 790, listDrag);
    await frame();
    expect(scroller.scrollTop).toBeGreaterThan(80);
    fire(row, "dragend", 200, listDrag);

    const grid = [...document.querySelectorAll(".view-toggle button")].find((button) => button.textContent === "Grid");
    act(() => (grid as HTMLButtonElement | undefined)?.click());
    const input = document.querySelector<HTMLInputElement>("[aria-label='Search']");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Query");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await flush();
    const hit = document.querySelector<HTMLElement>("[data-path='Hit0.mmd']");
    if (!hit) throw new Error("missing search hit");
    scroller.scrollTop = 260;
    const searchDrag = transfer();
    fire(hit, "dragstart", 200, searchDrag);
    fire(hit, "dragover", 4, searchDrag);
    await frame();
    expect(scroller.scrollTop).toBeLessThan(260);
    fire(hit, "dragend", 4, searchDrag);
  });

  it("scrolls the sidebar to an off-screen folder and drops there", async () => {
    await openLab();
    const scroller = armWindow(240);
    const sidebar = document.querySelector<HTMLElement>(".sidebar");
    const target = document.querySelector<HTMLElement>("[data-testid='folder-link-Fold39']");
    const card = document.querySelector<HTMLElement>("[data-path='Lab/D000.mmd']");
    if (!sidebar || !target || !card) throw new Error("missing sidebar target");
    Object.defineProperty(sidebar, "scrollHeight", { configurable: true, get: () => 2400 });
    Object.defineProperty(sidebar, "clientHeight", { configurable: true, get: () => 320 });
    sidebar.scrollTop = 10;
    vi.spyOn(sidebar, "getBoundingClientRect").mockReturnValue({
      top: 0,
      left: 0,
      right: 280,
      bottom: 500,
      width: 280,
      height: 500,
      x: 0,
      y: 0,
      toJSON() {
        return {};
      },
    });
    const data = transfer();
    fire(card, "dragstart", 200, data);
    fire(target, "dragover", 490, data);
    await frame();
    expect(sidebar.scrollTop).toBeGreaterThan(10);
    expect(scroller.scrollTop).toBe(240);
    expect(target.className).toContain("drop-valid");
    fire(target, "drop", 490, data);
    await flush();
    expect(move).toHaveBeenCalledWith("Lab/D000.mmd", "Fold39");
  });

  it("stops scrolling on Escape and does not scroll a folder drag that never started", async () => {
    await openLab();
    const scroller = armWindow(360);
    const card = document.querySelector<HTMLElement>("[data-path='Lab/D000.mmd']");
    const rootButton = document.querySelector<HTMLElement>("[data-testid='library-root']");
    if (!card || !rootButton) throw new Error("missing card");
    const data = transfer();
    data.setData(ITEM_DRAG_TYPE, JSON.stringify({ path: "Lab/D000.mmd", type: "file" }));
    fire(rootButton, "dragstart", 4, data);
    fire(card, "dragover", 4, data);
    await frame();
    expect(scroller.scrollTop).toBe(360);

    fire(card, "dragstart", 200, data);
    fire(card, "dragover", 4, data);
    await frame();
    const moved = scroller.scrollTop;
    expect(moved).toBeLessThan(360);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    fire(card, "dragover", 4, data);
    await frame();
    await frame();
    expect(scroller.scrollTop).toBe(moved);
  });
});
