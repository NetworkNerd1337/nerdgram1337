/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { WorkspaceShell } from "../src/components/WorkspaceShell";

function mockMatch(narrow: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("960px") ? narrow : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const width = {
  width: 280,
  bounds: { min: 200, max: 560 },
  narrow: false,
  onChange: () => undefined,
  onReset: () => undefined,
  onPointerDown: () => undefined,
  onPointerMove: () => undefined,
  onPointerUp: () => undefined,
};

function sidebar() {
  return (
    <aside className="sidebar">
      <button type="button" data-testid="library-root">
        Root
      </button>
      <button type="button" data-testid="folder-link-Lab">
        Lab
      </button>
      <input aria-label="Search" />
    </aside>
  );
}

describe("narrow library drawer", () => {
  let root: Root | null = null;

  beforeEach(() => {
    document.body.innerHTML = "";
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  function render() {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
            <WorkspaceShell docs="dashboard" width={width} sidebar={sidebar()}>
              <main className="main">
                <h1>Lab</h1>
              </main>
            </WorkspaceShell>
          </PaletteContext.Provider>
        </MemoryRouter>,
      );
    });
  }

  function toggle() {
    return document.querySelector<HTMLButtonElement>(".library-toggle");
  }

  it("stays closed until Library is opened, then closes on a folder, Escape, outside, and ×", () => {
    mockMatch(true);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    vi.spyOn(window, "scrollY", "get").mockReturnValue(240);
    render();
    const shell = document.querySelector(".app-shell");
    const drawer = document.getElementById("library-drawer");
    expect(shell?.getAttribute("data-narrow")).toBe("true");
    expect(shell?.className).not.toContain("is-library-open");
    expect(drawer?.hasAttribute("inert")).toBe(true);
    expect(drawer?.getAttribute("role")).toBeNull();
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector("h1")?.textContent).toBe("Lab");

    act(() => toggle()?.click());
    expect(shell?.className).toContain("is-library-open");
    expect(drawer?.getAttribute("role")).toBe("dialog");
    expect(drawer?.getAttribute("aria-modal")).toBe("true");
    expect(drawer?.hasAttribute("inert")).toBe(false);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Close library");
    expect(scrollTo).toHaveBeenCalledWith(expect.anything(), 240);

    act(() => document.querySelector<HTMLButtonElement>("[data-testid='folder-link-Lab']")?.click());
    expect(shell?.className).not.toContain("is-library-open");
    expect(document.activeElement).toBe(toggle());
    expect(scrollTo).toHaveBeenCalledWith(expect.anything(), 240);

    act(() => toggle()?.click());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(shell?.className).not.toContain("is-library-open");
    expect(document.activeElement).toBe(toggle());

    act(() => toggle()?.click());
    act(() => document.querySelector<HTMLButtonElement>(".library-backdrop")?.click());
    expect(shell?.className).not.toContain("is-library-open");

    act(() => toggle()?.click());
    act(() => document.querySelector<HTMLButtonElement>(".library-drawer-close")?.click());
    expect(shell?.className).not.toContain("is-library-open");
    expect(document.activeElement).toBe(toggle());
  });

  it("does not open the drawer at a desktop width", () => {
    mockMatch(false);
    render();
    const shell = document.querySelector(".app-shell");
    expect(shell?.getAttribute("data-narrow")).toBe("false");
    act(() => toggle()?.click());
    expect(shell?.className).not.toContain("is-library-open");
    expect(document.getElementById("library-drawer")?.getAttribute("role")).toBeNull();
    expect(document.querySelector(".library-drawer-head")).toBeNull();
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/\.library-drawer \{\s*display:\s*contents;/);
    const narrow = css.slice(css.indexOf("@media (max-width: 960px)"));
    const drawer = narrow.slice(narrow.indexOf(".library-drawer {"));
    expect(drawer.slice(0, 500)).toMatch(/position:\s*fixed/);
    expect(drawer.slice(0, 700)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });
});
