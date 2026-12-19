import type { CommandContext, PaletteCommand } from "./commands";
import type { CableExportId } from "../cable/CableExportMenu";

/** The exports an IP and VLAN plan offers, in menu order. They reuse the cable map export menu. */
export const IPPLAN_EXPORTS: readonly CableExportId[] = ["csv", "json", "pdf", "print", "html"];

const EXPORT_TITLES: Partial<Record<CableExportId, string>> = {
  csv: "Export tables as CSV",
  json: "Export as JSON",
  pdf: "Export as PDF",
  print: "Print",
  html: "Share (HTML)",
};

export type IpPlanCommandHandlers = {
  saved: boolean;
  readOnly: boolean;
  onHistory: () => void;
  onCreateTemplate: () => void;
  onPresent: () => void;
  onRename: () => void;
  onBookmark: () => void;
  onExport: (id: CableExportId) => void;
  onAddSubnet: () => void;
  onAddVlan: () => void;
  onAddHost: () => void;
  onNextFreeSubnet: () => void;
  onConfigSnippets: () => void;
};

function ipplans(ctx: CommandContext): boolean {
  return ctx.route === "ipplans" && !ctx.conflictOpen;
}

export function ipPlanEditorCommands(handlers: IpPlanCommandHandlers): PaletteCommand[] {
  return [
    {
      id: "ipplans.history",
      title: "History",
      section: "Editor",
      keywords: ["revisions", "restore"],
      order: 200,
      when: (ctx) => ipplans(ctx) && handlers.saved,
      run: () => handlers.onHistory(),
    },
    {
      id: "ipplans.present",
      title: "Present IP and VLAN plan",
      section: "Preview",
      keywords: ["slideshow", "fullscreen", "f5", "plan"],
      shortcut: "F5",
      order: 201,
      when: ipplans,
      run: () => handlers.onPresent(),
    },
    {
      id: "ipplans.rename",
      title: "Rename file",
      section: "Editor",
      keywords: ["filename", "breadcrumb"],
      order: 202,
      when: (ctx) => ipplans(ctx) && !ctx.readOnly,
      run: () => handlers.onRename(),
    },
    {
      id: "ipplans.bookmark",
      title: "Bookmark",
      section: "Editor",
      keywords: ["favorite"],
      order: 204,
      when: (ctx) => ipplans(ctx) && handlers.saved,
      run: () => handlers.onBookmark(),
    },
    ...IPPLAN_EXPORTS.map(
      (id, index): PaletteCommand => ({
        id: `ipplans.export.${id}`,
        title: EXPORT_TITLES[id] ?? id,
        section: "Export",
        keywords: ["download", "export", "ip plan", id],
        order: 210 + index,
        when: ipplans,
        run: () => handlers.onExport(id),
      }),
    ),
    {
      id: "ipplans.addSubnet",
      title: "Add subnet",
      section: "Editor",
      keywords: ["prefix", "network", "cidr", "subnet"],
      order: 240,
      when: (ctx) => ipplans(ctx) && !ctx.readOnly,
      run: () => handlers.onAddSubnet(),
    },
    {
      id: "ipplans.nextFreeSubnet",
      title: "Next free subnet",
      section: "Editor",
      keywords: ["free", "available", "allocate", "prefix", "cidr", "subnet"],
      order: 240.25,
      when: (ctx) => ipplans(ctx) && !ctx.readOnly,
      run: () => handlers.onNextFreeSubnet(),
    },
    {
      id: "ipplans.configSnippets",
      title: "Config snippets",
      section: "Editor",
      keywords: ["config", "ios", "eos", "junos", "svi", "irb", "helper", "dhcp relay", "cisco", "arista", "juniper"],
      order: 240.3,
      when: ipplans,
      run: () => handlers.onConfigSnippets(),
    },
    {
      id: "ipplans.addVlan",
      title: "Add VLAN",
      section: "Editor",
      keywords: ["vlan", "layer 2", "segment"],
      order: 240.5,
      when: (ctx) => ipplans(ctx) && !ctx.readOnly,
      run: () => handlers.onAddVlan(),
    },
    {
      id: "ipplans.addHost",
      title: "Add host",
      section: "Editor",
      keywords: ["host", "address", "ipam", "device", "interface"],
      order: 240.6,
      when: (ctx) => ipplans(ctx) && !ctx.readOnly,
      run: () => handlers.onAddHost(),
    },
    {
      id: "ipplans.createTemplate",
      title: "Create as template",
      section: "Editor",
      keywords: ["template", "gallery", "starter"],
      order: 241,
      when: ipplans,
      run: () => handlers.onCreateTemplate(),
    },
  ];
}
