import { describe, expect, it } from "vitest";
import type { FindDocument } from "../../server/src/valueFind.ts";
import { cableValueSearch, indexValueFind, pickMatchReason, valueMatchReason, wantsValueFind, withValueHits } from "../src/lib/valueFindMatches";

function doc(partial: Partial<FindDocument>): FindDocument {
  return { kind: "cablemap", path: "Core.cablemap.json", name: "Core", matches: [], more: 0, ...partial };
}

describe("value find matches", () => {
  it("asks only with Names only off and two or more characters", () => {
    expect(wantsValueFind("10.20.30.7", false)).toBe(true);
    expect(wantsValueFind("10.20.30.7", true)).toBe(false);
    expect(wantsValueFind(" a ", false)).toBe(false);
  });

  it("indexes documents by kind and path", () => {
    const index = indexValueFind({
      query: "core",
      as: "text",
      truncated: false,
      documents: [doc({}), doc({ kind: "ipplan", path: "A.ipplan.json" })],
    });
    expect(index.get("cablemap")?.has("Core.cablemap.json")).toBe(true);
    expect(index.get("ipplan")?.has("A.ipplan.json")).toBe(true);
    expect(indexValueFind(null).size).toBe(0);
  });

  it("adds value hits to the local hits in list order, without duplicates", () => {
    const all = [{ path: "a" }, { path: "b" }, { path: "c" }];
    const found = new Map([["c", doc({ path: "c" })], ["a", doc({ path: "a" })]]);
    expect(withValueHits([{ path: "a" }], all, found).map((item) => item.path)).toEqual(["a", "c"]);
    expect(withValueHits([{ path: "b" }], all, undefined).map((item) => item.path)).toEqual(["b"]);
  });

  it("labels the first match, counts the rest, and marks the query in the value", () => {
    const reason = valueMatchReason(
      doc({
        matches: [
          { where: "Device core-sw1", field: "Serial", value: "SN-TEST-0001", relation: "equal" },
          { where: "Device core-sw2", field: "Serial", value: "SN-TEST-0002", relation: "text" },
        ],
        more: 3,
      }),
      "test-0001",
    );
    expect(reason).toEqual({ field: "value", label: "Device core-sw1 · Serial (+4 more)", snippet: "SN-TEST-0001", matchStart: 3, matchLength: 9 });
    const inside = valueMatchReason(
      doc({ matches: [{ where: "Subnet 10.20.30.0/24", field: "Prefix", value: "10.20.30.0/24", relation: "contains" }] }),
      "10.20.30.7",
    );
    expect(inside).toMatchObject({ label: "Subnet 10.20.30.0/24 · Prefix", matchStart: 0, matchLength: 0 });
    expect(valueMatchReason(undefined, "x")).toBeNull();
  });

  it("links a cable map to the matched Cable ID or fiber cable", () => {
    expect(cableValueSearch(doc({ matches: [{ where: "Cable C 12", field: "Notes", value: "x", relation: "text", target: { cable: "C 12" } }] }))).toBe(
      "?cable=C%2012",
    );
    expect(cableValueSearch(doc({ matches: [{ where: "Fiber cable F1", field: "Label", value: "F1", relation: "equal", target: { fiberCable: "t1" } }] }))).toBe(
      "?fiber=t1",
    );
    expect(cableValueSearch(doc({ matches: [{ where: "Splice point S1", field: "Label", value: "S1", relation: "equal" }] }))).toBe("");
  });

  it("keeps a name or tag match, and prefers the value match over a content match", () => {
    const value = { field: "value" as const, label: "Cable C-101 · Circuit", snippet: "EXA-100", matchStart: 0, matchLength: 7 };
    expect(pickMatchReason({ field: "filename", label: "File name" }, value)?.field).toBe("filename");
    expect(pickMatchReason({ field: "tag", label: "Tag" }, value)?.field).toBe("tag");
    expect(pickMatchReason({ field: "fiber", label: "Fiber" }, value)?.field).toBe("value");
    expect(pickMatchReason({ field: "fiber", label: "Fiber" }, null)?.field).toBe("fiber");
    expect(pickMatchReason(null, value)?.field).toBe("value");
    expect(pickMatchReason(null, null)).toBeNull();
  });
});
