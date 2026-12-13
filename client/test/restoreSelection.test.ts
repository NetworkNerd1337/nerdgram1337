import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api";
import { restoreSummary, restoreTrashSelection } from "../src/lib/restoreSelection";

function collision(id: string) {
  return new ApiError(409, { error: "Something already exists at that path.", code: "collision", path: `${id}.mmd`, suggestedPath: `${id} (restored).mmd` });
}

describe("bulk trash restore", () => {
  it("continues after cancel and reports the skipped item", async () => {
    const restore = vi.fn(async (id: string) => {
      if (id === "folder") throw collision(id);
    });
    const ask = vi.fn(async () => "cancel" as const);
    const result = await restoreTrashSelection(["keep", "folder", "next", "last"], restore, ask);
    expect(result).toEqual({ restored: 3, total: 4, skipped: ["folder"], failed: [] });
    expect(restoreSummary(result)).toBe("Restored 3 of 4. 1 skipped.");
    expect(restore.mock.calls.map((call) => call[0])).toEqual(["keep", "folder", "next", "last"]);
    expect(ask).toHaveBeenCalledOnce();
  });

  it("replaces a collision and keeps going", async () => {
    const restore = vi.fn(async (id: string, options?: { overwrite?: boolean }) => {
      if (id === "folder" && !options?.overwrite) throw collision(id);
    });
    const result = await restoreTrashSelection(["folder", "other"], restore, async () => "overwrite");
    expect(result.restored).toBe(2);
    expect(result.skipped).toEqual([]);
    expect(restore).toHaveBeenCalledWith("folder", { overwrite: true });
    expect(restoreSummary(result)).toBe("Restored 2 of 2.");
  });
});
