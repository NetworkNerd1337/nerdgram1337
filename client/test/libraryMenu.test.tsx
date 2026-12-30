/**
 * @vitest-environment happy-dom
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { BookmarksDialog } from "../src/components/BookmarksDialog";
import { PaletteContext } from "../src/components/commandPaletteContext";
import { FolderTree } from "../src/components/FolderTree";
import { LibraryActionsHost } from "../src/components/LibraryActionsHost";
import { RecentDialog } from "../src/components/RecentDialog";
import { TrashList } from "../src/components/TrashList";
import { DashboardPage } from "../src/pages/DashboardPage";
import { EditorsPage } from "../src/pages/EditorsPage";
import { HealthPage } from "../src/pages/HealthPage";
import { readRecent, writeRecent } from "../src/lib/recent";
import type { TrashItem, TreeNode } from "../src/types";
import { menuItem, menuLabels, openMore, pickFromMore, rightClick } from "./libraryMenuHelp";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const calls = vi.hoisted(() => ({
  rename: vi.fn(),
  move: vi.fn(),
  duplicate: vi.fn(),
  delete: vi.fn(),
  trash: vi.fn(),
  toggleFavorite: vi.fn(),
  tree: vi.fn(),
}));

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  const lint = { ruleId: "duplicate-id", severity: "warning", line: 2, message: "A is defined again." };
  return {
    ...actual,
    api: {
      ...actual.api,
      ...calls,
      bookmarks: async () => ({ folders: [], items: [{ path: "Core.mmd", folderId: null }] }),
      setBookmarks: async (value: unknown) => value,
      doctor: async () => ({ ok: true, status: "ok", issues: [], writable: true, caseInsensitive: false }),
      diagramMeta: async () => ({ diagrams: [] }),
      tags: async () => ({ tags: [] }),
      diagramLintSummary: async () => ({ status: "ready", diagrams: [], checked: 0 }),
      diagramLint: async () => ({
        checked: 1,
        relinted: 1,
        durationMs: 1,
        cachedAt: "2026-12-22T00:00:00.000Z",
        diagrams: [{ path: "Core.mmd", diagnostics: [lint] }],
        unreadable: [],
        muted: ["Quiet.mmd"],
      }),
      editors: async () => ({
        editors: [
          { path: "Lab/Edge.cablemap.json", instanceId: "one", instanceName: "Lab server", hostname: "", appVersion: "3.5.1", acquiredAt: "2026-12-22T00:00:00.000Z", stale: false },
        ],
      }),
      thumbnail: async (path: string) => ({ hit: false, path, cacheKey: "k", mtimeMs: 1 }),
      readFile: async (path: string) => ({ path, content: "flowchart LR\n  A[One]\n", mtimeMs: 1, hash: "abc" }),
      listCableMaps: async () => ({ maps: [] }),
      listCircuitInventories: async () => ({ inventories: [] }),
      listRunbooks: async () => ({ runbooks: [] }),
      listRackElevations: async () => ({ elevations: [] }),
      listIpPlans: async () => ({ plans: [] }),
      listSites: async () => ({ sites: [] }),
    },
  };
});

vi.mock("../src/lib/mermaidRender", () => ({
  renderMermaid: vi.fn(async () => ({ svg: "<svg></svg>", id: "ok" })),
}));

const file = (path: string): TreeNode => ({ name: path.split("/").pop() ?? path, path, type: "file", mtimeMs: 1 });
const library: TreeNode[] = [
  { name: "Lab", path: "Lab", type: "folder", mtimeMs: 1, children: [file("Lab/Branch.mmd")] },
  file("Core.mmd"),
  file("Edge.mmd"),
];

const FILE_ACTIONS = ["Open", "Open in new tab", "Present", "Bookmark", "Share", "Add to site package", "Rename", "Move to folder", "Duplicate", "Delete"];
const BOOKMARKED = FILE_ACTIONS.map((label) => (label === "Bookmark" ? "Remove bookmark" : label));
const FOLDER_ACTIONS = ["Open", "Open in new tab", "New diagram here", "Rename", "Move to folder", "Duplicate", "Delete"];

let root: Root | null = null;
let where = "";

function Where() {
  const location = useLocation();
  where = `${location.pathname}${location.search}`;
  return null;
}

async function flush() {
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function render(node: ReactNode, at = "/") {
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[at]}>
        <PaletteContext.Provider value={{ setHost: () => undefined, openPalette: () => undefined }}>
          <LibraryActionsHost>{node}</LibraryActionsHost>
          <Where />
        </PaletteContext.Provider>
      </MemoryRouter>,
    );
  });
  await flush();
}

function key(name: string) {
  const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true });
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event));
}

/** The same item opens the same menu from right-click and from ⋮. */
function expectMenu(row: Element | null | undefined, labels: string[]) {
  expect(row).toBeTruthy();
  const event = rightClick(row ?? null);
  expect(event.defaultPrevented).toBe(true);
  expect(menuLabels()).toEqual(labels);
  key("Escape");
  expect(document.querySelector(".library-menu")).toBeNull();
  openMore(row ?? null);
  expect(menuLabels()).toEqual(labels);
  key("Escape");
}

