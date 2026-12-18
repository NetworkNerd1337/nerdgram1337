/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { UpdateContext, type UpdateContextValue } from "../src/components/updateContext";
import { ReferencePage } from "../src/pages/ReferencePage";

const workspaceSidebar = vi.fn(() => <aside className="sidebar">Sidebar</aside>);

vi.mock("../src/components/WorkspaceSidebar", () => ({ WorkspaceSidebar: () => workspaceSidebar() }));
vi.mock("../src/components/Sidebar", () => ({ Sidebar: () => <aside className="sidebar">Sidebar</aside> }));

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  const page = { id: "flowchart", title: "Flowchart", sourceUrl: "https://example.test/flowchart", filename: "flowchart.md" };
  return {
    ...actual,
    api: {
      ...actual.api,
      tree: vi.fn(async () => ({ tree: [] })),
      bookmarks: vi.fn(async () => ({ folders: [], items: [] })),
      referenceList: vi.fn(async () => ({
        pages: [page],
        manifest: { lastSyncedAt: null, attribution: "Synthetic attribution", license: "", sources: [], pages: [page] },
      })),
      referencePage: vi.fn(async () => ({ ...page, content: "# Flowchart\n\nSynthetic reference text.", override: "" })),
    },
  };
});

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

const here = path.dirname(fileURLToPath(import.meta.url));

describe("syntax reference tab", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/reference"]}>
          <UpdateContext.Provider value={updates}>
            <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
              <ReferencePage />
            </PaletteContext.Provider>
          </UpdateContext.Provider>
        </MemoryRouter>,
      );
    });
    for (let i = 0; i < 3; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
  }

  it("shows only the reference: no workspace sidebar, resize handle, or library drawer", async () => {
    await render();
    expect(workspaceSidebar).not.toHaveBeenCalled();
    expect(document.querySelector(".app-shell")).toBeNull();
    expect(document.querySelector(".sidebar")).toBeNull();
    expect(document.querySelector(".app-split")).toBeNull();
    expect(document.querySelector("#library-drawer")).toBeNull();
    expect(document.querySelector(".narrow-app-bar")).toBeNull();
    expect(document.querySelector(".library-toggle")).toBeNull();
  });

  it("keeps the reference's own header, topic list, page, and notes", async () => {
    await render();
    expect(document.querySelector(".reference-standalone")).toBeTruthy();
    expect(document.querySelector(".reference-top h1")?.textContent).toBe("Syntax Reference Library");
    const actions = [...(document.querySelector(".reference-top-actions")?.querySelectorAll("button, a") ?? [])].map(
      (item) => item.getAttribute("aria-label") ?? item.textContent?.trim(),
    );
    expect(actions).toContain("Sync Syntax Reference");
    expect(actions).toContain("Docs");
    expect(document.querySelector(".reference-toc")?.textContent).toContain("Flowchart");
    expect(document.querySelector(".reference-article")?.textContent).toContain("Synthetic reference text.");
    expect(document.querySelector("textarea[aria-label='Local annotation']")).toBeTruthy();
  });

  it("shows the brand without a link, so the tab cannot turn into the dashboard", async () => {
    await render();
    const brand = document.querySelector(".reference-top-left .brand");
    expect(brand).toBeTruthy();
    expect(brand?.closest("a")).toBeNull();
    expect(document.querySelector(".reference-top-left a[href='/']")).toBeNull();
  });

  it("sizes the brand the same way with or without a link", () => {
    const css = readFileSync(path.join(here, "../src/index.css"), "utf8");
    expect(css).toMatch(/\.reference-top-left > a,\s*\.reference-top-left > \.reference-brand \{\s*flex: none;/);
    expect(css).toMatch(/\.reference-top-left > a \.brand,\s*\.reference-top-left > \.reference-brand \.brand \{/);
    expect(css).toMatch(/\.reference-standalone \{\s*min-width: 0;\s*max-width: 100%;\s*\}/);
  });
});
