/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { readFileSync } from "node:fs";
import { join } from "node:path";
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

  it("clears all entries via the clear button", () => {
    const entries: RecentEntry[] = [{ path: "diagram1.mmd", at: Date.now() }];
    const onClear = vi.fn();
    ({ root } = renderRecentDialog(entries, vi.fn(), onClear));
    const clearButton = [...document.querySelectorAll("button")].find((item) => item.textContent === "Clear all");
    expect(clearButton).toBeTruthy();
    act(() => clearButton?.click());
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("closes via the Cancel button", () => {
    const onClose = vi.fn();
    ({ root } = renderRecentDialog([], onClose, vi.fn()));
    const closeButton = [...document.querySelectorAll("button")].find((item) => item.textContent === "Cancel");
    expect(closeButton).toBeTruthy();
    act(() => closeButton?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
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
