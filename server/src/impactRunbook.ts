/**
 * A change runbook draft from an Impact view report: what is being changed,
 * what it affects, and a check of each affected thing before and after the
 * work. The work itself, the schedule, the people, and the risk stay blank,
 * because the library does not record them. These functions touch no disk.
 */
import type { ImpactReport, ImpactSubject } from "./impact.js";
import { blankStep, emptyRunbook, stepRowId, withRecordField, type RunbookDocument, type RunbookStep } from "./runbooks/model.js";
import { clockText } from "./runbooks/runClock.js";

/** Above this many affected devices or circuits, one step covers a rack or a carrier. */
export const MAX_ITEM_STEPS = 20;
/** Most steps in a draft, the same as a runbook escalated from version history. */
export const MAX_DRAFT_STEPS = 100;
/** Longest list text in a one-line field, and in one step. */
const LINE_CAP = 2000;
/** Longest analysis. One record field holds 20000 characters, and a person adds to this. */
const ANALYSIS_CAP = 16_000;
/** Most lines in one list of the analysis, so a long table leaves room for the others. */
const LIST_CAP = 3500;

const KIND_NOUNS: Record<ImpactSubject["kind"], string> = { device: "Device", cable: "Cable", fiber: "Fiber cable", circuit: "Circuit", pdu: "PDU" };

type Affected = { name: string; group: string; why: string };

function plural(total: number, one: string, many: string): string {
  return `${total} ${total === 1 ? one : many}`;
}

/** The items joined, and how many were left out when they pass the length or when the report itself was cut. */
function joinUpTo(items: readonly string[], separator: string, cap: number, total = items.length): string {
  const kept: string[] = [];
  let length = 0;
  for (const item of items) {
    length += item.length + separator.length;
    if (length > cap) break;
    kept.push(item);
  }
  const left = total - kept.length;
  if (left > 0) kept.push(kept.length > 0 ? `and ${left} more` : `${left} items`);
  return kept.join(separator);
}

function unique(items: readonly string[]): string[] {
  const seen = new Set<string>();
  return items.filter((item) => item.trim() && !seen.has(item.toLowerCase()) && seen.add(item.toLowerCase()));
}

/** `core-sw-01`, or `core-sw-01 and 2 more`. */
export function impactSubjectText(subjects: readonly ImpactSubject[]): string {
  const first = subjects[0]?.name ?? "";
  return subjects.length > 1 ? `${first} and ${subjects.length - 1} more` : first;
}

/** The file name a draft starts with. A name with a slash, such as a port or a prefix, cannot be one as it is. */
export function impactRunbookName(subjects: readonly ImpactSubject[]): string {
  return `Change to ${impactSubjectText(subjects)}`.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").slice(0, 120).trim();
}

/** When a report was read, with this computer's time zone. */
export function impactTaken(at: Date): string {
  return `${clockText(at)} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`.trim();
}

function subjectRack(subject: ImpactSubject): string {
  return subject.kind === "device" ? subject.detail.replace(/^Rack /, "") : "";
}

/** The chosen devices, then those that lose power, then those that lose a connection, once each. */
function affectedDevices(report: ImpactReport): Affected[] {
  const found = new Map<string, Affected>();
  const add = (name: string, rack: string, why: string) => {
    const id = `${name}\n${rack}`.toLowerCase();
    const row = found.get(id);
    if (row) row.why = [row.why, why].filter(Boolean).join(". ");
    else found.set(id, { name, group: rack, why });
  };
  for (const subject of report.subjects) if (subject.kind === "device") add(subject.name, subjectRack(subject), "Being changed");
  for (const row of report.power) if (row.outcome === "down") add(row.name, row.rack, "Loses power");
  for (const row of report.devices) {
    const lost = row.lost.map((item) => `${item.where}${item.port ? ` on ${item.port}` : ""}`);
    add(row.name, row.rack, `Loses ${joinUpTo(lost, ", ", 400, row.lostCount)}`);
  }
  return [...found.values()];
}

