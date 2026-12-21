import { describe, expect, it } from "vitest";
import type { FindDocument } from "../../server/src/valueFind.ts";
import { cardValueSearch, indexValueFind, pickMatchReason, paletteValueHits, PALETTE_VALUE_ROWS_PER_DOCUMENT, valueMatchReason, valueSearch, wantsValueFind, withValueHits } from "../src/lib/valueFindMatches";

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

  it("links each kind of target to the match", () => {
    const search = (target: FindDocument["matches"][number]["target"]) =>
      valueSearch(doc({ matches: [{ where: "A row", field: "Notes", value: "x", relation: "text", ...(target ? { target } : {}) }] }));
    expect(new URLSearchParams(search({ cable: "C 12&3" })).get("cable")).toBe("C 12&3");
    expect(search({ fiberCable: "t1" })).toBe("?fiber=t1");
    expect(search({ splicePoint: "sc1" })).toBe("?splice=sc1");
    expect(search({ row: "c1", field: "circuitId" })).toBe("?row=c1&field=circuitId");
    expect(search({ view: "devices", row: "d1", field: "serial" })).toBe("?view=devices&row=d1&field=serial");
    expect(search({ view: "site", field: "owner" })).toBe("?view=site&field=owner");
    expect(search(undefined)).toBe("");
    expect(valueSearch(undefined)).toBe("");
  });

  it("opens a card on the match only when the card shows a value match", () => {
    const found = doc({
      kind: "racks",
      path: "Row.racks.json",
      matches: [{ where: "Device sw1", field: "Name", value: "sw1", relation: "equal", target: { view: "devices", row: "d1", field: "name" } }],
    });
    expect(cardValueSearch(null, found, "sw1")).toBe("?view=devices&row=d1&field=name");
    expect(cardValueSearch({ field: "filename" }, found, "sw1")).toBe("");
    expect(cardValueSearch(null, undefined, "sw1")).toBe("");
    expect(cardValueSearch(null, found, " ")).toBe("");
  });

  it("lists palette rows best first, one for each matched row, with a link to it", () => {
    const at = (row: string, field: string) => ({ view: "devices", row, field });
    const hits = paletteValueHits({
      query: "core-sw1",
      as: "text",
      truncated: false,
      documents: [
        { kind: "diagram", path: "Campus.mmd", name: "Campus", more: 0, matches: [{ where: "Line 2", field: "", value: "core-sw1", relation: "equal", target: { line: 2 } }] },
        {
          kind: "racks",
          path: "Sites/Row A.racks.json",
          name: "Row A",
          more: 0,
          matches: [
            { where: "Device core-sw1", field: "Notes", value: "was core-sw1-old", relation: "text", target: at("d1", "notes") },
            { where: "Device core-sw1", field: "Name", value: "core-sw1", relation: "equal", target: at("d1", "name") },
            ...["d2", "d3", "d4", "d5"].map((id) => ({ where: `Device ${id}`, field: "Notes", value: "near core-sw1", relation: "text" as const, target: at(id, "notes") })),
          ],
        },
      ],
    });
    expect(hits).toHaveLength(PALETTE_VALUE_ROWS_PER_DOCUMENT);
    expect(hits[0]).toMatchObject({
      title: "Row A",
      section: "Rack elevation · Device core-sw1 · Name",
      href: "/tools/racks/edit/Sites/Row A.racks.json?view=devices&row=d1&field=name",
      snippet: "core-sw1",
      matchLength: 8,
    });
    expect(hits[1]).toMatchObject({ matchStart: 5, matchLength: 8 });
    expect(paletteValueHits(null)).toEqual([]);
  });

  it("lists a diagram in the palette for an address, on its source line", () => {
    const hits = paletteValueHits({
      query: "10.20.30.7",
      as: "address",
      truncated: false,
      documents: [
        { kind: "diagram", path: "Campus.mmd", name: "", more: 0, matches: [{ where: "Line 4", field: "", value: "a[10.20.30.0/24]", relation: "contains", target: { line: 4 } }] },
      ],
    });
    // The address is not in the text, so the editor opens on the line without the find panel.
    expect(hits).toMatchObject([{ title: "Campus", section: "Diagram · Line 4", href: "/edit/Campus.mmd?line=4", matchLength: 0 }]);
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
