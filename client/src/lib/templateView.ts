/**
 * Template gallery layout. One choice for the whole gallery, kept in this
 * browser the same way the dashboard keeps its auto-refresh choice.
 */
export const TEMPLATE_VIEW_KEY = "nerdgram.templates.view";

export type TemplateView = "cards" | "list";

export function readTemplateView(storage: Pick<Storage, "getItem"> | null): TemplateView {
  try {
    const raw = storage?.getItem(TEMPLATE_VIEW_KEY);
    return raw === "list" ? "list" : "cards";
  } catch {
    return "cards";
  }
}

export function writeTemplateView(storage: Pick<Storage, "setItem"> | null, view: TemplateView): void {
  try {
    storage?.setItem(TEMPLATE_VIEW_KEY, view);
  } catch {
    // Private mode still switches the layout for this visit.
  }
}
