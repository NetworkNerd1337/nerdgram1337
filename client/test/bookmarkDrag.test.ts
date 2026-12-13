import { describe, expect, it } from "vitest";
import {
  bookmarkInsertIsNoOp,
  bookmarkScrollDelta,
  edgeScrollDelta,
  folderDropBand,
  folderDropIntent,
  folderInsertIsNoOp,
  moveBookmarkFolderTo,
} from "../src/lib/bookmarkDrag";
import { normalizeBookmarks, type BookmarkState } from "../src/lib/bookmarks";

const tree: BookmarkState = {
  folders: [
    { id: "sites", name: "Sites", parentId: null },
    { id: "lab", name: "Lab", parentId: null },
    { id: "rack", name: "Rack", parentId: "lab" },
  ],
  items: [{ path: "WAN.mmd", folderId: "lab" }],
};

function ids(state: BookmarkState, parentId: string | null) {
  return state.folders.filter((folder) => (folder.parentId ?? null) === parentId).map((folder) => folder.id);
}

describe("bookmark box auto-scroll", () => {
  it("scrolls only when the pointer is near the top or bottom edge", () => {
    expect(bookmarkScrollDelta(50, 0, 100)).toBe(0);
    expect(bookmarkScrollDelta(2, 0, 100)).toBeLessThan(0);
    expect(bookmarkScrollDelta(98, 0, 100)).toBeGreaterThan(0);
    expect(bookmarkScrollDelta(Number.NaN, 0, 100)).toBe(0);
    expect(bookmarkScrollDelta(10, 0, 0)).toBe(0);
  });

  it("ramps the step toward the edge and keeps the bookmark delta on that same math", () => {
    const edge = Math.abs(edgeScrollDelta(0, 0, 400));
    const midBand = Math.abs(edgeScrollDelta(14, 0, 400));
    const inner = Math.abs(edgeScrollDelta(27, 0, 400));
    expect(edge).toBeGreaterThan(midBand);
    expect(midBand).toBeGreaterThan(inner);
    expect(inner).toBeGreaterThan(0);
    expect(edgeScrollDelta(200, 0, 400)).toBe(0);
    expect(bookmarkScrollDelta(2, 0, 100)).toBe(edgeScrollDelta(2, 0, 100));
    expect(bookmarkScrollDelta(-10, 0, 100)).toBe(edgeScrollDelta(-10, 0, 100));
    expect(edgeScrollDelta(2, 0, 400, { constantStep: 4 })).toBe(-4);
    expect(edgeScrollDelta(20, 0, 400, { constantStep: 4 })).toBe(-4);
    expect(edgeScrollDelta(390, 0, 400, { constantStep: 4 })).toBe(4);
    expect(edge).toBeGreaterThan(4);
  });
});

describe("bookmark folder drop intent", () => {
  it("splits a row into a middle nest band and edge reorder bands", () => {
    expect(folderDropBand(10, 0, 100)).toBe("before");
    expect(folderDropBand(50, 0, 100)).toBe("inside");
    expect(folderDropBand(90, 0, 100)).toBe("after");
    expect(folderDropBand(0, 0, 0)).toBe("inside");
  });

  it("keeps the current zone until the pointer crosses a little further", () => {
    expect(folderDropBand(30, 0, 100, "before")).toBe("before");
    expect(folderDropBand(40, 0, 100, "before")).toBe("inside");
    expect(folderDropBand(20, 0, 100, "inside")).toBe("inside");
    expect(folderDropBand(10, 0, 100, "inside")).toBe("before");
    expect(folderDropBand(70, 0, 100, "after")).toBe("after");
    expect(folderDropBand(60, 0, 100, "after")).toBe("inside");
  });

  it("treats a line beside the dragged item as a no-op", () => {
    const items = [
      { path: "A.mmd", folderId: "lab" },
      { path: "B.mmd", folderId: "lab" },
    ];
    expect(bookmarkInsertIsNoOp(items, "lab", "A.mmd", "A.mmd")).toBe(true);
    expect(bookmarkInsertIsNoOp(items, "lab", "B.mmd", "A.mmd")).toBe(true);
    expect(bookmarkInsertIsNoOp(items, "lab", null, "B.mmd")).toBe(true);
    expect(bookmarkInsertIsNoOp(items, "lab", "A.mmd", "B.mmd")).toBe(false);
    expect(bookmarkInsertIsNoOp(items, null, null, "A.mmd")).toBe(false);
    const folders = [
      { id: "sites", name: "Sites", parentId: null },
      { id: "lab", name: "Lab", parentId: null },
    ];
    expect(folderInsertIsNoOp(folders, null, "lab", "sites")).toBe(true);
    expect(folderInsertIsNoOp(folders, null, null, "lab")).toBe(true);
    expect(folderInsertIsNoOp(folders, null, "sites", "lab")).toBe(false);
  });

  it("nests, un-nests, and reorders, and refuses the folder and its descendants", () => {
    const nested = moveBookmarkFolderTo(tree, "lab", "sites", "inside");
    expect(nested.folders.find((folder) => folder.id === "lab")?.parentId).toBe("sites");
    expect(ids(nested, "sites")).toEqual(["lab"]);
    expect(nested.items.find((item) => item.path === "WAN.mmd")?.folderId).toBe("lab");

    const lifted = moveBookmarkFolderTo(nested, "lab", null, "inside");
    expect(lifted.folders.find((folder) => folder.id === "lab")?.parentId).toBeNull();
    expect(normalizeBookmarks(lifted).folders.map((folder) => folder.id)).toEqual(["sites", "lab", "rack"]);

    const reordered = moveBookmarkFolderTo(tree, "lab", "sites", "before");
    expect(ids(reordered, null)).toEqual(["lab", "sites"]);
    expect(reordered.folders.find((folder) => folder.id === "rack")?.parentId).toBe("lab");

    expect(moveBookmarkFolderTo(tree, "lab", "lab", "inside")).toBe(tree);
    expect(moveBookmarkFolderTo(tree, "lab", "lab", "before")).toBe(tree);
    expect(moveBookmarkFolderTo(tree, "lab", "rack", "inside")).toBe(tree);
    expect(moveBookmarkFolderTo(tree, "lab", "rack", "after")).toBe(tree);
    expect(folderDropIntent(tree.folders, "lab", "rack", "before").accept).toBe(false);
  });
});
