import { describe, expect, it } from "vitest";
import {
  racksCountsByFolder,
  racksMatchReason,
  racksMatching,
  racksRenameMessage,
  racksRenameTarget,
  racksSectionStorageKey,
  racksTagSections,
} from "../src/lib/rackLibrary";
import { libraryEditHref } from "../src/lib/circuitPaths";
import { nextFreeRacksPath, racksEditHref, racksPresentHref } from "../src/lib/rackPaths";
import { racksEditorCommands, RACKS_EXPORTS } from "../src/lib/rackCommands";
import { selectionBreakdown, selectionCounts } from "../src/lib/dashboardSelection";
import { bulkUndoSteps, runUndo, type UndoApi } from "../src/lib/dashboardUndo";
import { folderCountLabel } from "../src/lib/diagramLabel";
import { displayName } from "../src/lib/paths";
import { pruneRecent } from "../src/lib/recent";
import { DEFAULT_ELEVATION_VIEW, elevationPages, racksExportName, racksPrintSections, racksRasterStem, racksTitle } from "../src/racks/download";
import { racksShareSections } from "../src/racks/shareRacks";
import { blankRow, emptyRackElevation, withSiteField, type Rack, type RackDevice } from "../../server/src/racks/model.ts";
import type { RacksIndex } from "../src/hooks/useWorkspace";
import type { CommandContext } from "../src/lib/commands";

function elevation(path: string, tags: string[] = [], extra: Partial<RacksIndex> = {}): RacksIndex {
  return {
    path,
    name: displayName(path),
    mtimeMs: 1,
    racks: 0,
    devices: 0,
    pdus: 0,
    site: "",
    room: "",
    tenant: "",
    rackNames: [],
    deviceNames: [],
    preview: "",
    tags,
    ...extra,
  };
}

/** Two rows of synthetic racks. Names are made up. */
function sample() {
  let doc = emptyRackElevation("Lab hall");
  doc = withSiteField(doc, "site", "LAB1");
  doc.racks = [
    { ...(blankRow("racks", "r1") as Rack), name: "A01", row: "Row A", heightU: "42" },
    { ...(blankRow("racks", "r2") as Rack), name: "B01", row: "Row B", heightU: "24" },
  ];
  doc.devices = [{ ...(blankRow("devices", "d1") as RackDevice), rack: "A01", position: "10", heightU: "2", name: "lab-srv-01", role: "Server" }];
  return doc;
}

describe("rack elevation rename", () => {
  it("keeps a plain name and refuses other document types", () => {
    expect(racksRenameMessage("Hall A")).toBeNull();
    expect(racksRenameTarget("Hall A")).toBe("Hall A.racks.json");
    expect(racksRenameTarget("Hall A.racks.json")).toBe("Hall A.racks.json");
    expect(racksRenameMessage("Hall.mmd")).toBe("Rack elevations are not .mmd files.");
    expect(racksRenameMessage("Hall.cablemap.json")).toBe("Rack elevations are not cable maps.");
    expect(racksRenameMessage("Hall.circuits.json")).toBe("Rack elevations are not circuit inventories.");
    expect(racksRenameMessage("Hall.runbook.json")).toBe("Rack elevations are not change runbooks.");
    expect(racksRenameMessage("Sites/Hall")).toBe("Type a file name, not a folder path.");
    expect(racksRenameMessage("  ")).toBe("Name is required");
    expect(racksRenameTarget("Hall.mmd")).toBe("");
  });

  it("shows the name without the extension", () => {
    expect(displayName("Sites/Hall A.racks.json")).toBe("Hall A");
  });
});

