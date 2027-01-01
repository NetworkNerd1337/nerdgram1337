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
const move = vi.hoisted(() => vi.fn());
const rename = vi.hoisted(() => vi.fn());
const restoreTrash = vi.hoisted(() => vi.fn());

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
      rename,
      restoreTrash,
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

const trashed = new Map<string, string>();

function file(name: string) {
  return { name, path: name, type: "file" as const, mtimeMs: 1, size: 10 };
}

describe("dashboard undo toast", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    trashed.clear();
    tree.mockResolvedValue({
      tree: [
        file("A00.mmd"),
        file("A01.mmd"),
        { name: "Examples", path: "Examples", type: "folder", children: [] },
      ],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockImplementation(async () => ({
      items: [...trashed.entries()].map(([path, id]) => ({
        id,
        originalPath: path,
        name: path,
        type: "file" as const,
        deletedAt: "2026-06-01T00:00:00.000Z",
        favorites: [],
      })),
    }));
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "ready", diagrams: [], checked: 0 });
    thumbnail.mockResolvedValue({ hit: false, path: "A00.mmd", cacheKey: "k", mtimeMs: 1 });
    readFile.mockResolvedValue({ path: "A00.mmd", content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" });
    listCableMaps.mockResolvedValue({ maps: [] });
    search.mockResolvedValue({ query: "", truncated: false, hits: [], total: 0, nextCursor: null });
    deleteItem.mockImplementation(async (path: string) => {
      trashed.set(path, `id-${path}`);
      return { trashed: true, message: "Moved to trash." };
    });
    move.mockImplementation(async (path: string, toFolder: string) => ({
      path: toFolder ? `${toFolder}/${path.split("/").pop()}` : path.split("/").pop(),
    }));
    rename.mockImplementation(async (_from: string, to: string) => ({ path: to }));
    restoreTrash.mockResolvedValue({ path: "A00.mmd", type: "file" });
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

  function clickLabel(label: string, scope?: ParentNode | null) {
    const button = [...(scope ?? document).querySelectorAll("button")].find((item) => item.textContent === label);
    act(() => (button as HTMLButtonElement | undefined)?.click());
  }

  async function trashPath(path: string) {
    pickFromMore("Delete", document.querySelector(`[data-path='${path}']`));
    await flush();
    const confirm = document.querySelector<HTMLButtonElement>("[data-confirm-accept]");
    await act(async () => {
      confirm?.click();
      await Promise.resolve();
    });
    await flush();
  }

  it("undoes a trash, and reports a taken name, a lock, and an emptied item", async () => {
    render();
    await flush();
    await trashPath("A00.mmd");
    expect(document.querySelector(".toast")?.textContent).toContain('Moved "A00" to trash.');
    clickLabel("Undo");
    await flush();
    expect(restoreTrash).toHaveBeenCalledWith("id-A00.mmd");

    restoreTrash.mockRejectedValueOnce(new ApiError(409, { error: "exists", code: "collision" }));
    await trashPath("A01.mmd");
    clickLabel("Undo");
    await flush();
    expect(document.body.textContent).toContain("That name is already taken.");

    restoreTrash.mockRejectedValueOnce(new ApiError(423, { error: "locked", code: "locked" }));
    await trashPath("A00.mmd");
    clickLabel("Undo");
    await flush();
    expect(document.body.textContent).toContain("open in an editor");

    restoreTrash.mockRejectedValueOnce(new ApiError(404, { error: "missing", code: "not_found" }));
    await trashPath("A01.mmd");
    clickLabel("Undo");
    await flush();
    expect(document.body.textContent).toContain("no longer in the trash");
  });

  it("starts New diagram on the file name, and holds Create while the name is taken", async () => {
    render();
    await flush();
    clickLabel("New diagram");
    await flush();
    const input = document.querySelector<HTMLInputElement>("#name-input");
    expect(document.activeElement).toBe(input);
    const type = (value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
        input?.dispatchEvent(new Event("input", { bubbles: true }));
      });
    const create = () => [...document.querySelectorAll<HTMLButtonElement>(".modal button")].find((item) => item.textContent === "Create");
    type("A00");
    expect(create()?.disabled).toBe(true);
    expect(document.getElementById(create()?.getAttribute("aria-describedby") ?? "")?.textContent).toContain("choose another file name");
    type("A00 new");
    expect(create()?.disabled).toBe(false);
  });

  it("undoes a menu move, a drag move, and a rename", async () => {
    render();
    await flush();
    pickFromMore("Move to folder", document.querySelector("[data-path='A00.mmd']"));
    await flush();
    act(() => document.querySelector<HTMLButtonElement>(".folder-picker [data-path='Examples']")?.click());
    clickLabel("Move here");
    await flush();
    expect(document.querySelector(".toast")?.textContent).toContain('Moved "A00" to Examples.');
    clickLabel("Undo");
    await flush();
    expect(move).toHaveBeenCalledWith("Examples/A00.mmd", "", undefined);

    const card = document.querySelector<HTMLElement>("[data-path='A01.mmd']");
    const folder = document.querySelector<HTMLElement>("[data-path='Examples']");
    const data = new DataTransfer();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data }));
      folder?.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data }));
      folder?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
    });
    await flush();
    expect(document.querySelector(".toast")?.textContent).toContain('Moved "A01" to Examples.');

    pickFromMore("Rename", document.querySelector("[data-path='A00.mmd']"));
    await flush();
    const input = document.querySelector<HTMLInputElement>("#name-input");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Site");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    clickLabel("Rename", document.querySelector(".modal"));
    await flush();
    expect(rename).toHaveBeenCalledWith("A00.mmd", "Site.mmd");
    expect(document.querySelector(".toast")?.textContent).toContain('Renamed to "Site".');
  });

  it("undoes a bulk trash from one toast, and Ctrl+Z skips a text field", async () => {
    render();
    await flush();
    clickLabel("Select");
    act(() => document.querySelector<HTMLInputElement>("[aria-label='Select diagram A00']")?.click());
    act(() => document.querySelector<HTMLInputElement>("[aria-label='Select diagram A01']")?.click());
    clickLabel("Move to trash");
    await flush();
    const confirm = document.querySelector<HTMLButtonElement>("[data-confirm-accept]");
    await act(async () => {
      confirm?.click();
      await Promise.resolve();
    });
    await flush();
    expect(document.querySelector(".toast")?.textContent).toContain("Moved 2 items to trash.");
    const searchBox = document.querySelector<HTMLInputElement>("[aria-label='Search']");
    act(() => {
      searchBox?.focus();
      searchBox?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    expect(restoreTrash).not.toHaveBeenCalled();
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    await flush();
    expect(restoreTrash).toHaveBeenCalledWith("id-A00.mmd");
    expect(restoreTrash).toHaveBeenCalledWith("id-A01.mmd");
  });
});
