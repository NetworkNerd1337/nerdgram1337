import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { approvalRows, ipPlanCsvRows, visibleTableRows } from "../../../server/src/ipplans/csv.ts";
import {
  DEFAULT_IPPLAN_NAME,
  IPPLAN_TABLES,
  IPPLAN_TABLE_SPECS,
  filledPlanGroups,
  planPlace,
  type IpPlanDocument,
  type IpPlanTable,
} from "../../../server/src/ipplans/model.ts";
import { downloadText, paintRowsPdf, type PdfRecordSection } from "../cable/download";
import type { jsPDF as JsPdf } from "jspdf";
import type { PrintSheetSection } from "../components/PrintSheet";
import { planUsageMaps, usageMapSvg, usagePurposes } from "../../../server/src/ipplans/usageMap.ts";

function safeName(stem: string): string {
  return stem.trim().replace(/[<>:"/\\|?*]+/g, "-").replace(/\s+/g, " ") || "ip-plan";
}

export function ipPlanExportName(stem: string, kind: "csv" | "json" | "pdf"): string {
  const base = safeName(stem);
  if (kind === "csv") return `${base}-ip-plan.csv`;
  if (kind === "json") return `${base}.ipplan.json`;
  return `${base}-ip-plan.pdf`;
}

/** The title on the PDF, Print, and Share: the document name. */
export function ipPlanTitle(doc: IpPlanDocument): string {
  return doc.name.trim() || DEFAULT_IPPLAN_NAME;
}

/** The site and owner line under the title. */
export function ipPlanSubtitle(doc: IpPlanDocument): string {
  return planPlace(doc);
}

/** The plan fields, then each table, so a CSV round-trips through Import CSV. */
export function downloadIpPlanCsv(doc: IpPlanDocument, stem = doc.name): void {
  downloadText(ipPlanExportName(stem, "csv"), toCsv(ipPlanCsvRows(doc)), "text/csv");
}

/** The whole document, plan fields and overlap approvals included. */
export function downloadIpPlanJson(doc: IpPlanDocument, stem = doc.name): void {
  downloadText(ipPlanExportName(stem, "json"), `${JSON.stringify(doc, null, 2)}\n`, "application/json");
}

/** The plan groups that have text, as PDF Field and Value sections. */
export function ipPlanPdfRecord(doc: IpPlanDocument): PdfRecordSection[] {
  return filledPlanGroups(doc).map((group) => ({ heading: group.label, rows: group.rows }));
}

const TABLE_EMPTY: Record<IpPlanTable, string> = {
  subnets: "No subnets yet.",
  vlans: "No VLANs yet.",
  hosts: "No hosts yet.",
};

/** The tables an export shows. Hosts appear only when the plan has host rows, so an older plan exports as before. */
function exportTables(doc: IpPlanDocument): IpPlanTable[] {
  return IPPLAN_TABLES.filter((table) => table !== "hosts" || doc.hosts.length > 0);
}

/** The PDF: the plan record, the Subnets, VLANs, and Hosts tables, then the allowed overlaps. */
export async function downloadIpPlanPdf(doc: IpPlanDocument, stem = doc.name): Promise<void> {
  (await ipPlanPdf(doc)).save(ipPlanExportName(stem, "pdf"));
}

export async function ipPlanPdf(doc: IpPlanDocument): Promise<JsPdf> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "landscape", compress: true });
  const title = ipPlanTitle(doc);
  const record = ipPlanPdfRecord(doc);
  exportTables(doc).forEach((table, index) => {
    paintRowsPdf(pdf, visibleTableRows(doc, table), {
      title,
      emptyText: TABLE_EMPTY[table],
      tableHeading: IPPLAN_TABLE_SPECS[table].label,
      continued: index > 0,
      // Prefix, VLAN ID, or Address: the first column names the row.
      repeatColumn: 0,
      ...(index === 0 ? { record, recordEmptyText: "No plan fields are filled in." } : {}),
    });
  });
  const approvals = approvalRows(doc);
  if (approvals.length > 0) {
    paintRowsPdf(pdf, approvals, { title, emptyText: "", tableHeading: "Allowed overlaps", continued: true });
  }
  return pdf;
}

/**
 * What Print sends to the printer, whichever tab is open: the plan record,
 * then Subnets, VLANs, any Hosts, and any allowed overlaps, each on a new page.
 */
/** One printed map per address block, as the Overview's Map view draws them. */
function usageMapSections(doc: IpPlanDocument): PrintSheetSection[] {
  const purposes = usagePurposes(doc);
  return planUsageMaps(doc).flatMap((entry, vrfIndex) =>
    entry.maps.map((map, index) => ({
      heading: `Block usage: ${map.block.text}${entry.vrf ? ` in VRF ${entry.vrf}` : ""}`,
      table: [],
      pageStart: vrfIndex === 0 && index === 0,
      svg: usageMapSvg(map, purposes),
    })),
  );
}

/** Print sections. With `usageMap`, the block usage maps print after the plan fields. */
export function ipPlanPrintSections(doc: IpPlanDocument, options: { usageMap?: boolean } = {}): PrintSheetSection[] {
  const groups = filledPlanGroups(doc);
  const record: PrintSheetSection[] =
    groups.length > 0
      ? groups.map((group) => ({ heading: group.label, layout: "fields", table: [["Field", "Value"], ...group.rows] }))
      : [{ heading: "Plan", layout: "fields", table: [["Field", "Value"]], emptyText: "No plan fields are filled in." }];
  const tables: PrintSheetSection[] = exportTables(doc).map((table) => ({
    heading: IPPLAN_TABLE_SPECS[table].label,
    table: visibleTableRows(doc, table),
    pageStart: true,
    emptyText: TABLE_EMPTY[table],
  }));
  const approvals = approvalRows(doc);
  const allowed: PrintSheetSection[] = approvals.length > 0 ? [{ heading: "Allowed overlaps", table: approvals, pageStart: true }] : [];
  const maps = options.usageMap ? usageMapSections(doc) : [];
  return [...record, ...maps, ...tables, ...allowed];
}
