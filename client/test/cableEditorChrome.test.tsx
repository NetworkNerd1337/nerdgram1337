/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const readCableMap = vi.hoisted(() => vi.fn());
const favorites = vi.hoisted(() => ({ paths: [] as string[] }));
const readCableTemplate = vi.hoisted(() => vi.fn());
const renameCableTemplate = vi.hoisted(() => vi.fn());
const updateCableTemplate = vi.hoisted(() => vi.fn());
const rename = vi.hoisted(() => vi.fn());

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    constructor(status: number, body: { error?: string; code?: string } = {}) {
      super(body.error ?? "error");
      this.status = status;
      this.code = body.code ?? "";
    }
  },
  api: {
    linkedIdUsage: vi.fn(async () => ({ path: "", diagrams: [], ids: {} })),
    readCableMap,
    readCableTemplate,
    renameCableTemplate,
    updateCableTemplate,
    rename,
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({ heartbeatEveryMs: 60_000 })),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(async () => ({ favorited: true })),
    bookmarks: vi.fn(async () => ({
      folders: [],
      items: favorites.paths.map((item) => ({ path: item })),
    })),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    exportCableDiagram: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
  },
}));

vi.mock("../src/hooks/useWorkspace", () => ({
  useWorkspace: () => ({
    tree: [],
    cableMaps: [],
    bookmarks: null,
    favorites: favorites.paths,
    saveBookmarks: async () => undefined,
    loading: false,
    refreshQuiet: async () => undefined,
  }),
}));

import { ApiError, api } from "../src/api";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { CableMapPage } from "../src/pages/CableMapPage";
import { CABLE_AUTOSAVE_MS } from "../src/cable/autosave";

