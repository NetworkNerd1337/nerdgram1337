import { api } from "../api";
import { approvalRows, visibleTableRows } from "../../../server/src/ipplans/csv.ts";
import { IPPLAN_TABLES, IPPLAN_TABLE_SPECS, filledPlanGroups, type IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { buildShareHtml, shareForeground, sharePageBackground, type ShareSection } from "../../../server/src/shareHtml.ts";
import { saveShareFile, shareDownloadName } from "../lib/shareDiagram";
import { ipPlanSubtitle, ipPlanTitle } from "./download";

function shareColors(): { background: string; foreground: string } {
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
  const background = sharePageBackground(dark ? "classic-dark" : undefined);
  return { background, foreground: shareForeground(background) };
}

/** The sections of a shared plan: the plan groups that have text, then Subnets, VLANs, and allowed overlaps. */
export function ipPlanShareSections(doc: IpPlanDocument): ShareSection[] {
  const sections: ShareSection[] = [];
  for (const group of filledPlanGroups(doc)) {
    sections.push({ heading: group.label, table: [["Field", "Value"], ...group.rows.map((row) => [...row])] });
  }
  for (const table of IPPLAN_TABLES) {
    sections.push({ heading: IPPLAN_TABLE_SPECS[table].label, table: visibleTableRows(doc, table) });
  }
  const approvals = approvalRows(doc);
  if (approvals.length > 0) sections.push({ heading: "Allowed overlaps", table: approvals });
  return sections;
}

/** Offline HTML for an IP and VLAN plan. */
export function ipPlanShareHtml(
  doc: IpPlanDocument,
  options?: { description?: string; background?: string; foreground?: string },
): { html: string; filename: string } {
  const title = ipPlanTitle(doc);
  const colors = options?.background
    ? { background: options.background, foreground: options.foreground ?? shareForeground(options.background) }
    : shareColors();
  const html = buildShareHtml({
    title,
    description: options?.description ?? (ipPlanSubtitle(doc) || "IP and VLAN plan"),
    svg: "",
    background: colors.background,
    foreground: colors.foreground,
    sections: ipPlanShareSections(doc),
  });
  return { html, filename: shareDownloadName(title, "ip-plan") };
}

/** Read a saved plan and download one offline HTML file. */
export async function downloadIpPlanShareHtml(path: string): Promise<void> {
  const file = await api.readIpPlan(path);
  const shared = ipPlanShareHtml(file.document);
  saveShareFile(shared.html, shared.filename);
}

/** Download the open plan. */
export function downloadIpPlanShareDocument(doc: IpPlanDocument): void {
  const shared = ipPlanShareHtml(doc);
  saveShareFile(shared.html, shared.filename);
}
