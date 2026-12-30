import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

/** The exports a change runbook offers, in menu order. They reuse the cable map export menu. */
export const RUNBOOK_EXPORTS: readonly CableExportId[] = ["markdown", "csv", "json", "pdf", "print", "html"];

const EXPORT_TITLES: Partial<Record<CableExportId, string>> = {
  markdown: "Export as Markdown (MOP)",
  csv: "Export steps as CSV",
  json: "Export as JSON",
  pdf: "Export as PDF",
  print: "Print",
  html: "Share (HTML)",
};

export type RunbookCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onCreateTemplate: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onAddRow: () => void;
  onRun: () => void;
};

function runbooks(ctx: CommandContext): boolean {
  return ctx.route === "runbooks" && !ctx.conflictOpen;
}

export function runbookEditorCommands(handlers: RunbookCommandHandlers): PaletteCommand[] {
  return [
    {
      id: "runbooks.history",
      title: "History",
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => runbooks(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "runbooks.present",
      title: "Present change runbook",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5"],
      shortcut: "F5",
      order: 201,
      when: runbooks,
      run: () => handlers.onPresent(),
    },
    {
      id: "runbooks.rename",
      title: "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => runbooks(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "runbooks.bookmark",
      title: "Bookmark",
      section: "Editor",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => runbooks(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    ...RUNBOOK_EXPORTS.map(
      (id, index): PaletteCommand => ({
        id: `runbooks.export.${id}`,
        title: EXPORT_TITLES[id] ?? id,
        section: "Export",
        keywords: ["download", "export", id],
        order: 210 + index,
        when: runbooks,
        run: () => handlers.onExport(id),
      }),
    ),
    {
      id: "runbooks.createTemplate",
      title: "Create as template",
      section: "Editor",
      keywords: ["template", "gallery", "starter"],
      order: 241,
      when: runbooks,
      run: () => handlers.onCreateTemplate(),
    },
    {
      id: "runbooks.run",
      title: "Run change",
      section: "Editor",
      keywords: ["start", "execute", "actual", "step", "window"],
      order: 199,
      when: runbooks,
      run: () => handlers.onRun(),
    },
    {
      id: "runbooks.addRow",
      title: "Add step",
      section: "Editor",
      keywords: ["row", "runbook", "task", "mop"],
      order: 240,
      when: (ctx) => runbooks(ctx) && !ctx.readOnly,
      run: () => handlers.onAddRow(),
    },
  ];
}
