/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { MoveDialog } from "../src/components/MoveDialog";
import type { TreeNode } from "../src/types";

const tree: TreeNode[] = [{ type: "folder", name: "lab", path: "lab", mtimeMs: 0, children: [] }];

describe("Move dialog drag hint", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  function render(dragHint?: boolean) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MoveDialog
          itemPath="Notes.mmd"
          isFolder={false}
          tree={tree}
          initialFolder=""
          dragHint={dragHint}
          onClose={() => undefined}
          onMoved={() => undefined}
        />,
      );
    });
  }

  it("keeps the drag sentence on the dashboard and omits it when dragging is unavailable", () => {
    render(true);
    expect(document.querySelector("#move-dialog-help")?.textContent).toContain("You can also drag this item onto a folder.");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    act(() => root?.unmount());
    document.body.innerHTML = "";
    render(false);
    expect(document.querySelector("#move-dialog-help")?.textContent).not.toContain("drag this item");
    act(() => root?.unmount());
    document.body.innerHTML = "";
    render();
    expect(document.querySelector("#move-dialog-help")?.textContent).toContain("You can also drag this item onto a folder.");
  });
});
