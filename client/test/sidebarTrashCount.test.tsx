/**
 * @vitest-environment happy-dom
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeNode } from "../src/types";

const trash = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/api")>();
  return { ...actual, api: { ...actual.api, trash } };
});
vi.mock("../src/components/CommandPalette", () => ({
  CommandsButton: () => <button type="button">Commands</button>,
}));

import { Sidebar } from "../src/components/Sidebar";
import { EMPTY_BOOKMARKS } from "../src/lib/bookmarks";

const items = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: `Old ${i}.mmd`, originalPath: `Old ${i}.mmd`, type: "file", deletedAt: 0 }));

describe("Trash count in the sidebar", () => {
  let root: Root | null = null;

  beforeEach(() => {
    trash.mockReset();
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
  });

  async function render(props: { trashCount?: number; tree?: TreeNode[] }) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const draw = (tree: TreeNode[]) =>
      root!.render(
        <MemoryRouter>
          <Sidebar
            tree={tree}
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
            trashCount={props.trashCount}
          />
        </MemoryRouter>,
      );
    await act(async () => draw(props.tree ?? []));
    return { redraw: async (tree: TreeNode[]) => act(async () => draw(tree)) };
  }

  const trashLink = () =>
    [...document.querySelectorAll<HTMLButtonElement>("button.nav-link")].find((button) => button.textContent?.startsWith("Trash"));

  it("loads and shows the count on a page that does not pass one", async () => {
    trash.mockResolvedValue({ items: items(3) });
    await render({});
    expect(trash).toHaveBeenCalledTimes(1);
    expect(trashLink()?.textContent).toBe("Trash (3)");
  });

  it("shows plain Trash when the trash is empty or cannot be read", async () => {
    trash.mockResolvedValue({ items: [] });
    await render({});
    expect(trashLink()?.textContent).toBe("Trash");
    act(() => root?.unmount());
    trash.mockRejectedValue(new Error("offline"));
    await render({});
    expect(trashLink()?.textContent).toBe("Trash");
  });

  it("loads the count again when the library tree reloads", async () => {
    trash.mockResolvedValue({ items: items(1) });
    const view = await render({ tree: [] });
    expect(trashLink()?.textContent).toBe("Trash (1)");
    trash.mockResolvedValue({ items: items(2) });
    await view.redraw([{ name: "A.mmd", path: "A.mmd", type: "file", mtimeMs: 1 }]);
    expect(trash).toHaveBeenCalledTimes(2);
    expect(trashLink()?.textContent).toBe("Trash (2)");
  });

  it("uses the dashboard's own count without a request", async () => {
    trash.mockResolvedValue({ items: items(9) });
    await render({ trashCount: 4 });
    expect(trash).not.toHaveBeenCalled();
    expect(trashLink()?.textContent).toBe("Trash (4)");
  });
});
