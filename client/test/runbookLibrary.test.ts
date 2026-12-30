import { describe, expect, it } from "vitest";
import {
  runbookCountsByFolder,
  runbookMatchReason,
  runbookRenameMessage,
  runbookRenameTarget,
  runbookSectionStorageKey,
  runbooksMatching,
  runbookTagSections,
} from "../src/lib/runbookLibrary";
import { libraryEditHref } from "../src/lib/circuitPaths";
import { nextFreeRunbookPath, runbookPresentHref } from "../src/lib/runbookPaths";
import { runbookEditorCommands, RUNBOOK_EXPORTS } from "../src/lib/runbookCommands";
import { selectionBreakdown, selectionCounts } from "../src/lib/dashboardSelection";
import { bulkUndoSteps, runUndo, type UndoApi } from "../src/lib/dashboardUndo";
import { folderCountLabel } from "../src/lib/diagramLabel";
import { displayName } from "../src/lib/paths";
import { pruneRecent } from "../src/lib/recent";
import { runbookExportName, runbookPdfRecord, runbookPdfRows, runbookPrintSections, runbookTitle } from "../src/runbooks/download";
import { emptyRunbook, STEP_FIELDS, type RunbookStep } from "../../server/src/runbooks/model.ts";
import type { RunbookIndex } from "../src/hooks/useWorkspace";
import type { CommandContext } from "../src/lib/commands";

function runbook(path: string, tags: string[] = [], extra: Partial<RunbookIndex> = {}): RunbookIndex {
  return {
    path,
    name: displayName(path),
    mtimeMs: 1,
    steps: 0,
    changeNumber: "",
    changeType: "Normal",
    state: "Draft",
    plannedStart: "",
    tasks: [],
    targets: [],
    tags,
    ...extra,
  };
}

describe("change runbook rename", () => {
  it("keeps a plain name and refuses other document types", () => {
    expect(runbookRenameMessage("Core upgrade")).toBeNull();
    expect(runbookRenameTarget("Core upgrade")).toBe("Core upgrade.runbook.json");
    expect(runbookRenameTarget("Core upgrade.runbook.json")).toBe("Core upgrade.runbook.json");
    expect(runbookRenameMessage("Core.mmd")).toBe("Change runbooks are not .mmd files.");
    expect(runbookRenameMessage("Core.cablemap.json")).toBe("Change runbooks are not cable maps.");
    expect(runbookRenameMessage("Core.circuits.json")).toBe("Change runbooks are not circuit inventories.");
    expect(runbookRenameMessage("Changes/Core")).toBe("Type a file name, not a folder path.");
    expect(runbookRenameMessage("  ")).toBe("Name is required");
    expect(runbookRenameTarget("Core.mmd")).toBe("");
  });

  it("shows the name without the extension", () => {
    expect(displayName("Changes/Core.runbook.json")).toBe("Core");
  });
});

