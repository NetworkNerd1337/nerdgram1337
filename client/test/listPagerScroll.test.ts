/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from "vitest";
import { scrollListTopIntoView } from "../src/components/ListPager";

function box(top: number): DOMRect {
  return {
    top,
    left: 0,
    right: 0,
    bottom: top,
    width: 0,
    height: 0,
    x: 0,
    y: top,
    toJSON() {
      return {};
    },
  };
}

function scrolling(node: HTMLElement, height: number) {
  node.style.overflowY = "auto";
  Object.defineProperty(node, "scrollHeight", { value: height, configurable: true });
  Object.defineProperty(node, "clientHeight", { value: 200, configurable: true });
}

describe("pager scroll target", () => {
  it("resets a list that scrolls itself, which is how History pages", () => {
    const list = document.createElement("ul");
    document.body.appendChild(list);
    scrolling(list, 800);
    list.scrollTop = 80;
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    scrollListTopIntoView(list);
    expect(list.scrollTop).toBe(0);
    expect(scrollTo).not.toHaveBeenCalled();
    list.remove();
  });

  it("scrolls the modal ancestor for Recent", () => {
    const modal = document.createElement("div");
    const list = document.createElement("div");
    modal.appendChild(list);
    document.body.appendChild(modal);
    scrolling(modal, 900);
    modal.scrollTop = 120;
    vi.spyOn(modal, "getBoundingClientRect").mockReturnValue(box(10));
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(box(90));
    scrollListTopIntoView(list);
    expect(modal.scrollTop).toBe(200);
    modal.remove();
  });

  it("scrolls the window for the Trash page", () => {
    const list = document.createElement("div");
    document.body.appendChild(list);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(80);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(box(420));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    scrollListTopIntoView(list);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 500 }));
    list.remove();
  });

  it("clears the sticky narrow bar and leaves breathing room when the window scrolls", () => {
    document.documentElement.style.setProperty("--pager-scroll-gap", "12px");
    const bar = document.createElement("div");
    bar.className = "narrow-app-bar";
    bar.style.display = "flex";
    bar.style.position = "sticky";
    document.body.appendChild(bar);
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue({ ...box(0), height: 50, bottom: 50 });
    const list = document.createElement("div");
    document.body.appendChild(list);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(80);
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(box(420));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    scrollListTopIntoView(list);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 500 - 50 - 12 }));
    bar.style.display = "none";
    scrollTo.mockClear();
    scrollListTopIntoView(list);
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 500 - 12 }));
    const toggle = document.createElement("button");
    toggle.className = "library-toggle";
    toggle.textContent = "Library";
    bar.appendChild(toggle);
    bar.style.display = "flex";
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue({ ...box(0), height: 64, bottom: 64 });
    scrollTo.mockClear();
    scrollListTopIntoView(list);
    expect(bar.querySelector(".library-toggle")).toBeTruthy();
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 500 - 64 - 12 }));
    list.remove();
    bar.remove();
    document.documentElement.style.removeProperty("--pager-scroll-gap");
  });
});
