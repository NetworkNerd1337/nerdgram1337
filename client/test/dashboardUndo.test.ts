/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it, vi } from "vitest";
import type { BulkItemOutcome } from "../src/lib/dashboardSelection";
import {
  bulkMoveToast,
  bulkTagToast,
  bulkTrashToast,
  bulkUndoSteps,
  isTextField,
  moveToast,
  newestTrashId,
  renameToast,
  runUndo,
  trashToast,
  undoSummary,
  type UndoApi,
} from "../src/lib/dashboardUndo";

function outcome(partial: Partial<BulkItemOutcome> & Pick<BulkItemOutcome, "path" | "kind" | "action">): BulkItemOutcome {
  return { ok: true, ...partial };
}

function api(overrides: Partial<UndoApi> = {}): UndoApi {
  return {
    restoreTrash: vi.fn(async () => ({ path: "Wan.mmd" })),
    move: vi.fn(async () => ({ path: "Wan.mmd" })),
    rename: vi.fn(async () => ({ path: "Wan.mmd" })),
    readFile: vi.fn(async () => ({ content: "flowchart LR\n  A[One]\n", hash: "same" })),
    writeFile: vi.fn(async () => ({ hash: "next" })),
    readCableMap: vi.fn(async () => ({ hash: "same", document: { tags: ["core"] } })),
    writeCableMap: vi.fn(async () => ({ hash: "next" })),
    ...overrides,
  };
}

describe("dashboard undo records", () => {
  it("describes trash, move, rename, and a bulk action", () => {
    expect(trashToast("Wan")).toBe('Moved "Wan" to trash.');
    expect(moveToast("Wan", "Lab")).toBe('Moved "Wan" to Lab.');
    expect(moveToast("Wan", "")).toBe('Moved "Wan" to the workspace root.');
    expect(renameToast("Site")).toBe('Renamed to "Site".');
    expect(bulkTrashToast(14)).toBe("Moved 14 items to trash.");
    expect(bulkMoveToast(2, "Lab")).toBe("Moved 2 items to Lab.");
    expect(bulkTagToast(1)).toBe("Tagged 1 item.");
  });

  it("builds one undo step per successful item and skips a child that moved with its folder", () => {
    const trash = [{ id: "t-wan", originalPath: "Wan.mmd", deletedAt: "2026-01-02T00:00:00.000Z" }];
    expect(newestTrashId([...trash, { id: "old", originalPath: "Wan.mmd", deletedAt: "2026-01-01T00:00:00.000Z" }], "Wan.mmd")).toBe("t-wan");
    const steps = bulkUndoSteps(
      "move",
      [
        outcome({ path: "Lab", kind: "folder", action: "move", from: "Lab", to: "Dest/Lab" }),
        outcome({ path: "Lab/Wan.mmd", kind: "diagram", action: "move", from: "Lab/Wan.mmd", reason: "Moves with its folder." }),
        outcome({ path: "Other.mmd", kind: "diagram", action: "move", ok: false, reason: "locked" }),
      ],
    );
    expect(steps).toEqual([{ op: "move", path: "Dest/Lab", folder: "", name: "Lab" }]);
    const tagged = bulkUndoSteps("tag", [
      outcome({ path: "Lab", kind: "folder", action: "tag", reason: "Folders are not tagged." }),
      outcome({ path: "Wan.mmd", kind: "diagram", action: "tag", previousTags: ["core"], nextTags: ["core", "edge"], hash: "abc" }),
    ]);
    expect(tagged).toEqual([{ op: "tags", path: "Wan.mmd", cable: false, tags: ["core"], name: "Wan", hash: "abc" }]);
  });

  it("does not overwrite a taken name, a lock, an edit, or an emptied trash item", async () => {
    const taken = api({
      move: vi.fn(async () => {
        throw Object.assign(new Error("exists"), { code: "collision" });
      }),
    });
    const moved = await runUndo([{ op: "move", path: "Lab/Wan.mmd", folder: "", name: "Wan" }], taken);
    expect(moved[0]).toMatchObject({ ok: false, reason: "That name is already taken." });
    expect(undoSummary(moved)).toMatch(/Undid 0 of 1/);

    const locked = api({
      rename: vi.fn(async () => {
        throw Object.assign(new Error("locked"), { code: "locked" });
      }),
    });
    const renamed = await runUndo([{ op: "rename", path: "Site.mmd", to: "Wan.mmd", name: "Wan" }], locked);
    expect(renamed[0]?.reason).toMatch(/open in an editor/);

    const emptied = api({
      restoreTrash: vi.fn(async () => {
        throw Object.assign(new Error("missing"), { code: "not_found" });
      }),
    });
    const restored = await runUndo([{ op: "restore", trashId: "gone", name: "Wan" }], emptied);
    expect(restored[0]?.reason).toMatch(/no longer in the trash/);

    const edited = api({
      readFile: vi.fn(async () => ({ content: "flowchart LR\n  A[Changed]\n", hash: "other" })),
    });
    const tags = await runUndo(
      [{ op: "tags", path: "Wan.mmd", cable: false, tags: ["core"], name: "Wan", hash: "abc" }],
      edited,
    );
    expect(tags[0]?.reason).toBe("It was edited since.");
    expect(edited.writeFile).not.toHaveBeenCalled();
  });

  it("keeps going after one bulk item fails", async () => {
    const calls: string[] = [];
    const client = api({
      restoreTrash: vi.fn(async (id: string) => {
        calls.push(id);
        if (id === "bad") throw Object.assign(new Error("locked"), { code: "locked" });
      }),
    });
    const results = await runUndo(
      [
        { op: "restore", trashId: "bad", name: "Wan" },
        { op: "restore", trashId: "ok", name: "Site" },
      ],
      client,
    );
    expect(calls).toEqual(["ok", "bad"]);
    expect(undoSummary(results)).toMatch(/Undid 1 of 2/);
    expect(undoSummary(results)).toMatch(/Wan:/);
  });

  it("treats a checkbox as outside a text field and a search box as inside one", () => {
    const box = document.createElement("input");
    const check = document.createElement("input");
    check.type = "checkbox";
    expect(isTextField(box)).toBe(true);
    expect(isTextField(check)).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});
