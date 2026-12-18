/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { LinkNodeDialog } from "../src/components/LinkNodeDialog";
import type { TreeNode } from "../src/types";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(path.join(here, file), "utf8");

const tree: TreeNode[] = [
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
  { name: "WAN.mmd", path: "WAN.mmd", type: "file", mtimeMs: 0 },
];

describe("Link to diagram dialog style", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
  });

  function render(onClose: () => void = () => undefined) {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        createElement(LinkNodeDialog, {
          nodeId: "Atlanta",
          paths: [],
          currentPath: "WAN.mmd",
          libraryPath: "/data/diagrams",
          tree,
          onClose,
          onConfirm: () => undefined,
        }),
      );
    });
    return host;
  }

  const rows = () => [...(host?.querySelectorAll<HTMLButtonElement>("[role='treeitem']") ?? [])];

  it("uses the shared dialog header with no ellipsis and a close button", () => {
    let closed = 0;
    const dialog = render(() => {
      closed += 1;
    });
    const title = dialog.querySelector(".dialog-head #link-node-title");
    expect(title?.textContent).toBe("Link to diagram");
    expect(dialog.querySelector("[role='dialog']")?.getAttribute("aria-labelledby")).toBe("link-node-title");
    const close = dialog.querySelector<HTMLButtonElement>(".dialog-head button[aria-label='Close']");
    if (!close) throw new Error("close button missing");
    act(() => close.click());
    expect(closed).toBe(1);
  });

  it("draws the tree like the folder picker in Use template", () => {
    const dialog = render();
    const box = dialog.querySelector("[role='tree']");
    expect(box?.classList.contains("folder-picker")).toBe(true);
    expect(box?.classList.contains("link-library-tree")).toBe(true);
    for (const row of rows()) expect(row.classList.contains("picker-item")).toBe(true);

    const [folder, core, , wan] = rows();
    expect(folder?.querySelector(".folder-glyph")).not.toBeNull();
    expect(folder?.querySelector(".link-tree-chevron")?.getAttribute("data-open")).toBe("true");
    expect(core?.querySelector(".folder-glyph")).toBeNull();
    expect(core?.querySelector(".link-tree-chevron-spacer")).not.toBeNull();
    expect(Number.parseFloat(core?.style.paddingLeft ?? "0")).toBeGreaterThan(Number.parseFloat(folder?.style.paddingLeft ?? "0"));

    expect(wan?.classList.contains("is-disabled")).toBe(true);
    expect(wan?.querySelector(".picker-reason")?.textContent).toBe("This diagram");
  });

  it("marks the chosen diagram with the picker's selected style and folds folders", () => {
    render();
    act(() => rows()[1]?.click());
    expect(rows()[1]?.classList.contains("selected")).toBe(true);
    expect(rows()[1]?.getAttribute("aria-selected")).toBe("true");
    expect(rows()[2]?.classList.contains("selected")).toBe(false);

    act(() => rows()[0]?.click());
    expect(rows()[0]?.querySelector(".link-tree-chevron")?.getAttribute("data-open")).toBe("false");
    expect(rows().map((row) => row.textContent)).not.toContain("Core");
  });

  it("styles the tree with theme variables and the sidebar triangle", () => {
    const css = read("../src/index.css");
    expect(css).toMatch(/\.folder-picker\.link-library-tree \{\s*margin: 0\.35rem 0 0;\s*\}/);
    expect(css).toMatch(/\.link-tree-chevron\[data-open="true"\]::before \{\s*transform: rotate\(90deg\);\s*\}/);
    const tree = css.slice(css.indexOf(".folder-picker.link-library-tree"), css.indexOf('.link-tree-chevron[data-open="true"]'));
    expect(tree).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});

describe("Diagram tools menu width", () => {
  it("is as wide as its longest item and capped at the window", () => {
    const css = read("../src/index.css");
    const start = css.indexOf(".editor-more-menu {");
    const rule = css.slice(start, css.indexOf("}", start));
    expect(rule).toContain("width: max-content;");
    expect(rule).toContain("max-width: calc(100vw - 1.5rem);");
    expect(rule).not.toContain("18rem");
  });

  it("names Add from IP plan and Link to diagram without an ellipsis", () => {
    for (const file of [
      "../src/components/DiagramToolsMenu.tsx",
      "../src/components/LayerControls.tsx",
      "../src/components/LinkNodeDialog.tsx",
      "../src/lib/builtinCommands.ts",
    ]) {
      const text = read(file);
      expect(text, file).not.toMatch(/Link to diagram…|Add from IP plan…/);
    }
  });
});
