/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { FolderTree } from "../src/components/FolderTree";
import { DiagramCard, ListRow } from "../src/pages/DashboardPage";
import { includeWhenLayered, pruneLayeredTree } from "../src/lib/layeredDiagrams";
import type { DiagramMeta, TreeNode } from "../src/types";

function meta(layers: boolean): DiagramMeta {
  return {
    path: layers ? "Campus.mmd" : "Plain.mmd",
    title: null,
    description: "",
    notes: "",
    tags: [],
    theme: null,
    look: null,
    layout: null,
    layers,
    malformed: false,
    error: null,
    errorLine: null,
    cacheKey: "k",
  };
}

const noop = () => undefined;

function file(path: string, layers = false): TreeNode {
  return { name: path.split("/").pop() ?? path, path, type: "file", mtimeMs: 1, layers };
}

function folder(path: string, children: TreeNode[]): TreeNode {
  return { name: path.split("/").pop() ?? path, path, type: "folder", mtimeMs: 1, children };
}

describe("layered dashboard badge and filter", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function mount(node: ReactNode) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(<MemoryRouter>{node}</MemoryRouter>);
    });
  }

  it("shows the Layered tag on a flagged card and list row, and not on a plain one", () => {
    const actions = {
      path: "Campus.mmd",
      meta: meta(true),
      onTag: noop,
      mtimeMs: 1,
      favorited: false,
      dragging: false,
      onDragStart: noop,
      onDragEnd: noop,
      onDragOver: noop,
      onDrop: noop,
      onFavorite: noop,
      onPresent: noop,
      onRename: noop,
      onMove: noop,
      onDuplicate: noop,
      onDelete: noop,
    };
    mount(
      <>
        <DiagramCard {...actions} />
        <ListRow {...actions} />
        <DiagramCard {...actions} path="Plain.mmd" meta={meta(false)} />
      </>,
    );
    const tags = [...(host?.querySelectorAll(".layered-tag") ?? [])];
    expect(tags).toHaveLength(2);
    expect(tags.every((tag) => tag.textContent === "Layered")).toBe(true);
    expect(tags.every((tag) => tag.getAttribute("title") === "Layered views are on")).toBe(true);
    expect(host?.querySelector(".card.is-layered")).toBeTruthy();
    expect(host?.querySelectorAll(".card.is-layered")).toHaveLength(1);
  });

  it("keeps the warning or error border and still shows the Layered tag", () => {
    const actions = {
      meta: meta(true),
      onTag: noop,
      mtimeMs: 1,
      favorited: false,
      dragging: false,
      onDragStart: noop,
      onDragEnd: noop,
      onDragOver: noop,
      onDrop: noop,
      onFavorite: noop,
      onPresent: noop,
      onRename: noop,
      onMove: noop,
      onDuplicate: noop,
      onDelete: noop,
    };
    mount(
      <>
        <DiagramCard {...actions} path="Campus-error.mmd" problems={{ errors: 2, warnings: 0 }} />
        <DiagramCard {...actions} path="Campus-warn.mmd" problems={{ errors: 0, warnings: 1 }} />
        <DiagramCard {...actions} path="Campus-parse.mmd" problems={{ errors: 0, warnings: 0, parse: true }} />
      </>,
    );
    const errorCard = host?.querySelector('[data-path="Campus-error.mmd"]');
    const warnCard = host?.querySelector('[data-path="Campus-warn.mmd"]');
    const parseCard = host?.querySelector('[data-path="Campus-parse.mmd"]');
    expect(errorCard?.classList.contains("is-layered")).toBe(true);
    expect(errorCard?.classList.contains("is-health-error")).toBe(true);
    expect(errorCard?.classList.contains("is-health-warning")).toBe(false);
    expect(warnCard?.classList.contains("is-layered")).toBe(true);
    expect(warnCard?.classList.contains("is-health-warning")).toBe(true);
    expect(warnCard?.classList.contains("is-health-error")).toBe(false);
    expect(parseCard?.classList.contains("is-health-error")).toBe(true);
    expect(host?.querySelectorAll(".layered-tag")).toHaveLength(3);
    const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src/index.css"), "utf8");
    expect(css).toContain(".card.is-layered:not(.is-health-error):not(.is-health-warning)");
  });

  it("keeps the tag on a layered tree row and drops empty folders when filtered", () => {
    const tree: TreeNode[] = [
      folder("Sites", [file("Sites/Campus.mmd", true), file("Sites/Plain.mmd", false)]),
      folder("Empty", [file("Empty/Notes.mmd", false)]),
      file("Root.mmd", false),
    ];
    mount(<FolderTree nodes={tree} currentPath="" onSelectFolder={noop} />);
    expect(host?.querySelector('[data-testid="diagram-link-Sites/Campus.mmd"] .layered-tag')?.textContent).toBe("Layered");
    expect(host?.querySelector('[data-testid="diagram-link-Sites/Plain.mmd"] .layered-tag')).toBeNull();
    expect(host?.querySelector('[data-testid="folder-link-Empty"]')).toBeTruthy();

    const filtered = pruneLayeredTree(tree);
    expect(filtered.map((node) => node.path)).toEqual(["Sites"]);
    const sites = filtered[0];
    expect(sites?.children?.map((node) => node.path)).toEqual(["Sites/Campus.mmd"]);
  });

  it("combines the layered filter with search", () => {
    const hits = [
      { path: "Campus.mmd", layers: true },
      { path: "Plain.mmd", layers: false },
      { path: "Other.mmd", layers: true },
    ];
    const matched = new Set(["Campus.mmd", "Plain.mmd"]);
    const shown = hits.filter((hit) => matched.has(hit.path) && includeWhenLayered(hit.layers, true));
    expect(shown.map((hit) => hit.path)).toEqual(["Campus.mmd"]);
    expect(hits.filter((hit) => matched.has(hit.path) && includeWhenLayered(hit.layers, false)).map((hit) => hit.path)).toEqual([
      "Campus.mmd",
      "Plain.mmd",
    ]);
  });
});
