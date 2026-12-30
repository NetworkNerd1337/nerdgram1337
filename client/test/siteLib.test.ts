import { describe, expect, it } from "vitest";
import { emptyRowChoice } from "../../server/src/sites/model.ts";
import { brokenLinksText, skippedLinksSentence, updateLinksText } from "../src/lib/linkPrompts";
import { filterSiteDocuments, siteDocumentFolders, type SiteDocumentChoice } from "../src/lib/siteDocuments";
import { namesFromText, setRowIncluded, setVlanIncluded } from "../src/lib/siteRows";
import * as gallery from "../src/lib/templateGallery";
import { addedToSiteMessage } from "../src/sites/AddToSiteDialog";

describe("choosing rows for a site package", () => {
  const pick = { id: "c1", label: "CKT-1" };

  it("ticks a row that does not match by hand, and leaves out one that does", () => {
    const start = emptyRowChoice(["Lab A"]);
    const added = setRowIncluded(start, pick, false, true);
    expect(added).toMatchObject({ add: [pick], omit: [] });
    expect(setRowIncluded(added, pick, false, false)).toEqual(start);
    const left = setRowIncluded(start, pick, true, false);
    expect(left).toMatchObject({ add: [], omit: [pick] });
    // Ticking it again goes back to the match, so it follows later changes to the name.
    expect(setRowIncluded(left, pick, true, true)).toEqual(start);
    expect(setVlanIncluded(setVlanIncluded(start, pick, true), pick, false)).toEqual(start);
  });

  it("reads one site name from each line, once", () => {
    expect(namesFromText(" Lab A \n\nlab a\nLab B, floor 2")).toEqual(["Lab A", "Lab B, floor 2"]);
  });
});

describe("documents to add to a site package", () => {
  const items: SiteDocumentChoice[] = [
    { path: "Labs/A/Core.mmd", kind: "diagrams", name: "Core network", search: ["edge"] },
    { path: "Labs/B/Hall.racks.json", kind: "racks", name: "Hall", search: ["Lab B"] },
    { path: "LabsOld/Hall.racks.json", kind: "racks", name: "Hall", search: [] },
  ];
  const paths = (filter: Partial<Parameters<typeof filterSiteDocuments>[1]>) => filterSiteDocuments(items, { query: "", folder: "", kind: "", ...filter }).map((item) => item.path);

  it("filters by words, folder, and type together", () => {
    expect(siteDocumentFolders(items)).toEqual(["Labs", "Labs/A", "Labs/B", "LabsOld"]);
    expect(paths({ folder: "Labs" })).toEqual(["Labs/A/Core.mmd", "Labs/B/Hall.racks.json"]);
    expect(paths({ query: "labs/b hall" })).toEqual(["Labs/B/Hall.racks.json"]);
    expect(paths({ query: "RACK elevation", folder: "LabsOld" })).toEqual(["LabsOld/Hall.racks.json"]);
    expect(paths({ query: "edge", kind: "racks" })).toEqual([]);
  });
});

describe("wording", () => {
  it("names what a rename or a delete does to the files that link the document", () => {
    expect(updateLinksText(["A.mmd"], "Renaming").title).toBe("Update diagram links?");
    expect(updateLinksText(["A.mmd", "Lab.site.json"], "Moving").intro).toContain("Moving updates those links");
    expect(brokenLinksText(["Lab.site.json"]).title).toBe("A site package uses this");
    expect(brokenLinksText(["Lab.site.json", "A.mmd"]).title).toBe("Other files link here");
    expect(skippedLinksSentence([])).toBe("");
    expect(skippedLinksSentence(["Lab.site.json"])).toContain("Lab.site.json");
  });

  it("says what was added to a package and what it already had", () => {
    const result = { path: "Lab.site.json", name: "Lab" };
    expect(addedToSiteMessage({ ...result, added: ["Core.mmd"], already: [] })).toBe("Added Core to Lab.");
    expect(addedToSiteMessage({ ...result, added: ["A.mmd", "B.mmd"], already: ["C.mmd"] })).toBe("Added 2 documents to Lab. 1 already in it.");
    expect(addedToSiteMessage({ ...result, added: [], already: ["C.mmd"] })).toBe("C is already in Lab.");
  });

  it("keeps site packages out of the template gallery", () => {
    expect(JSON.stringify(Object.values(gallery).filter((value) => typeof value !== "function"))).not.toMatch(/site package|\.site\.json/i);
  });
});
