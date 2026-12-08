import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, runId } from "../src/cableMap/model.js";
import { cablePreviewSvg } from "../src/cableMap/views.js";
import { libraryFileExtensionError } from "../src/fsStore.js";

describe("cable map card preview", () => {
  it("stays a short summary for an empty map and a very large map", () => {
    const empty = cablePreviewSvg(emptyCableMap("Oak closet"));
    expect(empty).toContain("Oak closet");
    expect(empty).toContain("No cable runs yet");
    expect(empty).not.toContain("<script");
    expect(empty.length).toBeLessThan(2000);

    const huge = emptyCableMap("Row");
    for (let index = 0; index < 400; index += 1) {
      const run = blankRun(runId(index));
      run.label = `RUN-${index}`;
      run.source = { ...run.source, building: index < 3 ? "DC1" : `B${index}`, room: "Row", panel: "PP1", port: "1" };
      huge.runs.push(run);
    }
    const preview = cablePreviewSvg(huge);
    expect(preview).toContain("400 runs");
    expect(preview).toContain("Summary");
    expect(preview).not.toContain("RUN-399");
    expect(preview.length).toBeLessThan(2500);
    expect(libraryFileExtensionError("Sites/Lab.cablemap.json", "Sites/Lab 2.cablemap.json")).toBeNull();
    expect(libraryFileExtensionError("Sites/Lab.cablemap.json", "Sites/Lab.mmd")).toMatch(/cablemap\.json/);
    expect(libraryFileExtensionError("Sites/Lab.mmd", "Sites/Lab.cablemap.json")).toMatch(/\.mmd/);
    expect(libraryFileExtensionError("Sites/Lab.mmd", "Sites/Lab 2.mmd")).toBeNull();
  });
});
