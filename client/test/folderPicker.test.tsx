/**
 * @vitest-environment happy-dom
 */
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { FolderPicker } from "../src/components/FolderPicker";
import { folderAncestors, moveFolderTree, visibleFolderRows } from "../src/lib/folderPickerTree";
import type { TreeNode } from "../src/types";

const folder = (path: string, children: TreeNode[] = []): TreeNode => ({
  name: path.split("/").at(-1)!,
  path,
  type: "folder",
  mtimeMs: 0,
  children,
});
const file = (path: string): TreeNode => ({ name: path.split("/").at(-1)!, path, type: "file", mtimeMs: 0 });

const tree: TreeNode[] = [
  folder("Remote Sites", [
    folder("Remote Sites/Tier 1 Sites", [folder("Remote Sites/Tier 1 Sites/Alabama"), file("Remote Sites/Tier 1 Sites/HQ.mmd")]),
    folder("Remote Sites/Tier 2 Sites"),
  ]),
  folder("Lab", [file("Lab/Bench.mmd")]),
  file("Welcome.mmd"),
];

describe("folder tree rows", () => {
  it("lists the parent folders of a path", () => {
    expect(folderAncestors("")).toEqual([]);
    expect(folderAncestors("Lab")).toEqual([]);
    expect(folderAncestors("Remote Sites/Tier 1 Sites/Alabama")).toEqual(["Remote Sites", "Remote Sites/Tier 1 Sites"]);
  });

  it("shows Workspace root and the top-level folders when nothing is open", () => {
    const rows = visibleFolderRows(tree, new Set());
    expect(rows.map((row) => row.path)).toEqual(["", "Remote Sites", "Lab"]);
    expect(rows[1]).toMatchObject({ hasChildren: true, expanded: false, depth: 1 });
    // A folder with only files has no chevron.
    expect(rows[2]).toMatchObject({ hasChildren: false, expanded: false });
  });

  it("moves with the arrow keys, Home, and End", () => {
    const expanded = new Set<string>();
    const rows = visibleFolderRows(tree, expanded);
    expect(moveFolderTree(rows, 0, "ArrowDown", expanded).index).toBe(1);
    expect(moveFolderTree(rows, 2, "ArrowDown", expanded).index).toBe(2);
    expect(moveFolderTree(rows, 0, "ArrowUp", expanded).index).toBe(0);
    expect(moveFolderTree(rows, 1, "End", expanded).index).toBe(2);
    expect(moveFolderTree(rows, 2, "Home", expanded).index).toBe(0);
  });

  it("opens with Right, steps in with Right, closes with Left, and steps to the parent with Left", () => {
    let expanded = new Set<string>();
    let rows = visibleFolderRows(tree, expanded);
    let move = moveFolderTree(rows, 1, "ArrowRight", expanded);
    expect(move.index).toBe(1);
    expect([...move.expanded]).toEqual(["Remote Sites"]);
    expanded = move.expanded;
    rows = visibleFolderRows(tree, expanded);
    move = moveFolderTree(rows, 1, "ArrowRight", expanded);
    expect(rows[move.index].path).toBe("Remote Sites/Tier 1 Sites");
    move = moveFolderTree(rows, move.index, "ArrowLeft", expanded);
    expect(rows[move.index].path).toBe("Remote Sites");
    move = moveFolderTree(rows, move.index, "ArrowLeft", expanded);
    expect(move.expanded.has("Remote Sites")).toBe(false);
    // From a closed top-level folder, Left goes to Workspace root.
    move = moveFolderTree(visibleFolderRows(tree, move.expanded), 1, "ArrowLeft", move.expanded);
    expect(move.index).toBe(0);
  });
});

