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

import { readFileSync } from "node:fs";
import path from "node:path";
import { fitMarkmapInLayout, inlineThemeColors, markmapPalette } from "../src/lib/configMapTheme";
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

  it("reads hierarchy dots and rings from the present surface, light for diagram Present", () => {
    document.documentElement.style.setProperty("--ink", "#e8eef5");
    document.documentElement.style.setProperty("--topo-router", "#7eafd6");
    document.documentElement.style.setProperty("--topo-switch", "#7dcaa0");
    document.documentElement.style.setProperty("--topo-firewall", "#e0c36a");
    const surface = document.createElement("div");
    surface.className = "presentation";
    surface.style.setProperty("--ink", "#1c2420");
    surface.style.setProperty("--accent", "#2f6f8f");
    surface.style.setProperty("--topo-router", "#1e5c86");
    surface.style.setProperty("--topo-switch", "#2a6a4a");
    surface.style.setProperty("--topo-firewall", "#8a5a12");
    document.body.appendChild(surface);
    const palette = markmapPalette(surface);
    expect(palette).toContain("#1c2420");
    expect(palette).toContain("#1e5c86");
    expect(palette).toContain("#2a6a4a");
    expect(palette).toContain("#8a5a12");
    expect(palette).not.toContain("#e8eef5");
    expect(palette).not.toContain("#7eafd6");
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    // Diagram Present keeps the light colors. Tool Present (.cable-present, .config-present) inherits the app theme.
    const present = css.slice(css.indexOf(".presentation:not(.cable-present):not(.config-present) {"), css.indexOf(".presentation {"));
    expect(present.length).toBeGreaterThan(0);
    expect(present).toContain("--topo-router: #1e5c86");
    expect(present).toContain("--topo-switch: #2a6a4a");
    expect(present).toContain("--topo-firewall: #8a5a12");
    surface.remove();
  });

  it("fits a rotated frame from its layout size", async () => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    Object.defineProperty(svg, "clientWidth", { value: 1440 });
    Object.defineProperty(svg, "clientHeight", { value: 900 });
    const transformed = new DOMRect(0, 0, 502, 804);
    svg.getBoundingClientRect = () => transformed;
    const seen: number[] = [];
    await fitMarkmapInLayout(
      {
        fit: () => {
          seen.push(svg.getBoundingClientRect().width, svg.getBoundingClientRect().height);
          return Promise.resolve();
        },
      },
      svg,
    );
    expect(seen).toEqual([1440, 900]);
    expect(svg.getBoundingClientRect()).toBe(transformed);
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
    expect(host.querySelector("[data-node-id]")).toBeNull();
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
    expect(host.querySelector("[data-node-id]")).toBeTruthy();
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
    const pageScale = Number(/scale\(([^)]+)\)/.exec(after)?.[1] ?? "0");
    await act(async () => {
      fit?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const refit = host.querySelector<HTMLElement>(".cable-present-hierarchy")?.style.transform ?? "";
    const fittedScale = Number(/scale\(([^)]+)\)/.exec(refit)?.[1] ?? "0");
    expect(refit).toContain("rotate(90deg)");
    expect(refit.startsWith("translate(0px, 0px)")).toBe(true);
    expect(fittedScale).toBeCloseTo(pageScale, 2);
    expect(fittedScale).toBeLessThan(1);
    expect(host.querySelector("[aria-label='Fit page']")).toBeTruthy();
    expect(host.querySelector("[aria-label='Fit width']")).toBeNull();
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
