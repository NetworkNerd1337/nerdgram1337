/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { FolderTree } from "../src/components/FolderTree";
import { COLLAPSED_FOLDERS_KEY } from "../src/lib/folderTreeState";
import type { TreeNode } from "../src/types";

function folder(path: string, children: TreeNode[] = []): TreeNode {
  const name = path.split("/").pop() ?? path;
  return { name, path, type: "folder", mtimeMs: 0, children };
}

const tree: TreeNode[] = [
  folder("Field Sites", [
    folder("Field Sites/MTJ", [folder("Field Sites/MTJ/Racks")]),
    folder("Field Sites/Other"),
  ]),
  folder("Sites", [folder("Sites/Atlanta")]),
  folder("Loose"),
];

type CountProp = "cableCounts" | "circuitCounts" | "runbookCounts" | "rackCounts" | "ipPlanCounts" | "siteCounts";

describe("sidebar folder tree", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  const selected: string[] = [];

  beforeEach(() => {
    localStorage.clear();
    selected.length = 0;
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
    localStorage.clear();
  });

  async function render(currentPath = "") {
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(FolderTree, {
            nodes: tree,
            currentPath,
            onSelectFolder: (path: string) => {
              selected.push(path);
            },
          }),
        ),
      );
    });
  }

  function toggle(path: string): HTMLButtonElement {
    const element = document.querySelector(`[data-testid="folder-toggle-${CSS.escape(path)}"]`);
    if (!(element instanceof HTMLButtonElement)) throw new Error(`missing toggle ${path}`);
    return element;
  }

  async function renderNodes(nodes: TreeNode[], extras: { onNewFolder?: () => void } & Partial<Record<CountProp, ReadonlyMap<string, number>>> = {}) {
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(FolderTree, {
            nodes,
            currentPath: "",
            onSelectFolder: (path: string) => {
              selected.push(path);
            },
            ...extras,
          }),
        ),
      );
    });
  }

  it("hides the tree and the header when there are no folders, and brings them back", async () => {
    await renderNodes([]);
    expect(document.querySelector(".tree")).toBeNull();
    expect(document.querySelector("#folders-heading")).toBeNull();
    expect(document.querySelector(".folders-section")).toBeNull();

    await renderNodes([folder("Sites")]);
    expect(document.querySelector("#folders-heading")).toBeTruthy();
    expect(document.querySelector(".folders-count")?.textContent).toBe("1");
    expect(document.querySelector(".tree")).toBeTruthy();

    await renderNodes([]);
    expect(document.querySelector(".tree")).toBeNull();
    expect(document.querySelector("#folders-heading")).toBeNull();
  });

  it("remembers a collapsed folder section and offers New folder", async () => {
    const created: string[] = [];
    await renderNodes([folder("Sites"), folder("Examples")], {
      onNewFolder: () => created.push("new"),
    });
    expect(document.querySelector(".folders-count")?.textContent).toBe("2");
    const caret = document.querySelector(".folders-head .tree-chevron");
    expect(caret?.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      if (caret instanceof HTMLButtonElement) caret.click();
    });
    expect(document.querySelector(".tree")).toBeNull();
    expect(localStorage.getItem("nerdgram.sidebar.foldersOpen")).toBe("0");
    const add = document.querySelector(".folders-add");
    expect(add?.getAttribute("aria-label")).toBe("New folder");
    await act(async () => {
      if (add instanceof HTMLButtonElement) add.click();
    });
    expect(created).toEqual(["new"]);

    await act(async () => {
      root?.unmount();
    });
    root = createRoot(container!);
    await renderNodes([folder("Sites")]);
    expect(document.querySelector(".tree")).toBeNull();
    expect(document.querySelector(".folders-head .tree-chevron")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("toggles a folder with the chevron and leaves the name as the folder opener", async () => {
    await render();
    const heading = document.querySelector(".tree");
    expect(heading?.getAttribute("aria-labelledby")).toBe("folders-heading");
    expect(document.querySelector("#folders-heading")?.textContent).toContain("Folders");
    expect(document.querySelector(".folders-count")?.textContent).toBe("7");
    expect(document.querySelector(".nav-label")).toBeNull();
    const firstFolder = document.querySelector(".tree-level");
    expect(heading?.contains(firstFolder as Node)).toBe(true);
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[data-testid="folder-link-Field Sites/MTJ"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="folder-toggle-Loose"]')).toBeNull();
    expect(document.querySelectorAll(".tree-chevron-spacer").length).toBeGreaterThan(0);

    await act(async () => {
      toggle("Field Sites").click();
    });
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-testid="folder-link-Field Sites/MTJ"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]")).toContain("Field Sites");

    const name = document.querySelector('[data-testid="folder-link-Field Sites"]');
    if (!(name instanceof HTMLButtonElement)) throw new Error("folder name missing");
    expect(name.getAttribute("title")).toBe("Field Sites");
    expect(name.querySelector(".tree-label")?.textContent).toBe("Field Sites");
    await act(async () => {
      name.click();
    });
    expect(selected).toEqual(["Field Sites"]);
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("false");

    await act(async () => {
      toggle("Field Sites").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      toggle("Field Sites").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("false");
  });

  it("remembers collapsed folders across a reload", async () => {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(["Sites"]));
    await render();
    expect(document.querySelector('[data-testid="folder-link-Sites/Atlanta"]')).toBeNull();
    expect(toggle("Sites").getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-testid="folder-link-Field Sites/MTJ"]')).not.toBeNull();
  });

  it("collapse all keeps the active path open and expand all opens every folder", async () => {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(["Field Sites", "Field Sites/MTJ"]));
    await render("Field Sites/MTJ/Racks");
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("true");
    expect(toggle("Field Sites/MTJ").getAttribute("aria-expanded")).toBe("true");
    const active = document.querySelector('[data-testid="folder-link-Field Sites/MTJ/Racks"]');
    expect(active?.className).toContain("active");
    const stored = JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]") as string[];
    expect(stored).not.toContain("Field Sites");
    expect(stored).not.toContain("Field Sites/MTJ");

    const collapse = [...document.querySelectorAll("button")].find((button) => button.textContent === "Collapse all");
    if (!(collapse instanceof HTMLButtonElement)) throw new Error("Collapse all missing");
    await act(async () => {
      collapse.click();
    });
    expect(document.querySelector('[data-testid="folder-link-Sites/Atlanta"]')).toBeNull();
    expect(document.querySelector('[data-testid="folder-link-Field Sites/MTJ/Racks"]')).not.toBeNull();
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("true");
    expect(toggle("Sites").getAttribute("aria-expanded")).toBe("false");

    const expand = [...document.querySelectorAll("button")].find((button) => button.textContent === "Expand all");
    if (!(expand instanceof HTMLButtonElement)) throw new Error("Expand all missing");
    expect(expand.getAttribute("aria-disabled")).not.toBe("true");
    await act(async () => {
      expand.click();
    });
    expect(toggle("Sites").getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[data-testid="folder-link-Sites/Atlanta"]')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]")).toEqual([]);
    expect(expand.getAttribute("aria-disabled")).toBe("true");
  });

  it("toggles a folder that only holds a diagram, and keeps that closed", async () => {
    const nodes: TreeNode[] = [
      folder("Examples", [{ name: "Sequence.mmd", path: "Examples/Sequence.mmd", type: "file", mtimeMs: 0 }]),
      folder("Sites", [{ name: "Lab.mmd", path: "Sites/Lab.mmd", type: "file", mtimeMs: 0 }]),
    ];
    await renderNodes(nodes);
    expect(document.querySelector(".tree-fold-control")).not.toBeNull();
    expect(toggle("Examples").getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector('[data-testid="diagram-link-Examples/Sequence.mmd"]')).not.toBeNull();

    await act(async () => {
      toggle("Examples").click();
    });
    expect(toggle("Examples").getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-testid="diagram-link-Examples/Sequence.mmd"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]")).toContain("Examples");

    await act(async () => {
      toggle("Examples").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(toggle("Examples").getAttribute("aria-expanded")).toBe("true");
  });

  it("closes a branch you are inside when the caret is clicked", async () => {
    localStorage.setItem(COLLAPSED_FOLDERS_KEY, JSON.stringify(["Field Sites"]));
    await render("Field Sites/MTJ/Racks");
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      toggle("Field Sites").click();
    });
    expect(toggle("Field Sites").getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[data-testid="folder-link-Field Sites/MTJ"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]")).toContain("Field Sites");
  });

  it("opens the library top level from Root and drops there", async () => {
    const dropped: string[] = [];
    const over: string[] = [];
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          null,
          createElement(FolderTree, {
            nodes: tree,
            currentPath: "",
            onSelectFolder: (path: string) => {
              selected.push(path);
            },
            dropHighlight: { path: "", valid: true },
            onFolderDragOver: (path: string) => {
              over.push(path);
            },
            onFolderDrop: (path: string) => {
              dropped.push(path);
            },
          }),
        ),
      );
    });
    const rootItem = document.querySelector('[data-testid="library-root"]');
    if (!(rootItem instanceof HTMLButtonElement)) throw new Error("root missing");
    const expand = [...document.querySelectorAll("button")].find((button) => button.textContent === "Expand all");
    if (!(expand instanceof HTMLButtonElement)) throw new Error("Expand all missing");
    expect(expand.compareDocumentPosition(rootItem) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(rootItem.getAttribute("aria-label")).toBe("Root, diagram library top level");
    expect(rootItem.querySelector(".tree-label")?.textContent).toBe("Root");
    expect(rootItem.querySelector(".folder-glyph")).toBeTruthy();
    expect(rootItem.className).toContain("tree-item");
    expect(rootItem.className).toContain("active");
    expect(rootItem.className).toContain("drop-valid");
    expect(rootItem.getAttribute("draggable")).toBe("false");
    const row = rootItem.closest(".tree-row");
    expect(row?.querySelector("button")).toBe(rootItem);
    expect(row?.querySelector(".tree-chevron")?.getAttribute("aria-expanded")).toBe("true");
    expect(row?.textContent).not.toMatch(/Rename|Delete|Duplicate|Move/);
    const children = document.querySelector(".tree-children");
    expect(children?.querySelector('[data-testid="folder-link-Field Sites"]')).toBeTruthy();
    expect(children?.contains(rootItem)).toBe(false);

    rootItem.focus();
    expect(document.activeElement).toBe(rootItem);
    await act(async () => {
      rootItem.click();
    });
    expect(selected).toEqual([""]);

    const dragOver = new Event("dragover", { bubbles: true, cancelable: true });
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    for (const event of [dragOver, drop]) {
      Object.defineProperty(event, "dataTransfer", { value: { dropEffect: "move", types: [] } });
    }
    await act(async () => {
      rootItem.dispatchEvent(dragOver);
      rootItem.dispatchEvent(drop);
    });
    expect(over).toEqual([""]);
    expect(dropped).toEqual([""]);

    const collapse = [...document.querySelectorAll("button")].find((button) => button.textContent === "Collapse all");
    if (!(collapse instanceof HTMLButtonElement)) throw new Error("Collapse all missing");
    await act(async () => {
      collapse.click();
    });
    expect(document.querySelector('[data-testid="library-root"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="folder-link-Loose"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="folder-toggle-"]')).toBeNull();
    expect(JSON.parse(localStorage.getItem(COLLAPSED_FOLDERS_KEY) ?? "[]")).not.toContain("");
  });

  it("keeps a real folder named Root separate from the library top level", async () => {
    await renderNodes([folder("Root", [folder("Root/Lab")]), folder("Sites")]);
    const sentinel = document.querySelector('[data-testid="library-root"]');
    const named = document.querySelector('[data-testid="folder-link-Root"]');
    if (!(named instanceof HTMLButtonElement)) throw new Error("named root missing");
    expect(sentinel).toBeTruthy();
    expect(sentinel).not.toBe(named);
    expect(named.querySelector(".tree-label")?.textContent).toBe("Root");
    expect(document.querySelector('[data-testid="folder-toggle-Root"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="folder-link-Root/Lab"]')).toBeTruthy();
    await act(async () => {
      named.click();
    });
    expect(selected).toEqual(["Root"]);
  });

  it("does not highlight Root away from the dashboard", async () => {
    await act(async () => {
      root?.render(
        createElement(
          MemoryRouter,
          { initialEntries: ["/settings"] },
          createElement(FolderTree, {
            nodes: tree,
            currentPath: "",
            onSelectFolder: () => undefined,
          }),
        ),
      );
    });
    expect(document.querySelector('[data-testid="library-root"]')?.className).not.toContain("active");
  });

  it("counts cable maps on a folder that has them", async () => {
    const diagram = (itemPath: string): TreeNode => ({
      name: itemPath.split("/").pop() ?? itemPath,
      path: itemPath,
      type: "file",
      mtimeMs: 0,
    });
    await renderNodes([folder("Sites", [diagram("Sites/A.mmd"), diagram("Sites/B.mmd")])], {
      cableCounts: new Map([["Sites", 1]]),
    });
    expect(document.querySelector('[data-testid="folder-link-Sites"] .tree-count')?.textContent).toBe(
      "2 diagrams · 1 cable map",
    );
  });

  it.each<[CountProp, string]>([
    ["cableCounts", "1 cable map"],
    ["circuitCounts", "1 circuit inventory"],
    ["runbookCounts", "1 change runbook"],
    ["rackCounts", "1 rack elevation"],
    ["ipPlanCounts", "1 IP plan"],
    ["siteCounts", "1 site package"],
  ])("counts a folder that holds only what %s has", async (prop, label) => {
    await renderNodes([folder("Sites")], { [prop]: new Map([["Sites", 1]]) });
    expect(document.querySelector('[data-testid="folder-link-Sites"] .tree-count')?.textContent).toBe(`0 diagrams · ${label}`);
  });

  it("counts every document type in one folder", async () => {
    const one = new Map([["Sites", 1]]);
    await renderNodes([folder("Sites", [{ name: "A.mmd", path: "Sites/A.mmd", type: "file", mtimeMs: 0 }])], {
      cableCounts: one,
      circuitCounts: one,
      runbookCounts: one,
      rackCounts: one,
      ipPlanCounts: one,
      siteCounts: one,
    });
    expect(document.querySelector('[data-testid="folder-link-Sites"] .tree-count')?.textContent).toBe(
      "1 diagram · 1 cable map · 1 circuit inventory · 1 change runbook · 1 rack elevation · 1 IP plan · 1 site package",
    );
  });

  it("shows the line under every folder, and not under Root", async () => {
    await renderNodes([
      folder("Diagrams", [{ name: "A.mmd", path: "Diagrams/A.mmd", type: "file", mtimeMs: 0 }]),
      folder("Empty"),
      folder("Nested", [folder("Nested/Lab")]),
    ]);
    const line = (path: string) => document.querySelector(`[data-testid="folder-link-${path}"] .tree-count`)?.textContent;
    expect(line("Diagrams")).toBe("1 diagram");
    const button = document.querySelector('[data-testid="folder-link-Diagrams"]');
    expect(button?.getAttribute("aria-label")).toBe("Diagrams");
    expect(document.getElementById(button?.getAttribute("aria-describedby") ?? "")?.textContent).toBe("1 diagram");
    expect(line("Empty")).toBe("0 diagrams");
    expect(line("Nested")).toBe("0 diagrams · 1 folder");
    expect(line("Nested/Lab")).toBe("0 diagrams");
    expect(document.querySelector('[data-testid="library-root"] .tree-count')).toBeNull();
  });
});
