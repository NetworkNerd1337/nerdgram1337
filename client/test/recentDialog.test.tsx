/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState } from "react";
import { act } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { RecentEntry } from "../src/lib/recent";
import { RecentDialog } from "../src/components/RecentDialog";

vi.mock("../src/api", () => ({
  api: {
    thumbnail: vi.fn().mockResolvedValue({ mtimeMs: 0, cacheKey: null }),
    saveThumbnail: vi.fn().mockResolvedValue({}),
  },
}));

function renderRecentDialog(
  entries: RecentEntry[],
  onClose = vi.fn(),
  onClear = vi.fn(),
  onRemove = vi.fn(),
  cablePreviews?: ReadonlyMap<string, string>,
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={["/"]}>
        <RecentDialog
          recent={entries}
          cablePreviews={cablePreviews}
          onClose={onClose}
          onClear={onClear}
          onRemove={onRemove}
        />
      </MemoryRouter>
    );
  });
  return { container, root, onClose, onClear, onRemove };
}

describe("RecentDialog", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("renders each recent entry in a grid row", () => {
    const entries: RecentEntry[] = [
      { path: "diagram1.mmd", at: Date.now() - 1000 },
      { path: "map1.cablemap.json", at: Date.now() },
    ];
    ({ root } = renderRecentDialog(entries));
    expect(document.querySelectorAll(".recent-row").length).toBe(entries.length);
    expect(document.querySelector(".recent-grid")).toBeTruthy();
    expect(document.body.textContent).toContain("diagram1.mmd");
    expect(document.body.textContent).toContain("map1.cablemap.json");
    expect(document.querySelectorAll("button").length).toBeGreaterThan(0);
  });

  it("shows a real thumbnail placeholder for diagrams and cable maps", () => {
    const entries: RecentEntry[] = [
      { path: "diagram1.mmd", at: Date.now() },
      { path: "map1.cablemap.json", at: Date.now() },
    ];
    ({ root } = renderRecentDialog(entries));
    const diagramRow = document.querySelectorAll(".recent-row")[0];
    const cableRow = document.querySelectorAll(".recent-row")[1];
    expect(diagramRow?.querySelector(".recent-thumb")).toBeTruthy();
    expect(cableRow?.querySelector(".cable-card-preview")).toBeTruthy();
    expect(diagramRow?.querySelector(".recent-type-badge svg")).toBeTruthy();
    expect(cableRow?.querySelector(".recent-type-badge svg")).toBeTruthy();
  });

  it("draws a cable map's own preview and stretches the thumbnail to the card", () => {
    const preview =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 40"><text x="12" y="24">HQ MDF P1</text></svg>';
    const entries: RecentEntry[] = [{ path: "Sites/MDF.cablemap.json", at: Date.now() }];
    ({ root } = renderRecentDialog(entries, vi.fn(), vi.fn(), vi.fn(), new Map([[entries[0].path, preview]])));
    const thumb = document.querySelector(".recent-thumb > .card-thumb");
    expect(thumb?.innerHTML).toContain("HQ MDF P1");
    expect(thumb?.textContent).not.toContain("Cable map");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".recent-thumb > .card-thumb"), css.indexOf(".recent-remove"));
    expect(rule).toMatch(/width:\s*100%/);
    expect(rule).toMatch(/height:\s*100%/);
    const source = readFileSync(join(process.cwd(), "src/components/RecentDialog.tsx"), "utf8");
    expect(source).not.toMatch(/\b(alert|confirm|prompt)\s*\(/);
  });

  it("removes one item without clearing the list or closing the dialog", () => {
    const entries: RecentEntry[] = [
      { path: "diagram1.mmd", at: Date.now() },
      { path: "WAN.mmd", at: Date.now() - 1000 },
    ];
    const onClear = vi.fn();
    const onRemove = vi.fn();
    ({ root } = renderRecentDialog(entries, vi.fn(), onClear, onRemove));
    const remove = document.querySelector<HTMLButtonElement>("[aria-label='Remove diagram1 from Recent']");
    expect(remove?.getAttribute("type")).toBe("button");
    act(() => remove?.click());
    expect(onRemove).toHaveBeenCalledWith("diagram1.mmd");
    expect(onClear).not.toHaveBeenCalled();
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
    expect(document.body.textContent).toContain("WAN");
  });

  it("puts Clear all then Close, and Enter in the filter does not clear history", () => {
    const entries: RecentEntry[] = [{ path: "diagram1.mmd", at: Date.now() }];
    const onClose = vi.fn();
    const onClear = vi.fn();
    ({ root } = renderRecentDialog(entries, onClose, onClear));
    const actions = [...document.querySelectorAll(".modal-actions button")];
    expect(actions.map((button) => button.textContent)).toEqual(["Clear all", "Close"]);
    expect(actions[0]?.getAttribute("type")).toBe("button");
    expect(actions[1]?.getAttribute("type")).toBe("submit");
    expect(document.body.textContent).not.toContain("Cancel");
    const form = document.querySelector("form.modal");
    act(() => {
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    expect(onClear).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => actions[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("keeps a gap under the empty state and leaves the card grid spacing alone", () => {
    ({ root } = renderRecentDialog([]));
    expect(document.querySelector(".recent-dialog-scroll > .empty-state")?.textContent).toBe("No recent items yet.");
    const filter = document.querySelector<HTMLInputElement>("#recent-filter");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(filter, "zzzz-no-match");
      filter?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const empty = document.querySelector(".recent-dialog-scroll > .empty-state");
    expect(empty?.textContent).toBe("No recent items match.");
    expect(empty?.className).toBe("empty-state dialog-empty-state");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const emptyRule = css.slice(
      css.indexOf(".recent-dialog .recent-dialog-scroll > .empty-state"),
      css.indexOf(".recent-row {"),
    );
    expect(emptyRule).toMatch(/margin-bottom:\s*var\(--dialog-gap\)/);
    expect(emptyRule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    const grid = css.slice(css.indexOf(".recent-grid {"), css.indexOf(".recent-dialog .recent-dialog-scroll"));
    expect(grid).toMatch(/margin:\s*0/);
    expect(grid).not.toMatch(/margin-bottom/);
  });

  it("closes via the Close button", () => {
    const onClose = vi.fn();
    ({ root } = renderRecentDialog([], onClose, vi.fn()));
    const closeButton = [...document.querySelectorAll(".modal-actions button")].find((item) => item.textContent === "Close");
    expect(closeButton).toBeTruthy();
    act(() => closeButton?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  function many(count: number): RecentEntry[] {
    return Array.from({ length: count }, (_, index) => ({
      path: `Note${index}.mmd`,
      at: Date.now() - index * 1000,
    }));
  }

  function pagerButton(label: string) {
    return [...document.querySelectorAll("button")].find((item) => item.querySelector(".history-nav-word")?.textContent === label);
  }

  it("pages the list without closing, and a filter returns to page 1", () => {
    const onClose = vi.fn();
    ({ root } = renderRecentDialog(many(12), onClose));
    expect(document.querySelectorAll(".recent-row")).toHaveLength(5);
    const footer = document.querySelector(".modal-footer");
    expect(footer?.querySelector(":scope > .history-pager")).toBeTruthy();
    expect(footer?.nextElementSibling?.classList.contains("modal-actions")).toBe(true);
    expect(document.body.textContent).toMatch(/Showing 1.5 of 12/);
    expect(document.body.textContent).toContain("Page 1 of 3");
    expect(pagerButton("First")?.hasAttribute("disabled")).toBe(true);
    const scroll = document.querySelector(".modal-scroll");
    const list = document.querySelector(".recent-dialog-scroll");
    if (!(scroll instanceof HTMLElement) || !(list instanceof HTMLElement)) throw new Error("missing recent scroll");
    scroll.style.overflowY = "auto";
    Object.defineProperty(scroll, "scrollHeight", { value: 900, configurable: true });
    Object.defineProperty(scroll, "clientHeight", { value: 200, configurable: true });
    scroll.scrollTop = 40;
    vi.spyOn(scroll, "getBoundingClientRect").mockReturnValue({
      top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() { return {}; },
    });
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue({
      top: 70, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 70, toJSON() { return {}; },
    });
    act(() => {
      pagerButton("Next")?.click();
    });
    expect(scroll.scrollTop).toBe(110);
    expect(document.body.textContent).toMatch(/Showing 6.10 of 12/);
    expect(onClose).not.toHaveBeenCalled();
    expect(document.querySelector("[role='dialog']")).toBeTruthy();

    const filter = document.querySelector<HTMLInputElement>("#recent-filter");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(filter, "Note1");
      filter?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.body.textContent).toMatch(/Showing 1.3 of 3/);
    expect(document.body.textContent).not.toContain("Page 2 of");
    expect(onClose).not.toHaveBeenCalled();

    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(filter, "zzzz-no-match");
      filter?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelector(".recent-dialog-scroll > .empty-state")?.textContent).toBe("No recent items match.");
    expect(document.querySelector(".history-pager")).toBeNull();
  });

  it("does not scroll the window when the recent list is not overflowing", () => {
    ({ root } = renderRecentDialog(many(12)));
    const list = document.querySelector(".recent-dialog-scroll");
    const page = document.createElement("div");
    document.body.appendChild(page);
    page.style.overflowY = "auto";
    Object.defineProperty(page, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(page, "clientHeight", { value: 200, configurable: true });
    page.scrollTop = 140;
    if (!(list instanceof HTMLElement)) throw new Error("missing recent list");
    list.scrollTop = 24;
    vi.spyOn(window, "scrollY", "get").mockReturnValue(80);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue({
      top: 280, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 280, toJSON() { return {}; },
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    act(() => {
      pagerButton("Next")?.click();
    });
    expect(scrollTo).not.toHaveBeenCalled();
    expect(page.scrollTop).toBe(140);
    expect(list.scrollTop).toBe(0);
    expect(document.body.textContent).toMatch(/Showing 6.10 of 12/);
    page.remove();
  });

  it("clamps to the last page when that page loses its card, and reopening starts at 5", () => {
    function Host() {
      const [items, setItems] = useState(many(6));
      return (
        <RecentDialog
          recent={items}
          onClose={vi.fn()}
          onClear={() => setItems([])}
          onRemove={(path) => setItems((current) => current.filter((item) => item.path !== path))}
        />
      );
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        <MemoryRouter>
          <Host />
        </MemoryRouter>,
      );
    });
    act(() => {
      pagerButton("Next")?.click();
    });
    expect(document.body.textContent).toMatch(/Showing 6.6 of 6/);
    act(() => {
      document.querySelector<HTMLButtonElement>(".recent-remove")?.click();
    });
    expect(document.querySelectorAll(".recent-row")).toHaveLength(5);
    expect(document.body.textContent).toMatch(/Showing 1.5 of 5/);
    expect(document.querySelector("[role='dialog']")).toBeTruthy();

    const select = document.querySelector("select[aria-label='Recent items per page']") as HTMLSelectElement;
    act(() => {
      select.value = "all";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(document.querySelectorAll(".recent-row")).toHaveLength(5);
    expect(pagerButton("Next")).toBeUndefined();

    act(() => {
      root?.unmount();
    });
    root = createRoot(container);
    act(() => {
      root?.render(
        <MemoryRouter>
          <Host />
        </MemoryRouter>,
      );
    });
    const reopened = document.querySelector("select[aria-label='Recent items per page']") as HTMLSelectElement;
    expect(reopened.value).toBe("5");
    expect(document.querySelectorAll(".recent-row")).toHaveLength(5);
    expect(document.body.textContent).toMatch(/Showing 1.5 of 6/);
  });

  it("moves focus to the opposite pager button when the focused one is disabled", () => {
    ({ root } = renderRecentDialog(many(6)));
    const focus = vi.spyOn(HTMLButtonElement.prototype, "focus");
    act(() => {
      pagerButton("Next")?.click();
    });
    expect(pagerButton("Next")?.hasAttribute("disabled")).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Previous page");
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("keeps the dialog in light and dark", () => {
    ({ root } = renderRecentDialog([{ path: "diagram1.mmd", at: Date.now() }]));
    for (const theme of ["light", "dark"]) {
      document.documentElement.dataset.theme = theme;
      expect(document.querySelector(".modal.recent-dialog")).toBeTruthy();
      expect(document.querySelector(".recent-thumb > .card-thumb")).toBeTruthy();
    }
  });
});
