import { api } from "../api";
import { visibleTableRows } from "../../../server/src/racks/csv.ts";
import { exportTables, RACK_TABLE_SPECS, filledSiteGroups, type RackElevationDocument } from "../../../server/src/racks/model.ts";
import { buildShareHtml, shareForeground, sharePageBackground, type ShareSection } from "../../../server/src/shareHtml.ts";
import { saveShareFile, shareDownloadName } from "../lib/shareDiagram";
import { DEFAULT_ELEVATION_VIEW, elevationPages, racksSubtitle, racksTitle, type ElevationView } from "./download";

function shareColors(): { background: string; foreground: string } {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const background = sharePageBackground(dark ? "classic-dark" : undefined);
  return { background, foreground: shareForeground(background) };
}

/**
 * The sections of a shared rack elevation: each row's elevation picture, the
 * site record groups that have text, then the Racks, Devices, Ports, and Power tables.
 */
export function racksShareSections(doc: RackElevationDocument, view: ElevationView = DEFAULT_ELEVATION_VIEW): ShareSection[] {
  const sections: ShareSection[] = elevationPages(doc, view).map((page) => ({ heading: page.heading, svg: page.svg }));
  for (const group of filledSiteGroups(doc)) {
    sections.push({ heading: group.label, table: [["Field", "Value"], ...group.rows.map((row) => [...row])] });
  }
  for (const table of exportTables(doc)) {
    sections.push({ heading: RACK_TABLE_SPECS[table].label, table: visibleTableRows(doc, table) });
  }
  return sections;
}

/** Offline HTML for a rack elevation: the racks as they stand, then the tables. */
export function racksShareHtml(
  doc: RackElevationDocument,
  options?: { view?: ElevationView; description?: string; background?: string; foreground?: string },
): { html: string; filename: string } {
  const title = racksTitle(doc);
  const colors = options?.background
    ? { background: options.background, foreground: options.foreground ?? shareForeground(options.background) }
    : shareColors();
  const html = buildShareHtml({
    title,
    description: options?.description ?? (racksSubtitle(doc) || "Rack elevation"),
    svg: "",
    background: colors.background,
    foreground: colors.foreground,
    sections: racksShareSections(doc, options?.view),
  });
  return { html, filename: shareDownloadName(title, "rack-elevation") };
}

/** Read a saved rack elevation and download one offline HTML file. */
export async function downloadRacksShareHtml(path: string): Promise<void> {
  const file = await api.readRackElevation(path);
  const shared = racksShareHtml(file.document);
  saveShareFile(shared.html, shared.filename);
}

/** Download the open rack elevation, drawn as the Elevation tab shows it. */
export function downloadRacksShareDocument(doc: RackElevationDocument, view?: ElevationView): void {
  const shared = racksShareHtml(doc, { view });
  saveShareFile(shared.html, shared.filename);
}
