import { describe, expect, it } from "vitest";
import {
  addAllColumns,
  addColumns,
  availableColumns,
  canMoveColumns,
  cleanChosen,
  moveColumns,
  rangeIds,
  removeColumns,
} from "../src/lib/columnPicker";

const all = ["a", "b", "c", "d", "e"].map((id) => ({ id, label: id.toUpperCase() }));

describe("column picker state", () => {
  it("lists what is not chosen in the standard order", () => {
    expect(availableColumns(all, ["d", "b"]).map((column) => column.id)).toEqual(["a", "c", "e"]);
  });

  it("adds selected columns to the end in the standard order, once each", () => {
    expect(addColumns(all, ["d"], ["e", "a", "d"])).toEqual(["d", "a", "e"]);
    expect(addColumns(all, ["d"], ["zz"])).toEqual(["d"]);
  });

  it("adds all columns after the chosen ones and removes some or all", () => {
    expect(addAllColumns(all, ["c", "a"])).toEqual(["c", "a", "b", "d", "e"]);
    expect(removeColumns(["c", "a", "b"], ["a"])).toEqual(["c", "b"]);
    expect(removeColumns(["c", "a"], ["c", "a"])).toEqual([]);
  });

  it("moves a block of chosen columns without passing an edge", () => {
    expect(moveColumns(["a", "b", "c", "d"], ["c", "d"], "up")).toEqual(["a", "c", "d", "b"]);
    expect(moveColumns(["a", "b", "c", "d"], ["a", "c"], "up")).toEqual(["a", "c", "b", "d"]);
    expect(moveColumns(["a", "b", "c", "d"], ["a", "b"], "down")).toEqual(["c", "a", "b", "d"]);
    expect(moveColumns(["a", "b", "c", "d"], ["d"], "down")).toEqual(["a", "b", "c", "d"]);
    expect(canMoveColumns(["a", "b"], ["a"], "up")).toBe(false);
    expect(canMoveColumns(["a", "b"], ["a"], "down")).toBe(true);
    expect(canMoveColumns(["a", "b"], [], "down")).toBe(false);
  });

  it("selects a range either way and cleans a suggested list", () => {
    expect(rangeIds(all, "d", "b")).toEqual(["b", "c", "d"]);
    expect(rangeIds(all, "missing", "c")).toEqual(["c"]);
    expect(cleanChosen(all, ["c", "zz", "a", "c"])).toEqual(["c", "a"]);
  });
});
