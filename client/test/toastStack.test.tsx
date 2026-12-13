/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastStack, type ToastItem } from "../src/components/ToastStack";
import { TOAST_MS } from "../src/lib/dashboardUndo";

describe("toast stack", () => {
  let root: Root | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.removeAttribute("data-theme");
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("data-theme");
    vi.useRealTimers();
  });

  function render(toasts: ToastItem[], onDismiss: (id: string) => void = () => undefined) {
    act(() => root?.unmount());
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<ToastStack toasts={toasts} onDismiss={onDismiss} />);
    });
  }

  function item(id: string, message: string): ToastItem {
    return { id, message, onUndo: () => undefined };
  }

  it("announces the message, closes from ×, and drops the oldest past three", () => {
    const dismissed: string[] = [];
    render(
      [item("d", "fourth"), item("c", "third"), item("b", "second"), item("a", "first")],
      (id) => dismissed.push(id),
    );
    const live = document.querySelector("[aria-live='polite']");
    expect(live?.textContent).toContain("fourth");
    expect(live?.textContent).toContain("third");
    expect(live?.textContent).not.toContain("first");
    expect(document.querySelector(".toast-stack")?.firstElementChild?.textContent).toContain("fourth");
    const close = document.querySelector<HTMLButtonElement>("[aria-label='Dismiss message']");
    act(() => close?.click());
    expect(dismissed).toEqual(["d"]);
  });

  it("hides after about 8 seconds and pauses while hovered or focused", async () => {
    const dismissed: string[] = [];
    render([item("one", "Moved \"Wan\" to trash.")], (id) => dismissed.push(id));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TOAST_MS - 1);
    });
    expect(dismissed).toEqual([]);
    const toast = document.querySelector<HTMLElement>(".toast");
    act(() => toast?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TOAST_MS);
    });
    expect(dismissed).toEqual([]);
    act(() => toast?.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TOAST_MS);
    });
    expect(dismissed).toEqual(["one"]);

    dismissed.length = 0;
    render([item("two", "Moved \"Wan\" to Lab.")], (id) => dismissed.push(id));
    const undo = [...document.querySelectorAll("button")].find((button) => button.textContent === "Undo");
    act(() => {
      undo?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TOAST_MS);
    });
    expect(dismissed).toEqual([]);
    act(() => {
      undo?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(TOAST_MS);
    });
    expect(dismissed).toEqual(["two"]);
  });

  it("uses theme tokens in light and dark", () => {
    const css = readFileSync(path.resolve("src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".toast-stack {"), css.indexOf(".btn {"));
    expect(rule).toContain("background: var(--bg-elevated)");
    expect(rule).toContain("color: var(--ink)");
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    expect(css).toContain("--bg-elevated:");
    expect(css).toContain('html[data-theme="dark"]');
    for (const theme of ["light", "dark"]) {
      document.documentElement.setAttribute("data-theme", theme === "dark" ? "dark" : "light");
      render([item(theme, `Notice ${theme}`)]);
      expect(document.querySelector(".toast")?.textContent).toContain(`Notice ${theme}`);
      act(() => root?.unmount());
      root = null;
      document.body.innerHTML = "";
    }
  });
});
