import { describe, expect, it, vi } from "vitest";
import { api } from "../src/api";
import "../src/lib/syncCommands";
import { collectCommands, EMPTY_COMMAND_HOST, RESERVED_SHORTCUTS, type CommandContext } from "../src/lib/commands";

function context(): CommandContext {
  return {
    ...EMPTY_COMMAND_HOST,
    query: "",
    navigate: () => undefined,
    route: "dashboard",
  };
}

describe("Git sync commands", () => {
  it("registers Sync now and status without a shortcut", () => {
    const commands = collectCommands(context());
    const syncNow = commands.find((command) => command.id === "sync.now");
    const status = commands.find((command) => command.id === "sync.status");
    expect(syncNow?.title).toBe("Sync now");
    expect(status?.title).toBe("Git sync status");
    expect(syncNow?.shortcut).toBeUndefined();
    expect(status?.shortcut).toBeUndefined();
    expect(RESERVED_SHORTCUTS).not.toContain(syncNow?.shortcut);
  });

  it("opens the Git sync card, also when sync is off", async () => {
    vi.spyOn(api, "syncNow").mockRejectedValue(new Error("Sync is not on."));
    const opened: string[] = [];
    const ctx = { ...context(), navigate: (to: string) => void opened.push(to) } as CommandContext;
    const commands = collectCommands(ctx);
    await commands.find((command) => command.id === "sync.now")?.run(ctx);
    await commands.find((command) => command.id === "sync.status")?.run(ctx);
    expect(opened).toEqual(["/settings#github-sync", "/settings#github-sync"]);
  });
});
