import { describe, expect, it } from "vitest";
import { cableRenameMessage, cableRenameTarget } from "../src/lib/cableLibrary";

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
});
