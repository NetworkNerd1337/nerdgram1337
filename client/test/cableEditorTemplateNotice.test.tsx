/** @vitest-environment happy-dom */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAppearance } from "../src/lib/appearance";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const readCableMap = vi.hoisted(() => vi.fn());
const createCableTemplate = vi.hoisted(() => vi.fn());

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
    createCableTemplate,
    readCableTemplate: vi.fn(),
    updateCableTemplate: vi.fn(),
    renameCableTemplate: vi.fn(),
    rename: vi.fn(),
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({ heartbeatEveryMs: 60_000 })),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(async () => ({ favorited: true })),
    bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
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
    favorites: [],
    saveBookmarks: async () => undefined,
    loading: false,
    refreshQuiet: async () => undefined,
  }),
}));

import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { CableMapPage } from "../src/pages/CableMapPage";

function Where() {
  const location = useLocation();
  return <div id="where">{location.pathname}</div>;
}

describe("cable editor template confirmation banner", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    readCableMap.mockReset();
    createCableTemplate.mockReset();
  });

  async function renderEdit(pathname = "/tools/cables/edit/Sites/Lab.cablemap.json") {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[pathname]}>
          <Where />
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

  async function openTemplateDialog(host: HTMLElement) {
    const more = [...host.querySelectorAll("button")].find((button) => button.textContent === "More");
    await act(async () => {
      more?.click();
    });
    await act(async () => {
      [...host.querySelectorAll("[aria-label='More editor actions'] [role='menuitem']")].find(
        (item) => item.textContent === "Create as template",
      )?.click();
    });
  }

  it("shows a styled confirmation banner with Open gallery and Dismiss, in light and dark", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    createCableTemplate.mockResolvedValue({ id: "lab-template", title: "Lab" });

    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toContain(".editor-banner");

    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      const host = await renderEdit();
      expect(document.documentElement.dataset.theme).toBe(theme);

      expect(document.querySelector(".editor-banner")).toBeNull();

      await openTemplateDialog(host);
      expect(document.querySelector("#cable-template-name")).not.toBeNull();

      const save = [...document.querySelectorAll("button")].find((button) => button.textContent === "Save template");
      await act(async () => {
        save?.click();
      });
      await act(async () => {
        await Promise.resolve();
      });

      const banner = document.querySelector(".editor-banner");
      expect(banner).not.toBeNull();
      expect(banner?.textContent).toContain("Saved as a cable map template.");
      const link = banner?.querySelector<HTMLAnchorElement>("a[href='/templates']");
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain("Open gallery");
      const dismiss = banner?.querySelector<HTMLButtonElement>("button");
      expect(dismiss?.textContent).toContain("Dismiss");

      await act(async () => {
        dismiss?.click();
      });
      await act(async () => {
        await Promise.resolve();
      });
      expect(document.querySelector(".editor-banner")).toBeNull();

      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
  });

  it("navigates to /templates when Open gallery is clicked", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    createCableTemplate.mockResolvedValue({ id: "lab-template", title: "Lab" });

    const host = await renderEdit();
    await openTemplateDialog(host);

    const save = [...document.querySelectorAll("button")].find((button) => button.textContent === "Save template");
    await act(async () => {
      save?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    const banner = document.querySelector(".editor-banner");
    expect(banner).not.toBeNull();
    const link = banner?.querySelector<HTMLAnchorElement>("a[href='/templates']");
    expect(link).not.toBeNull();

    await act(async () => {
      link?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelector("#where")?.textContent).toBe("/templates");
    expect(document.querySelector(".editor-banner")).toBeNull();
  });

  it("keeps the template dialog, clash handling, and createCableTemplate unchanged", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    readCableMap.mockResolvedValue({
      path: "Sites/Lab.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Lab"),
    });
    createCableTemplate.mockResolvedValue({ id: "lab-template", title: "Lab" });

    const host = await renderEdit();
    await openTemplateDialog(host);

    // The dialog and its User created category hint are unchanged.
    expect(document.querySelector("#cable-template-name")).not.toBeNull();
    expect(document.body.textContent).toContain("Category: User created");

    const save = [...document.querySelectorAll("button")].find((button) => button.textContent === "Save template");
    await act(async () => {
      save?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Dialog closed, confirmation banner shown, create call unchanged.
    expect(document.querySelector("#cable-template-name")).toBeNull();
    expect(createCableTemplate).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(createCableTemplate).mock.calls[0][0];
    expect(sent.document).toBeDefined();
    expect(sent.replace).toBe(false);
    expect(document.querySelector(".editor-banner")?.textContent).toContain("Saved as a cable map template.");
  });
});