const tree = () => (
  <FolderTree nodes={library} currentPath="" onSelectFolder={() => undefined} bookmarked={new Set(["Core.mmd"])} />
);
const treeRow = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.closest(".tree-row");

describe("file and folder menu", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", undefined);
    localStorage.clear();
    for (const call of Object.values(calls)) call.mockReset();
    calls.tree.mockResolvedValue({ tree: library });
    calls.trash.mockResolvedValue({ items: [] });
    calls.rename.mockImplementation(async (_from: string, to: string) => ({ path: to }));
    calls.duplicate.mockResolvedValue({ path: "Core (copy).mmd", type: "file" });
    calls.toggleFavorite.mockResolvedValue({ favorites: [], favorited: false });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("opens on dashboard cards, rows, and folders", async () => {
    await render(<DashboardPage />);
    expectMenu(document.querySelector("article[data-path='Core.mmd']"), BOOKMARKED);
    expectMenu(document.querySelector("article[data-path='Edge.mmd']"), FILE_ACTIONS);
    expectMenu(document.querySelector("article[data-path='Lab']"), FOLDER_ACTIONS);
    act(() => [...document.querySelectorAll("button")].find((button) => button.textContent === "List")?.click());
    expectMenu(document.querySelector(".list-row[data-path='Edge.mmd']"), FILE_ACTIONS);
  });

  it("opens in the sidebar tree, and the root offers no change", async () => {
    await render(tree());
    expectMenu(treeRow("folder-link-Lab"), FOLDER_ACTIONS);
    expectMenu(treeRow("diagram-link-Core.mmd"), BOOKMARKED);
    expectMenu(treeRow("diagram-link-Edge.mmd"), FILE_ACTIONS);
    expectMenu(treeRow("library-root"), ["Open", "Open in new tab", "New diagram here"]);
    pickFromMore("New diagram here", treeRow("folder-link-Lab") ?? null);
    expect(where).toBe("/?folder=Lab&new=diagram");
  });

  it("opens in Recent, and Remove from Recent removes only the entry", async () => {
    const onRemove = vi.fn();
    await render(
      <RecentDialog recent={[{ path: "Edge.mmd", at: 1 }]} onClear={() => undefined} onRemove={onRemove} onClose={() => undefined} />,
    );
    expectMenu(document.querySelector(".recent-row"), [...FILE_ACTIONS, "Remove from Recent"]);
    pickFromMore("Remove from Recent", document.querySelector(".recent-row"));
    expect(onRemove).toHaveBeenCalledWith("Edge.mmd");
    expect(calls.delete).not.toHaveBeenCalled();
  });

  it("opens in Bookmarks, and leaves a missing file to Actions", async () => {
    await render(
      <BookmarksDialog
        bookmarks={{ folders: [], items: [{ path: "Core.mmd", folderId: null }, { path: "Gone.mmd", folderId: null }] }}
        knownPaths={new Set(["Core.mmd"])}
        onChange={() => undefined}
        onClose={() => undefined}
      />,
    );
    expectMenu(document.querySelector("[data-bookmark-path='Core.mmd']"), BOOKMARKED);
    const missing = document.querySelector("[data-bookmark-path='Gone.mmd']");
    expect(rightClick(missing).defaultPrevented).toBe(false);
    expect(missing?.querySelector(".library-more")).toBeNull();
  });

  it("opens in Diagram health and Who's editing", async () => {
    await render(<HealthPage />, "/health");
    expectMenu(document.querySelector(".health-group"), BOOKMARKED);
    expectMenu(document.querySelector(".health-muted-file"), FILE_ACTIONS);
    act(() => root?.unmount());
    document.body.innerHTML = "";
    await render(<EditorsPage />, "/editing");
    expectMenu(document.querySelector(".editors-table tbody tr"), FILE_ACTIONS);
  });

  it("offers Restore and Delete permanently in Trash", async () => {
    const onRestore = vi.fn();
    const onPurge = vi.fn();
    const item = { id: "t1", name: "Old", originalPath: "Old.mmd", type: "file", deletedAt: "2026-12-20T00:00:00.000Z" } as TrashItem;
    await render(
      <TrashList items={[item]} tree={library} onRestore={onRestore} onPurge={onPurge} onRestoreMany={async () => ({ restored: [], skipped: [], failed: [] }) as never} onPurgeMany={async () => undefined} />,
    );
    rightClick(document.querySelector(".trash-row"));
    expect(menuLabels()).toEqual(["Restore", "Delete permanently"]);
    act(() => menuItem("Restore")?.click());
    expect(onRestore).toHaveBeenCalledWith("t1");
  });

  it("acts on every selected item, and on one item outside the selection", async () => {
    await render(<DashboardPage />);
    const card = (path: string) => document.querySelector(`article[data-path='${path}']`);
    for (const path of ["Core.mmd", "Lab"]) {
      act(() => void card(path)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })));
    }
    act(() => void card("Lab")?.querySelector(".folder-open")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })));
    expect(where).toBe("/");
    act(() => void card("Lab")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })));
    rightClick(card("Core.mmd"));
    expect(document.querySelector(".library-menu-title")?.textContent).toBe("2 selected");
    expect(menuLabels()).toEqual(["Move to folder", "Tag", "Add to site package", "Move to trash", "Clear selection"]);
    rightClick(card("Edge.mmd"));
    expect(document.querySelectorAll(".library-menu")).toHaveLength(1);
    expect(menuLabels()).toEqual(FILE_ACTIONS);
  });

  it("leaves the browser's menu alone off an item, in a text box, and with Shift", async () => {
    await render(<DashboardPage />);
    expect(rightClick(document.querySelector("main")).defaultPrevented).toBe(false);
    expect(rightClick(document.querySelector("#diagram-search")).defaultPrevented).toBe(false);
    expect(rightClick(document.querySelector(".toolbar")).defaultPrevented).toBe(false);
    expect(rightClick(document.querySelector("article[data-path='Core.mmd']"), { shiftKey: true }).defaultPrevented).toBe(false);
    expect(document.querySelector(".library-menu")).toBeNull();
  });

  it("works from the keyboard and returns the focus", async () => {
    await render(tree());
    const link = document.querySelector<HTMLElement>("[data-testid='diagram-link-Edge.mmd']");
    act(() => link?.focus());
    // The Menu key and Shift+F10 send contextmenu with no right button.
    rightClick(link, { button: 0, shiftKey: true, clientX: 0, clientY: 0 });
    expect(document.activeElement?.textContent).toBe("Open");
    key("ArrowUp");
    expect(document.activeElement?.textContent).toBe("Delete");
    key("ArrowDown");
    expect(document.activeElement?.textContent).toBe("Open");
    key("r");
    expect(document.activeElement?.textContent).toBe("Rename");
    key("Escape");
    expect(document.querySelector(".library-menu")).toBeNull();
    expect(document.activeElement).toBe(link);
  });

  it("closes when its own button is clicked again", async () => {
    await render(tree());
    const row = treeRow("folder-link-Lab") ?? null;
    openMore(row);
    expect(row?.querySelector(".library-more")?.getAttribute("aria-expanded")).toBe("true");
    openMore(row);
    expect(document.querySelector(".library-menu")).toBeNull();
    expect(row?.querySelector(".library-more")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("renames from the sidebar, keeps a refusal in the dialog, and offers Undo", async () => {
    calls.rename.mockRejectedValueOnce(new ApiError(409, { error: "That name is already taken.", code: "collision" }));
    const recent = () => readRecent(localStorage).map((entry) => entry.path);
    writeRecent(localStorage, [{ path: "Edge.mmd", at: 1 }]);
    await render(tree());
    pickFromMore("Rename", treeRow("diagram-link-Edge.mmd") ?? null);
    const input = document.querySelector<HTMLInputElement>("#name-input");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Site");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirm = () => document.querySelector<HTMLButtonElement>(".modal button[type='submit']");
    act(() => confirm()?.click());
    await flush();
    expect(document.querySelector(".modal [role='alert']")?.textContent).toBe("That name is already taken.");
    act(() => confirm()?.click());
    await flush();
    expect(document.querySelector(".modal")).toBeNull();
    expect(calls.rename).toHaveBeenLastCalledWith("Edge.mmd", "Site.mmd");
    expect(document.querySelector(".toast")?.textContent).toContain('Renamed to "Site".');
    expect(recent()).toEqual(["Site.mmd"]);
    act(() => [...document.querySelectorAll("button")].find((button) => button.textContent === "Undo")?.click());
    await flush();
    expect(calls.rename).toHaveBeenLastCalledWith("Site.mmd", "Edge.mmd", undefined);
    expect(recent()).toEqual(["Edge.mmd"]);
  });

  it("asks before a delete, and says when the file is open in an editor", async () => {
    calls.delete.mockRejectedValue(new ApiError(423, { error: "locked", code: "locked" }));
    await render(tree());
    pickFromMore("Delete", treeRow("diagram-link-Edge.mmd") ?? null);
    await flush();
    expect(calls.delete).not.toHaveBeenCalled();
    act(() => document.querySelector<HTMLButtonElement>("[data-confirm-accept]")?.click());
    await flush();
    expect(calls.delete).toHaveBeenCalledWith("Edge.mmd", false, undefined);
    expect(document.querySelector(".toast")?.textContent).toContain("open in an editor");
  });

  it("closes only the top dialog with Escape", async () => {
    const onClose = vi.fn();
    await render(<RecentDialog recent={[{ path: "Edge.mmd", at: 1 }]} onClear={() => undefined} onRemove={() => undefined} onClose={onClose} />);
    pickFromMore("Rename", document.querySelector(".recent-row"));
    expect(document.querySelectorAll(".modal")).toHaveLength(2);
    key("Escape");
    expect(document.querySelectorAll(".modal")).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    key("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("follows the open folder when the sidebar renames it", async () => {
    await render(<DashboardPage />, "/?folder=Lab");
    calls.tree.mockResolvedValue({ tree: [{ ...library[0]!, name: "Field", path: "Field", children: [file("Field/Branch.mmd")] }] });
    pickFromMore("Rename", treeRow("folder-link-Lab") ?? null);
    const input = document.querySelector<HTMLInputElement>("#name-input");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "Field");
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => document.querySelector<HTMLButtonElement>(".modal button[type='submit']")?.click());
    await flush();
    expect(where).toBe("/?folder=Field");
    calls.tree.mockResolvedValue({ tree: library });
    act(() => [...document.querySelectorAll("button")].find((button) => button.textContent === "Undo")?.click());
    await flush();
    expect(where).toBe("/?folder=Lab");
  });
});
