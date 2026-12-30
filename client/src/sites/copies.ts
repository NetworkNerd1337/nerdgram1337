/**
 * The copies an export puts beside each original, in formats that open
 * without NerdGram. They come from the same builders as each tool's Export
 * menu, on a white page whatever theme is open, with every column that has a
 * value.
 */
import { toCsv } from "../../../server/src/cableMap/csv.ts";
import { spliceReportRows, strandReportRows } from "../../../server/src/cableMap/fiber.ts";
import { SCHEDULE_COLUMNS, fieldValue, type CableMapDocument } from "../../../server/src/cableMap/model.ts";
import { documentCsvRows } from "../../../server/src/cableMap/parse.ts";
import { rackLayout } from "../../../server/src/cableMap/views.ts";
import { circuitCsvRows } from "../../../server/src/circuits/csv.ts";
import { withDiagramLabels } from "../../../server/src/diagramLabels.ts";
import { ipPlanCsvRows } from "../../../server/src/ipplans/csv.ts";
import type { IpPlanDocument } from "../../../server/src/ipplans/model.ts";
import { rackElevationCsvRows } from "../../../server/src/racks/csv.ts";
import type { RackElevationDocument } from "../../../server/src/racks/model.ts";
import { runbookCsvRows } from "../../../server/src/runbooks/csv.ts";
import type { SiteContent } from "../../../server/src/sites/page.ts";
import type { CircuitInventoryDocument } from "../../../server/src/circuits/model.ts";
import { gridSvg, paintRowsPdf, rackSvg, rowsNeedPrint, rowsPdf, svgToPngPages, withPaperColors } from "../cable/download";
import { paintFiberPdf } from "../cable/fiberDownload";
import { ipPlanPdf } from "../ipplans/download";
import { ipPlanShareHtml } from "../ipplans/shareIpPlan";
import { diagramCopies } from "../lib/exportDiagram";
import { effectiveDiagramTheme, parseDiagram } from "../lib/frontMatter";
import { cableShareHtml } from "../lib/shareCable";
import { circuitShareHtml } from "../lib/shareCircuits";
import { elevationPaperSvg, racksPdf, type ElevationView } from "../racks/download";
import { racksShareHtml } from "../racks/shareRacks";
import { runbookPdf } from "../runbooks/download";
import { runbookShareHtml } from "../runbooks/shareRunbooks";

/** One copy. `suffix` follows the original's name without its extension, such as `-racks.pdf`. */
export type SiteCopy = { suffix: string; format: "PDF" | "PNG" | "HTML" | "CSV"; label: string; bytes: Uint8Array<ArrayBuffer> };

/** Documents a diagram's labels read. A missing one adds no names. */
export type LabelLookup = {
  ipPlans: IpPlanDocument[];
  cableMaps: CableMapDocument[];
  circuitInventories: CircuitInventoryDocument[];
};

const PAPER = { background: "#ffffff", foreground: "#1c2420" };
const BOTH_FACES: ElevationView = { face: "both", row: "", rackId: "" };

async function blobBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  return new Uint8Array(await blob.arrayBuffer());
}

function textBytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text);
}

function pdfBytes(pdf: { output: (type: "arraybuffer") => ArrayBuffer }): Uint8Array<ArrayBuffer> {
  return new Uint8Array(pdf.output("arraybuffer"));
}

/** A tall picture is saved as pages so it stays readable. */
async function pngCopies(svg: string, suffix: string, label: string): Promise<SiteCopy[]> {
  const pages = await svgToPngPages(svg, { mime: "image/png", transparent: false, background: PAPER.background });
  return Promise.all(
    pages.map(async (blob, index) => ({
      suffix: pages.length === 1 ? `${suffix}.png` : `${suffix}-${index + 1}.png`,
      format: "PNG" as const,
      label: pages.length === 1 ? label : `${label} ${index + 1}`,
      bytes: await blobBytes(blob),
    })),
  );
}

function csvCopy(rows: string[][], suffix: string, label = "CSV"): SiteCopy {
  return { suffix: `${suffix}.csv`, format: "CSV", label, bytes: textBytes(toCsv(rows)) };
}

function pdfCopy(pdf: Parameters<typeof pdfBytes>[0], suffix: string): SiteCopy {
  return { suffix: `${suffix}.pdf`, format: "PDF", label: "PDF", bytes: pdfBytes(pdf) };
}

/** The PDF font covers Latin characters only, so a document with others also gets an HTML copy. */
function unicodeCopy(name: string, rows: readonly (readonly string[])[], suffix: string, html: () => string): SiteCopy[] {
  if (!rowsNeedPrint([[name], ...rows])) return [];
  return [{ suffix: `${suffix}.html`, format: "HTML", label: "HTML", bytes: textBytes(html()) }];
}

