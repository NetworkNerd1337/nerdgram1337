/** @vitest-environment happy-dom */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const exportCableDiagram = vi.hoisted(() => vi.fn());
const readCableMap = vi.hoisted(() => vi.fn());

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
    exportCableDiagram,
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({ heartbeatEveryMs: 60_000 })),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(async () => ({ favorited: true })),
    bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
  },
}));

vi.mock("../src/hooks/useWorkspace", () => ({
  useWorkspace: () => ({
    tree: [
      { name: "RackA.mmd", path: "RackA.mmd", type: "file", mtimeMs: 1, size: 12 },
      {
        name: "Sites",
        path: "Sites",
        type: "folder",
        mtimeMs: 1,
        children: [{ name: "Router.mmd", path: "Sites/Router.mmd", type: "file", mtimeMs: 1, size: 12 }],
      },
    ],
    cableMaps: [],
    bookmarks: null,
    favorites: [],
    saveBookmarks: async () => undefined,
    loading: false,
    refreshQuiet: async () => undefined,
  }),
}));

import { api } from "../src/api";
import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { CableMapPage } from "../src/pages/CableMapPage";

describe("cable export dialog", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    readCableMap.mockReset();
    exportCableDiagram.mockReset();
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

  async function openMermaidDialog(host: HTMLElement) {
    const commands = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Commands"));
    expect(commands).toBeTruthy();
    await act(async () => {
      commands?.click();
    });
    const palette = host.querySelector("[role='dialog']");
    expect(palette).toBeTruthy();
    const entry = [...palette!.querySelectorAll<HTMLElement>("button, [role='menuitem'], [role='option']")].find(
      (el) => el.textContent?.includes("Export as Mermaid"),
    );
    expect(entry).toBeTruthy();
    await act(async () => {
      entry!.click();
    });
    return document.querySelector(".modal");
  }

  it("opens the Mermaid export dialog from the command palette, defaults to the map's folder, and exports without overwriting", async () => {
    readCableMap.mockResolvedValue({
      path: "Sites/RackA.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Rack A"),
    });
    vi.mocked(api.exportCableDiagram).mockResolvedValue({ path: "Sites/RackA.mmd" });

    const host = await renderAt("/tools/cables/edit/Sites/RackA.cablemap.json");
    const dialog = await openMermaidDialog(host);

    expect(dialog).toBeTruthy();
    expect(dialog!.textContent).toContain("Export as Mermaid");
    expect(dialog!.textContent).toContain("The connection view is saved as a new Mermaid diagram.");
    const nameInput = dialog!.querySelector<HTMLInputElement>("label input");
    expect(nameInput?.value).toBe("RackA.mmd");
    const sites = [...dialog!.querySelectorAll<HTMLElement>('[role="treeitem"]')].find((radio) => radio.dataset?.path === "Sites");
    expect(sites?.classList.contains("selected")).toBe(true);
    expect(document.body.textContent).not.toContain("That name is already in that folder.");

    await act(async () => {
      dialog.querySelector("button.btn-primary")?.click();
      await Promise.resolve();
    });

    expect(exportCableDiagram).toHaveBeenCalledWith("RackA", expect.any(String), "Sites");
    expect(exportCableDiagram.mock.calls.at(-1)?.[2]).toBe("Sites");

    expect(document.querySelector(".modal")).toBeNull();
    expect(host.textContent).toContain('Saved "RackA.mmd" to the Sites folder.');
    expect(host.textContent).toContain("The cable map was not changed.");
    const link = host.querySelector<HTMLAnchorElement>(".editor-banner-actions a.btn-primary");
    expect(link?.textContent).toContain("Open diagram");
    expect(link?.getAttribute("href")).toBe("/tools/cables/edit/Sites/RackA.mmd");
  });

  it("shows a clash inline for a taken name in the chosen folder and clears when switching folders", async () => {
    readCableMap.mockResolvedValue({
      path: "Sites/RackA.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Rack A"),
    });
    vi.mocked(api.exportCableDiagram).mockResolvedValue({ path: "Sites/RackA.mmd" });

    const host = await renderAt("/tools/cables/edit/Sites/RackA.cablemap.json");
    let dialog = await openMermaidDialog(host);

    // Default folder is Sites — RackA.mmd is not there, so no clash.
    expect(document.body.textContent).not.toContain("That name is already in that folder.");

    // Root holds RackA.mmd, so switching to the workspace root clashes.
    await act(async () => {
      const rootChoice = [...dialog!.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(
        (radio) => radio.dataset?.path === "",
      );
      expect(rootChoice).toBeTruthy();
      rootChoice?.click();
    });
    expect(document.body.textContent).toContain("That name is already in that folder.");

    // Switch back to Sites — RackA.mmd is not there, so the clash clears.
    dialog = document.querySelector(".modal")!;
    await act(async () => {
      const sitesChoice = [...dialog.querySelectorAll<HTMLElement>('[role="treeitem"]')].find(
        (radio) => radio.dataset?.path === "Sites",
      );
      expect(sitesChoice).toBeTruthy();
      sitesChoice?.click();
    });
    expect(document.body.textContent).not.toContain("That name is already in that folder.");

    await act(async () => {
      dialog.querySelector("button.btn-primary")?.click();
      await Promise.resolve();
    });

    expect(exportCableDiagram).toHaveBeenCalledWith("RackA", expect.any(String), "Sites");
    expect(host.textContent).toContain('Saved "RackA.mmd" to the Sites folder.');
    expect(host.textContent).toContain("Open diagram");
  });

  it("dismisses the confirmation banner and cancels the dialog without exporting", async () => {
    readCableMap.mockResolvedValue({
      path: "Sites/RackA.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Rack A"),
    });
    vi.mocked(api.exportCableDiagram).mockResolvedValue({ path: "Sites/RackA.mmd" });

    const host = await renderAt("/tools/cables/edit/Sites/RackA.cablemap.json");
    let dialog = await openMermaidDialog(host);
    await act(async () => {
      document.querySelector(".modal button.btn-ghost")?.click();
    });
    expect(document.querySelector(".modal")).toBeNull();
    expect(exportCableDiagram).not.toHaveBeenCalled();

    dialog = await openMermaidDialog(host);
    await act(async () => {
      dialog.querySelector("button.btn-primary")?.click();
      await Promise.resolve();
    });
    expect(host.textContent).toContain("Open diagram");
    await act(async () => {
      host.querySelector(".editor-banner-actions button.btn-ghost")?.click();
    });
    expect(host.querySelector(".editor-banner")).toBeNull();
  });
});
