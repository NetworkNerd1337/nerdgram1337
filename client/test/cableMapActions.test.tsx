/**
 * @vitest-environment happy-dom
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { CableStart } from "../src/cable/CableStart";
import type { CableMapIndex } from "../src/hooks/useWorkspace";

const rename = vi.hoisted(() => vi.fn());
const move = vi.hoisted(() => vi.fn());
const duplicate = vi.hoisted(() => vi.fn());
const deleteItem = vi.hoisted(() => vi.fn());
const trash = vi.hoisted(() => vi.fn());
const restoreTrash = vi.hoisted(() => vi.fn());
const toggleFavorite = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      rename,
      move,
      duplicate,
      delete: deleteItem,
      trash,
      restoreTrash,
      toggleFavorite,
    },
  };
});

function map(path: string): CableMapIndex {
  const name = path.replace(/\.cablemap\.json$/, "");
  return { path, name, mtimeMs: 1, runs: 0, labels: [], tags: [] };
}

describe("cable map action notices", () => {
  let root: Root | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    rename.mockReset();
    move.mockReset();
    duplicate.mockReset();
    deleteItem.mockReset();
    trash.mockReset();
    restoreTrash.mockReset();
    toggleFavorite.mockReset();
  });

  function render(maps = [map("alpha.cablemap.json"), map("beta.cablemap.json")]) {
    const host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <MemoryRouter>
          <CableStart
            maps={maps}
            query=""
            onQuery={() => undefined}
            onDraft={() => undefined}
            tree={[{ path: "lab", name: "lab", type: "folder", mtimeMs: 1, children: [] }]}
            onChanged={() => undefined}
          />
        </MemoryRouter>,
      );
    });
    return host;
  }

  function clickNamed(label: string, rootNode: ParentNode = document) {
    const button = [...rootNode.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);
    act(() => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    return button;
  }

  function setDialogName(value: string) {
    const input = document.querySelector<HTMLInputElement>("[role='dialog'] input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    act(() => {
      setter?.call(input, value);
      input?.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  async function confirmDialog(label: string) {
    const dialog = document.querySelector("[role='dialog']");
    const button = [...(dialog?.querySelectorAll("button") ?? [])].find((item) => item.textContent?.trim() === label);
    await act(async () => {
      button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("shows a rename conflict in the dialog and in a dismissible banner", async () => {
    rename.mockRejectedValue(new ApiError(409, { error: "That name is already taken.", code: "collision" }));
    const host = render();
    clickNamed("Rename", host);
    setDialogName("beta");
    await confirmDialog("Rename");
    const dialog = document.querySelector("[role='dialog']");
    expect(dialog?.textContent).toContain("That name is already taken.");
    expect(host.textContent).toContain("That name is already taken.");
    const dismiss = host.querySelector<HTMLButtonElement>('button[aria-label="Dismiss message"]');
    act(() => {
      dismiss?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.textContent).not.toContain("That name is already taken.");
    expect(dialog?.textContent).not.toContain("That name is already taken.");
  });

  it("toasts a rename and undoes it", async () => {
    rename.mockResolvedValue({ path: "renamed.cablemap.json" });
    render();
    clickNamed("Rename");
    setDialogName("renamed");
    await confirmDialog("Rename");
    expect(document.body.textContent).toContain('Renamed to "renamed".');
    const undo = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Undo");
    await act(async () => {
      undo?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(rename).toHaveBeenLastCalledWith("renamed.cablemap.json", "alpha.cablemap.json", undefined);
  });

  it("toasts a move and a trash, and does not toast a duplicate", async () => {
    move.mockResolvedValue({ path: "alpha.cablemap.json" });
    duplicate.mockResolvedValue({ path: "alpha copy.cablemap.json", type: "file" });
    deleteItem.mockResolvedValue({});
    trash.mockResolvedValue({
      items: [{ id: "t1", originalPath: "lab/alpha.cablemap.json", deletedAt: "2026-12-15T00:00:00.000Z" }],
    });
    const host = render([map("lab/alpha.cablemap.json")]);
    clickNamed("Duplicate", host);
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.querySelector(".toast")).toBeNull();

    clickNamed("Move to folder", host);
    const rootChoice = document.querySelector<HTMLButtonElement>("[role='treeitem'][data-path='']");
    act(() => {
      rootChoice?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const moveHere = [...document.querySelectorAll("[role='dialog'] button")].find((item) => item.textContent?.trim() === "Move here");
    await act(async () => {
      moveHere?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain('Moved "alpha" to the workspace root.');

    clickNamed("Delete", host);
    await confirmDialog("Move to trash");
    expect(document.body.textContent).toContain('Moved "alpha" to trash.');
  });
});
