import { describe, expect, it } from "vitest";
import { emptyCableMap } from "../../server/src/cableMap/model.ts";
import { hierarchySvg, traceSvg } from "../../server/src/cableMap/views.ts";
import { cableExportName, labelsAsSvgText, omitPageBackground, rackSvg, rasterFileName } from "../src/cable/download";

describe("cable transparent png", () => {
  it("names the transparent file apart from the plain png and uses the file stem", () => {
    expect(rasterFileName("Lab", "png")).toBe("Lab.png");
    expect(rasterFileName("Lab", "png-transparent")).toBe("Lab-transparent.png");
    expect(rasterFileName("Lab", "jpg")).toBe("Lab.jpg");
  });

  it("names csv, json, labels, and pdf from the file stem", () => {
    expect(cableExportName("single", "csv")).toBe("single.csv");
    expect(cableExportName("single", "json")).toBe("single.cablemap.json");
    expect(cableExportName("single", "labels")).toBe("single-labels.csv");
    expect(cableExportName("single", "pdf")).toBe("single-schedule.pdf");
    expect(cableExportName("Single IDF", "csv")).toBe("Single IDF.csv");
  });

  it("leaves the page background rect off a rack, a trace, and a hierarchy", () => {
    const doc = emptyCableMap("Lab");
    const rack = omitPageBackground(labelsAsSvgText(rackSvg(doc, [], { background: false }), "light", { backdrop: false }));
    expect(rack).not.toContain('width="100%"');
    const trace = omitPageBackground(labelsAsSvgText(traceSvg(doc, "C-1"), "dark", { backdrop: false }));
    expect(trace).not.toContain('fill="#f3f6f4"');
    expect(trace).not.toContain('fill="#0f141a"');
    const hierarchy = omitPageBackground(labelsAsSvgText(hierarchySvg(doc), "light", { backdrop: false }));
    expect(hierarchy).not.toContain('width="100%"');
    expect(hierarchy).toContain("Lab");
  });
});