/** The chosen circuits, then the affected ones. */
function affectedCircuits(report: ImpactReport): (Affected & { label: string })[] {
  const chosen = report.subjects
    .filter((subject) => subject.kind === "circuit")
    .map((subject) => ({ name: subject.name, group: "", why: "Being changed", label: subject.detail ? `${subject.name} (${subject.detail})` : subject.name }));
  const others = report.circuits.map((circuit) => ({
    name: circuit.id,
    group: circuit.carrier,
    why: [circuit.why, [circuit.a, circuit.z].filter(Boolean).join(" to ")].filter(Boolean).join(". "),
    label: circuit.carrier ? `${circuit.id} (${circuit.carrier})` : circuit.id,
  }));
  return [...chosen, ...others];
}

type Check = { target: string; what: string; details: string };

/** One check for each item, or one for each group when there are many. */
function checksFor(items: readonly Affected[], total: number, noun: string, nouns: string, groupText: (group: string) => string): Check[] {
  if (total <= MAX_ITEM_STEPS) return items.map((item) => ({ target: item.name, what: `${noun} ${item.name}`, details: item.why }));
  const groups = new Map<string, { group: string; names: string[] }>();
  for (const item of items) {
    const id = item.group.toLowerCase();
    const row = groups.get(id) ?? { group: item.group, names: [] };
    row.names.push(item.name);
    groups.set(id, row);
  }
  const checks = [...groups.values()].map(({ group, names }) => ({
    target: group,
    what: `the ${plural(names.length, noun, nouns)} ${groupText(group)}`,
    details: joinUpTo(names, ", ", LINE_CAP),
  }));
  if (total > items.length) checks.push({ target: "", what: `the other ${plural(total - items.length, noun, nouns)}`, details: "Impact view does not list them. Find them in the library." });
  return checks;
}

function steps(checks: readonly Check[]): RunbookStep[] {
  const most = MAX_DRAFT_STEPS / 2;
  const shown = checks.length > most ? checks.slice(0, most - 1) : [...checks];
  if (checks.length > shown.length) {
    const rest = checks.slice(shown.length);
    shown.push({ target: "", what: `${rest.length} more items`, details: joinUpTo(rest.map((item) => item.what), ", ", LINE_CAP) });
  }
  const phase = (name: string, task: (what: string) => string, expectedResult: string) =>
    shown.map((check) => ({ ...blankStep("", name), status: "Not started", task: task(check.what), details: check.details, target: check.target, expectedResult }));
  return [
    ...phase("Pre-check", (what) => `Confirm the state of ${what}`, "The state before the work is recorded."),
    ...phase("Validation", (what) => `Confirm ${what} again`, "The state is the same as before the work."),
  ].map((step, index) => ({ ...step, id: stepRowId(index) }));
}

