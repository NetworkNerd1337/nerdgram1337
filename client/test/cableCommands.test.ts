import { describe, expect, it } from "vitest";
import { cableEditorCommands } from "../src/lib/cableCommands";
import { collectCommands, EMPTY_COMMAND_HOST, type CommandContext } from "../src/lib/commands";
import { registerCommands } from "../src/lib/commands";

describe("cable editor commands", () => {
  it("lists history, present, rename, trash, exports, views, add row, and create as template", () => {
    const titles = cableEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onTrash: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    }).map((command) => command.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "History",
        "Present",
        "Rename file",
        "Move to trash",
        "Bookmark",
        "Export CSV",
        "Export PNG (transparent)",
        "Print",
        "Cable schedule",
        "Connection view",
        "Add row",
        "Create as template",
      ]),
    );
  });

  it("shows those commands only while a cable map is open", () => {
    const commands = cableEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onTrash: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    });
    const remove = registerCommands(commands);
    const cable: CommandContext = { ...EMPTY_COMMAND_HOST, route: "cable", query: "", navigate: () => undefined };
    const other: CommandContext = { ...cable, route: "dashboard" };
    expect(collectCommands(cable).some((command) => command.title === "Present")).toBe(true);
    expect(collectCommands(other).some((command) => command.title === "Present")).toBe(false);
    remove();
  });
});