describe("change runbook library", () => {
  it("counts runbooks in each folder", () => {
    const counts = runbookCountsByFolder([{ path: "Changes/A.runbook.json" }, { path: "Changes/B.runbook.json" }, { path: "C.runbook.json" }]);
    expect(counts.get("Changes")).toBe(2);
    expect(counts.get("")).toBe(1);
  });

  it("matches the change number, a task, a target, or a tag, and names only stays on the name", () => {
    const item = runbook("Changes/Core.runbook.json", ["wan"], {
      changeNumber: "CHG0001234",
      tasks: ["Save the running configuration"],
      targets: ["rtr-lab-01"],
    });
    expect(runbookMatchReason(item, "chg00012")?.label).toBe("Change number");
    expect(runbookMatchReason(item, "running config")?.label).toBe("Step");
    expect(runbookMatchReason(item, "rtr-lab")?.label).toBe("Target");
    expect(runbookMatchReason(item, "wan")?.label).toBe("Tag");
    expect(runbookMatchReason(item, "core")?.label).toBe("File name");
    expect(runbookMatchReason(item, "chg", true)).toBeNull();
    expect(runbooksMatching([item, runbook("Lab.runbook.json")], "rtr").map((entry) => entry.path)).toEqual(["Changes/Core.runbook.json"]);
  });

  it("lists a runbook in each tag section and puts Untagged last", () => {
    const sections = runbookTagSections([
      runbook("zeta.runbook.json"),
      runbook("alpha.runbook.json", ["wan", "core"]),
      runbook("beta.runbook.json", ["core"]),
    ]);
    expect(sections.map((section) => section.title)).toEqual(["core", "wan", "Untagged"]);
    expect(runbookSectionStorageKey({ title: "Untagged", untagged: true })).toBe("nerdgram.runbookStart.untagged");
    expect(runbookSectionStorageKey({ title: "a b", untagged: false })).toBe("nerdgram.runbookStart.tag.a%20b");
  });

  it("suggests the next free name and opens runbooks in their own editor", () => {
    expect(nextFreeRunbookPath("Changes", "Core", [])).toBe("Changes/Core.runbook.json");
    expect(nextFreeRunbookPath("Changes", "Core", ["Changes/Core.runbook.json"])).toBe("Changes/Core 2.runbook.json");
    expect(libraryEditHref("Changes/Core.runbook.json")).toBe("/tools/runbooks/edit/Changes/Core.runbook.json");
    expect(runbookPresentHref("Changes/Core.runbook.json")).toBe("/present/Changes/Core.runbook.json");
  });

  it("names change runbooks in folder counts, selections, and recent", () => {
    const folder = { name: "Changes", path: "Changes", type: "folder" as const, children: [] };
    expect(folderCountLabel(folder, 0, 0, 2)).toContain("2 change runbooks");
    expect(folderCountLabel(folder, 0, 0, 1)).toContain("1 change runbook");
    const counts = selectionCounts([
      { path: "a.runbook.json", kind: "runbooks" },
      { path: "c.mmd", kind: "diagram" },
    ]);
    expect(counts.runbooks).toBe(1);
    expect(selectionBreakdown(counts)).toBe("1 diagram, 1 change runbook");
    const kept = pruneRecent(
      [
        { path: "a.runbook.json", at: 2 },
        { path: "gone.runbook.json", at: 1 },
      ],
      new Set<string>(),
      new Set<string>(),
      new Set<string>(),
      new Set(["a.runbook.json"]),
    );
    expect(kept.map((entry) => entry.path)).toEqual(["a.runbook.json"]);
  });
});

describe("change runbook tag undo", () => {
  it("puts the previous tags back through the runbook API", async () => {
    const steps = bulkUndoSteps("tag", [
      { path: "a.runbook.json", kind: "runbooks", action: "tag", ok: true, previousTags: ["wan"], hash: "h2" },
    ]);
    expect(steps).toEqual([expect.objectContaining({ op: "tags", runbooks: true, cable: false, tags: ["wan"] })]);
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
      readRunbook: async () => ({ hash: "h2", document: { tags: ["wan", "new"] } }),
      writeRunbook: async (path, document) => {
        written.push({ path, tags: document.tags });
        return {};
      },
    };
    expect(await runUndo(steps, api)).toEqual([{ name: "a", ok: true }]);
    expect(written).toEqual([{ path: "a.runbook.json", tags: ["wan"] }]);
  });
});

