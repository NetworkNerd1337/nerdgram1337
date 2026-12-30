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
import { DASHBOARD_REFRESH_KEY } from "../src/lib/dashboardRefresh";
import type { UpdateStatus } from "../src/types";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());
const diagramMeta = vi.hoisted(() => vi.fn());
const tags = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());
const thumbnail = vi.hoisted(() => vi.fn());
const readFile = vi.hoisted(() => vi.fn());
const createFolder = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());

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
      createFolder,
      listCableMaps,
      delete: remove,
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
  currentVersion: "2.7.17",
  codename: "Chronometer",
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

function fire(target: Element, type: string) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", {
    value: {
      dropEffect: "move",
      effectAllowed: "all",
      setData() {},
      getData() {
        return "";
      },
      types: [],
    },
  });
  act(() => {
    target.dispatchEvent(event);
  });
}

function warnOnDiagram() {
  const cards = [...document.querySelectorAll("article.card")];
  const source = cards[0];
  const target = cards[1];
  if (!source || !target) throw new Error("missing diagram cards");
  fire(source, "dragstart");
  fire(target, "dragover");
  fire(source, "dragend");
}

function bannerText(): string {
  return document.querySelector(".error-banner, .status-banner")?.textContent ?? "";
}

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("dashboard graceful banners", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    tree.mockResolvedValue({
      tree: [
        { name: "Wan.mmd", path: "Wan.mmd", type: "file", mtimeMs: 10, size: 80 },
        { name: "Clean.mmd", path: "Clean.mmd", type: "file", mtimeMs: 11, size: 40 },
      ],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "Wan.mmd", cacheKey: "k", mtimeMs: 10 });
    readFile.mockResolvedValue({
      path: "Wan.mmd",
      content: "flowchart LR\n  A[One]\n",
      mtimeMs: 10,
      hash: "abc",
    });
    createFolder.mockResolvedValue({ path: "Lab" });
    listCableMaps.mockResolvedValue({ maps: [] });
    remove.mockReset();
    remove.mockResolvedValue({});
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function render(): void {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter initialEntries={["/"]}>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <DashboardPage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  it("dismisses a drop warning, replaces it, and clears it on the next refresh tick", async () => {
    render();
    await flush();
    expect(document.body.textContent).toContain("Wan");
    warnOnDiagram();
    expect(bannerText()).toContain("Drop onto a folder. Diagrams are not drop targets.");
    const dismiss = document.querySelector<HTMLButtonElement>("[aria-label='Dismiss message']");
    expect(dismiss?.textContent).toBe("×");
    act(() => dismiss?.click());
    expect(bannerText()).toBe("");

    warnOnDiagram();
    const pane = document.querySelector("main");
    const source = document.querySelector("article.card");
    if (!pane || !source) throw new Error("missing page or card");
    fire(source, "dragstart");
    fire(pane, "dragover");
    fire(source, "dragend");
    expect(bannerText()).toContain("already in this folder");
    expect(bannerText()).not.toContain("Drop onto a folder");

    vi.useFakeTimers();
    const choice = document.querySelector<HTMLInputElement>('input[value="30s"]');
    act(() => choice?.click());
    expect(localStorage.getItem(DASHBOARD_REFRESH_KEY)).toBe("30s");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(bannerText()).not.toContain("already in this folder");
  });

  function trashButton(): HTMLElement {
    const button = document.querySelector<HTMLElement>(".sidebar-foot button");
    if (!button) throw new Error("missing Trash");
    return button;
  }

  function dialogButton(name: string): HTMLButtonElement | undefined {
    return [...document.querySelectorAll<HTMLButtonElement>("[role='dialog'] button, [role='alertdialog'] button")].find(
      (button) => button.textContent === name,
    );
  }

  it("asks before a drop on Trash deletes a diagram, and offers Undo", async () => {
    render();
    await flush();
    const source = document.querySelector("article.card");
    if (!source) throw new Error("missing card");
    fire(source, "dragstart");
    fire(trashButton(), "dragover");
    expect(trashButton().className).toContain("drop-valid");
    fire(trashButton(), "dragleave");
    expect(trashButton().className).not.toContain("drop-valid");
    fire(trashButton(), "dragover");
    fire(trashButton(), "drop");
    fire(source, "dragend");
    await flush();
    expect(trashButton().className).not.toContain("drop-valid");
    expect(remove).not.toHaveBeenCalled();
    act(() => dialogButton("Cancel")?.click());
    await flush();
    expect(remove).not.toHaveBeenCalled();

    fire(source, "dragstart");
    fire(trashButton(), "drop");
    fire(source, "dragend");
    await flush();
    const path = source.getAttribute("data-path") ?? "";
    trash.mockResolvedValue({ items: [{ id: "t1", name: path, originalPath: path, type: "file", deletedAt: new Date().toISOString() }] });
    act(() => dialogButton("Move to trash")?.click());
    await flush();
    await flush();
    expect(remove.mock.calls.map((call) => call[0])).toEqual([path]);
    expect(document.querySelector(".toast")?.textContent).toContain("Undo");
  });

  it("trashes the whole selection when a selected card is dropped on Trash", async () => {
    render();
    await flush();
    act(() => [...document.querySelectorAll("button")].find((button) => button.textContent === "Select")?.click());
    for (const box of document.querySelectorAll<HTMLInputElement>("article.card input[type='checkbox']")) act(() => box.click());
    const source = document.querySelector("article.card");
    if (!source) throw new Error("missing card");
    fire(source, "dragstart");
    fire(trashButton(), "drop");
    fire(source, "dragend");
    await flush();
    expect(document.body.textContent).toContain("Move 2 diagrams to the trash?");
    act(() => dialogButton("Move to trash")?.click());
    await flush();
    await flush();
    expect(remove.mock.calls.map((call) => call[0]).sort()).toEqual(["Clean.mmd", "Wan.mmd"]);
  });

  it("refuses files from the computer on Trash", async () => {
    render();
    await flush();
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: { types: ["Files"], files: [], items: [], dropEffect: "none" } });
    act(() => void trashButton().dispatchEvent(event));
    expect(bannerText()).toContain("Trash only takes items that are already in the library.");
    expect(remove).not.toHaveBeenCalled();
  });

  it("keeps the warning while auto-refresh is off, including across 60 s and 5 min of waiting", async () => {
    render();
    await flush();
    warnOnDiagram();
    expect(bannerText()).toContain("Drop onto a folder");
    vi.useFakeTimers();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });
    expect(bannerText()).toContain("Drop onto a folder. Diagrams are not drop targets.");
    expect(document.querySelector("[aria-label='Dismiss message']")).toBeTruthy();
  });

  it("clears a warning on the next successful action when auto-refresh is off", async () => {
    render();
    await flush();
    warnOnDiagram();
    expect(bannerText()).toContain("Drop onto a folder");
    const create = [...document.querySelectorAll("button")].find((button) => button.textContent === "New folder");
    act(() => create?.click());
    const input = document.querySelector<HTMLInputElement>("#name-input");
    expect(input).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "Lab");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirm = [...document.querySelectorAll("button")].find((button) => button.textContent === "Create");
    await act(async () => {
      confirm?.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(createFolder).toHaveBeenCalled();
    expect(bannerText()).not.toContain("Drop onto a folder");
  });

  it("leaves a load failure in place on the refresh tick and still lets it be dismissed", async () => {
    trash.mockRejectedValue(new Error("Could not load trash"));
    localStorage.setItem(DASHBOARD_REFRESH_KEY, "60s");
    vi.useFakeTimers();
    render();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(bannerText()).toContain("Could not load trash");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(bannerText()).toContain("Could not load trash");
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Dismiss message']")?.click());
    expect(bannerText()).not.toContain("Could not load trash");
  });
});
