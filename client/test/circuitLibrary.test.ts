import { describe, expect, it } from "vitest";
import {
  circuitCountsByFolder,
  circuitInventoriesMatching,
  circuitMatchReason,
  circuitRenameMessage,
  circuitRenameTarget,
  circuitSectionStorageKey,
  circuitTagSections,
} from "../src/lib/circuitLibrary";
import { libraryEditHref, nextFreeCircuitPath } from "../src/lib/circuitPaths";
import { circuitEditorCommands, CIRCUIT_EXPORTS } from "../src/lib/circuitCommands";
import { selectionBreakdown, selectionCounts } from "../src/lib/dashboardSelection";
import { bulkUndoSteps, runUndo, type UndoApi } from "../src/lib/dashboardUndo";
import { folderCountLabel } from "../src/lib/diagramLabel";
import { displayName } from "../src/lib/paths";
import { pruneRecent } from "../src/lib/recent";
import type { CircuitInventoryIndex } from "../src/hooks/useWorkspace";
import type { CommandContext } from "../src/lib/commands";

function inventory(path: string, tags: string[] = [], extra: Partial<CircuitInventoryIndex> = {}): CircuitInventoryIndex {
  return { path, name: displayName(path), mtimeMs: 1, circuits: 0, circuitIds: [], carriers: [], tags, ...extra };
}

describe("circuit inventory rename", () => {
  it("keeps a plain name and refuses other document types", () => {
    expect(circuitRenameMessage("WAN")).toBeNull();
    expect(circuitRenameTarget("WAN")).toBe("WAN.circuits.json");
    expect(circuitRenameTarget("WAN.circuits.json")).toBe("WAN.circuits.json");
    expect(circuitRenameMessage("WAN.mmd")).toBe("Circuit inventories are not .mmd files.");
    expect(circuitRenameMessage("WAN.cablemap.json")).toBe("Circuit inventories are not cable maps.");
    expect(circuitRenameMessage("Sites/WAN")).toBe("Type a file name, not a folder path.");
    expect(circuitRenameMessage("  ")).toBe("Name is required");
    expect(circuitRenameTarget("WAN.mmd")).toBe("");
  });

  it("shows the name without the extension", () => {
    expect(displayName("Sites/WAN.circuits.json")).toBe("WAN");
  });
});

describe("circuit inventory library", () => {
  it("counts inventories in each folder", () => {
    const counts = circuitCountsByFolder([{ path: "Sites/A.circuits.json" }, { path: "Sites/B.circuits.json" }, { path: "C.circuits.json" }]);
    expect(counts.get("Sites")).toBe(2);
    expect(counts.get("")).toBe(1);
  });

  it("matches the file name, a circuit ID, a carrier, or a tag, and names only stays on the name", () => {
    const item = inventory("Sites/WAN.circuits.json", ["core"], { circuitIds: ["ACME-100-221"], carriers: ["Example Telecom"] });
    expect(circuitMatchReason(item, "acme-100")?.label).toBe("Circuit ID");
    expect(circuitMatchReason(item, "example tel")?.label).toBe("Carrier");
    expect(circuitMatchReason(item, "core")?.label).toBe("Tag");
    expect(circuitMatchReason(item, "wan")?.label).toBe("File name");
    expect(circuitMatchReason(item, "acme", true)).toBeNull();
    expect(circuitInventoriesMatching([item, inventory("Lab.circuits.json")], "acme").map((entry) => entry.path)).toEqual([
      "Sites/WAN.circuits.json",
    ]);
  });

  it("lists an inventory in each tag section and puts Untagged last", () => {
    const sections = circuitTagSections([
      inventory("zeta.circuits.json"),
      inventory("alpha.circuits.json", ["wan", "core"]),
      inventory("beta.circuits.json", ["core"]),
    ]);
    expect(sections.map((section) => section.title)).toEqual(["core", "wan", "Untagged"]);
    expect(sections[0]?.inventories.map((item) => item.path)).toEqual(["alpha.circuits.json", "beta.circuits.json"]);
    expect(circuitTagSections([inventory("zeta.circuits.json"), inventory("a.circuits.json", ["wan"])], ["wan"]).map((s) => s.title)).toEqual([
      "wan",
    ]);
    expect(circuitSectionStorageKey({ title: "Untagged", untagged: true })).toBe("nerdgram.circuitStart.untagged");
    expect(circuitSectionStorageKey({ title: "a b", untagged: false })).toBe("nerdgram.circuitStart.tag.a%20b");
  });

  it("suggests the next free name in a folder", () => {
    expect(nextFreeCircuitPath("Sites", "WAN", [])).toBe("Sites/WAN.circuits.json");
    expect(nextFreeCircuitPath("Sites", "WAN", ["Sites/WAN.circuits.json", "Sites/WAN 2.circuits.json"])).toBe("Sites/WAN 3.circuits.json");
  });

  it("opens each document type in its own editor", () => {
    expect(libraryEditHref("Sites/WAN.circuits.json")).toBe("/tools/circuits/edit/Sites/WAN.circuits.json");
    expect(libraryEditHref("Sites/Closet.cablemap.json")).toBe("/tools/cables/edit/Sites/Closet.cablemap.json");
    expect(libraryEditHref("Sites/core.mmd")).toBe("/edit/Sites/core.mmd");
  });

  it("names circuit inventories in folder counts and selections", () => {
    const folder = { name: "Sites", path: "Sites", type: "folder" as const, children: [] };
    expect(folderCountLabel(folder, 0, 2)).toContain("2 circuit inventories");
    expect(folderCountLabel(folder, 1, 1)).toContain("1 circuit inventory");
    const counts = selectionCounts([
      { path: "a.circuits.json", kind: "circuits" },
      { path: "b.circuits.json", kind: "circuits" },
      { path: "c.mmd", kind: "diagram" },
    ]);
    expect(counts.circuits).toBe(2);
    expect(counts.diagrams).toBe(1);
    expect(selectionBreakdown(counts)).toBe("1 diagram, 2 circuit inventories");
  });

  it("keeps recent inventories that still exist and drops the rest", () => {
    const kept = pruneRecent(
      [
        { path: "a.circuits.json", at: 2 },
        { path: "gone.circuits.json", at: 1 },
      ],
      new Set<string>(),
      new Set<string>(),
      new Set(["a.circuits.json"]),
    );
    expect(kept.map((entry) => entry.path)).toEqual(["a.circuits.json"]);
  });
});

