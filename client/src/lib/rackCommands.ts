import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

/** The exports a rack elevation offers, in menu order. They reuse the cable map export menu. */
export const RACKS_EXPORTS: readonly CableExportId[] = ["csv", "json", "svg", "png", "png-transparent", "jpg", "pdf", "print", "html"];

const EXPORT_TITLES: Partial<Record<CableExportId, string>> = {
  csv: "Export tables as CSV",
  json: "Export as JSON",
  svg: "Export elevation as SVG",
  png: "Export elevation as PNG",
  "png-transparent": "Export elevation as PNG (transparent)",
  jpg: "Export elevation as JPG",
  pdf: "Export as PDF",
  print: "Print",
  html: "Share (HTML)",
};

export type RacksCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onCreateTemplate: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onAddRack: () => void;
  onAddDevice: () => void;
  onAddPorts: () => void;
  onFindPort: () => void;
  onFindSpace: () => void;
};

function racks(ctx: CommandContext): boolean {
  return ctx.route === "racks" && !ctx.conflictOpen;
}

export function racksEditorCommands(handlers: RacksCommandHandlers): PaletteCommand[] {
  return [
    {
      id: "racks.history",
      title: "History",
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => racks(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "racks.present",
      title: "Present rack elevation",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5", "elevation"],
      shortcut: "F5",
      order: 201,
      when: racks,
      run: () => handlers.onPresent(),
    },
    {
      id: "racks.rename",
      title: "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => racks(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "racks.bookmark",
      title: "Bookmark",
      section: "Editor",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => racks(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    ...RACKS_EXPORTS.map(
      (id, index): PaletteCommand => ({
        id: `racks.export.${id}`,
        title: EXPORT_TITLES[id] ?? id,
        section: "Export",
        keywords: ["download", "export", "elevation", id],
        order: 210 + index,
        when: racks,
        run: () => handlers.onExport(id),
      }),
    ),
    {
      id: "racks.addRack",
      title: "Add rack",
      section: "Editor",
      keywords: ["row", "cabinet", "rack"],
      order: 240,
      when: (ctx) => racks(ctx) && !ctx.readOnly,
      run: () => handlers.onAddRack(),
    },
    {
      id: "racks.addDevice",
      title: "Add device",
      section: "Editor",
      keywords: ["server", "switch", "rack unit", "device"],
      order: 240.5,
      when: (ctx) => racks(ctx) && !ctx.readOnly,
      run: () => handlers.onAddDevice(),
    },
    {
      id: "racks.addPorts",
      title: "Add ports to a device",
      section: "Editor",
      keywords: ["switch", "interface", "port", "vlan"],
      order: 240.7,
      when: (ctx) => racks(ctx) && !ctx.readOnly,
      run: () => handlers.onAddPorts(),
    },
    {
      id: "racks.findPort",
      title: "Find a free port",
      section: "Editor",
      keywords: ["next free port", "available", "unused", "interface", "switch", "reserve"],
      order: 240.8,
      when: racks,
      run: () => handlers.onFindPort(),
    },
    {
      id: "racks.findSpace",
      title: "Find rack space",
      section: "Editor",
      keywords: ["free units", "available", "gap", "rack unit", "device", "place"],
      order: 240.9,
      when: racks,
      run: () => handlers.onFindSpace(),
    },
    {
      id: "racks.createTemplate",
      title: "Create as template",
      section: "Editor",
      keywords: ["template", "gallery", "starter"],
      order: 241,
      when: racks,
      run: () => handlers.onCreateTemplate(),
    },
  ];
}