describe("rack elevation library", () => {
  it("counts rack elevations in each folder", () => {
    const counts = racksCountsByFolder([{ path: "Sites/A.racks.json" }, { path: "Sites/B.racks.json" }, { path: "C.racks.json" }]);
    expect(counts.get("Sites")).toBe(2);
    expect(counts.get("")).toBe(1);
  });

  it("matches the site, a rack, a device, or a tag, and names only stays on the name", () => {
    const item = elevation("Sites/Hall.racks.json", ["dc"], {
      site: "LAB1",
      room: "Room 2",
      rackNames: ["A01", "Row A"],
      deviceNames: ["lab-srv-01", "SN-0001"],
    });
    expect(racksMatchReason(item, "lab1")?.label).toBe("Site");
    expect(racksMatchReason(item, "room 2")?.label).toBe("Room");
    expect(racksMatchReason(item, "a01")?.label).toBe("Rack");
    expect(racksMatchReason(item, "sn-0001")?.label).toBe("Device");
    expect(racksMatchReason(item, "dc")?.label).toBe("Tag");
    expect(racksMatchReason(item, "hall")?.label).toBe("File name");
    expect(racksMatchReason(item, "lab-srv", true)).toBeNull();
    expect(racksMatching([item, elevation("Lab.racks.json")], "srv").map((entry) => entry.path)).toEqual(["Sites/Hall.racks.json"]);
  });

  it("lists an elevation in each tag section and puts Untagged last", () => {
    const sections = racksTagSections([
      elevation("zeta.racks.json"),
      elevation("alpha.racks.json", ["dc", "core"]),
      elevation("beta.racks.json", ["core"]),
    ]);
    expect(sections.map((section) => section.title)).toEqual(["core", "dc", "Untagged"]);
    expect(sections[0]!.elevations.map((item) => item.path)).toEqual(["alpha.racks.json", "beta.racks.json"]);
    expect(racksSectionStorageKey({ title: "Untagged", untagged: true })).toBe("nerdgram.racksStart.untagged");
    expect(racksSectionStorageKey({ title: "a b", untagged: false })).toBe("nerdgram.racksStart.tag.a%20b");
  });

  it("suggests the next free name and opens elevations in their own editor", () => {
    expect(nextFreeRacksPath("Sites", "Hall", [])).toBe("Sites/Hall.racks.json");
    expect(nextFreeRacksPath("Sites", "Hall", ["Sites/Hall.racks.json"])).toBe("Sites/Hall 2.racks.json");
    expect(libraryEditHref("Sites/Hall.racks.json")).toBe("/tools/racks/edit/Sites/Hall.racks.json");
    expect(racksEditHref("Sites/Hall.racks.json")).toBe("/tools/racks/edit/Sites/Hall.racks.json");
    expect(racksPresentHref("Sites/Hall.racks.json")).toBe("/present/Sites/Hall.racks.json");
  });

  it("names rack elevations in folder counts, selections, and recent", () => {
    const folder = { name: "Sites", path: "Sites", type: "folder" as const, children: [] };
    expect(folderCountLabel(folder, 0, 0, 0, 2)).toContain("2 rack elevations");
    expect(folderCountLabel(folder, 0, 0, 0, 1)).toContain("1 rack elevation");
    const counts = selectionCounts([
      { path: "a.racks.json", kind: "racks" },
      { path: "c.mmd", kind: "diagram" },
    ]);
    expect(counts.racks).toBe(1);
    expect(selectionBreakdown(counts)).toBe("1 diagram, 1 rack elevation");
    const kept = pruneRecent(
      [
        { path: "a.racks.json", at: 2 },
        { path: "gone.racks.json", at: 1 },
      ],
      new Set<string>(),
      new Set<string>(),
      new Set<string>(),
      new Set<string>(),
      new Set(["a.racks.json"]),
    );
    expect(kept.map((entry) => entry.path)).toEqual(["a.racks.json"]);
  });
});

describe("rack elevation tag undo", () => {
  it("puts the previous tags back through the rack elevation API", async () => {
    const steps = bulkUndoSteps("tag", [{ path: "a.racks.json", kind: "racks", action: "tag", ok: true, previousTags: ["dc"], hash: "h2" }]);
    expect(steps).toEqual([expect.objectContaining({ op: "tags", racks: true, cable: false, tags: ["dc"] })]);
    const written: { path: string; tags?: string[] }[] = [];
    const fail = () => Promise.reject(new Error("not used"));
    const api: UndoApi = {
      restoreTrash: fail,
      move: fail,
      rename: fail,
      readFile: fail,
      writeFile: fail,
      readCableMap: fail,
      writeCableMap: fail,
      readRackElevation: async () => ({ hash: "h2", document: { tags: ["dc", "new"] } }),
      writeRackElevation: async (path, document) => {
        written.push({ path, tags: document.tags });
        return {};
      },
    };
    expect(await runUndo(steps, api)).toEqual([{ name: "a", ok: true }]);
    expect(written).toEqual([{ path: "a.racks.json", tags: ["dc"] }]);
  });
});

