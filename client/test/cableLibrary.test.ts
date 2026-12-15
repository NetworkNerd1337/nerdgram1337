import { describe, expect, it } from "vitest";
import { cableCountsByFolder, cableRenameMessage, cableRenameTarget, cableSectionStorageKey, cableTagSections } from "../src/lib/cableLibrary";
import type { CableMapIndex } from "../src/hooks/useWorkspace";

describe("cable map rename", () => {
  it("keeps a plain name and refuses a typed .mmd", () => {
    expect(cableRenameMessage("Echo")).toBeNull();
    expect(cableRenameTarget("Echo")).toBe("Echo.cablemap.json");
    expect(cableRenameTarget("Echo.cablemap.json")).toBe("Echo.cablemap.json");
    expect(cableRenameMessage("Echo.mmd")).toBe("Cable maps are not .mmd files.");
    expect(cableRenameTarget("Echo.mmd")).toBe("");
    expect(cableRenameMessage("Echo.mmd.cablemap.json")).toBe("Cable maps are not .mmd files.");
    expect(cableRenameMessage("")).toBe("Name is required");
  });

  it("counts cable maps in each folder", () => {
    const counts = cableCountsByFolder([
      { path: "Sites/A.cablemap.json" },
      { path: "Sites/B.cablemap.json" },
      { path: "Root.cablemap.json" },
    ]);
    expect(counts.get("Sites")).toBe(2);
    expect(counts.get("")).toBe(1);
  });
});

function map(path: string, tags: string[] = []): CableMapIndex {
  return { path, name: path, mtimeMs: 1, runs: 0, labels: [], tags };
}

describe("cable map tag sections", () => {
  it("lists a map in each of its tags and puts untagged last", () => {
    const sections = cableTagSections([
      map("zeta.cablemap.json"),
      map("alpha.cablemap.json", ["Wan", "core"]),
      map("beta.cablemap.json", ["core"]),
    ]);
    expect(sections.map((section) => section.title)).toEqual(["core", "Wan", "Untagged"]);
    expect(sections[0]?.maps.map((item) => item.path)).toEqual(["alpha.cablemap.json", "beta.cablemap.json"]);
    expect(sections[1]?.maps.map((item) => item.path)).toEqual(["alpha.cablemap.json"]);
    expect(sections[2]?.untagged).toBe(true);
    expect(sections[2]?.maps.map((item) => item.path)).toEqual(["zeta.cablemap.json"]);
    expect(cableSectionStorageKey(sections[0]!)).toBe("nerdgram.cableStart.tag.core");
    expect(cableSectionStorageKey(sections[2]!)).toBe("nerdgram.cableStart.untagged");
    expect(cableSectionStorageKey(sections[0]!)).not.toContain("dashboard");
  });

  it("keeps only the selected tag sections", () => {
    const sections = cableTagSections(
      [map("alpha.cablemap.json", ["Wan", "core"]), map("zeta.cablemap.json")],
      ["Wan"],
    );
    expect(sections.map((section) => section.title)).toEqual(["Wan"]);
    expect(sections[0]?.maps.map((item) => item.path)).toEqual(["alpha.cablemap.json"]);
  });
});