async function cableCopies(doc: CableMapDocument): Promise<SiteCopy[]> {
  const title = doc.name.trim() || "Cable map";
  const csv = documentCsvRows(doc);
  const trunkAt = csv.findIndex((row) => (row[0] ?? "").trim() === "# trunks" && (row[1] ?? "").trim() === "Label");
  const schedule = trunkAt >= 0 ? csv.slice(0, trunkAt) : csv;
  const pdf = await rowsPdf(schedule, { title, emptyText: "No cable runs yet.", nonLatin: rowsNeedPrint(csv) });
  if (trunkAt >= 0 && csv.length > trunkAt + 1) {
    // The first cell of each trunk row only marks the section.
    paintRowsPdf(pdf, csv.slice(trunkAt).map((row) => row.slice(1)), { title, emptyText: "", tableHeading: "Trunks and fiber cables", continued: true, repeatColumn: 0 });
  }
  if (doc.trunks.length > 0) await paintFiberPdf(pdf, doc, "strands", true);
  const splices = (doc.splices ?? []).length > 0;
  if (splices) await paintFiberPdf(pdf, doc, "splices", true);
  const filled = SCHEDULE_COLUMNS.filter((column) => doc.runs.some((run) => fieldValue(run, column.id).trim()));
  const grid = withPaperColors(() => gridSvg(doc, { columns: filled.length > 0 ? filled : SCHEDULE_COLUMNS.slice(0, 8) }));
  const panels = rackLayout(doc).map((panel) => ({
    room: [panel.building, panel.room].filter(Boolean).join(" "),
    rack: panel.rack,
    panel: panel.panel,
    ports: panel.ports.map((port) => ({ port: port.port, status: port.status, label: port.label })),
  }));
  return [
    pdfCopy(pdf, "-cable-map"),
    ...(await pngCopies(grid, "-cable-map", "PNG")),
    ...(panels.length > 0 ? await pngCopies(withPaperColors(() => rackSvg(doc, panels)), "-cable-map-panels", "PNG of the panels") : []),
    csvCopy(csv, "-cable-map"),
    ...(doc.trunks.length > 0 ? [csvCopy(strandReportRows(doc), "-fiber-strands", "CSV of the strands")] : []),
    ...(splices ? [csvCopy(spliceReportRows(doc), "-fiber-splices", "CSV of the splices")] : []),
    ...unicodeCopy(title, [...csv, ...spliceReportRows(doc)], "-cable-map", () => cableShareHtml(doc, PAPER).html),
  ];
}

async function rackCopies(source: RackElevationDocument): Promise<SiteCopy[]> {
  const doc = { ...source, hiddenColumns: { racks: [], devices: [], ports: [], pdus: [] } };
  const csv = rackElevationCsvRows(doc);
  return [
    pdfCopy(await racksPdf(doc, BOTH_FACES), "-racks"),
    ...(await pngCopies(elevationPaperSvg(doc, { face: "both" }), "-racks", "PNG")),
    csvCopy(csv, "-racks"),
    ...unicodeCopy(doc.name, csv, "-racks", () => racksShareHtml(doc, { ...PAPER, view: BOTH_FACES }).html),
  ];
}

async function diagramFiles(source: string, name: string, labels: LabelLookup): Promise<SiteCopy[]> {
  const parsed = parseDiagram(source);
  const drawn = await diagramCopies(withDiagramLabels(source, labels), {
    title: parsed.title?.trim() || name,
    description: parsed.description,
    theme: effectiveDiagramTheme(parsed),
    themeVariables: parsed.themeVariables,
  });
  return [
    { suffix: ".pdf", format: "PDF", label: "PDF", bytes: await blobBytes(drawn.pdf) },
    { suffix: ".png", format: "PNG", label: "PNG", bytes: await blobBytes(drawn.png) },
    { suffix: ".html", format: "HTML", label: "HTML", bytes: textBytes(drawn.html) },
  ];
}

/** Every copy of one document. It throws when the document cannot be drawn. */
export async function siteCopies(content: SiteContent, name: string, labels: LabelLookup): Promise<SiteCopy[]> {
  switch (content.kind) {
    case "diagrams":
      return diagramFiles(content.source, name, labels);
    case "cablemaps":
      return cableCopies(content.document);
    case "racks":
      return rackCopies(content.document);
    case "circuits": {
      const rows = circuitCsvRows(content.document);
      const doc = { ...content.document, hiddenColumns: [] };
      const pdf = await rowsPdf(rows, { title: doc.name.trim() || name, emptyText: "No circuits yet." });
      return [pdfCopy(pdf, "-circuits"), csvCopy(rows, "-circuits"), ...unicodeCopy(doc.name, rows, "-circuits", () => circuitShareHtml(doc, PAPER).html)];
    }
    case "ipplans": {
      const doc = { ...content.document, hiddenColumns: { subnets: [], vlans: [], hosts: [] } };
      const rows = ipPlanCsvRows(doc);
      const notes = doc.overlapApprovals.map((item) => [item.vrf, item.note]);
      return [pdfCopy(await ipPlanPdf(doc), "-ip-plan"), csvCopy(rows, "-ip-plan"), ...unicodeCopy(doc.name, [...rows, ...notes], "-ip-plan", () => ipPlanShareHtml(doc, PAPER).html)];
    }
    case "runbooks": {
      const doc = { ...content.document, hiddenColumns: [] };
      const rows = runbookCsvRows(doc);
      return [pdfCopy(await runbookPdf(doc), "-runbook"), csvCopy(rows, "-runbook"), ...unicodeCopy(doc.name, rows, "-runbook", () => runbookShareHtml(doc, PAPER).html)];
    }
  }
}