describe("rack elevation commands and export", () => {
  const ctx = (route: CommandContext["route"], extra: Partial<CommandContext> = {}) =>
    ({ route, readOnly: false, conflictOpen: false, ...extra }) as CommandContext;
  const handlers = {
    saved: true,
    readOnly: false,
    onHistory: () => undefined,
    onCreateTemplate: () => undefined,
    onPresent: () => undefined,
    onRename: () => undefined,
    onBookmark: () => undefined,
    onExport: () => undefined,
    onAddRack: () => undefined,
    onAddDevice: () => undefined,
  };

  it("shows only on the rack elevation editor", () => {
    const commands = racksEditorCommands(handlers);
    const present = commands.find((command) => command.id === "racks.present");
    expect(present?.title).toBe("Present rack elevation");
    expect(present?.when?.(ctx("racks"))).toBe(true);
    expect(present?.when?.(ctx("runbooks"))).toBe(false);
    expect(present?.when?.(ctx("racks", { conflictOpen: true }))).toBe(false);
    const rename = commands.find((command) => command.id === "racks.rename");
    expect(rename?.when?.(ctx("racks", { readOnly: true }))).toBe(false);
  });

  it("offers the picture exports along with the tables", () => {
    expect([...RACKS_EXPORTS]).toEqual(["csv", "json", "svg", "png", "png-transparent", "jpg", "pdf", "print", "html"]);
    const ids = racksEditorCommands(handlers).map((command) => command.id);
    expect(ids).toContain("racks.export.svg");
    expect(ids).toContain("racks.export.png");
    expect(ids).not.toContain("racks.export.markdown");
  });

  it("names export files after the document", () => {
    expect(racksExportName("Lab hall", "csv")).toBe("Lab hall-racks.csv");
    expect(racksExportName("Lab hall", "json")).toBe("Lab hall.racks.json");
    expect(racksExportName("Lab hall", "svg")).toBe("Lab hall-elevation.svg");
    expect(racksExportName("Lab/hall", "pdf")).toBe("Lab-hall-elevation.pdf");
    expect(racksRasterStem("Lab hall")).toBe("Lab hall-elevation");
    expect(racksTitle({ ...sample(), name: "  " })).toBe("Rack elevation");
  });

  it("draws one page per row, and only the rows the view shows", () => {
    const pages = elevationPages(sample(), DEFAULT_ELEVATION_VIEW);
    expect(pages.map((page) => page.heading)).toEqual(["Row A", "Row B"]);
    expect(pages[0]!.svg).toContain('data-rack-id="r1"');
    expect(pages[0]!.svg).not.toContain('data-rack-id="r2"');
    expect(elevationPages(sample(), { ...DEFAULT_ELEVATION_VIEW, row: "Row B" }).map((page) => page.heading)).toEqual(["Row B"]);
    // A rack picked in another row draws nothing, so that page is left out.
    expect(elevationPages(sample(), { face: "front", row: "Row B", rackId: "r1" })).toEqual([]);
  });

  it("prints the pictures first, then the site, then each table on a new page", () => {
    const sections = racksPrintSections(sample(), DEFAULT_ELEVATION_VIEW);
    // The new-document defaults (weight unit, rack height, voltage) are filled, so they print too.
    expect(sections.map((section) => section.heading)).toEqual(["Row A", "Row B", "Site", "Defaults", "Racks", "Devices", "Power"]);
    expect(sections[0]!.svg).toContain("<svg");
    expect(sections[1]!.pageStart).toBe(true);
    expect(sections[2]!.pageStart).toBe(true);
    expect(sections[3]!.pageStart).toBe(false);
    expect(sections.at(-1)!.emptyText).toBe("No PDUs yet.");
    const share = racksShareSections(sample());
    expect(share.map((section) => section.heading)).toEqual(["Row A", "Row B", "Site", "Defaults", "Racks", "Devices", "Power"]);
  });
});
