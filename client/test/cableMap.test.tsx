/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { templateSingleIdf, validateMap } from "../../server/src/cableMap/grid.ts";
import { connectionMermaid } from "../../server/src/cableMap/views.ts";

const workspace = vi.hoisted(() => ({
  tree: [] as never[],
  cableMaps: [] as { path: string; name: string; mtimeMs: number; runs: number; labels: string[] }[],
  bookmarks: null,
  favorites: [] as string[],
  saveBookmarks: async () => undefined,
  loading: false,
  refreshQuiet: async () => undefined,
}));

vi.mock("../src/hooks/useWorkspace", () => ({
  useWorkspace: () => workspace,
}));

import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { CableEditor } from "../src/cable/CableEditor";
import { CableGrid } from "../src/cable/CableGrid";
import { CableMapPage } from "../src/pages/CableMapPage";
import { CableNewPage } from "../src/pages/CableNewPage";
import { applyAppearance } from "../src/lib/appearance";

describe("cable map ui", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function renderPage(pathname: string) {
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
    return host;
  }

  it("offers from data, a schedule, and an empty library in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      const host = await renderPage("/tools/cables");
      expect(document.documentElement.dataset.theme).toBe(theme);
      expect(host.textContent).toContain("Generate from data");
      expect(host.textContent).toContain("Start a cable schedule");
      expect(host.textContent).not.toContain("Single IDF");
      expect(host.textContent).toContain("No cable maps here yet.");
      expect(host.querySelector("a[href='/tools/cables/from-data']")).toBeTruthy();
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
  });

  it("keeps a quiet live region when the schedule has no warnings", async () => {
    const doc = templateSingleIdf();
    expect(validateMap(doc)).toEqual([]);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<MemoryRouter><CableGrid doc={doc} onChange={() => undefined} /></MemoryRouter>);
    });
    const live = host.querySelector("[role='status'][aria-live='polite']");
    expect(live).toBeTruthy();
    expect(live?.textContent?.trim()).toBe("");
    expect(host.querySelector(".cable-warnings")).toBeNull();
    expect(host.textContent).not.toContain("No schedule warnings");
  });

  it("opens a new cable map page with name and folder dialog in light and dark", async () => {
    for (const theme of ["light", "dark"] as const) {
      applyAppearance(theme);
      const host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      await act(async () => {
        root?.render(
          <MemoryRouter initialEntries={["/tools/cables/new"]}>
            <CommandPaletteRoot>
              <CableNewPage />
            </CommandPaletteRoot>
          </MemoryRouter>,
        );
      });
      expect(document.documentElement.dataset.theme).toBe(theme);
      expect(host.textContent).toContain("New cable map");
      expect(document.querySelector("input[id='cable-map-name']")).toBeTruthy();
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
  });

  it("opens a gallery cable template into the new cable map dialog", async () => {
    const doc = templateSingleIdf();
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[{ pathname: "/tools/cables/new", state: { cableMap: doc, cableTemplateId: "cable-single-idf" } }]}>
          <CommandPaletteRoot>
            <CableNewPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    expect(document.querySelector("input[id='cable-map-name']")?.getAttribute("value")).toBe(doc.name);
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("shows a saved confirmation once, then drops it so a reload stays quiet", async () => {
    const text = "Saved Sites/Lab.cablemap.json";
    function LocationState() {
      const location = useLocation();
      return <span data-state={location.state == null ? "" : JSON.stringify(location.state)} />;
    }
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[{ pathname: "/tools/cables/new", state: { savedNotice: text } }]}>
          <CommandPaletteRoot>
            <LocationState />
            <CableEditor filePath="" draft={templateSingleIdf()} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.textContent).toContain(text);
    expect(host.querySelector("[data-state]")?.getAttribute("data-state")).toBe("");
    act(() => root?.unmount());
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/new"]}>
          <CommandPaletteRoot>
            <CableEditor filePath="" draft={templateSingleIdf()} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    expect(host.textContent).not.toContain(text);
  });

  it("shows schedule warnings and keeps the grid on the theme", async () => {
    applyAppearance("dark");
    const doc = templateSingleIdf();
    doc.runs[1] = { ...doc.runs[1]!, source: { ...doc.runs[0]!.source }, media: "Cat6", connector: "LC" };
    expect(validateMap(doc).length).toBeGreaterThan(0);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<MemoryRouter><CableGrid doc={doc} onChange={() => undefined} /></MemoryRouter>);
    });
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(host.textContent).toContain("also used");
    expect(host.textContent).toContain("LC connector");
    expect(host.querySelector("table")).toBeTruthy();
    expect(host.querySelector("[role='toolbar']")).toBeTruthy();
    applyAppearance("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(host.querySelector("table")).toBeTruthy();
  });

  it("does not add native dialogs, and the connection view follows the theme", () => {
    const cableDir = path.join(process.cwd(), "src/cable");
    const files = ["CableEditor.tsx", "CableFromData.tsx", "CableGrid.tsx", "CableStart.tsx", "CableViews.tsx", "download.ts"];
    const page = readFileSync(path.join(process.cwd(), "src/pages/CableMapPage.tsx"), "utf8");
    const source = files.map((name) => readFileSync(path.join(cableDir, name), "utf8")).join("\n") + page;
    expect(source).not.toMatch(/\balert\s*\(/);
    expect(source).not.toMatch(/\bconfirm\s*\(/);
    expect(source).not.toMatch(/\bprompt\s*\(/);
    const doc = templateSingleIdf();
    expect(connectionMermaid(doc, "light")).toContain("theme: neutral");
    expect(connectionMermaid(doc, "dark")).toContain("theme: dark");
    expect(connectionMermaid(doc, "light")).not.toContain("<script");
  });
});
