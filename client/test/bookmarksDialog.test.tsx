/**
 * @vitest-environment happy-dom
 */
if (typeof (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT === "undefined") {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
}
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import type { BookmarkState } from "../src/lib/bookmarks";
import { BookmarksDialog } from "../src/components/BookmarksDialog";

function renderBookmarksDialog(bookmarks: BookmarkState, onClose = vi.fn(), onChange = vi.fn()) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter initialEntries={["/"]}>
        <BookmarksDialog bookmarks={bookmarks} knownPaths={new Set()} onChange={onChange} onClose={onClose} />
      </MemoryRouter>
    );
  });
  return { container, root, onClose, onChange };
}

function setInputValue(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function clickNamed(label: string) {
  const button = [...document.querySelectorAll("button")].find((item) => item.textContent === label);
  act(() => button?.click());
  return button;
}

describe("BookmarksDialog", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("renders themed commands and a single Close button", () => {
    const bookmarks: BookmarkState = { folders: [], items: [] };
    ({ root } = renderBookmarksDialog(bookmarks));
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(document.querySelector(".modal h3")?.textContent).toBe("Bookmarks");
    expect(document.querySelector(".bookmark-dialog .sidebar-block-title")).toBeNull();
    expect(document.querySelector(".bookmark-dialog .tree-chevron")).toBeNull();
    expect(document.querySelector("button.bookmark-command")?.textContent).toBe("Manage");
    const footer = [...document.querySelectorAll(".modal-actions button")].map((item) => item.textContent);
    expect(footer).toEqual(["Close"]);
    expect(document.querySelector("form.sidebar-rename")).toBeNull();
    const source = readFileSync(join(process.cwd(), "src/components/BookmarksSection.tsx"), "utf8");
    expect(source).not.toMatch(/\b(alert|confirm|prompt)\s*\(/);
  });

  it("adds a folder from Add without closing or reloading", () => {
    const bookmarks: BookmarkState = { folders: [], items: [] };
    const onClose = vi.fn();
    const onChange = vi.fn();
    const href = window.location.href;
    ({ root } = renderBookmarksDialog(bookmarks, onClose, onChange));
    clickNamed("New folder");
    const input = document.querySelector<HTMLInputElement>("[aria-label='New bookmark folder name']");
    expect(input).toBeTruthy();
    act(() => setInputValue(input as HTMLInputElement, "Lab"));
    const add = [...document.querySelectorAll("button")].find((item) => item.textContent === "Add");
    expect(add?.getAttribute("type")).toBe("button");
    expect(add?.className).toContain("btn");
    act(() => add?.click());
    expect(onClose).not.toHaveBeenCalled();
    expect(window.location.href).toBe(href);
    expect(document.querySelector("[role='dialog']")).toBeTruthy();
    const next = onChange.mock.calls[0]?.[0] as BookmarkState;
    expect(next.folders.map((folder) => folder.name)).toEqual(["Lab"]);
  });

  it("adds a folder when Enter is pressed in the name field", () => {
    const onClose = vi.fn();
    const onChange = vi.fn();
    ({ root } = renderBookmarksDialog({ folders: [], items: [] }, onClose, onChange));
    clickNamed("New folder");
    const input = document.querySelector<HTMLInputElement>("[aria-label='New bookmark folder name']");
    act(() => setInputValue(input as HTMLInputElement, "Sites"));
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    act(() => input?.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as BookmarkState;
    expect(next.folders.map((folder) => folder.name)).toEqual(["Sites"]);
  });

  it("adds a subfolder and renames a folder without a reload", () => {
    const bookmarks: BookmarkState = { folders: [{ id: "lab", name: "Lab", parentId: null }], items: [] };
    const onChange = vi.fn();
    ({ root } = renderBookmarksDialog(bookmarks, vi.fn(), onChange));
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Actions for Lab']")?.click());
    const sub = document.querySelector<HTMLButtonElement>("[aria-label='New subfolder in Lab']");
    expect(sub?.className).toContain("bookmark-menu-item");
    act(() => sub?.click());
    const input = document.querySelector<HTMLInputElement>("[aria-label='New bookmark folder name']");
    act(() => {
      setInputValue(input as HTMLInputElement, "Rack");
      input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    const created = onChange.mock.calls.at(-1)?.[0] as BookmarkState;
    expect(created.folders.some((folder) => folder.name === "Rack" && folder.parentId === "lab")).toBe(true);

    const renameButton = () => document.querySelector<HTMLButtonElement>("[aria-label='Rename Lab']");
    if (!renameButton()) {
      act(() => document.querySelector<HTMLButtonElement>("[aria-label='Actions for Lab']")?.click());
    }
    act(() => renameButton()?.click());
    const rename = document.querySelector<HTMLInputElement>("[aria-label='Rename folder Lab']");
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    act(() => {
      setInputValue(rename as HTMLInputElement, "Closet");
      rename?.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    const renamed = onChange.mock.calls.at(-1)?.[0] as BookmarkState;
    expect(renamed.folders.some((folder) => folder.id === "lab" && folder.name === "Closet")).toBe(true);
  });

  it("closes the Actions menu on Escape and leaves the dialog open", () => {
    const onClose = vi.fn();
    ({ root } = renderBookmarksDialog(
      { folders: [{ id: "lab", name: "Lab", parentId: null }], items: [] },
      onClose,
    ));
    const actions = document.querySelector<HTMLButtonElement>("[aria-label='Actions for Lab']");
    act(() => actions?.click());
    expect(document.querySelector(".bookmark-actions-menu")).toBeTruthy();
    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(document.querySelector(".bookmark-actions-menu")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(actions);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows folders and New folder without the sidebar collapse", () => {
    localStorage.setItem("nerdgram.sidebar.bookmarksOpen", "0");
    ({ root } = renderBookmarksDialog({
      folders: [{ id: "lab", name: "Bob", parentId: null }],
      items: [
        { path: "Sites/Core.mmd", folderId: null },
        { path: "Sites/Edge.cablemap.json", folderId: "lab" },
      ],
    }));
    expect(document.querySelector(".bookmark-folder-chip")?.textContent).toContain("Bob");
    expect(document.querySelector(".bookmark-folder-chip .bookmark-kind")).toBeTruthy();
    expect(document.querySelector("[data-bookmark-path='Sites/Core.mmd'] .bookmark-kind.is-item")).toBeTruthy();
    expect(document.querySelector("[data-bookmark-path='Sites/Edge.cablemap.json'] .bookmark-kind.is-item")).toBeTruthy();
    expect(document.body.textContent).toContain("Bob");
    expect(document.body.textContent).toContain("Core");
    expect(document.querySelector("#bookmark-dialog-list")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Collapse bookmarks");
    expect(document.body.textContent).not.toContain("Expand bookmarks");
    expect(document.querySelector("[aria-label='Collapse Bob']")).toBeTruthy();
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "New folder")).toBe(true);
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "Manage")).toBe(true);
    localStorage.removeItem("nerdgram.sidebar.bookmarksOpen");
  });

  it("sizes New folder to its label and stacks Actions above the dialog", () => {
    const style = document.createElement("style");
    style.textContent = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    document.head.appendChild(style);
    ({ root } = renderBookmarksDialog({ folders: [{ id: "lab", name: "Bob", parentId: null }], items: [] }));
    const button = [...document.querySelectorAll("button")].find((item) => item.textContent === "New folder");
    expect(button?.className).toContain("btn");
    expect(button?.className).not.toContain("sidebar-action");
    const buttonStyle = button ? getComputedStyle(button) : null;
    expect(buttonStyle?.alignSelf).toBe("flex-start");
    expect(buttonStyle?.width === "auto" || buttonStyle?.width === "fit-content").toBe(true);
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Actions for Bob']")?.click());
    const menu = document.querySelector<HTMLElement>(".bookmark-actions-menu");
    const backdrop = document.querySelector(".modal-backdrop");
    expect(menu?.classList.contains("is-above-modal")).toBe(true);
    expect(Number(getComputedStyle(menu as Element).zIndex)).toBeGreaterThan(Number(getComputedStyle(backdrop as Element).zIndex));
    for (const theme of ["light", "dark"]) {
      document.documentElement.dataset.theme = theme;
      expect(Number(getComputedStyle(menu as Element).zIndex)).toBeGreaterThan(Number(getComputedStyle(backdrop as Element).zIndex));
      expect(getComputedStyle(button as Element).alignSelf).toBe("flex-start");
    }
    expect(Number.parseFloat(menu?.style.maxHeight ?? "")).toBeLessThanOrEqual(window.innerHeight);
    expect(Number.parseFloat(menu?.style.maxWidth ?? "")).toBeLessThanOrEqual(window.innerWidth);
  });

  it("shows the shared empty box only when the dialog has no bookmarks and no folders", () => {
    ({ root } = renderBookmarksDialog({ folders: [], items: [] }));
    const box = document.querySelector("#bookmark-dialog-list > .empty-state");
    expect(box?.className).toBe("empty-state dialog-empty-state");
    expect(box?.textContent).toBe("No bookmarks yet. Bookmark a diagram, cable map, circuit inventory, change runbook, rack elevation, IP and VLAN plan, or site package to see it here.");
    expect(document.querySelector(".sidebar-hint")).toBeNull();
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "New folder")).toBe(true);
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const rule = css.slice(css.indexOf(".recent-dialog .recent-dialog-scroll > .empty-state"), css.indexOf(".recent-row {"));
    expect(rule).toMatch(/\.empty-state\.dialog-empty-state[\s\S]*margin-bottom:\s*var\(--dialog-gap\)/);
    expect(rule).not.toMatch(/#[0-9a-fA-F]{3,8}|rgb\(/);
    const narrow = css.slice(css.indexOf(".modal.recent-dialog,\n  .modal.wide {"));
    expect(narrow.slice(0, 80)).toMatch(/width:\s*100%/);
  });

  it("keeps the folder tree when a folder has no bookmarks", () => {
    ({ root } = renderBookmarksDialog({
      folders: [{ id: "lab", name: "Lab", parentId: null }],
      items: [],
    }));
    expect(document.querySelector(".empty-state")).toBeNull();
    expect(document.querySelector(".sidebar-hint")).toBeNull();
    expect(document.querySelector(".bookmark-folder-chip")?.textContent).toContain("Lab");
    expect(document.querySelector("#bookmark-dialog-list .bookmark-drop-zone")).toBeTruthy();
  });

  it("adds a bookmark when a diagram is dropped on the empty dialog box", () => {
    const onChange = vi.fn();
    ({ root } = renderBookmarksDialog({ folders: [], items: [] }, vi.fn(), onChange));
    const box = document.querySelector("#bookmark-dialog-list > .empty-state");
    expect(box).toBeTruthy();
    const data = new Map<string, string>([
      ["application/x-nerdgram-path", JSON.stringify({ path: "Lab/Core.mmd", type: "file" })],
    ]);
    const transfer = {
      types: ["application/x-nerdgram-path"],
      getData: (type: string) => data.get(type) ?? "",
    };
    const list = document.getElementById("bookmark-dialog-list");
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    Object.defineProperty(over, "dataTransfer", { value: transfer });
    act(() => list?.dispatchEvent(over));
    expect(list?.className).toContain("is-drop-over");
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: transfer });
    act(() => box?.dispatchEvent(drop));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].items).toEqual([{ path: "Lab/Core.mmd", folderId: null }]);
  });

  it("refuses a duplicate folder name and explains it inline", () => {
    const onChange = vi.fn();
    ({ root } = renderBookmarksDialog(
      { folders: [{ id: "sites", name: "Sites", parentId: null }], items: [] },
      vi.fn(),
      onChange,
    ));
    clickNamed("New folder");
    const input = document.querySelector<HTMLInputElement>("[aria-label='New bookmark folder name']");
    act(() => setInputValue(input as HTMLInputElement, "  sites "));
    act(() => input?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector("[role='alert']")?.textContent).toBe("A folder named sites is already here.");
    act(() => root?.unmount());
    ({ root } = renderBookmarksDialog(
      {
        folders: [
          { id: "sites", name: "Sites", parentId: null },
          { id: "lab", name: "Lab", parentId: null },
        ],
        items: [],
      },
      vi.fn(),
      onChange,
    ));
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Actions for Lab']")?.click());
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Rename Lab']")?.click());
    const rename = document.querySelector<HTMLInputElement>("[aria-label='Rename folder Lab']");
    act(() => {
      setInputValue(rename as HTMLInputElement, "SITES");
      rename?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
    expect(document.querySelector("[role='alert']")?.textContent).toBe("A folder named SITES is already here.");
  });

  it("highlights only the empty box while a drop is over it", () => {
    ({ root } = renderBookmarksDialog({ folders: [], items: [] }));
    const list = document.getElementById("bookmark-dialog-list");
    const transfer = {
      types: ["application/x-nerdgram-path"],
      getData: () => JSON.stringify({ path: "Lab/Core.mmd", type: "file" }),
    };
    const over = new Event("dragover", { bubbles: true, cancelable: true });
    Object.defineProperty(over, "dataTransfer", { value: transfer });
    act(() => list?.dispatchEvent(over));
    expect(list?.className).toContain("is-drop-over");
    expect(list?.querySelector(".empty-state")).toBeTruthy();
    expect(list?.querySelector(".bookmark-insert")).toBeNull();
    const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");
    const dialogBody = css.slice(css.indexOf(".bookmark-dialog .sidebar-block-body {"));
    expect(dialogBody.slice(0, 180)).toMatch(/padding-left:\s*0/);
    const single = css.slice(css.indexOf(".bookmark-dialog .sidebar-block-body:has(> .dialog-empty-state) > .bookmark-drop-zone"));
    expect(single.slice(0, 220)).toMatch(/outline:\s*none/);
    expect(single.slice(0, 220)).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("closes the Actions menu after Up or Down and returns focus to that row", () => {
    ({ root } = renderBookmarksDialog({
      folders: [],
      items: [
        { path: "A.mmd", folderId: null },
        { path: "B.mmd", folderId: null },
      ],
    }));
    const actions = document.querySelector<HTMLButtonElement>("[aria-label='Actions for B']");
    act(() => actions?.click());
    expect(document.querySelector("[role='menu']")).toBeTruthy();
    act(() => document.querySelector<HTMLButtonElement>("[aria-label='Move B up']")?.click());
    expect(document.querySelector("[role='menu']")).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Actions for B");
  });

  it("keeps themed buttons in light and dark", () => {
    ({ root } = renderBookmarksDialog({ folders: [], items: [] }));
    for (const theme of ["light", "dark"]) {
      document.documentElement.dataset.theme = theme;
      const button = document.querySelector("button.bookmark-command");
      expect(button?.className).toContain("btn");
      expect(document.querySelector(".modal.bookmarks-dialog")).toBeTruthy();
    }
  });
});
