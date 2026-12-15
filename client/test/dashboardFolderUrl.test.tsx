/**
 * @vitest-environment happy-dom
 */
import { act } from "react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { DashboardPage } from "../src/pages/DashboardPage";

const tree = vi.hoisted(() => vi.fn());
const bookmarks = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());
const diagramMeta = vi.hoisted(() => vi.fn());
const tags = vi.hoisted(() => vi.fn());
const diagramLintSummary = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      tree,
      bookmarks,
      trash,
      diagramMeta,
      tags,
      diagramLintSummary,
    },
  };
});

async function flush(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

describe("dashboard folder and trash addresses", () => {
  let root: Root | null = null;

  beforeEach(() => {
    tree.mockResolvedValue({
      tree: [{ name: "Closet", path: "Closet", type: "folder", mtimeMs: 1, children: [] }],
    });
    bookmarks.mockResolvedValue({ folders: [], items: [] });
    trash.mockResolvedValue({ items: [] });
    diagramMeta.mockResolvedValue({ diagrams: [] });
    tags.mockResolvedValue({ tags: [] });
    diagramLintSummary.mockResolvedValue({ status: "idle" });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function renderAt(entry: string): Promise<void> {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={[entry]}>
          <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
            <DashboardPage />
          </PaletteContext.Provider>
        </MemoryRouter>,
      );
    });
    await flush();
  }

  function heading(): string {
    return document.querySelector("h1")?.textContent ?? "";
  }

  it("points an empty Diagrams section at the template gallery", async () => {
    tree.mockResolvedValue({ tree: [] });
    await renderAt("/");
    const empty = [...document.querySelectorAll(".empty-state")].find((node) =>
      node.textContent?.startsWith("No diagrams here yet"),
    );
    expect(empty?.textContent).toBe(
      "No diagrams here yet. Create one, import a .mmd file, paste Mermaid markdown, or browse templates.",
    );
    const link = empty?.querySelector("a");
    expect(link?.textContent).toBe("templates");
    expect(link?.getAttribute("href")).toBe("/templates");
    expect(empty?.textContent).not.toContain("No diagrams with the selected tags.");
    expect(empty?.textContent).not.toContain("No layered diagrams here.");
  });

  it("opens the named folder when the address also asks for Trash", async () => {
    await renderAt("/?trash=1&folder=Closet");
    expect(heading()).toBe("Closet");
    expect(document.body.textContent).not.toContain("Empty trash");
  });

  it("opens Trash when the address asks for Trash and names no folder", async () => {
    await renderAt("/?trash=1");
    expect(heading()).toBe("Trash");
    expect(document.body.textContent).toContain("Empty trash");
  });

  it("opens Trash from the sidebar and drops the folder", async () => {
    await renderAt("/?folder=Closet");
    expect(heading()).toBe("Closet");
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === "Trash");
    await act(async () => {
      button?.click();
    });
    await flush();
    expect(heading()).toBe("Trash");
  });
});
