/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { CableMapPage } from "../src/pages/CableMapPage";
import { EditorsPage } from "../src/pages/EditorsPage";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());
const editors = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree,
      bookmarks,
      listCableMaps,
      listCircuitInventories: async () => ({ inventories: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      listRackElevations: async () => ({ elevations: [] }),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
      diagramLintSummary,
      editors,
    },
  };
});

const summary = {
  status: "ready" as const,
  checkedAt: "2026-12-15T00:00:00.000Z",
  stale: false,
  checked: 1,
  errors: 1,
  warnings: 0,
  unreadable: 0,
  muted: 0,
  diagrams: [{ path: "core-sw-01.example.com.mmd", errors: 1, warnings: 0, parse: false, muted: false }],
};

describe("cable search and diagram health", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function mount(node: ReactNode) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
          <MemoryRouter>{node}</MemoryRouter>
        </PaletteContext.Provider>,
      );
    });
    return host;
  }

  async function flush() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  it("toggles names only on the cable start screen and shows the health count", async () => {
    tree.mockResolvedValue({ tree: [] });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    listCableMaps.mockResolvedValue({
      maps: [
        {
          path: "core-sw-01.example.com patching.cablemap.json",
          name: "core-sw-01.example.com patching",
          mtimeMs: 1,
          runs: 1,
          labels: ["B1-001"],
          tags: ["audit"],
        },
      ],
    });
    diagramLintSummary.mockResolvedValue(summary);
    const host = mount(<CableMapPage />);
    await flush();
    expect(host.textContent).toContain("core-sw-01.example.com patching");
    expect(host.textContent).toContain("Diagram health");
    expect(host.textContent).toContain("(1)");

    const names = host.querySelector<HTMLInputElement>(".search-option input");
    act(() => {
      names?.click();
    });
    expect(names?.checked).toBe(true);
    const search = host.querySelector<HTMLInputElement>('input[aria-label="Search"]');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setter?.call(search, "audit");
      search?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(host.textContent).toContain("No cable maps match that search.");
    expect(document.querySelector(".section-toggle")).toBeNull();
  });

  it("shows the same health count on Who's editing", async () => {
    tree.mockResolvedValue({ tree: [] });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    listCableMaps.mockResolvedValue({ maps: [] });
    diagramLintSummary.mockClear();
    diagramLintSummary.mockResolvedValue(summary);
    editors.mockResolvedValue({ editors: [] });
    const host = mount(<EditorsPage />);
    await flush();
    expect(host.textContent).toContain("Diagram health");
    expect(host.textContent).toContain("(1)");
    expect(diagramLintSummary.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
