/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const fit = vi.hoisted(() => vi.fn());
const workspace = vi.hoisted(() => ({
  tree: [] as never[],
  bookmarks: null,
  saveBookmarks: async () => undefined,
  loading: false,
}));

/** The tree the page last handed to Markmap, as JSON. */
const transformed = vi.hoisted(() => ({ markdown: "", builds: 0 }));

vi.mock("../src/lib/markmapEngine", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/markmapEngine")>()),
  createMarkmap: async (_svg: SVGSVGElement, item: unknown) => {
    transformed.markdown = JSON.stringify(item);
    transformed.builds += 1;
    return {
      map: {
        fit,
        zoomBy: vi.fn(),
        destroy: vi.fn(),
        hitAt: () => null,
        layoutPoint: (x: number, y: number) => [x, y],
        foldedIds: new Set<string>(),
        expandAll: vi.fn(),
        foldAll: vi.fn(),
        zoomBehavior: { on: vi.fn() },
        on: () => () => undefined,
      },
      engine: { toSvg: () => "<svg></svg>" },
    };
  },
}));

vi.mock("../src/hooks/useWorkspace", () => ({
  useWorkspace: () => workspace,
}));

import { CommandPaletteRoot } from "../src/components/CommandPalette";
import { markmapPalette, offlineConfigHtml } from "../src/lib/configMapTheme";
import { ConfigExplorerPage } from "../src/pages/ConfigExplorerPage";
import { bundledEngineEntries, bundledMarkmapVersion, markmapEngineReleaseUrl, bundledThreeVersion } from "../src/lib/engineVersions";
import { AboutSummary } from "../src/components/UpdateHost";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const IOS = `hostname edge-rtr
interface GigabitEthernet0/0
 ip address 192.0.2.1 255.255.255.252
`;

