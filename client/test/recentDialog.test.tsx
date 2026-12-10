/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { act } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { RecentEntry } from "../src/lib/recent";
import { RecentDialog } from "../src/components/RecentDialog";

function renderRecentDialog(entries: RecentEntry[], onClose = vi.fn(), onClear = vi.fn()) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={["/"]}>
        <RecentDialog recent={entries} onClose={onClose} onClear={onClear} />
      </MemoryRouter>
    );
  });
  return { container, onClose, onClear };
}

describe("RecentDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("renders each recent entry with a title and timestamp", () => {
    const entries: RecentEntry[] = [
      { path: "diagram1.mmd", at: Date.now() - 1000 },
      { path: "map1.cablemap.json", at: Date.now() },
    ];
    const { container } = renderRecentDialog(entries);
    expect(container.textContent).toContain("diagram1.mmd");
    expect(container.textContent).toContain("map1.cablemap.json");
    expect(container.querySelectorAll("button").length).toBeGreaterThan(0);
  });

  it("clears all entries via the clear button", () => {
    const entries: RecentEntry[] = [{ path: "diagram1.mmd", at: Date.now() }];
    const onClear = vi.fn();
    const { container } = renderRecentDialog(entries, vi.fn(), onClear);
    const clearButton = [...container.querySelectorAll("button")].find((item) => item.textContent === "Clear all");
    expect(clearButton).toBeTruthy();
    act(() => clearButton?.click());
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("closes via the Close button", () => {
    const onClose = vi.fn();
    const { container } = renderRecentDialog([], onClose, vi.fn());
    const closeButton = [...container.querySelectorAll("button")].find((item) => item.textContent === "Cancel");
    expect(closeButton).toBeTruthy();
    act(() => closeButton?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
