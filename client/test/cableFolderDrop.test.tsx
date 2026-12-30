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

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const listCableMaps = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());
const move = vi.hoisted(() => vi.fn());
const remove = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());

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
      move,
      delete: remove,
      trash,
    },
  };
});

function mapFile(path: string, name: string) {
  return { path, name, mtimeMs: 1, runs: 0, labels: [] as string[], tags: [] as string[] };
}

describe("cable map drop onto a folder", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    move.mockReset();
    remove.mockReset();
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

  async function openLibrary(maps: ReturnType<typeof mapFile>[]) {
    tree.mockResolvedValue({
      tree: [{ name: "lab", path: "lab", type: "folder", mtimeMs: 1, children: [] }],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    listCableMaps.mockResolvedValue({ maps });
    trash.mockResolvedValue({ items: [] });
    diagramLintSummary.mockResolvedValue({
      status: "ready",
      checkedAt: "2026-12-15T00:00:00.000Z",
      stale: false,
      checked: 0,
      errors: 0,
      warnings: 0,
      unreadable: 0,
      muted: 0,
      diagrams: [],
    });
    move.mockImplementation(async (from: string, folder: string) => ({
      path: folder ? `${folder}/${from.split("/").pop()}` : (from.split("/").pop() ?? from),
    }));
    mount(<CableMapPage />);
    await flush();
    await flush();
  }

  function drag(cardPath: string, target: HTMLElement | null, phase: "over" | "drop") {
    const card = document.querySelector<HTMLElement>(`[data-path='${cardPath}']`);
    const data = new DataTransfer();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data }));
      if (phase === "over" || phase === "drop") {
        target?.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data }));
      }
      if (phase === "drop") {
        target?.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));
        card?.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: data }));
      }
    });
  }

  it("moves a cable map onto a folder and shows the undo toast", async () => {
    await openLibrary([mapFile("gamma.cablemap.json", "gamma")]);
    const folder = document.querySelector<HTMLElement>("[data-testid='folder-link-lab']");
    drag("gamma.cablemap.json", folder, "over");
    expect(folder?.className).toContain("drop-valid");
    drag("gamma.cablemap.json", folder, "drop");
    await flush();
    expect(move).toHaveBeenCalledWith("gamma.cablemap.json", "lab");
    expect(document.querySelector(".toast")?.textContent).toContain('Moved "gamma" to lab.');
    expect(document.querySelector(".error-banner")).toBeNull();
  });

  it("asks, then trashes a cable map dropped on Trash", async () => {
    remove.mockResolvedValue({});
    await openLibrary([mapFile("gamma.cablemap.json", "gamma")]);
    const target = document.querySelector<HTMLElement>(".sidebar-foot button");
    drag("gamma.cablemap.json", target, "over");
    expect(target?.className).toContain("drop-valid");
    drag("gamma.cablemap.json", target, "drop");
    await flush();
    expect(target?.className).not.toContain("drop-valid");
    expect(remove).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Move "gamma" to the trash?');
    const confirm = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === "Move to trash",
    );
    act(() => confirm?.click());
    await flush();
    expect(remove).toHaveBeenCalledWith("gamma.cablemap.json", false);
    expect(move).not.toHaveBeenCalled();
    expect(document.querySelector(".error-banner")).toBeNull();
  });

  it("shows the duplicate banner and does not move", async () => {
    await openLibrary([
      mapFile("alpha.cablemap.json", "alpha"),
      mapFile("lab/alpha.cablemap.json", "alpha"),
    ]);
    const folder = document.querySelector<HTMLElement>("[data-testid='folder-link-lab']");
    drag("alpha.cablemap.json", folder, "drop");
    await flush();
    expect(move).not.toHaveBeenCalled();
    const banner = document.querySelector(".error-banner");
    expect(banner?.textContent).toContain(
      "alpha.cablemap.json is already in that folder. Use Move to folder to keep both.",
    );
    expect(banner?.querySelector("[aria-label='Dismiss message']")).not.toBeNull();
    expect(document.querySelector(".toast")).toBeNull();
  });

  it("shows the duplicate banner when the card is released without a drop", async () => {
    await openLibrary([
      mapFile("alpha.cablemap.json", "alpha"),
      mapFile("lab/alpha.cablemap.json", "alpha"),
    ]);
    const card = document.querySelector<HTMLElement>("[data-path='alpha.cablemap.json']");
    const folder = document.querySelector<HTMLElement>("[data-testid='folder-link-lab']");
    const data = new DataTransfer();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: data }));
      folder?.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: data }));
      card?.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: data }));
    });
    await flush();
    expect(move).not.toHaveBeenCalled();
    const banner = document.querySelector(".error-banner");
    expect(banner?.textContent).toContain(
      "alpha.cablemap.json is already in that folder. Use Move to folder to keep both.",
    );
    expect(banner?.querySelector("[aria-label='Dismiss message']")).not.toBeNull();
    expect(document.querySelector(".toast")).toBeNull();
  });

  it("shows no banner when the drag is cancelled outside a folder", async () => {
    await openLibrary([
      mapFile("alpha.cablemap.json", "alpha"),
      mapFile("lab/alpha.cablemap.json", "alpha"),
    ]);
    const card = document.querySelector<HTMLElement>("[data-path='alpha.cablemap.json']");
    const folder = document.querySelector<HTMLElement>("[data-testid='folder-link-lab']");
    const released = new DataTransfer();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: released }));
      card?.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: released }));
    });
    expect(document.querySelector(".error-banner")).toBeNull();

    const left = new DataTransfer();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true, dataTransfer: left }));
      folder?.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: left }));
      folder?.dispatchEvent(new DragEvent("dragleave", { bubbles: true, cancelable: true, dataTransfer: left }));
    });
    await flush();
    act(() => {
      card?.dispatchEvent(new DragEvent("dragend", { bubbles: true, cancelable: true, dataTransfer: left }));
    });
    expect(move).not.toHaveBeenCalled();
    expect(document.querySelector(".error-banner")).toBeNull();
    expect(document.querySelector(".toast")).toBeNull();
  });

  it("does nothing when the card is dropped on its current folder", async () => {
    await openLibrary([mapFile("beta.cablemap.json", "beta")]);
    const rootFolder = document.querySelector<HTMLElement>("[data-testid='library-root']");
    drag("beta.cablemap.json", rootFolder, "over");
    expect(rootFolder?.className).toContain("drop-invalid");
    drag("beta.cablemap.json", rootFolder, "drop");
    await flush();
    expect(move).not.toHaveBeenCalled();
    expect(document.querySelector(".error-banner")).toBeNull();
    expect(document.querySelector(".toast")).toBeNull();
  });
});
