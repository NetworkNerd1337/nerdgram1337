import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

/** The exports a circuit inventory offers, in menu order. They reuse the cable map export menu. */
export const CIRCUIT_EXPORTS: readonly CableExportId[] = ["csv", "json", "pdf", "print", "html"];

const EXPORT_TITLES: Partial<Record<CableExportId, string>> = {
  csv: "Export as CSV",
  json: "Export as JSON",
  pdf: "Export as PDF",
  print: "Print",
  html: "Share (HTML)",
};

export type CircuitCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onCreateTemplate: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onAddRow: () => void;
};

function circuits(ctx: CommandContext): boolean {
  return ctx.route === "circuits" && !ctx.conflictOpen;
}

export function circuitEditorCommands(handlers: CircuitCommandHandlers): PaletteCommand[] {
  return [
    {
      id: "circuits.history",
      title: "History",
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => circuits(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "circuits.present",
      title: "Present circuit inventory",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5"],
      shortcut: "F5",
      order: 201,
      when: circuits,
      run: () => handlers.onPresent(),
    },
    {
      id: "circuits.rename",
      title: "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => circuits(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "circuits.bookmark",
      title: "Bookmark",
      section: "Editor",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => circuits(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    ...CIRCUIT_EXPORTS.map(
      (id, index): PaletteCommand => ({
        id: `circuits.export.${id}`,
        title: EXPORT_TITLES[id] ?? id,
        section: "Export",
        keywords: ["download", "export", id],
        order: 210 + index,
        when: circuits,
        run: () => handlers.onExport(id),
      }),
    ),
    {
      id: "circuits.createTemplate",
      title: "Create as template",
      section: "Editor",
      keywords: ["template", "gallery", "starter"],
      order: 241,
      when: circuits,
      run: () => handlers.onCreateTemplate(),
    },
    {
      id: "circuits.addRow",
      title: "Add circuit",
      section: "Editor",
      keywords: ["row", "inventory"],
      order: 240,
      when: (ctx) => circuits(ctx) && !ctx.readOnly,
      run: () => handlers.onAddRow(),
    },
  ];
}