describe("cable editor chrome", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    readCableMap.mockReset();
    rename.mockReset();
    favorites.paths = [];
  });

  async function renderAt(pathname: string) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[pathname]}>
          <CommandPaletteRoot>
            <CableMapPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    return host;
  }

  async function addRow(host: HTMLElement) {
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent === "Add row");
    if (!(add instanceof HTMLButtonElement)) throw new Error("missing add row");
    await act(async () => {
      add.click();
    });
  }

  it("opens a saved map in the diagram editor frame, with More and Export", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Stored name"),
    });
    const host = await renderAt("/tools/cables/edit/Sites/Lab.cablemap.json");
    expect(host.querySelector(".sidebar")).toBeNull();
    expect(host.querySelector(".editor-top")).toBeTruthy();
    expect(host.querySelector(".cable-editor-tags .tag-combobox")).toBeTruthy();
    expect(host.querySelector(".breadcrumb-current")?.textContent).toBe("Lab");
    expect(host.querySelector("h1")).toBeNull();
    expect(host.querySelector("input[aria-label='Cable map name']")).toBeNull();
    expect(document.title).toContain("Lab");
    expect(host.textContent).not.toContain("Saved to disk");

    const more = [...host.querySelectorAll("button")].find((button) => button.textContent === "More");
    await act(async () => {
      more?.click();
    });
    const menu = host.querySelector("[aria-label='More editor actions']")?.textContent ?? "";
    expect(menu).toContain("History");
    expect(menu).toContain("Bookmark");
    expect(menu).not.toContain("Move to trash");

    const exportButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Export");
    await act(async () => {
      exportButton?.click();
    });
    const menuItems = [...host.querySelectorAll("[aria-label='Export'] [role='menuitem']")];
    expect(menuItems.map((item) => item.textContent)).toContain("CSV");
    expect(menuItems.map((item) => item.textContent)).toContain("SVG");
    expect(menuItems.map((item) => item.textContent)).toContain("Share (HTML)");
    expect(document.activeElement).toBe(menuItems[0]);
    await act(async () => {
      host.querySelector("[aria-label='Export']")?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      );
    });
    expect(document.activeElement).toBe(menuItems[1]);
    expect(host.querySelector(".cable-exports")).toBeNull();
    expect(host.querySelector("[aria-label='Back to folder']")).toBeTruthy();
    const back = [...host.querySelectorAll(".editor-top-actions a")].find((link) => link.textContent === "Back to cable maps");
    expect(back?.getAttribute("href")).toBe("/tools/cables");
  });

  it("refuses a .mmd rename and renames a cable map in place", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    vi.mocked(api.writeCableMap).mockResolvedValue({ path: "Sites/Lab.cablemap.json", hash: "saved", mtimeMs: 2 });
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    rename.mockResolvedValue({ path: "Sites/North.cablemap.json" });
    const host = await renderAt("/tools/cables/edit/Sites/Lab.cablemap.json");
    const current = host.querySelector<HTMLButtonElement>(".breadcrumb-current");
    await act(async () => {
      current?.click();
    });
    const input = host.querySelector<HTMLInputElement>("input[aria-label='File name']");
    if (!input) throw new Error("missing rename");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      set?.call(input, "Lab.mmd");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.blur();
    });
    expect(host.textContent).toContain("Cable maps are not .mmd files.");
    expect(rename).not.toHaveBeenCalled();

    const againButton = host.querySelector<HTMLButtonElement>(".breadcrumb-current");
    await act(async () => {
      againButton?.click();
    });
    await act(async () => {
      host.querySelector("input[aria-label='File name']")?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(host.textContent).not.toContain("Cable maps are not .mmd files.");

    const retry = host.querySelector<HTMLButtonElement>(".breadcrumb-current");
    await act(async () => {
      retry?.click();
    });
    const again = host.querySelector<HTMLInputElement>("input[aria-label='File name']");
    if (!again) throw new Error("missing rename");
    await act(async () => {
      set?.call(again, "North");
      again.dispatchEvent(new Event("input", { bubbles: true }));
      again.dispatchEvent(new Event("change", { bubbles: true }));
      again.blur();
    });
    expect(rename).toHaveBeenCalledWith("Sites/Lab.cablemap.json", "Sites/North.cablemap.json", false, expect.any(Object));
    const written = vi.mocked(api.writeCableMap).mock.calls.at(-1)?.[1] as { name?: string } | undefined;
    expect(written?.name).toBe("North");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
    });
    expect(navigator.sendBeacon).not.toHaveBeenCalled();
  });

  it("shows Can't read file with the file name and Retry", async () => {
    readCableMap.mockRejectedValue(new ApiError(404, { error: "missing", code: "not_found" }));
    const host = await renderAt("/tools/cables/edit/Sites/Gone.cablemap.json");
    const panel = host.querySelector("[data-testid='cant-read-file']");
    expect(panel?.textContent).toContain("Can't read file");
    expect(panel?.textContent).toContain("Sites/Gone.cablemap.json");
    expect(panel?.textContent).toContain("Retry");
    expect(host.textContent).not.toContain("Back to Cable map");
    expect(api.acquireLock).not.toHaveBeenCalled();
  });

  it("keeps the start page in the sidebar shell", async () => {
    const host = await renderAt("/tools/cables");
    expect(host.querySelector(".sidebar")).toBeTruthy();
    expect(host.querySelector(".page-header h1")?.textContent).toBe("Cable map");
    const actions = host.querySelector(".page-header-actions");
    expect(actions?.textContent).toContain("Back to dashboard");
    expect(host.querySelector(".page-header h1")?.compareDocumentPosition(actions as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("gives a narrow breadcrumb a full line and pads the schedule", () => {
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf("@media (max-width: 480px)"), css.indexOf(".breadcrumb strong"));
    expect(rule).toContain("flex-wrap: wrap");
    expect(rule).toContain("flex: 1 1 100%");
    expect(rule).not.toContain("max-width: 6rem");
    expect(css).toContain(".cable-editor-frame > .info-tags");
    const tagField = css.match(/\.cable-editor-tags \.tag-combobox \{[^}]+\}/)?.[0] ?? "";
    expect(tagField).toContain("max-width: 24rem");
    expect(tagField).toContain("width: 100%");
    expect(tagField).toContain("min-width: 0");
    expect(css).toContain(".cable-editor > .editor-top > .editor-top-actions {\n  margin-left: auto;\n  justify-content: flex-end;\n}");
  });

  it("shows no Save button and no Not saved yet hint for a template", async () => {
    readCableTemplate.mockResolvedValue({
      id: "lab-closet",
      title: "Lab closet",
      description: "",
      tags: [],
      document: emptyCableMap("Lab closet"),
    });
    const host = await renderAt("/tools/cables/template/lab-closet");
    expect(host.textContent).toContain("Editing a cable map template. Save writes this template.");
    expect(host.querySelector("[aria-label='Back to templates']")?.getAttribute("href")).toBe("/templates?category=User%20created");
    const back = [...host.querySelectorAll(".editor-top-actions a")].find((link) => link.textContent === "Back to gallery");
    expect(back?.getAttribute("href")).toBe("/templates?category=User%20created");
    expect(host.textContent).not.toContain("Back to cable maps");
    expect(host.textContent).not.toContain("Back to dashboard");
    expect(document.title).toContain("template");
    expect(host.textContent).not.toContain("Not saved yet");
    const saveButtons = [...host.querySelectorAll("button")].filter((b) => b.textContent === "Save");
    expect(saveButtons).toHaveLength(0);
  });

  it("clears a template rename notice when the next name is refused", async () => {
    readCableTemplate.mockImplementation(async (id: string) => ({
      id,
      title: id === "lab-west" ? "Lab west" : "Lab closet",
      description: "",
      tags: [],
      document: emptyCableMap(id === "lab-west" ? "Lab west" : "Lab closet"),
    }));
    renameCableTemplate.mockImplementation(async (_id: string, name: string) => {
      if (!/[a-z0-9]/i.test(name)) throw new Error("Template name needs a letter or number");
      return { id: "lab-west", title: name };
    });
    const host = await renderAt("/tools/cables/template/lab-closet");
    const openRename = () => host.querySelector<HTMLButtonElement>(".breadcrumb-current");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      openRename()?.click();
    });
    const input = host.querySelector<HTMLInputElement>("input[aria-label='Template name']");
    if (!input) throw new Error("missing rename");
    await act(async () => {
      set?.call(input, "Lab west");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.blur();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain("Renamed the template.");
    await act(async () => {
      host.querySelector<HTMLButtonElement>(".breadcrumb-current")?.click();
    });
    const again = host.querySelector<HTMLInputElement>("input[aria-label='Template name']");
    if (!again) throw new Error("missing rename");
    await act(async () => {
      set?.call(again, "!!!");
      again.dispatchEvent(new Event("input", { bubbles: true }));
      again.dispatchEvent(new Event("change", { bubbles: true }));
      again.blur();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain("letter or number");
    expect(host.textContent).not.toContain("Renamed the template.");
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.textContent).not.toContain("letter or number");
  });

  it("says a root cable map goes back to the cable map start screen", async () => {
    readCableMap.mockResolvedValue({
      path: "Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    const host = await renderAt("/tools/cables/edit/Lab.cablemap.json");
    const logo = host.querySelector(".editor-top-title a");
    expect(logo?.getAttribute("aria-label")).toBe("Back to cable maps");
    expect(logo?.getAttribute("href")).toBe("/tools/cables");
    const back = [...host.querySelectorAll(".editor-top-actions a")].find((link) => link.textContent === "Back to cable maps");
    expect(back?.getAttribute("href")).toBe("/tools/cables");
    expect(host.textContent).not.toContain("Back to dashboard");
  });

  it("shows Remove bookmark in More, then Bookmark after it is removed", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    favorites.paths = ["Sites/Lab.cablemap.json"];
    vi.mocked(api.toggleFavorite).mockResolvedValueOnce({ favorited: false, favorites: [] });
    const host = await renderAt("/tools/cables/edit/Sites/Lab.cablemap.json");
    const openMore = async () => {
      const more = [...host.querySelectorAll("button")].find((button) => button.textContent === "More");
      await act(async () => {
        more?.click();
      });
    };
    const labels = () =>
      [...host.querySelectorAll("[aria-label='More editor actions'] [role='menuitem']")].map((item) => item.textContent);
    await openMore();
    expect(labels()).toContain("Remove bookmark");
    const remove = [...host.querySelectorAll("[role='menuitem']")].find((item) => item.textContent === "Remove bookmark");
    await act(async () => {
      remove?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain("Bookmark removed.");
    await openMore();
    expect(labels()).toContain("Bookmark");
    expect(labels()).not.toContain("Remove bookmark");
  });

  it("updates More when the bookmark changes while the editor stays open", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    const host = await renderAt("/tools/cables/edit/Sites/Lab.cablemap.json");
    const moreButton = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "More");
    const openMore = async () => {
      if (moreButton()?.getAttribute("aria-expanded") === "true") return;
      await act(async () => {
        moreButton()?.click();
      });
    };
    const closeMore = async () => {
      if (moreButton()?.getAttribute("aria-expanded") !== "true") return;
      await act(async () => {
        moreButton()?.click();
      });
    };
    const labels = () =>
      [...host.querySelectorAll("[aria-label='More editor actions'] [role='menuitem']")].map((item) => item.textContent);
    await openMore();
    expect(labels()).toContain("Bookmark");
    expect(labels()).not.toContain("Remove bookmark");
    await closeMore();
    favorites.paths = ["Sites/Lab.cablemap.json"];
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
      await Promise.resolve();
    });
    await openMore();
    expect(labels()).toContain("Remove bookmark");
    await closeMore();
    favorites.paths = [];
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
      await Promise.resolve();
    });
    await openMore();
    expect(labels()).toContain("Bookmark");
    expect(labels()).not.toContain("Remove bookmark");
  });
});