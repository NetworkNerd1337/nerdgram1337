/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkNodeDialog } from "../src/components/LinkNodeDialog";
import { searchDiagrams } from "../src/lib/diagramSearch";
import { filterLibraryTree, moveLinkTree, visibleLinkRows } from "../src/lib/linkLibraryTree";
import type { TreeNode } from "../src/types";

const tree: TreeNode[] = [
  {
    name: "Sites",
    path: "Sites",
    type: "folder",
    mtimeMs: 0,
    children: [
      { name: "Core.mmd", path: "Sites/Core.mmd", type: "file", mtimeMs: 0 },
      { name: "Access.mmd", path: "Sites/Access.mmd", type: "file", mtimeMs: 0 },
      { name: "WAN.mmd", path: "WAN.mmd", type: "file", mtimeMs: 0 },
    ],
  },
];

const hits = {
  "lab-core": [
    {
      path: "Sites/Core.mmd",
      name: "Core.mmd",
      title: "Core",
      rank: 2,
      field: "tag",
      element: null,
      label: "Tag",
      line: null,
      snippet: "lab-core",
      matchStart: 0,
      matchLength: 8,
    },
  ],
  "access-switch-42": [
    {
      path: "Sites/Access.mmd",
      name: "Access.mmd",
      title: null,
      rank: 4,
      field: "text",
      element: "node",
      label: "Node label",
      line: 2,
      snippet: "access-switch-42",
      matchStart: 0,
      matchLength: 16,
    },
  ],
};

describe("library tree", () => {
  it("filters to search hits and moves with the keyboard", () => {
    const nodes = filterLibraryTree(tree, new Set(["Sites/Access.mmd"]));
    const rows = visibleLinkRows(nodes, new Set(), "WAN.mmd");
    expect(rows.map((row) => row.path)).toEqual(["Sites", "Sites/Access.mmd"]);
    const down = moveLinkTree(rows, 0, "ArrowDown", new Set());
    expect(rows[down.index]?.path).toBe("Sites/Access.mmd");
    const picked = moveLinkTree(rows, down.index, "Enter", new Set());
    expect(picked.pick).toBe("Sites/Access.mmd");
    const current = moveLinkTree(visibleLinkRows(tree, new Set(), "WAN.mmd"), 0, "Enter", new Set());
    expect(current.pick).toBeNull();
    const rowsAll = visibleLinkRows(tree, new Set(), "Other.mmd");
    expect(moveLinkTree(rowsAll, rowsAll.length - 1, "Home", new Set()).index).toBe(0);
    expect(moveLinkTree(rowsAll, 0, "End", new Set()).index).toBe(rowsAll.length - 1);
  });
});