describe("circuit inventory tag undo", () => {
  it("puts the previous tags back through the circuit inventory API", async () => {
    const steps = bulkUndoSteps("tag", [
      { path: "a.circuits.json", kind: "circuits", action: "tag", ok: true, previousTags: ["wan"], hash: "h2" },
    ]);
    expect(steps).toEqual([expect.objectContaining({ op: "tags", circuits: true, cable: false, tags: ["wan"] })]);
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
      readCircuitInventory: async () => ({ hash: "h2", document: { tags: ["wan", "new"] } }),
      writeCircuitInventory: async (path, document) => {
        written.push({ path, tags: document.tags });
        return {};
      },
    };
    const results = await runUndo(steps, api);
    expect(results).toEqual([{ name: "a", ok: true }]);
    expect(written).toEqual([{ path: "a.circuits.json", tags: ["wan"] }]);
  });
});

describe("circuit inventory commands", () => {
  const ctx = (route: CommandContext["route"], extra: Partial<CommandContext> = {}) => ({ route, readOnly: false, conflictOpen: false, ...extra }) as CommandContext;
  const handlers = {
    saved: true,
    readOnly: false,
    onHistory: () => undefined,
    onCreateTemplate: () => undefined,
    onPresent: () => undefined,
    onRename: () => undefined,
    onBookmark: () => undefined,
    onExport: () => undefined,
    onAddRow: () => undefined,
  };

  it("shows only on the circuit inventory editor", () => {
    const commands = circuitEditorCommands(handlers);
    const present = commands.find((command) => command.id === "circuits.present");
    expect(present?.when?.(ctx("circuits"))).toBe(true);
    expect(present?.when?.(ctx("cable"))).toBe(false);
    expect(present?.when?.(ctx("circuits", { conflictOpen: true }))).toBe(false);
    const rename = commands.find((command) => command.id === "circuits.rename");
    expect(rename?.when?.(ctx("circuits", { readOnly: true }))).toBe(false);
  });

  it("offers the table exports and no picture exports", () => {
    expect([...CIRCUIT_EXPORTS]).toEqual(["csv", "json", "pdf", "print", "html"]);
    const ids = circuitEditorCommands(handlers).map((command) => command.id);
    expect(ids).toContain("circuits.export.csv");
    expect(ids).not.toContain("circuits.export.png");
  });
});