describe("config explorer page", () => {
  let root: Root | null = null;
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    fit.mockClear();
  });

  it("reads a large configuration with progress, and keeps the page as it was on Cancel", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <ConfigExplorerPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const large = (name: string) => `hostname ${name}\n${Array.from({ length: 16_000 }, (_, index) => `interface Gi1/0/${index}\n ip access-group EDGE in\n description ${"user port ".repeat(3)}\n`).join("")}`;
    const input = host.querySelector<HTMLInputElement>('input[type="file"]');
    const paste = host.querySelector("textarea");
    if (!input || !paste) throw new Error("missing controls");
    const open = (text: string) => {
      Object.defineProperty(input, "files", { configurable: true, value: [{ text: async () => text }] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const button = (name: string) => [...document.querySelectorAll("button")].find((item) => item.textContent === name);
    const progress = () => document.querySelector(".progress-dialog");
    // The dialog can open and close between two polls, so an observer sees every one.
    const shown: string[] = [];
    let cancelNext = false;
    const observer = new MutationObserver(() => {
      const dialog = progress();
      if (!dialog) return;
      shown.push(dialog.textContent ?? "");
      if (cancelNext) {
        cancelNext = false;
        button("Cancel")?.click();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // Not inside act, which would hold back every render until it ends.
    const until = (check: () => void) => vi.waitFor(check, { timeout: 10_000, interval: 5 });

    open(large("first-sw"));
    await until(() => expect(shown.join()).toContain("Reading the configuration"));
    await until(() => expect(transformed.markdown).toContain("first-sw"));
    await until(() => expect(progress()).toBeNull());
    expect(paste.value).toContain("first-sw");

    act(() => button("References")?.click());
    await until(() => expect(shown.join()).toContain("Finding references"));
    await until(() => expect(host.textContent).toContain("Missing: acl EDGE"));
    await until(() => expect(progress()).toBeNull());
    act(() => button("Used by")?.click());
    await until(() => expect(transformed.markdown).toContain("Used by"));

    cancelNext = true;
    open(large("second-sw"));
    await until(() => expect(cancelNext).toBe(false));
    expect(progress()).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(paste.value).toContain("first-sw");
    expect(host.textContent).toContain("Missing: acl EDGE");
    observer.disconnect();
  }, 30_000);

  it("renders a synthetic IOS config and the map controls without a native dialog", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <ConfigExplorerPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const paste = host.querySelector("textarea");
    if (!(paste instanceof HTMLTextAreaElement)) throw new Error("missing paste box");
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      proto?.set?.call(paste, IOS);
      paste.dispatchEvent(new Event("input", { bubbles: true }));
      paste.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const show = [...host.querySelectorAll("button")].find((button) => button.textContent === "Show map");
    await act(async () => {
      show?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(transformed.markdown).toContain("Interfaces");
    expect(host.textContent).toContain("Cisco IOS");
    expect(host.textContent).toContain("Fit");
    const references = [...host.querySelectorAll("button")].find((button) => button.textContent === "References");
    await act(async () => {
      references?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.textContent).toContain("No missing or orphaned policy objects.");
    expect(host.textContent).toContain("Used by");
    expect(host.textContent).not.toMatch(/\balert\(|\bconfirm\(|\bprompt\(/);
    const fitButton = [...host.querySelectorAll("button")].find((button) => button.textContent === "Fit");
    await act(async () => {
      fitButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(fit).toHaveBeenCalled();
    const search = host.querySelector('input[aria-label="Search configuration"]');
    if (!(search instanceof HTMLInputElement)) throw new Error("missing search");
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      proto?.set?.call(search, "GigabitEthernet");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).toContain("GigabitEthernet0/0");
    const structure = [...host.querySelectorAll("button")].find((button) => button.textContent === "Structure");
    await act(async () => {
      structure?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      proto?.set?.call(search, "zzz-nothing");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).toContain("No matching branch.");
    expect(host.querySelector('input[aria-label="Search configuration"]')).toBeInstanceOf(HTMLInputElement);
    expect([...host.querySelectorAll("button")].some((button) => button.textContent === "Fit")).toBe(true);
    expect(host.querySelector(".config-toolbar")).toBeTruthy();
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      proto?.set?.call(search, "");
      search.dispatchEvent(new Event("input", { bubbles: true }));
      search.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).not.toContain("No matching branch.");
    expect(transformed.markdown).toContain("Interfaces");
  });

  it("overrides auto-detect from the platform selector", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <ConfigExplorerPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const select = host.querySelector('select[aria-label="Configuration platform"]');
    if (!(select instanceof HTMLSelectElement)) throw new Error("missing platform selector");
    expect([...select.options].map((option) => option.text)).toEqual([
      "Auto-detect",
      "Cisco IOS",
      "Cisco NX-OS",
      "Arista EOS",
      "Junos",
      "Junos set",
    ]);
    const paste = host.querySelector("textarea");
    if (!(paste instanceof HTMLTextAreaElement)) throw new Error("missing paste box");
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      proto?.set?.call(paste, IOS);
      paste.dispatchEvent(new Event("input", { bubbles: true }));
      paste.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const show = [...host.querySelectorAll("button")].find((button) => button.textContent === "Show map");
    await act(async () => {
      show?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.textContent).toContain("Cisco IOS");
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
      proto?.set?.call(select, "eos");
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).toContain("Arista EOS");
  });

  it("builds the map once for Show map, and presents it full screen until Exit or Esc", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter>
          <CommandPaletteRoot>
            <ConfigExplorerPage />
          </CommandPaletteRoot>
        </MemoryRouter>,
      );
    });
    const paste = host.querySelector("textarea");
    if (!(paste instanceof HTMLTextAreaElement)) throw new Error("missing paste box");
    await act(async () => {
      const proto = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value");
      proto?.set?.call(paste, IOS);
      paste.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const buildsBefore = transformed.builds;
    const button = (name: string, scope: ParentNode = host) =>
      [...scope.querySelectorAll("button")].find((item) => item.textContent?.trim() === name || item.getAttribute("aria-label") === name);
    await act(async () => {
      button("Show map")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // One parse and one map. A second parse used to build a second map on the same svg.
    expect(transformed.builds - buildsBefore).toBe(1);

    const present = button("Present");
    expect(present).toBeInstanceOf(HTMLButtonElement);
    await act(async () => {
      present?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const dialog = host.querySelector('.config-present[role="dialog"]');
    expect(dialog).toBeInstanceOf(HTMLElement);
    expect(dialog?.id).toBe("presentation-root");
    expect(dialog?.querySelector('svg[aria-label="Configuration map"]')).toBeTruthy();
    expect(document.body.dataset.presenting).toBe("true");
    for (const name of ["Zoom in", "Zoom out", "Fit map", "Expand all", "Collapse all", "Exit presentation"]) {
      expect(button(name, dialog!), name).toBeInstanceOf(HTMLButtonElement);
    }
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.querySelector(".config-present")).toBeNull();
    expect(document.body.dataset.presenting).toBeUndefined();

    await act(async () => {
      button("Present")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const again = host.querySelector(".config-present");
    expect(again).toBeInstanceOf(HTMLElement);
    await act(async () => {
      button("Exit presentation", again!)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelector(".config-present")).toBeNull();
  });

  it("uses theme tokens for light and dark", () => {
    document.documentElement.style.setProperty("--accent", "#112233");
    document.documentElement.dataset.theme = "light";
    expect(markmapPalette()[0]).toBe("#112233");
    document.documentElement.style.setProperty("--accent", "#ddeeff");
    document.documentElement.dataset.theme = "dark";
    expect(markmapPalette()[0]).toBe("#ddeeff");
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/\.config-map-svg\s*\{[^}]*background:\s*var\(--bg\)/);
    expect(css).toMatch(/\.config-page\s*\{[^}]*color:\s*var\(--ink\)/);
    const html = offlineConfigHtml('<svg><style>.a{stroke:var(--line);fill:var(--ink)}</style></svg>', "edge-rtr");
    expect(html).not.toContain("var(--line)");
    expect(html).not.toContain("var(--ink)");
    expect(html).toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    expect(html).not.toMatch(/fonts\.(?:googleapis|gstatic)\.com/);
    expect(html).toContain("system-ui");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/cdn|unpkg|jsdelivr/i);
  });
});

describe("about engines and attribution", () => {
  it("shows installed Markmap and three.js versions and credits John Capobianco", () => {
    const markmap = JSON.parse(readFileSync(path.join(process.cwd(), "node_modules/@markmap/view/package.json"), "utf8")).version as string;
    // The three Markmap packages are pinned to one version.
    for (const name of ["core", "render"]) {
      expect(JSON.parse(readFileSync(path.join(process.cwd(), `node_modules/@markmap/${name}/package.json`), "utf8")).version).toBe(markmap);
    }
    const three = JSON.parse(readFileSync(path.join(process.cwd(), "node_modules/three/package.json"), "utf8")).version as string;
    expect(bundledMarkmapVersion()).toBe(markmap);
    expect(bundledThreeVersion()).toBe(three);
    const entries = bundledEngineEntries();
    expect(entries.map((entry) => entry.term)).toEqual(expect.arrayContaining(["Engine", "Markmap", "Three.js"]));
    expect(entries.find((entry) => entry.term === "Markmap")?.label).toBe(`Markmap ${markmap}`);
    expect(entries.find((entry) => entry.term === "Markmap")?.href).toBe(`https://www.npmjs.com/package/@markmap/view/v/${markmap}`);
    expect(markmapEngineReleaseUrl("not a version")).toBeNull();
    expect(entries.find((entry) => entry.term === "Three.js")?.label).toBe(`Three.js ${three}`);
    const html = renderToStaticMarkup(
      createElement(AboutSummary, {
        status: {
          enabled: true,
          automatic: true,
          includePrerelease: false,
          installKind: "git",
          currentVersion: "2.6.9",
          codename: "Quadrant",
          commit: null,
          phase: "current",
          updateAvailable: false,
          skipped: false,
          dismissed: false,
          skippedVersions: [],
          latest: null,
          checkedAt: null,
          error: null,
          canApply: false,
          matchesLatest: true,
          docker: null,
        },
        actionError: null,
      }),
    );
    expect(html).toContain("John Capobianco");
    expect(html).toContain("Config explorer inspired by");
    expect(html).toContain("https://ca.linkedin.com/in/john-capobianco-644a1515");
    expect(html).toContain("https://github.com/automateyournetwork/mind_nmap");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    const source = readFileSync(path.join(process.cwd(), "src/pages/ConfigExplorerPage.tsx"), "utf8");
    expect(source).not.toMatch(/\balert\s*\(|\bconfirm\s*\(|\bprompt\s*\(/);
    expect(source).not.toMatch(/unpkg|jsdelivr|cdn\.jsdelivr/);
  });
});