describe("FolderPicker", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  let chosen: string[] = [];

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    chosen = [];
  });

  function Harness({ initial, refuse }: { initial: string; refuse?: string }) {
    const [value, setValue] = useState(initial);
    return createElement(FolderPicker, {
      tree,
      value,
      onChange: (path: string) => {
        chosen.push(path);
        setValue(path);
      },
      disabledReason: refuse ? (path: string) => (path === refuse || path.startsWith(`${refuse}/`) ? "Not here" : null) : undefined,
    });
  }

  function mount(initial = "", refuse?: string) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root!.render(createElement(Harness, { initial, refuse })));
  }

  const items = () => [...document.querySelectorAll<HTMLButtonElement>("[role='treeitem']")];
  const paths = () => items().map((item) => item.dataset.path);
  const item = (path: string) => document.querySelector<HTMLButtonElement>(`[role='treeitem'][data-path='${path}']`)!;
  const press = (key: string) =>
    act(() => {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });

  it("is a tree that starts with Workspace root and the top-level folders", () => {
    mount();
    const box = document.querySelector("[role='tree']");
    expect(box?.getAttribute("aria-label")).toBe("Destination folder");
    expect(box?.classList.contains("folder-picker")).toBe(true);
    expect(paths()).toEqual(["", "Remote Sites", "Lab"]);
    expect(item("").textContent).toContain("Workspace root");
    expect(item("").getAttribute("aria-selected")).toBe("true");
    expect(item("Remote Sites").getAttribute("aria-expanded")).toBe("false");
    expect(item("Lab").hasAttribute("aria-expanded")).toBe(false);
    expect(item("Remote Sites").querySelector(".link-tree-chevron")).not.toBeNull();
    expect(item("Lab").querySelector(".link-tree-chevron-spacer")).not.toBeNull();
    expect(item("Lab").querySelector(".folder-glyph")).not.toBeNull();
    // One row is in the tab order.
    expect(items().filter((row) => row.tabIndex === 0)).toHaveLength(1);
  });

  it("opens and closes a folder with its chevron without choosing it", () => {
    mount();
    act(() => item("Remote Sites").querySelector<HTMLElement>(".link-tree-chevron")!.click());
    expect(paths()).toEqual(["", "Remote Sites", "Remote Sites/Tier 1 Sites", "Remote Sites/Tier 2 Sites", "Lab"]);
    expect(item("Remote Sites").getAttribute("aria-expanded")).toBe("true");
    expect(chosen).toEqual([]);
    act(() => item("Remote Sites").querySelector<HTMLElement>(".link-tree-chevron")!.click());
    expect(paths()).toEqual(["", "Remote Sites", "Lab"]);
    expect(chosen).toEqual([]);
  });

  it("chooses a folder when its name is clicked", () => {
    mount();
    act(() => item("Lab").querySelector<HTMLElement>(".link-tree-label")!.click());
    expect(chosen).toEqual(["Lab"]);
    expect(item("Lab").getAttribute("aria-selected")).toBe("true");
    expect(item("Lab").classList.contains("selected")).toBe(true);
  });

  it("shows the path down to a nested chosen folder", () => {
    mount("Remote Sites/Tier 1 Sites/Alabama");
    expect(paths()).toEqual([
      "",
      "Remote Sites",
      "Remote Sites/Tier 1 Sites",
      "Remote Sites/Tier 1 Sites/Alabama",
      "Remote Sites/Tier 2 Sites",
      "Lab",
    ]);
    const alabama = item("Remote Sites/Tier 1 Sites/Alabama");
    expect(alabama.getAttribute("aria-selected")).toBe("true");
    expect(alabama.getAttribute("aria-level")).toBe("4");
    expect(alabama.tabIndex).toBe(0);
  });

  it("moves, opens, and closes with the keyboard, choosing each folder it moves to", () => {
    mount();
    act(() => item("").focus());
    press("ArrowDown");
    expect(document.activeElement).toBe(item("Remote Sites"));
    expect(chosen).toEqual(["Remote Sites"]);
    press("ArrowRight");
    expect(item("Remote Sites").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(item("Remote Sites"));
    press("ArrowRight");
    expect(document.activeElement).toBe(item("Remote Sites/Tier 1 Sites"));
    press("ArrowLeft");
    expect(document.activeElement).toBe(item("Remote Sites"));
    press("ArrowLeft");
    expect(item("Remote Sites").getAttribute("aria-expanded")).toBe("false");
    press("End");
    expect(document.activeElement).toBe(item("Lab"));
    press("Home");
    expect(document.activeElement).toBe(item(""));
    expect(chosen).toEqual(["Remote Sites", "Remote Sites/Tier 1 Sites", "Remote Sites", "Lab", ""]);
  });

  it("keeps refused folders visible with their reason, and does not choose them", () => {
    mount("", "Remote Sites");
    const refused = item("Remote Sites");
    expect(refused.getAttribute("aria-disabled")).toBe("true");
    expect(refused.classList.contains("is-disabled")).toBe(true);
    expect(refused.querySelector(".picker-reason")?.textContent).toBe("Not here");
    act(() => refused.querySelector<HTMLElement>(".link-tree-label")!.click());
    expect(chosen).toEqual([]);
    // It still opens, and the keyboard can pass through it without choosing it.
    act(() => refused.querySelector<HTMLElement>(".link-tree-chevron")!.click());
    expect(item("Remote Sites/Tier 1 Sites").getAttribute("aria-disabled")).toBe("true");
    act(() => item("").focus());
    press("ArrowDown");
    expect(document.activeElement).toBe(refused);
    expect(chosen).toEqual([]);
  });
});
