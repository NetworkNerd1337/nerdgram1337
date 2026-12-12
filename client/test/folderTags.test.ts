import { describe, expect, it } from "vitest";
import { folderTagCounts, tagsKeptInFolder } from "../src/lib/folderTags";

describe("folder tag chips", () => {
  it("counts tags on items in this folder only", () => {
    const tags = folderTagCounts([
      { tags: ["industrial", "lab"] },
      { tags: ["lab"] },
      { tags: ["industrial", "industrial"] },
      { tags: [] },
    ]);
    expect(tags).toEqual([
      { tag: "industrial", count: 2 },
      { tag: "lab", count: 2 },
    ]);
  });

  it("keeps a selected tag the next folder still uses", () => {
    expect(tagsKeptInFolder(["lab", "wan"], ["industrial", "lab"])).toEqual(["lab"]);
    expect(tagsKeptInFolder(["wan"], [])).toEqual([]);
    expect(tagsKeptInFolder([], ["lab"])).toEqual([]);
  });
});
