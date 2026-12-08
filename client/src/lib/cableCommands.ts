import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

export type CableViewId = "grid" | "connection" | "trace" | "racks" | "hierarchy";

const VIEWS: { id: CableViewId; title: string }[] = [
  { id: "grid", title: "Cable schedule" },
  { id: "connection", title: "Connection view" },
  { id: "trace", title: "Trace a cable" },
  { id: "racks", title: "Rack and panel" },
  { id: "hierarchy", title: "Hierarchy" },
];

const EXPORTS: { id: CableExportId; title: string }[] = [
  { id: "csv", title: "Export CSV" },
  { id: "json", title: "Export JSON" },
  { id: "mermaid", title: "Export Mermaid" },
  { id: "svg", title: "Export SVG" },
  { id: "png", title: "Export PNG" },
  { id: "png-transparent", title: "Export PNG (transparent)" },
  { id: "jpg", title: "Export JPG" },
  { id: "pdf", title: "Export PDF" },
  { id: "labels", title: "Export labels" },
  { id: "print", title: "Print" },
];

export type CableCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onPresent: () => void;
  onRename: () => void;
  onTrash: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onView: (id: CableViewId) => void;
  onAddRow: () => void;
  onCreateTemplate: () => void;
};

function cable(ctx: CommandContext): boolean {
  return ctx.route === "cable" && !ctx.conflictOpen;
}

export function cableEditorCommands(handlers: CableCommandHandlers): PaletteCommand[] {
  const ready = (ctx: CommandContext) => cable(ctx);
  return [
    {
      id: "cable.history",
      title: "History",
      section: "Cable map",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => ready(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "cable.present",
      title: "Present",
      section: "Cable map",
      keywords: ["slideshow", "fullscreen", "f5"],
      shortcut: "F5",
      order: 201,
      when: ready,
      run: () => handlers.onPresent(),
    },
    {
      id: "cable.rename",
      title: "Rename file",
      section: "Cable map",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => ready(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "cable.trash",
      title: "Move to trash",
      section: "Cable map",
      keywords: ["delete"],
      order: 203,
      when: (ctx) => ready(ctx) && handlers.saved && !ctx.readOnly,
      run: () => handlers.onTrash(),
    },
    {
      id: "cable.bookmark",
      title: "Bookmark",
      section: "Cable map",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => ready(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    ...EXPORTS.map(
      (item, index): PaletteCommand => ({
        id: `cable.export.${item.id}`,
        title: item.title,
        section: "Export",
        keywords: ["download", "export", item.id],
        order: 210 + index,
        when: ready,
        run: () => handlers.onExport(item.id),
      }),
    ),
    ...VIEWS.map(
      (item, index): PaletteCommand => ({
        id: `cable.view.${item.id}`,
        title: item.title,
        section: "View",
        keywords: ["switch view", item.id],
        order: 230 + index,
        when: ready,
        run: () => handlers.onView(item.id),
      }),
    ),
    {
      id: "cable.addRow",
      title: "Add row",
      section: "Cable map",
      keywords: ["schedule", "run"],
      order: 240,
      when: (ctx) => ready(ctx) && !ctx.readOnly,
      run: () => handlers.onAddRow(),
    },
    {
      id: "cable.createTemplate",
      title: "Create as template",
      section: "Cable map",
      keywords: ["template", "gallery"],
      order: 241,
      when: ready,
      run: () => handlers.onCreateTemplate(),
    },
  ];
}
