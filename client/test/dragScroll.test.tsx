/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ITEM_DRAG_TYPE } from "../src/lib/drag";
import { nudgeDashboardScroll, useDashboardDragScroll } from "../src/lib/dragScroll";

function rect(top: number, bottom: number): DOMRect {
  return {
    top,
    left: 0,
    right: 280,
    bottom,
    width: 280,
    height: bottom - top,
    x: 0,
    y: top,
    toJSON() {
      return {};
    },
  };
}

function armScroller(node: HTMLElement, scrollHeight: number, clientHeight: number, scrollTop = 0) {
  Object.defineProperty(node, "scrollHeight", { configurable: true, get: () => scrollHeight });
  Object.defineProperty(node, "clientHeight", { configurable: true, get: () => clientHeight });
  node.scrollTop = scrollTop;
}

function armWindow(scrollTop = 200) {
  Object.defineProperty(window, "innerHeight", { configurable: true, get: () => 800 });
  const root = document.scrollingElement;
  if (!(root instanceof HTMLElement)) throw new Error("missing scroller");
  armScroller(root, 4000, 800, scrollTop);
  return root;
}

function motion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() {
      return false;
    },
    onchange: null,
  }));
}

function dragEvent(type: string, clientY: number, types: string[]) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clientY", { value: clientY });
  Object.defineProperty(event, "dataTransfer", { value: { types, dropEffect: "move" } });
  return event;
}

function Harness({ active }: { active: boolean }) {
  useDashboardDragScroll(active);
  return null;
}

describe("dashboard edge scroll", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    document.documentElement.style.removeProperty("--pager-scroll-gap");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("ramps toward the window edge and stops at the limits and outside the band", () => {
    const scroller = armWindow(200);
    expect(nudgeDashboardScroll(document.body, 400)).toBe(false);
    expect(scroller.scrollTop).toBe(200);

    expect(nudgeDashboardScroll(document.body, 0)).toBe(true);
    expect(scroller.scrollTop).toBe(188);
    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 24)).toBe(true);
    const innerStep = 200 - scroller.scrollTop;
    expect(innerStep).toBeGreaterThan(0);
    expect(innerStep).toBeLessThan(12);

    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 790)).toBe(true);
    expect(scroller.scrollTop).toBeGreaterThan(200);

    scroller.scrollTop = 0;
    expect(nudgeDashboardScroll(document.body, 4)).toBe(false);
    expect(scroller.scrollTop).toBe(0);
    scroller.scrollTop = 3200;
    expect(nudgeDashboardScroll(document.body, 790)).toBe(false);
    expect(scroller.scrollTop).toBe(3200);
  });

  it("starts the top band below the sticky bar", () => {
    const scroller = armWindow(200);
    expect(nudgeDashboardScroll(document.body, 40)).toBe(false);

    document.documentElement.style.setProperty("--pager-scroll-gap", "12px");
    const bar = document.createElement("div");
    bar.className = "narrow-app-bar";
    bar.style.display = "flex";
    document.body.appendChild(bar);
    vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(rect(0, 50));

    expect(nudgeDashboardScroll(document.body, 40)).toBe(true);
    const chromeStep = 200 - scroller.scrollTop;
    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 80)).toBe(true);
    const belowBar = 200 - scroller.scrollTop;
    expect(chromeStep).toBeGreaterThan(belowBar);
    expect(belowBar).toBeGreaterThan(0);
    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 120)).toBe(false);
    expect(scroller.scrollTop).toBe(200);
  });

  it("uses one slower step when reduced motion is requested", () => {
    motion(true);
    const scroller = armWindow(200);
    expect(nudgeDashboardScroll(document.body, 0)).toBe(true);
    expect(scroller.scrollTop).toBe(196);
    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 24)).toBe(true);
    expect(scroller.scrollTop).toBe(196);
    scroller.scrollTop = 200;
    expect(nudgeDashboardScroll(document.body, 790)).toBe(true);
    expect(scroller.scrollTop).toBe(204);
  });

  it("scrolls a sidebar that overflows, and leaves the window alone", () => {
    const scroller = armWindow(200);
    const sidebar = document.createElement("aside");
    sidebar.className = "sidebar";
    const folder = document.createElement("button");
    sidebar.append(folder);
    document.body.append(sidebar);
    armScroller(sidebar, 2000, 300, 40);
    vi.spyOn(sidebar, "getBoundingClientRect").mockReturnValue(rect(0, 400));

    expect(nudgeDashboardScroll(folder, 390)).toBe(true);
    expect(sidebar.scrollTop).toBeGreaterThan(40);
    expect(scroller.scrollTop).toBe(200);

    const parked = sidebar.scrollTop;
    expect(nudgeDashboardScroll(folder, 200)).toBe(false);
    expect(sidebar.scrollTop).toBe(parked);
    expect(scroller.scrollTop).toBe(200);

    sidebar.scrollTop = 0;
    expect(nudgeDashboardScroll(folder, 8)).toBe(false);
    expect(sidebar.scrollTop).toBe(0);
  });

  it("scrolls the window when the sidebar does not overflow", () => {
    const scroller = armWindow(200);
    const sidebar = document.createElement("aside");
    sidebar.className = "sidebar";
    const folder = document.createElement("button");
    sidebar.append(folder);
    document.body.append(sidebar);
    armScroller(sidebar, 100, 300, 0);
    expect(nudgeDashboardScroll(folder, 4)).toBe(true);
    expect(scroller.scrollTop).toBeLessThan(200);
    expect(sidebar.scrollTop).toBe(0);
  });

  it("scrolls only during an item drag, and stops on the middle, drag end, and Escape", async () => {
    const scroller = armWindow(400);
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(<Harness active={false} />);
    });
    const card = document.createElement("article");
    document.body.append(card);
    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, [ITEM_DRAG_TYPE]));
    });
    await frame();
    expect(scroller.scrollTop).toBe(400);

    act(() => {
      root?.render(<Harness active={true} />);
    });
    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, ["Files"]));
    });
    await frame();
    expect(scroller.scrollTop).toBe(400);

    act(() => {
      card.dispatchEvent(dragEvent("wheel", 4, [ITEM_DRAG_TYPE]));
    });
    expect(scroller.scrollTop).toBe(400);

    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, [ITEM_DRAG_TYPE]));
    });
    await frame();
    const scrolled = scroller.scrollTop;
    expect(scrolled).toBeLessThan(400);

    act(() => {
      card.dispatchEvent(dragEvent("dragover", 400, [ITEM_DRAG_TYPE]));
    });
    await frame();
    await frame();
    expect(scroller.scrollTop).toBe(scrolled);

    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, [ITEM_DRAG_TYPE]));
    });
    await frame();
    const again = scroller.scrollTop;
    expect(again).toBeLessThan(scrolled);
    act(() => {
      window.dispatchEvent(new Event("dragend"));
    });
    await frame();
    await frame();
    expect(scroller.scrollTop).toBe(again);

    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, [ITEM_DRAG_TYPE]));
    });
    await frame();
    const beforeEscape = scroller.scrollTop;
    expect(beforeEscape).toBeLessThan(again);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    act(() => {
      card.dispatchEvent(dragEvent("dragover", 4, [ITEM_DRAG_TYPE]));
    });
    await frame();
    await frame();
    expect(scroller.scrollTop).toBe(beforeEscape);
  });
});

async function frame() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });
}