describe("Link to diagram search", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    vi.unstubAllGlobals();
  });

  it("uses the dashboard search and shows the same tag and text matches", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const parsed = new URL(String(url), "http://127.0.0.1");
      calls.push(`${parsed.pathname}?${parsed.searchParams.toString()}`);
      const query = parsed.searchParams.get("q") ?? "";
      const body = {
        query,
        truncated: false,
        hits: hits[query as keyof typeof hits] ?? [],
      };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    const dashboardTag = await searchDiagrams("lab-core");
    const pickerTag = await searchDiagrams("lab-core");
    expect(pickerTag.hits).toEqual(dashboardTag.hits);
    expect(dashboardTag.hits.map((hit) => hit.path)).toEqual(["Sites/Core.mmd"]);
    expect(dashboardTag.hits[0]?.field).toBe("tag");

    const dashboardText = await searchDiagrams("access-switch-42");
    const pickerText = await searchDiagrams("access-switch-42");
    expect(pickerText.hits).toEqual(dashboardText.hits);
    expect(dashboardText.hits[0]?.field).toBe("text");
    expect(calls.every((url) => url.startsWith("/api/search?") && !url.includes("names=1"))).toBe(true);

    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const chosen: string[] = [];
    await act(async () => {
      root?.render(
        createElement(LinkNodeDialog, {
          nodeId: "Atlanta",
          paths: [],
          currentPath: "WAN.mmd",
          libraryPath: "/data/diagrams",
          tree,
          onClose: () => undefined,
          onConfirm: (_node, path) => chosen.push(path),
        }),
      );
    });
    expect(host.textContent).toContain("Diagrams in this library");
    expect(host.textContent).toContain("Links work between diagrams in the same library.");
    const input = host.querySelector("input[aria-label='Find a diagram']");
    if (!(input instanceof HTMLInputElement)) throw new Error("finder missing");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    set?.call(input, "lab-core");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
    const items = [...host.querySelectorAll("[role='treeitem']")].map((item) => item.textContent);
    expect(items.some((text) => text?.includes("Core"))).toBe(true);
    expect(items.some((text) => text?.includes("Access"))).toBe(false);
    expect(calls.filter((url) => url.includes("q=lab-core")).length).toBeGreaterThan(0);
    expect(calls.filter((url) => url.includes("q=lab-core")).every((url) => !url.includes("names=1"))).toBe(true);
  });

  function renderPicker(nodeId: string) {
    const confirmed: { nodeId: string; path: string }[] = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        createElement(LinkNodeDialog, {
          nodeId,
          paths: [],
          currentPath: "Other.mmd",
          libraryPath: "/data/diagrams",
          tree: [
            {
              name: "Sites",
              path: "Sites",
              type: "folder",
              mtimeMs: 0,
              children: [
                { name: "Core.mmd", path: "Sites/Core.mmd", type: "file", mtimeMs: 0 },
                { name: "Access.mmd", path: "Sites/Access.mmd", type: "file", mtimeMs: 0 },
              ],
            },
          ],
          onClose: () => undefined,
          onConfirm: (id, path) => confirmed.push({ nodeId: id, path }),
        }),
      );
    });
    return confirmed;
  }

  function press(key: string) {
    const current = document.activeElement;
    if (!(current instanceof HTMLElement)) throw new Error("nothing focused");
    act(() => {
      current.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  }

  it("moves DOM focus to the tree row the arrow keys activate", () => {
    renderPicker("Atlanta");
    const items = () => [...(host?.querySelectorAll<HTMLButtonElement>("[role='treeitem']") ?? [])];
    act(() => items()[0]?.focus());
    press("ArrowDown");
    expect(document.activeElement).toBe(items()[1]);
    expect(items()[1]?.textContent).toContain("Core");
    expect(items()[1]?.tabIndex).toBe(0);
    expect(items()[0]?.tabIndex).toBe(-1);
    press("ArrowDown");
    expect(document.activeElement).toBe(items()[2]);
    expect(items()[2]?.textContent).toContain("Access");
    press("Home");
    expect(document.activeElement).toBe(items()[0]);
    expect(items()[0]?.textContent).toContain("Sites");
    press("End");
    expect(document.activeElement).toBe(items()[items().length - 1]);
  });

  it("closes from the node id, the search box, and the tree when Escape is pressed", () => {
    let closed = 0;
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        createElement(LinkNodeDialog, {
          nodeId: "Atlanta",
          paths: [],
          currentPath: "Other.mmd",
          libraryPath: "/data/diagrams",
          tree: [
            {
              name: "Sites",
              path: "Sites",
              type: "folder",
              mtimeMs: 0,
              children: [{ name: "Core.mmd", path: "Sites/Core.mmd", type: "file", mtimeMs: 0 }],
            },
          ],
          onClose: () => {
            closed += 1;
          },
          onConfirm: () => undefined,
        }),
      );
    });
    const nodeId = host.querySelector("input[aria-label='Node id']");
    const search = host.querySelector("input[aria-label='Find a diagram']");
    const row = host.querySelector("[role='treeitem']");
    if (!(nodeId instanceof HTMLElement) || !(search instanceof HTMLElement) || !(row instanceof HTMLElement)) {
      throw new Error("picker controls missing");
    }
    for (const control of [nodeId, search, row]) {
      act(() => {
        control.focus();
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
    }
    expect(closed).toBe(3);
  });

  it("inserts on the second Enter when the node id is already filled", () => {
    const confirmed = renderPicker("Atlanta");
    const items = () => [...(host?.querySelectorAll<HTMLButtonElement>("[role='treeitem']") ?? [])];
    act(() => items()[1]?.focus());
    press("Enter");
    expect(confirmed).toEqual([]);
    expect(items()[1]?.getAttribute("aria-selected")).toBe("true");
    press("Enter");
    expect(confirmed).toEqual([{ nodeId: "Atlanta", path: "Sites/Core.mmd" }]);
  });

  it("focuses the node id when Enter picks a diagram and the id is empty, then inserts", () => {
    const confirmed = renderPicker("");
    const items = () => [...(host?.querySelectorAll<HTMLButtonElement>("[role='treeitem']") ?? [])];
    act(() => items()[1]?.focus());
    press("Enter");
    expect(confirmed).toEqual([]);
    expect(items()[1]?.getAttribute("aria-selected")).toBe("true");
    press("Enter");
    const nodeId = host?.querySelector("input[aria-label='Node id']");
    expect(document.activeElement).toBe(nodeId);
    if (!(nodeId instanceof HTMLInputElement)) throw new Error("node id missing");
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    set?.call(nodeId, "Core");
    act(() => {
      nodeId.dispatchEvent(new Event("input", { bubbles: true }));
    });
    press("Enter");
    expect(confirmed).toEqual([{ nodeId: "Core", path: "Sites/Core.mmd" }]);
  });
});
