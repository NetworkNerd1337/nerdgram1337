/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HistoryDialog } from "../src/components/HistoryDialog";

const history = vi.hoisted(() => vi.fn());
const historyRevision = vi.hoisted(() => vi.fn());

vi.mock("../src/lib/exportDiagram", () => ({
  exportDiagram: vi.fn(),
}));

vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: async () => ({ id: "mock", svg: "<svg></svg>" }),
}));

vi.mock("../src/api", () => ({
  api: {
    history,
    historyRevision,
    historyDiff: vi.fn(),
    saveBaseline: vi.fn(),
    updateBaseline: vi.fn(),
    removeBaseline: vi.fn(),
    restoreRevision: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

function revision(index: number) {
  return {
    id: `rev-${index}`,
    createdAt: `2026-01-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`,
    mtimeMs: index,
    size: 10 + index,
    hash: `hash-${index}`,
    name: index === 0 ? "Baseline keep" : null,
    note: null,
    namedAt: index === 0 ? "2026-01-01T12:00:00.000Z" : null,
    instanceName: null,
  };
}

describe("history dialog pages", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  const onClose = vi.fn();

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
    onClose.mockReset();
  });

  async function renderDialog(subject?: "cable map") {
    history.mockResolvedValue({
      path: "Net.mmd",
      retention: 100,
      baselineCap: 100,
      baselineCount: 1,
      revisions: Array.from({ length: 12 }, (_, index) => revision(index)),
    });
    historyRevision.mockResolvedValue({ id: "rev-0", content: "flowchart LR\n  A-->B\n" });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <HistoryDialog
          path="Net.mmd"
          lockToken="lock"
          canRestore
          subject={subject}
          onClose={onClose}
          onRestored={() => undefined}
        />,
      );
    });
  }

  function button(label: string) {
    return [...(container?.querySelectorAll("button") ?? [])].find((item) => item.textContent === label);
  }

  it("shows five revisions, moves between pages, and keeps the dialog open", async () => {
    await renderDialog();
    expect(container?.querySelectorAll(".history-item")).toHaveLength(5);
    expect(container?.textContent).toMatch(/Showing 1.5 of 12/);
    expect(container?.textContent).toContain("Page 1 of 3");
    expect(button("First")?.hasAttribute("disabled")).toBe(true);
    expect(button("Previous")?.hasAttribute("disabled")).toBe(true);
    expect(container?.textContent).toContain("Baseline keep");

    await act(async () => {
      button("Next")?.click();
    });
    expect(container?.textContent).toMatch(/Showing 6.10 of 12/);
    expect(container?.querySelector(".history-item")?.textContent).not.toContain("Baseline keep");
    expect(container?.textContent).toContain("Page 2 of 3");
    expect(onClose).not.toHaveBeenCalled();
    expect(container?.querySelector("[role='dialog']")).toBeTruthy();

    await act(async () => {
      button("Last")?.click();
    });
    expect(container?.textContent).toMatch(/Showing 11.12 of 12/);
    expect(button("Next")?.hasAttribute("disabled")).toBe(true);
    expect(button("Last")?.hasAttribute("disabled")).toBe(true);

    const view = [...(container?.querySelectorAll(".history-item button") ?? [])].find((item) => item.textContent === "View");
    await act(async () => {
      view?.click();
    });
    expect(container?.querySelector(".history-preview")).toBeTruthy();

    await act(async () => {
      button("First")?.click();
    });
    expect(container?.querySelector(".history-preview")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    const select = container?.querySelector("select[aria-label='Revisions per page']") as HTMLSelectElement;
    await act(async () => {
      select.value = "all";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container?.querySelectorAll(".history-item")).toHaveLength(12);
    expect(button("Next")).toBeUndefined();
    expect(container?.textContent).toMatch(/Showing 1.12 of 12/);
  });

  it("pages a cable map history dialog the same way", async () => {
    await renderDialog("cable map");
    expect(container?.textContent).toContain("cable map");
    expect(container?.querySelectorAll(".history-item")).toHaveLength(5);
    expect(container?.textContent).toContain("The last 100 unnamed");
  });
});