function analysis(report: ImpactReport, taken: string): string {
  const { totals } = report;
  const down = report.power.filter((row) => row.outcome === "down");
  const others = report.power.filter((row) => row.outcome !== "down");
  const pdu = report.subjects.some((item) => item.kind === "pdu");
  const summary = [
    ...(pdu ? [plural(totals.powerDown, "device loses power", "devices lose power")] : []),
    plural(totals.devices, "device loses a connection", "devices lose a connection"),
    plural(totals.circuits, report.subjects.some((item) => item.kind === "circuit") ? "other circuit" : "circuit", report.subjects.some((item) => item.kind === "circuit") ? "other circuits" : "circuits"),
    plural(totals.cabling, "cable", "cables"),
    ...(totals.addresses > 0 ? [plural(totals.addresses, "address", "addresses")] : []),
    plural(totals.documents, "document to check", "documents to check"),
  ].join(", ");
  const parts = [
    `From Impact view on ${taken}. It does not change when the library does.`,
    `Out of service${report.subjects.length > 1 ? " together" : ""}: ${report.subjects.map((item) => `${KIND_NOUNS[item.kind]} ${item.name}${item.detail ? ` (${item.detail})` : ""}`).join("; ")}.`,
    `Affected: ${summary}.`,
    "Only recorded cabling, circuits, and PDU connections are covered. Routing, spanning tree, and failover are not recorded, so check them.",
    ...(report.notes.length > 0 ? [`Notes:\n${report.notes.map((note) => `- ${note}`).join("\n")}`] : []),
  ];
  const list = (title: string, rows: string[], total: number) => {
    if (total === 0) return;
    const room = Math.min(LIST_CAP, ANALYSIS_CAP - parts.join("\n\n").length - title.length);
    const lines: string[] = [];
    let length = 0;
    for (const row of rows) {
      length += row.length + 3;
      if (length > room) break;
      lines.push(`- ${row}`);
    }
    if (total > lines.length) lines.push(`- ${total - lines.length} more, not listed here`);
    parts.push(`${title}:\n${lines.join("\n")}`);
  };
  const at = (name: string, rack: string) => (rack ? `${name}, rack ${rack}` : name);
  list("Lose power", down.map((row) => at(row.name, row.rack)), totals.powerDown);
  list(
    "Not counted as losing power",
    others.map((row) => `${at(row.name, row.rack)}: ${row.outcome === "stays" ? `stays up, fed by ${row.keeps.join(", ")}` : `check. ${row.why}`}`),
    totals.power - totals.powerDown,
  );
  list(
    "Lose a connection",
    report.devices.map((row) => `${at(row.name, row.rack)}: loses ${joinUpTo(row.lost.map((item) => `${item.where}${item.port ? ` on ${item.port}` : ""}`), ", ", 300, row.lostCount)}, keeps ${row.keeps === 0 ? "no other recorded cable" : plural(row.keeps, "other cable", "other cables")}`),
    totals.devices,
  );
  list("Circuits", report.circuits.map((row) => `${row.id}${row.carrier ? ` (${row.carrier})` : ""}: ${row.why}`), totals.circuits);
  list("Cabling", report.cabling.map((row) => `${row.where}: ${row.from || "?"} to ${row.to || "?"}`), totals.cabling);
  list("Addresses", report.addresses.map((row) => `${row.address || "No address"} on ${row.device}`), totals.addresses);
  list("Documents to check", report.documents.map((row) => row.path), totals.documents);
  return parts.join("\n\n");
}

/**
 * A new change runbook for work on everything in the report. `taken` is when
 * the report was read, as a person reads a date and time.
 */
export function impactRunbook(report: ImpactReport, taken: string, name = impactRunbookName(report.subjects)): RunbookDocument {
  const devices = affectedDevices(report);
  const circuits = affectedCircuits(report);
  // The report lists at most so many rows, and counts them all.
  const deviceTotal = devices.length + (report.totals.devices - report.devices.length) + (report.totals.powerDown - report.power.filter((row) => row.outcome === "down").length);
  const circuitTotal = circuits.length + (report.totals.circuits - report.circuits.length);
  const items = unique([...report.subjects.map((item) => item.name), ...devices.map((item) => item.name)]);
  const services = unique(circuits.map((item) => item.label));
  let doc = emptyRunbook(name);
  doc = withRecordField(doc, "shortDescription", `Change to ${impactSubjectText(report.subjects)}`);
  doc = withRecordField(doc, "configurationItems", joinUpTo(items, ", ", LINE_CAP, items.length + (deviceTotal - devices.length)));
  doc = withRecordField(doc, "affectedServices", joinUpTo(services, ", ", LINE_CAP, services.length + (circuitTotal - circuits.length)));
  doc = withRecordField(doc, "locations", joinUpTo(report.locations, ", ", LINE_CAP));
  doc = withRecordField(doc, "riskAnalysis", analysis(report, taken));
  return {
    ...doc,
    steps: steps([
      ...checksFor(devices, deviceTotal, "device", "devices", (rack) => (rack ? `in rack ${rack}` : "with no rack recorded")),
      ...checksFor(circuits, circuitTotal, "circuit", "circuits", (carrier) => (carrier ? `from ${carrier}` : "with no carrier recorded")),
    ]),
  };
}
