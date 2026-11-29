/**
 * @vitest-environment happy-dom
 */
import { createElement } from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { MoveDialog } from "../src/components/MoveDialog";
import type { TreeNode } from "../src/types";

const move = vi.hoisted(() => vi.fn());

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return { ...actual, api: { ...actual.api, move } };
});

const tree: TreeNode[] = [
  {
    type: "folder",
    name: "Sites",
    path: "Sites",
    mtimeMs: 0,
    children: [],
  },
];

describe("Move to link confirmation", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    host?.remove();
    root = null;
    host = null;
    move.mockReset();
  });

  it("hides the folder list, uses the library wording, and Escape cancels without moving", async () => {
    move.mockRejectedValue(
      new ApiError(409, {
        error: "Other diagrams link here",
        code: "links",
        files: ["Campus.mmd"],
      }),
    );
    const closed: string[] = [];
    const moved: string[] = [];
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        createElement(MoveDialog, {
          itemPath: "Notes.mmd",
          isFolder: false,
          tree,
          initialFolder: "Sites",
          onClose: () => closed.push("close"),
          onMoved: () => moved.push("moved"),
        }),
      );
    });
    const moveHere = [...document.querySelectorAll("button")].find((button) => button.textContent === "Move here");
    await act(async () => {
      moveHere?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.querySelectorAll("[role='dialog']")).toHaveLength(1);
    expect(document.querySelector(".folder-picker")).toBeNull();
    expect(document.body.textContent).toContain("in this library");
    expect(document.body.textContent).toContain("open in an editor");
    expect([...document.querySelectorAll("button")].filter((button) => button.textContent === "Cancel")).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe("Move and update links");

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(moved).toEqual([]);
    expect(closed).toEqual([]);
    expect(document.querySelector(".folder-picker")).toBeTruthy();
    expect(document.body.textContent).toContain("Move here");
    expect(move).toHaveBeenCalledTimes(1);
  });
});
