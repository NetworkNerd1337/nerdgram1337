/**
 * Palette entries for the template gallery.
 *
 * `Open template gallery` is registered on import, before the template list
 * has loaded. `syncTemplateCommands` replaces that set with one
 * `New from template: <name>` command per template. None of them bind a
 * shortcut. F5 and Mod-Shift-Enter stay with presentation mode.
 */

import {
  registerCommands,
  type CommandContext,
  type PaletteCommand,
} from "./commands";

export type TemplateCommandSource = {
  id: string;
  title: string;
  description: string;
  category: string;
  diagramType: string;
  tags: readonly string[];
  kind?: "diagram" | "cable" | "circuit" | "runbook" | "racks" | "ipplan";
};

export function templatePaletteCommands(
  templates: readonly TemplateCommandSource[],
): PaletteCommand[] {
  const gallery: PaletteCommand = {
    id: "file.templates",
    title: "Open template gallery",
    section: "File",
    keywords: ["new", "template", "starter", "gallery"],
    order: 15,
    run: (ctx: CommandContext) => ctx.navigate("/templates"),
  };
  const use = templates.map(
    (template): PaletteCommand => ({
      id:
        template.kind === "circuit"
          ? `template.circuit.${template.id}`
          : template.kind === "runbook"
            ? `template.runbook.${template.id}`
            : template.kind === "racks"
              ? `template.racks.${template.id}`
              : template.kind === "ipplan"
                ? `template.ipplan.${template.id}`
                : `template.use.${template.id}`,
      title: `${
        template.kind === "circuit"
          ? "New circuit inventory from template"
          : template.kind === "runbook"
            ? "New change runbook from template"
            : template.kind === "racks"
            ? "New rack elevation from template"
            : template.kind === "ipplan"
            ? "New IP and VLAN plan from template"
            : template.kind === "cable" || template.diagramType === "Cable map" || template.category === "Cable maps"
            ? "New cable map from template"
            : "New from template"
      }: ${template.title.trim() || template.id}`,
      section: "Templates",
      keywords: [
        "new",
        "template",
        template.id,
        template.title,
        template.description,
        template.category,
        template.diagramType,
        ...template.tags,
      ].filter((part) => part.trim().length > 0),
      order: 17,
      run: (ctx: CommandContext) => {
        ctx.navigate(
          template.kind === "circuit"
            ? `/tools/circuits/new?template=${encodeURIComponent(template.id)}`
            : template.kind === "runbook"
              ? `/tools/runbooks/new?template=${encodeURIComponent(template.id)}`
              : template.kind === "racks"
                ? `/tools/racks/new?template=${encodeURIComponent(template.id)}`
                : template.kind === "ipplan"
                  ? `/tools/ipplans/new?template=${encodeURIComponent(template.id)}`
                  : `/templates?use=${encodeURIComponent(template.id)}`,
        );
      },
    }),
  );
  return [gallery, ...use];
}

let unregister = () => {};

export function syncTemplateCommands(templates: readonly TemplateCommandSource[]): void {
  unregister();
  unregister = registerCommands(templatePaletteCommands(templates));
}

syncTemplateCommands([]);
