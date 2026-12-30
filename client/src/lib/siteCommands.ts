import type { CommandContext, PaletteCommand } from "./commands";

export type SiteCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onAdd: () => void;
  onExport: () => void;
  onShare: () => void;
};

function sites(ctx: CommandContext): boolean {
  return ctx.route === "sites" && !ctx.conflictOpen;
}

export function siteEditorCommands(handlers: SiteCommandHandlers): PaletteCommand[] {
  return [
    {
      id: "sites.history",
      title: "History",
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => sites(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "sites.present",
      title: "Present site package",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5"],
      shortcut: "F5",
      order: 201,
      when: sites,
      run: () => handlers.onPresent(),
    },
    {
      id: "sites.rename",
      title: "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => sites(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "sites.bookmark",
      title: "Bookmark",
      section: "Editor",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => sites(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    {
      id: "sites.add",
      title: "Add documents",
      section: "Editor",
      keywords: ["link", "picker", "site package"],
      order: 205,
      when: (ctx) => sites(ctx) && !ctx.readOnly,
      run: () => handlers.onAdd(),
    },
    {
      id: "sites.export",
      title: "Export as .zip or .tar.gz",
      section: "Export",
      keywords: ["download", "archive", "as-built", "package"],
      order: 210,
      when: sites,
      run: () => handlers.onExport(),
    },
    {
      id: "sites.share",
      title: "Share (HTML)",
      section: "Export",
      keywords: ["download", "page"],
      order: 211,
      when: sites,
      run: () => handlers.onShare(),
    },
  ];
}
