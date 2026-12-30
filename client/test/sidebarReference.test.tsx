/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

// The sidebar loads the Trash count itself on pages that do not pass one.
vi.mock("../src/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api")>();
  return { ...actual, api: { ...actual.api, trash: async () => ({ items: [] }) } };
});
vi.mock("../src/components/CommandPalette", () => ({
  CommandsButton: () => <button type="button">Commands</button>,
}));

import { Sidebar } from "../src/components/Sidebar";
import { EMPTY_BOOKMARKS } from "../src/lib/bookmarks";
import { builtinCommands } from "../src/lib/builtinCommands";

describe("sidebar syntax reference", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  it("puts Syntax reference in Your space after Diagram health and drops Reference", () => {
    act(() => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      root.render(
        <MemoryRouter>
          <Sidebar
            tree={[]}
            bookmarks={EMPTY_BOOKMARKS}
            onBookmarks={() => undefined}
            knownPaths={new Set()}
            recent={[]}
            onClearRecent={() => undefined}
            onRemoveRecent={() => undefined}
            attentionCount={null}
            currentFolder=""
            search=""
            onSearch={() => undefined}
            onSelectFolder={() => undefined}
          />
        </MemoryRouter>,
      );
    });
    expect(document.querySelector(".nav-label")).toBeNull();
    expect(document.body.textContent).not.toContain("Commands");
    expect(document.querySelector("[aria-label='Navigation']")).toBeTruthy();
    expect(document.querySelector(".tree")).toBeNull();
    expect(document.querySelector("#folders-heading")).toBeNull();
    expect(document.querySelector(".sidebar-split")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Needs attention");
    const space = document.querySelector(".nav-section");
    const order = [...(space?.querySelectorAll(".nav-link, .sidebar-block-title") ?? [])].map((item) =>
      item.textContent?.replace(/\s+/g, " ").trim(),
    );
    expect(order).toEqual([
      "Workspace",
      "Dashboard",
      "Recent",
      "Bookmarks",
      "Template gallery",
      "Tools",
      "Cable map",
      "Circuit inventory",
      "Change runbook",
      "Rack elevation",
      "IP and VLAN plan",
      "Site package",
      "Config explorer",
      "Impact view",
      "Diagram health",
      "Who's editing",
    ]);
    const foot = document.querySelector(".sidebar-foot");
    expect([...(foot?.querySelectorAll(".nav-link") ?? [])].map((item) => item.textContent)).toEqual(["Syntax reference", "Settings", "Trash"]);
    expect(foot?.querySelector('a[href="/settings"]')).toBeTruthy();
    expect(document.querySelector('.nav-link[href^="/settings#"]')).toBeNull();
    const reference = foot?.querySelector('a[href="/reference"]');
    expect(reference?.getAttribute("target")).toBe("_blank");
    expect(reference?.textContent).toBe("Syntax reference");
    expect(space?.querySelector('button.nav-link.active')?.textContent).toBe("Dashboard");
    expect(document.querySelector(".attention-badge")).toBeNull();
    expect(document.querySelector('a[href="/health"]')?.getAttribute("aria-label")).toBe("Diagram health");
    expect(document.querySelector("#workspace-heading")?.classList.contains("sidebar-section-title")).toBe(true);
    expect(document.querySelector("#tools-heading")?.classList.contains("sidebar-section-title")).toBe(true);
    expect(document.querySelector("#workspace-heading")?.textContent).toBe("Workspace");
    const recent = [...document.querySelectorAll("button.nav-link")].find((item) => item.textContent === "Recent");
    const bookmarks = [...document.querySelectorAll("button.nav-link")].find((item) => item.textContent === "Bookmarks");
    expect(recent).toBeTruthy();
    expect(bookmarks).toBeTruthy();
    expect(recent?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(bookmarks?.getAttribute("aria-haspopup")).toBe("dialog");
    // Recent and Bookmarks are compact dialog entries now, not section titles.
    expect([...document.querySelectorAll(".sidebar-block-title")].map((item) => item.textContent)).toEqual([
      "Workspace",
      "Tools",
    ]);
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    const folders = /\.folders-word\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    const section = /\.sidebar-section-title\s*\{([^}]+)\}/.exec(css)?.[1] ?? "";
    for (const property of ["font-size: 0.72rem", "font-weight: 600", "letter-spacing: 0.08em", "text-transform: uppercase", "color: var(--accent)"]) {
      expect(folders).toContain(property);
      expect(section).toContain(property);
    }
    expect(css).not.toMatch(/\.sidebar-block-title\s*\{[^}]*text-transform/);
    expect(css).not.toMatch(/\.sidebar-block-title\s*\{[^}]*font-weight:\s*650/);
    expect(builtinCommands.find((command) => command.id === "nav.reference")?.title).toBe("Syntax reference");
  });

  it("highlights Settings, the gallery, and Syntax reference on those pages", () => {
    const renderAt = (href: string) => {
      act(() => {
        if (!root) {
          const host = document.createElement("div");
          document.body.appendChild(host);
          root = createRoot(host);
        }
        root.render(
          <MemoryRouter key={href} initialEntries={[href]}>
            <Sidebar
              tree={[]}
              bookmarks={EMPTY_BOOKMARKS}
              onBookmarks={() => undefined}
              knownPaths={new Set()}
              recent={[]}
              onClearRecent={() => undefined}
              onRemoveRecent={() => undefined}
              attentionCount={null}
              currentFolder=""
              search=""
              onSearch={() => undefined}
              onSelectFolder={() => undefined}
            />
          </MemoryRouter>,
        );
      });
    };
    renderAt("/settings");
    expect(document.querySelector('a[href="/settings"]')?.classList.contains("active")).toBe(true);
    expect(document.querySelector("button.nav-link.active")).toBeNull();
    renderAt("/templates");
    expect(document.querySelector('a[href="/templates"]')?.classList.contains("active")).toBe(true);
    renderAt("/reference");
    expect(document.querySelector('a[href="/reference"]')?.classList.contains("active")).toBe(true);
    const css = readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
    expect(css).toMatch(/\.palette ul button \{/);
    expect(css).not.toMatch(/^\.palette button \{/m);
  });

  it("shrinks a section to icons, keeps every link, and remembers it", () => {
    const show = () => {
      const host = document.createElement("div");
      document.body.appendChild(host);
      root = createRoot(host);
      act(() =>
        root?.render(
          <MemoryRouter>
            <Sidebar
              tree={[]}
              bookmarks={EMPTY_BOOKMARKS}
              onBookmarks={() => undefined}
              knownPaths={new Set()}
              recent={[]}
              onClearRecent={() => undefined}
              onRemoveRecent={() => undefined}
              attentionCount={null}
              currentFolder=""
              search=""
              onSearch={() => undefined}
              onSelectFolder={() => undefined}
            />
          </MemoryRouter>,
        ),
      );
    };
    const block = (id: string) => document.querySelector(`#${id}-heading`)!.closest(".sidebar-block")!;
    const names = () => [...block("tools").querySelectorAll(".nav-link")].map((item) => [item.textContent, item.getAttribute("title")]);
    show();
    const before = names();
    const toggle = () => block("tools").querySelector<HTMLButtonElement>('button[aria-label="Tools names"]')!;
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    act(() => toggle().click());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(block("tools").classList.contains("is-icons")).toBe(true);
    expect(block("workspace").classList.contains("is-icons")).toBe(false);
    expect(names()).toEqual(before);
    expect(before).toHaveLength(10);
    expect(before.every(([text, title]) => text === title)).toBe(true);
    act(() => root?.unmount());
    show();
    expect(block("tools").classList.contains("is-icons")).toBe(true);
    act(() => toggle().click());
    expect(block("tools").classList.contains("is-icons")).toBe(false);
  });

  it("shows a health count only when there is at least one issue", () => {
    const render = (attentionCount: number | null) => {
      act(() => {
        if (!root) {
          const host = document.createElement("div");
          document.body.appendChild(host);
          root = createRoot(host);
        }
        root.render(
          <MemoryRouter>
            <Sidebar
              tree={[]}
              bookmarks={EMPTY_BOOKMARKS}
              onBookmarks={() => undefined}
              knownPaths={new Set()}
              recent={[]}
              onClearRecent={() => undefined}
            onRemoveRecent={() => undefined}
              attentionCount={attentionCount}
              currentFolder=""
              search=""
              onSearch={() => undefined}
              onSelectFolder={() => undefined}
            />
          </MemoryRouter>,
        );
      });
    };
    render(0);
    const link = () => document.querySelector('a[href="/health"]');
    expect(link()?.textContent?.replace(/\s+/g, " ").trim()).toBe("Diagram health");
    expect(link()?.getAttribute("aria-label")).toBe("Diagram health");
    expect(document.querySelector(".attention-badge")).toBeNull();
    const quietHeight = link()?.getBoundingClientRect().height ?? 0;
    render(3);
    expect(link()?.textContent?.replace(/\s+/g, " ").trim()).toBe("Diagram health (3)");
    expect(link()?.getAttribute("aria-label")).toBe("Diagram health, 3 issues");
    expect(document.querySelector(".attention-badge")?.getAttribute("aria-hidden")).toBe("true");
    const loudHeight = link()?.getBoundingClientRect().height ?? 0;
    expect(loudHeight).toBe(quietHeight);
    render(0);
    expect(document.querySelector(".attention-badge")).toBeNull();
    expect(link()?.getAttribute("aria-label")).toBe("Diagram health");
  });
});
