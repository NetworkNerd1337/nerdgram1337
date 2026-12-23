import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

export type CableViewId = "grid" | "connection" | "trace" | "racks" | "hierarchy" | "strands" | "splices";

const VIEWS: { id: CableViewId; title: string }[] = [
  { id: "grid", title: "Cable schedule" },
  { id: "connection", title: "Connection view" },
  { id: "trace", title: "Trace a cable" },
  { id: "racks", title: "Rack and panel" },
  { id: "hierarchy", title: "Hierarchy" },
  { id: "strands", title: "Fiber strands" },
  { id: "splices", title: "Splices" },
];

const EXPORTS: { id: CableExportId; title: string; pictureOnly?: boolean }[] = [
  { id: "csv", title: "Export as CSV" },
  { id: "json", title: "Export as JSON" },
  { id: "mermaid", title: "Export as Mermaid" },
  { id: "svg", title: "Export as SVG" },
  { id: "png", title: "Export as PNG" },
  { id: "png-transparent", title: "Export as PNG (transparent)", pictureOnly: true },
  { id: "jpg", title: "Export as JPG", pictureOnly: true },
  { id: "pdf", title: "Export as PDF" },
  { id: "labels", title: "Export as Labels" },
  { id: "html", title: "Share (HTML)" },
  { id: "print", title: "Print" },
];

export type CableCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  /** Schedule view has no JPG or transparent PNG. */
  view?: CableViewId;
  /** A saved template uses Rename template instead of Rename file. */
  template?: boolean;
  onHistory: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onView: (id: CableViewId) => void;
  onCheckNeighbors: () => void;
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
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => ready(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "cable.present",
      title: "Present cable map",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5"],
      shortcut: "F5",
      order: 201,
      when: ready,
      run: () => handlers.onPresent(),
    },
    {
      id: "cable.neighbors",
      title: "Check against CDP or LLDP output",
      section: "Editor",
      keywords: ["neighbors", "compare", "verify"],
      order: 201,
      when: (ctx) => ready(ctx) && handlers.saved && !handlers.template,
      run: () => handlers.onCheckNeighbors(),
    },
    {
      id: "cable.rename",
      title: handlers.template ? "Rename template" : "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => ready(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "cable.bookmark",
      title: "Bookmark",
      section: "Editor",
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
        when: (ctx) => ready(ctx) && !(handlers.view === "grid" && item.pictureOnly),
        run: () => handlers.onExport(item.id),
      }),
    ),
    ...VIEWS.map(
      (item, index): PaletteCommand => ({
        id: `cable.view.${item.id}`,
        title: item.title,
        section: "Preview",
        keywords: ["switch view", item.id],
        order: 230 + index,
        when: ready,
        run: () => handlers.onView(item.id),
      }),
    ),
    {
      id: "cable.addRow",
      title: "Add row",
      section: "Editor",
      keywords: ["schedule", "run"],
      order: 240,
      when: (ctx) => ready(ctx) && !ctx.readOnly,
      run: () => handlers.onAddRow(),
    },
    {
      id: "cable.createTemplate",
      title: "Create as template",
      section: "Editor",
      keywords: ["template", "gallery"],
      order: 241,
      when: ready,
      run: () => handlers.onCreateTemplate(),
    },
  ];
}
