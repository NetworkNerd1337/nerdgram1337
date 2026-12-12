/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useSearchParams } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankRun, emptyCableMap } from "../../server/src/cableMap/model.ts";
import { CableGrid } from "../src/cable/CableGrid";

vi.mock("../src/api", () => ({
  ApiError: class ApiError extends Error {
    status = 0;
  },
  api: {
    readCableMap: vi.fn(async () => ({
      path: "Echo.cablemap.json",
      hash: "abc",
      document: emptyCableMap("Echo"),
    })),
    acquireLock: vi.fn(async () => ({ token: "tok", sessionId: "tab", heartbeatEveryMs: 60_000 })),
    heartbeatLock: vi.fn(async () => ({})),
    releaseLock: vi.fn(async () => undefined),
    toggleFavorite: vi.fn(),
    trashCableMap: vi.fn(),
    writeCableMap: vi.fn(),
    exportCableDiagram: vi.fn(),
    tags: vi.fn(async () => ({ tags: [] })),
    templates: vi.fn(async () => ({ templates: [] })),
    rename: vi.fn(),
  },
}));

import { CableEditor } from "../src/cable/CableEditor";
import { presentPictureTheme } from "../src/cable/titles";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

function SearchProbe() {
  const [params] = useSearchParams();
  return <span data-testid="search">{params.toString()}</span>;
}

describe("cable map present", () => {
  it("draws connection and hierarchy on the light present surface", () => {
    expect(presentPictureTheme("dark")).toBe("light");
    expect(presentPictureTheme("light")).toBe("light");
  });

  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("clears present=1 when presentation closes", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/edit/Echo.cablemap.json?present=1"]}>
          <CommandPaletteRoot>
            <CableEditor filePath="Echo.cablemap.json" draft={null} onSaved={() => undefined} />
            <SearchProbe />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(host.querySelector('[data-testid="search"]')?.textContent).toBe("present=1");
    expect(document.body.dataset.presenting).toBe("true");
    const exit = host.querySelector<HTMLButtonElement>("[aria-label='Exit presentation']");
    expect(exit).toBeTruthy();
    await act(async () => {
      exit?.click();
    });
    expect(host.querySelector('[data-testid="search"]')?.textContent).toBe("");
    expect(document.body.dataset.presenting).toBeUndefined();
  });

  it("puts the schedule title above the grid, inset from the top", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/tools/cables/edit/Echo.cablemap.json?present=1"]}>
          <CommandPaletteRoot>
            <CableEditor filePath="Echo.cablemap.json" draft={null} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    const heading = host.querySelector(".cable-present-heading");
    const table = host.querySelector(".cable-table");
    expect(heading?.textContent).toBe("Echo");
    expect(heading?.parentElement?.classList.contains("cable-stage")).toBe(true);
    expect(heading && table ? heading.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING : 0).toBeTruthy();
  });

  it("keeps the cable id cell wide when Present has no select column", () => {
    const doc = emptyCableMap("Lab");
    const run = blankRun("run-1");
    run.label = "MDF-IDF1-01";
    doc.runs = [run];
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<CableGrid doc={doc} presenting readOnly onChange={() => undefined} />);
    });
    const cell = host.querySelector("td.cable-id-cell input");
    expect(cell?.getAttribute("value") ?? (cell as HTMLInputElement | null)?.value).toBe("MDF-IDF1-01");
    expect(host.querySelector("input[type='checkbox']")).toBeNull();
  });

  it("starts Present from F5 and Ctrl+Shift+Enter, and hides the schedule toolbar", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath="" draft={emptyCableMap("Lab")} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const filter = host.querySelector<HTMLInputElement>("input[aria-label='Filter cable runs']");
    await act(async () => {
      filter?.dispatchEvent(new KeyboardEvent("keydown", { key: "F5", bubbles: true }));
    });
    expect(host.querySelector("#presentation-root")).toBeNull();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "F5", bubbles: true }));
    });
    expect(host.querySelector("#presentation-root")).toBeTruthy();
    expect(host.querySelector("[aria-label='Schedule tools']")).toBeNull();
    expect(host.querySelector("#presentation-root input[type='checkbox']")).toBeNull();
    expect(host.querySelector(".presentation-title")).toBeNull();
    expect(host.querySelector(".cable-present-heading")).toBeTruthy();
    expect(host.querySelector("[aria-label='Zoom in']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Fit width']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Enter full screen']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Show title'], [aria-label='Hide title']")).toBeTruthy();
    await act(async () => {
      host.querySelector<HTMLButtonElement>("[aria-label='Exit presentation']")?.click();
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, shiftKey: true, bubbles: true }));
    });
    expect(host.querySelector("#presentation-root")).toBeTruthy();
  });

  it("uses zoom, Fit, and Title for a picture, and offers JPG there", async () => {
    vi.spyOn(navigator, "sendBeacon").mockReturnValue(true);
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath="" draft={emptyCableMap("Lab")} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const exportButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Export");
    await act(async () => {
      exportButton?.click();
    });
    const jpg = [...host.querySelectorAll("[aria-label='Export'] button")].find((button) => button.textContent === "JPG");
    expect(jpg).toBeTruthy();
    expect((jpg as HTMLButtonElement).disabled).toBe(true);
    await act(async () => {
      [...host.querySelectorAll("button")].find((button) => button.textContent === "Hierarchy")?.click();
    });
    const pictureJpg = [...host.querySelectorAll("[aria-label='Export'] button")].find((button) => button.textContent === "JPG");
    const transparent = [...host.querySelectorAll("[aria-label='Export'] button")].find((button) => button.textContent === "PNG (transparent)");
    expect((pictureJpg as HTMLButtonElement).disabled).toBe(false);
    expect((transparent as HTMLButtonElement).disabled).toBe(false);
    await act(async () => {
      [...host.querySelectorAll("button")].find((button) => button.textContent === "Present")?.click();
    });
    expect(host.querySelector("[aria-label='Zoom in']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Rotate left']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Rotate right']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Fit page']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Hide title']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Schedule tools']")).toBeNull();
  });
});
