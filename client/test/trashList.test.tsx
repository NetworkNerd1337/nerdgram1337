/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrashList } from "../src/components/TrashList";
import { confirmChoice } from "../src/lib/confirmChoice";
import type { TrashItem, TreeNode } from "../src/types";

vi.mock("../src/lib/confirmChoice", () => ({
  confirmChoice: vi.fn(async () => true),
}));

function item(partial: Partial<TrashItem> & Pick<TrashItem, "id" | "name" | "originalPath">): TrashItem {
  return {
    type: "file",
    deletedAt: "2026-12-01T12:00:00.000Z",
    favorites: [],
    ...partial,
  };
}

const sample: TrashItem[] = [
  item({ id: "a", name: "Mango.mmd", originalPath: "Sites/Mango.mmd", deletedAt: "2026-12-10T12:00:00.000Z" }),
  item({ id: "b", name: "Apple.mmd", originalPath: "Sites/Apple.mmd", deletedAt: "2026-12-01T12:00:00.000Z" }),
  item({ id: "c", name: "Rack.cablemap.json", originalPath: "Lab/Rack.cablemap.json", kind: "cablemap", deletedAt: "2026-12-05T12:00:00.000Z" }),
  item({ id: "d", name: "Old", originalPath: "Gone/Old", type: "folder", itemCount: 7, deletedAt: "2026-11-01T12:00:00.000Z" }),
  item({ id: "e", name: "Kept.mmd", originalPath: "Sites/Kept.mmd", deletedAt: "2026-12-08T12:00:00.000Z" }),
  item({ id: "f", name: "Extra.mmd", originalPath: "Sites/Extra.mmd", deletedAt: "2026-12-09T12:00:00.000Z" }),
];

const tree: TreeNode[] = [
  { name: "Sites", path: "Sites", type: "folder", mtimeMs: 0, children: [] },
];

describe("trash list", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.mocked(confirmChoice).mockReset();
    vi.mocked(confirmChoice).mockResolvedValue(true);
  });

  function render(items = sample, handlers: Partial<{ restore: (id: string) => void; purge: (id: string) => void; restoreMany: (ids: string[]) => void; purgeMany: (ids: string[]) => void }> = {}) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <TrashList
          items={items}
          tree={tree}
          onRestore={handlers.restore ?? vi.fn()}
          onPurge={handlers.purge ?? vi.fn()}
          onRestoreMany={
            handlers.restoreMany ??
            vi.fn(async (ids: string[]) => ({ restored: ids.length, total: ids.length, skipped: [], failed: [] }))
          }
          onPurgeMany={handlers.purgeMany ?? vi.fn()}
        />,
      );
    });
  }

  function pagerButton(label: string) {
    return [...document.querySelectorAll("button")].find((button) => button.querySelector(".history-nav-word")?.textContent === label);
  }

  it("pages five at a time, sorts, and filters without closing", () => {
    render();
    expect(document.querySelectorAll(".trash-row")).toHaveLength(5);
    expect(document.body.textContent).toMatch(/Showing 1.5 of 6/);
    expect(document.body.textContent).toContain("Page 1 of 2");
    expect(document.body.textContent).not.toContain("The folder Sites is gone");
    expect(document.querySelector(".trash-row strong")?.textContent).toBe("Mango.mmd");

    const scroll = document.querySelector(".trash-list");
    if (!(scroll instanceof HTMLElement)) throw new Error("missing trash list");
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(120);
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue({
      top: 340,
      left: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 340,
      toJSON() {
        return {};
      },
    });
    act(() => {
      pagerButton("Next")?.click();
    });
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 460 }));
    expect(document.querySelector("[aria-label='Restore Old']")).toBeTruthy();
    expect(document.querySelector("[aria-label='Delete Old permanently']")).toBeTruthy();
    expect(document.querySelector("[aria-label='Select Old']")).toBeTruthy();
    expect(document.querySelector(".trash-row div.list-meta")?.getAttribute("title")).toContain("Gone/Old");
    expect(document.body.textContent).toMatch(/Showing 6.6 of 6/);
    expect(document.querySelector(".trash-row strong")?.textContent).toBe("Old");
    expect(document.body.textContent).toContain("Folder · 7 items");
    expect(document.body.textContent).toMatch(/deleted \d+ \w+ ago|deleted a few seconds ago/);
    expect(document.body.textContent).toContain("The folder Gone is gone. Restore puts this back at Gone/Old.");

    const sort = document.querySelector("select[aria-label='Sort trash']") as HTMLSelectElement;
    act(() => {
      sort.value = "name";
      sort.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(document.querySelector(".trash-row strong")?.textContent).toBe("Apple.mmd");
    expect(document.body.textContent).toMatch(/Showing 1.5 of 6/);

    const filter = document.querySelector("input[aria-label='Filter trash']") as HTMLInputElement;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(filter, "rack");
      filter.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelectorAll(".trash-row")).toHaveLength(1);
    expect(document.body.textContent).toContain("Cable map");

    act(() => {
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Folders")?.click();
    });
    expect(document.body.textContent).toContain("No items match this filter.");
    act(() => {
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Clear filter")?.click();
    });
    expect(document.querySelectorAll(".trash-row")).toHaveLength(5);
  });

  it("restores and permanently deletes the filtered selection", async () => {
    const restoreMany = vi.fn(async (ids: string[]) => ({
      restored: ids.length - 1,
      total: ids.length,
      skipped: [ids[0]],
      failed: [] as string[],
    }));
    const purgeMany = vi.fn();
    render(sample.slice(0, 2), { restoreMany, purgeMany });
    const selectAll = document.querySelector("input[aria-label='Select all 2 filtered items']") as HTMLInputElement;
    act(() => {
      selectAll.click();
    });
    expect(document.body.textContent).toContain("2 selected");
    await act(async () => {
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Restore selected")?.click();
    });
    expect(restoreMany).toHaveBeenCalledWith(["a", "b"]);
    expect(document.querySelectorAll("input[aria-label^='Select ']:checked")).toHaveLength(1);

    act(() => {
      selectAll.click();
    });
    await act(async () => {
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Delete selected permanently")?.click();
    });
    expect(confirmChoice).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Delete 2 items permanently? This cannot be undone." }),
    );
    expect(purgeMany).toHaveBeenCalledWith(["a", "b"]);

    vi.mocked(confirmChoice).mockResolvedValueOnce(false);
    act(() => {
      selectAll.click();
    });
    await act(async () => {
      [...document.querySelectorAll("button")].find((button) => button.textContent === "Delete selected permanently")?.click();
    });
    expect(purgeMany).toHaveBeenCalledTimes(1);
  });
});
