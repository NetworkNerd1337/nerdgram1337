import { describe, expect, it } from "vitest";
import { cableEditorCommands } from "../src/lib/cableCommands";
import { collectCommands, EMPTY_COMMAND_HOST, type CommandContext } from "../src/lib/commands";
import { registerCommands } from "../src/lib/commands";

describe("cable editor commands", () => {
  it("lists history, present, rename, exports, views, add row, and create as template", () => {
    const titles = cableEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onCheckNeighbors: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    }).map((command) => command.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "History",
        "Present cable map",
        "Rename file",
        "Bookmark",
        "Export as CSV",
        "Export as Mermaid",
        "Export as Labels",
        "Share (HTML)",
        "Export as PNG (transparent)",
        "Print",
        "Cable schedule",
        "Connection view",
        "Add row",
        "Create as template",
      ]),
    );
    expect(titles).not.toContain("Export as MERMAID");
    expect(titles).not.toContain("Export as labels");
  });

  it("shows those commands only while a cable map is open", () => {
    const commands = cableEditorCommands({
      saved: true,
      readOnly: false,
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onCheckNeighbors: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
      view: "grid",
    });
    const remove = registerCommands(commands);
    const cable: CommandContext = { ...EMPTY_COMMAND_HOST, route: "cable", query: "", navigate: () => undefined };
    const other: CommandContext = { ...cable, route: "dashboard" };
    const templateTitles = cableEditorCommands({
      saved: false,
      readOnly: false,
      template: true,
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onCheckNeighbors: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    }).map((command) => command.title);
    expect(templateTitles).toContain("Rename template");
    expect(templateTitles).not.toContain("Rename file");

    expect(collectCommands(cable).some((command) => command.title === "Present cable map")).toBe(true);
    expect(collectCommands(cable).some((command) => command.title === "Present diagram")).toBe(false);
    expect(collectCommands(other).some((command) => command.title === "Present cable map")).toBe(false);
    const schedule = collectCommands(cable).map((command) => command.title);
    expect(schedule).not.toContain("Export as JPG");
    expect(schedule).not.toContain("Export as PNG (transparent)");
    const picture = cableEditorCommands({
      saved: true,
      readOnly: false,
      view: "connection",
      onHistory: () => undefined,
      onPresent: () => undefined,
      onRename: () => undefined,
      onBookmark: () => undefined,
      onExport: () => undefined,
      onView: () => undefined,
      onCheckNeighbors: () => undefined,
      onAddRow: () => undefined,
      onCreateTemplate: () => undefined,
    });
    const dropPicture = registerCommands(picture);
    expect(collectCommands(cable).some((command) => command.title === "Export as JPG")).toBe(true);
    dropPicture();
    remove();
  });
});