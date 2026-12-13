/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { readFileSync } from "node:fs";
import { join } from "node:path";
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
    return [...(container?.querySelectorAll("button") ?? [])].find((item) => {
      const word = item.querySelector(".history-nav-word");
      return word ? word.textContent === label : item.textContent === label;
    });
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

  it("does not scroll the window when the history list is not overflowing", async () => {
    await renderDialog();
    const list = container?.querySelector(".history-list");
    const page = document.createElement("div");
    document.body.appendChild(page);
    page.style.overflowY = "auto";
    Object.defineProperty(page, "scrollHeight", { value: 2000, configurable: true });
    Object.defineProperty(page, "clientHeight", { value: 200, configurable: true });
    page.scrollTop = 140;
    if (!(list instanceof HTMLElement)) throw new Error("list missing");
    expect(list.className).not.toContain("is-scrollable");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(80);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue({
      top: 320, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 320, toJSON() { return {}; },
    });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    await act(async () => {
      button("Next")?.click();
    });
    expect(scrollTo).not.toHaveBeenCalled();
    expect(page.scrollTop).toBe(140);
    expect(container?.textContent).toMatch(/Showing 6.10 of 12/);
    page.remove();
  });

  it("scrolls the revision list to the top when the page or the page size changes", async () => {
    await renderDialog();
    const list = container?.querySelector(".history-list");
    if (!(list instanceof HTMLUListElement)) throw new Error("list missing");
    expect(list.className).not.toContain("is-scrollable");
    list.style.overflowY = "auto";
    Object.defineProperty(list, "scrollHeight", { value: 600, configurable: true });
    Object.defineProperty(list, "clientHeight", { value: 200, configurable: true });
    list.scrollTop = 80;
    await act(async () => {
      button("Next")?.click();
    });
    expect(list.scrollTop).toBe(0);
    expect(container?.querySelector(".history-preview")).toBeNull();
    list.scrollTop = 40;
    const select = container?.querySelector("select[aria-label='Revisions per page']") as HTMLSelectElement;
    await act(async () => {
      select.value = "10";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(list.scrollTop).toBe(0);
    expect(list.className).toContain("is-scrollable");
    expect(container?.querySelectorAll(".history-item")).toHaveLength(10);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("moves focus into the dialog, keeps Tab inside it, and restores the opener", async () => {
    const opener = document.createElement("button");
    opener.textContent = "History";
    document.body.appendChild(opener);
    opener.focus();
    await renderDialog();
    const dialog = container?.querySelector("[role='dialog']");
    expect(dialog?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain("Save baseline");
    const items = [...(dialog?.querySelectorAll<HTMLElement>("button, select, input, textarea") ?? [])].filter(
      (item) => !item.hasAttribute("disabled"),
    );
    const first = items[0];
    const last = items[items.length - 1];
    last?.focus();
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    });
    expect(document.activeElement).toBe(first);
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true, shiftKey: true }));
    });
    expect(document.activeElement).toBe(last);

    await act(async () => {
      button("Next")?.click();
    });
    const focus = vi.spyOn(HTMLButtonElement.prototype, "focus");
    await act(async () => {
      button("Next")?.click();
    });
    expect(button("Next")?.hasAttribute("disabled")).toBe(true);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Previous page");
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(container?.textContent).toMatch(/Showing 11.12 of 12/);

    await act(async () => {
      root?.unmount();
    });
    root = null;
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("uses a one-row pager on a narrow window and keeps the wide labels", () => {
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const narrow = css.slice(css.indexOf("@media (max-width: 480px) {\n  .history-pager"));
    const rule = narrow.slice(0, narrow.indexOf(".history-list {"));
    expect(rule).toMatch(/flex-wrap:\s*nowrap/);
    expect(rule).toMatch(/\.history-nav-word\s*\{[^}]*display:\s*none/);
    expect(rule).toMatch(/\.history-nav-icon\s*\{[^}]*display:\s*inline/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    const wide = css.slice(css.indexOf(".history-page-status-short"), css.indexOf(".history-pager label"));
    expect(wide).toMatch(/display:\s*none/);
  });

  it("pages a cable map history dialog the same way", async () => {
    await renderDialog("cable map");
    expect(container?.textContent).toContain("cable map");
    expect(container?.querySelectorAll(".history-item")).toHaveLength(5);
    expect(container?.textContent).toContain("The last 100 unnamed");
  });

  it("keeps the empty box and the dialog gap above Close", async () => {
    history.mockResolvedValue({
      path: "Net.mmd",
      retention: 100,
      baselineCap: 100,
      baselineCount: 0,
      revisions: [],
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <HistoryDialog path="Net.mmd" lockToken={null} canRestore onClose={onClose} onRestored={() => undefined} />,
      );
    });
    const empty = container.querySelector(".modal-scroll > .empty-state");
    expect(empty?.className).toBe("empty-state dialog-empty-state");
    expect(empty?.textContent).toContain("No earlier versions yet. Save baseline keeps the current diagram.");
    await act(async () => {
      root?.render(
        <HistoryDialog
          path="Lab.cablemap.json"
          lockToken={null}
          canRestore
          subject="cable map"
          onClose={onClose}
          onRestored={() => undefined}
        />,
      );
    });
    expect(container.querySelector(".modal-scroll > .empty-state")?.textContent).toContain(
      "No earlier versions yet. Save baseline keeps the current map.",
    );
    expect(container.querySelector(".history-pager")).toBeNull();
    expect(container.querySelector(".modal-actions")?.textContent).toBe("Close");
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".recent-dialog .recent-dialog-scroll > .empty-state"), css.indexOf(".recent-row {"));
    expect(rule).toMatch(/\.empty-state\.dialog-empty-state/);
    expect(rule).toMatch(/margin-bottom:\s*var\(--dialog-gap\)/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    const look = css.slice(css.indexOf(".empty-state {"), css.indexOf(".error-banner {"));
    expect(look).toMatch(/border:\s*1px dashed var\(--line\)/);
    expect(look).toMatch(/color:\s*var\(--ink-soft\)/);
    expect(look).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
  });

  it("puts the pager in the shared footer above Close, for diagrams and cable maps", async () => {
    await renderDialog();
    expect(footerGap(container)).toBe(true);
    expect(container?.querySelector(".history-page-nav")).toBeTruthy();
    await renderDialog("cable map");
    expect(footerGap(container)).toBe(true);

    act(() => root?.unmount());
    container?.remove();
    history.mockResolvedValue({
      path: "Short.mmd",
      retention: 100,
      baselineCap: 100,
      baselineCount: 0,
      revisions: [revision(1), revision(2)],
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <HistoryDialog path="Short.mmd" lockToken={null} canRestore onClose={onClose} onRestored={() => undefined} />,
      );
    });
    expect(container?.querySelector(".history-page-nav")).toBeNull();
    expect(footerGap(container)).toBe(true);

    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const shared = css.slice(css.indexOf(".modal-footer .history-pager"), css.indexOf(".recent-row {"));
    expect(shared.slice(0, 80)).toMatch(/margin:\s*var\(--dialog-gap\)\s+0\s*;/);
    expect(shared.slice(0, 120)).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    expect(css).not.toMatch(/\.recent-dialog \.history-pager/);
    expect(css).toMatch(/\.trash-screen \.history-pager\s*\{[^}]*margin:\s*0/);
    expect(css).toMatch(/\.dashboard-section \.history-pager\.dashboard-pager\s*\{[^}]*margin:\s*1rem 0 0/);
    const dark = css.match(/html\[data-theme="dark"\]\s*\{([^}]*)\}/);
    expect(dark?.[1]).not.toContain("--dialog-gap");
    expect(css).toMatch(/\.modal:not\(:has\(> \.modal-scroll\)\) > \.modal-actions\s*\{[^}]*position:\s*sticky/);
  });
});

function footerGap(container: HTMLElement | null): boolean {
  const footer = container?.querySelector(".modal-footer");
  const pager = footer?.querySelector(":scope > .history-pager");
  return Boolean(pager && footer?.nextElementSibling?.classList.contains("modal-actions"));
}