describe("change runbook commands and export", () => {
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
    onAddRow: () => undefined,
    onRun: () => undefined,
  };

  it("shows only on the change runbook editor", () => {
    const commands = runbookEditorCommands(handlers);
    const present = commands.find((command) => command.id === "runbooks.present");
    expect(present?.title).toBe("Present change runbook");
    expect(present?.when?.(ctx("runbooks"))).toBe(true);
    expect(present?.when?.(ctx("circuits"))).toBe(false);
    expect(present?.when?.(ctx("runbooks", { conflictOpen: true }))).toBe(false);
    const rename = commands.find((command) => command.id === "runbooks.rename");
    expect(rename?.when?.(ctx("runbooks", { readOnly: true }))).toBe(false);
  });

  it("offers the Markdown MOP and the table exports, and no picture exports", () => {
    expect([...RUNBOOK_EXPORTS]).toEqual(["markdown", "csv", "json", "pdf", "print", "html"]);
    const ids = runbookEditorCommands(handlers).map((command) => command.id);
    expect(ids).toContain("runbooks.export.markdown");
    expect(ids).not.toContain("runbooks.export.png");
    expect(runbookExportName("Core: upgrade", "markdown")).toBe("Core- upgrade-mop.md");
    expect(runbookExportName("Core", "csv")).toBe("Core-runbook.csv");
    expect(runbookExportName("Core", "json")).toBe("Core.runbook.json");
    expect(runbookExportName("Core", "pdf")).toBe("Core-mop.pdf");
  });

  it("titles the PDF by change number and numbers steps within each phase", () => {
    const doc = emptyRunbook("Core upgrade");
    doc.fields.changeNumber = "CHG0001234";
    const step = (id: string, phase: string, task: string): RunbookStep =>
      ({ ...Object.fromEntries(STEP_FIELDS.map((field) => [field, ""])), id, phase, task }) as RunbookStep;
    doc.steps = [
      step("s1", "Pre-check", "Save config"),
      step("s2", "Implementation", "Upgrade"),
      step("s3", "Rollback", "Boot old image"),
      step("s4", "Rollback", "Restore config"),
    ];
    expect(runbookTitle(doc)).toBe("CHG0001234: Core upgrade");
    const rows = runbookPdfRows(doc);
    expect(rows[0]?.[0]).toBe("Step");
    expect(rows[0]).not.toContain("Phase");
    expect(rows.slice(1).map((row) => row[0])).toEqual(["Pre-check 1", "Implementation 1", "Rollback 1", "Rollback 2"]);
  });
});

describe("change runbook PDF and print contents", () => {
  const step = (id: string, phase: string, task: string): RunbookStep =>
    ({ ...Object.fromEntries(STEP_FIELDS.map((field) => [field, ""])), id, phase, task }) as RunbookStep;

  it("puts the filled change record first, then the steps on a new page", () => {
    const doc = emptyRunbook("Core upgrade");
    doc.fields.changeNumber = "CHG0001234";
    doc.fields.backoutPlan = "Boot the previous image.\nReload.";
    doc.steps = [step("s1", "Pre-check", "Save config"), step("s2", "Rollback", "Boot old image")];
    expect(runbookPdfRecord(doc).map((section) => section.heading)).toEqual(["Change record", "Plans"]);
    expect(runbookPdfRecord(doc)[1]!.rows).toEqual([["Backout or rollback plan", "Boot the previous image.\nReload."]]);
    const sections = runbookPrintSections(doc);
    expect(sections.map((section) => section.heading)).toEqual(["Change record", "Plans", "Steps"]);
    expect(sections[0]!.layout).toBe("fields");
    expect(sections[0]!.table[1]).toEqual(["Change number", "CHG0001234"]);
    const steps = sections[2]!;
    expect(steps.pageStart).toBe(true);
    expect(steps.table.slice(1).map((row) => row[0])).toEqual(["Pre-check 1", "Rollback 1"]);
  });

  it("still prints a change record heading and the steps when nothing is filled in", () => {
    const doc = emptyRunbook("Blank");
    doc.fields.changeType = "";
    doc.fields.state = "";
    const sections = runbookPrintSections(doc);
    expect(sections.map((section) => section.heading)).toEqual(["Change record", "Steps"]);
    expect(sections[0]!.emptyText).toBe("No change record fields are filled in.");
    expect(sections[1]!.emptyText).toBe("No steps yet.");
  });
});
