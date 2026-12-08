/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";

const fullscreen = vi.hoisted(() => ({ current: null as Element | null }));

vi.mock("../src/lib/presentationFullscreen", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/presentationFullscreen")>("../src/lib/presentationFullscreen");
  return {
    ...actual,
    requestElementFullscreen: (element: HTMLElement) => {
      fullscreen.current = element;
      return Promise.resolve(true);
    },
  };
});

import { inlineThemeColors } from "../src/lib/configMapTheme";
import { CableEditor } from "../src/cable/CableEditor";
import { HierarchyView } from "../src/cable/CableViews";
import { CommandPaletteRoot } from "../src/components/CommandPalette";

beforeAll(() => {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
  const list = node.transform?.baseVal;
  const proto = list ? Object.getPrototypeOf(list) : null;
  if (proto && typeof proto.consolidate !== "function") proto.consolidate = () => null;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const host = this.closest("[data-sized]");
    if (host?.getAttribute("data-sized") === "0") return new DOMRect(0, 0, 0, 0);
    return new DOMRect(0, 0, 800, 480);
  });
});

function nanTransforms(root: ParentNode): string[] {
  return [...root.querySelectorAll("[transform]")]
    .map((node) => node.getAttribute("transform") ?? "")
    .filter((value) => value.includes("NaN") || value.includes("scale(0)"));
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 250));
  });
}

describe("cable hierarchy presentation", () => {
  it("reads present-surface ink instead of the page theme", () => {
    const surface = document.createElement("div");
    surface.style.setProperty("--ink", "#1c2420");
    document.body.appendChild(surface);
    expect(inlineThemeColors("fill: var(--ink)", surface)).toContain("#1c2420");
    expect(inlineThemeColors("fill: var(--ink)", surface)).not.toContain("var(--ink)");
    surface.remove();
  });

  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("draws no picture, and no NaN transform, while the svg has no size", async () => {
    const host = document.createElement("div");
    host.setAttribute("data-sized", "0");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<HierarchyView doc={emptyCableMap("Lab")} themeKey="light" />);
    });
    await settle();
    expect(host.querySelector("circle")).toBeNull();
    expect(nanTransforms(host)).toEqual([]);
  });

  it("fits a sized hierarchy without writing NaN", async () => {
    const host = document.createElement("div");
    host.setAttribute("data-sized", "1");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(<HierarchyView doc={emptyCableMap("Lab")} themeKey="light" />);
    });
    await settle();
    expect(host.querySelector("circle")).toBeTruthy();
    expect(nanTransforms(host)).toEqual([]);
    expect(host.textContent).toContain("Lab");
  });

  it("presents one hierarchy and does not write a NaN transform", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <CableEditor filePath="" draft={emptyCableMap("Lab")} onSaved={() => undefined} />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const hierarchy = [...host.querySelectorAll("button")].find((button) => button.textContent === "Hierarchy");
    expect(hierarchy).toBeTruthy();
    await act(async () => {
      hierarchy?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    const present = [...host.querySelectorAll("button")].find((button) => button.textContent === "Present");
    await act(async () => {
      present?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    expect(host.querySelector("#presentation-root .cable-present-hierarchy .cable-hierarchy")).toBeTruthy();
    expect(host.querySelector("#presentation-root .presentation-canvas .cable-hierarchy")).toBeNull();
    expect(host.querySelectorAll(".cable-stage")).toHaveLength(1);
    const fit = host.querySelector<HTMLButtonElement>("[aria-label^='Fit']");
    await act(async () => {
      fit?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(nanTransforms(host)).toEqual([]);
    const before = host.querySelector<HTMLElement>(".cable-present-hierarchy")?.style.transform ?? "";
    const turn = host.querySelector<HTMLButtonElement>("[aria-label='Rotate right']");
    await act(async () => {
      turn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const after = host.querySelector<HTMLElement>(".cable-present-hierarchy")?.style.transform ?? "";
    expect(after).toContain("rotate(");
    expect(after).not.toBe(before);
    const exit = host.querySelector<HTMLButtonElement>("[aria-label='Exit presentation']");
    await act(async () => {
      exit?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await settle();
    expect(host.querySelector("#presentation-root")).toBeNull();
    expect(host.querySelectorAll(".cable-hierarchy")).toHaveLength(1);
    expect(nanTransforms(host)).toEqual([]);
  });

  it("clears fullscreen after Exit presentation and after Escape", async () => {
    fullscreen.current = null;
    const previousExit = document.exitFullscreen;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreen.current });
    document.exitFullscreen = () => {
      fullscreen.current = null;
      return Promise.resolve();
    };
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    try {
      await act(async () => {
        root?.render(
          <MemoryRouter>
            <CommandPaletteRoot>
            <CableEditor filePath="" draft={emptyCableMap("Lab")} onSaved={() => undefined} />
          </CommandPaletteRoot>
          </MemoryRouter>,
        );
      });
      const openPresent = () => [...host.querySelectorAll("button")].find((button) => button.textContent === "Present");
      await act(async () => {
        openPresent()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });
      const entered = document.fullscreenElement;
      expect(entered?.id).toBe("presentation-root");
      const exit = host.querySelector<HTMLButtonElement>("[aria-label='Exit presentation']");
      await act(async () => {
        exit?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });
      expect(document.fullscreenElement).toBeNull();
      expect(entered?.isConnected).toBe(false);
      expect(host.querySelector("[id^='cable-panel-']")).toBeTruthy();

      await act(async () => {
        openPresent()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });
      const again = document.fullscreenElement;
      expect(again?.id).toBe("presentation-root");
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        await Promise.resolve();
      });
      expect(document.fullscreenElement).toBeNull();
      expect(again?.isConnected).toBe(false);
      expect(host.querySelector("#presentation-root")).toBeNull();

      await act(async () => {
        openPresent()?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        await Promise.resolve();
      });
      expect(document.fullscreenElement?.id).toBe("presentation-root");
      fullscreen.current = null;
      await act(async () => {
        document.dispatchEvent(new Event("fullscreenchange"));
      });
      expect(host.querySelector("#presentation-root")).toBeNull();
      expect(document.fullscreenElement).toBeNull();
    } finally {
      fullscreen.current = null;
      if (previousExit) document.exitFullscreen = previousExit;
      else delete document.exitFullscreen;
    }
  });
});
