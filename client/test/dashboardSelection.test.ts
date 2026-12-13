import { describe, expect, it } from "vitest";
import {
  bulkSummary,
  keepVisible,
  planBulkMove,
  rangeSelect,
  selectAll,
  selectionBreakdown,
  selectionCounts,
  settleEach,
  toggleItem,
  type SelectableItem,
} from "../src/lib/dashboardSelection";
import { readDragGroup, writeDragItem } from "../src/lib/drag";

const folder: SelectableItem = { path: "Lab", kind: "folder" };
const a: SelectableItem = { path: "Lab/A.mmd", kind: "diagram" };
const b: SelectableItem = { path: "Lab/B.mmd", kind: "diagram" };
const c: SelectableItem = { path: "Lab/C.cablemap.json", kind: "cable" };
const order = [folder, a, b, c];

describe("dashboard selection", () => {
  it("toggles, ranges within a section, and selects every filtered item", () => {
    expect(toggleItem([], a)).toEqual([a]);
    expect(toggleItem([a], a)).toEqual([]);
    expect(rangeSelect(order, a.path, c.path, []).map((item) => item.path)).toEqual(["Lab/A.mmd", "Lab/B.mmd", "Lab/C.cablemap.json"]);
    const all = selectAll([], order, true);
    expect(all).toHaveLength(4);
    expect(selectAll(all, [a, b], false).map((item) => item.path)).toEqual(["Lab", "Lab/C.cablemap.json"]);
    expect(keepVisible(all, new Set(["Lab/A.mmd"]))).toEqual([a]);
    expect(selectionBreakdown(selectionCounts([folder, a, a, c]))).toBe("1 folder, 2 diagrams, 1 cable map");
  });

  it("plans a bulk move with the descendant guard and a copy name for a clash", () => {
    const taken = new Set(["Dest/A.mmd"]);
    const plan = planBulkMove(
      [
        { path: "Lab", kind: "folder" },
        { path: "Lab/A.mmd", kind: "diagram" },
        { path: "Other/A.mmd", kind: "diagram" },
      ],
      "Dest",
      taken,
    );
    expect(plan[0]).toMatchObject({ ok: true, to: "Dest/Lab" });
    expect(plan[1]).toMatchObject({ ok: true, withFolder: true });
    expect(plan[2]).toMatchObject({ ok: true, copy: true, to: "Dest/A (copy).mmd" });
    const intoSelf = planBulkMove([{ path: "Lab", kind: "folder" }], "Lab/Nested", new Set());
    expect(intoSelf[0]?.ok).toBe(false);
    expect(intoSelf[0]?.reason).toMatch(/subfolder/);
  });

  it("keeps going after one item fails and keeps the reverse details", async () => {
    const outcomes = await settleEach([a, b], "trash", async (item) => {
      if (item.path.endsWith("B.mmd")) return { ok: false, reason: "This item is open in an editor. Close that editor, then try again." };
      return { ok: true, from: item.path };
    });
    expect(outcomes[0]).toMatchObject({ ok: true, action: "trash", from: "Lab/A.mmd" });
    expect(outcomes[1]?.ok).toBe(false);
    expect(bulkSummary("Trashed", outcomes)).toMatch(/Trashed 1 of 2/);
    expect(bulkSummary("Trashed", outcomes)).toMatch(/open in an editor/);
  });

  it("drags every selected item when the drag starts from the selection", () => {
    const store = new Map<string, string>();
    const transfer = {
      setData(type: string, value: string) {
        store.set(type, value);
      },
      getData(type: string) {
        return store.get(type) ?? "";
      },
    } as DataTransfer;
    writeDragItem(transfer, {
      path: a.path,
      type: "file",
      group: [
        { path: a.path, type: "file" },
        { path: c.path, type: "file" },
      ],
    });
    expect(readDragGroup(transfer).map((item) => item.path)).toEqual([a.path, c.path]);
  });
});
