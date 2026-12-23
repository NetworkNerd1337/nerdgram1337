/**
 * Cable map documents. A map is a `.cablemap.json` file. It is not a diagram.
 */
import { readWarningsMuted } from "../documentMute.js";
import {
  readClosures,
  readSplices,
  readStrands,
  readTrunkExtras,
  type FiberSplice,
  type FiberStrand,
  type FiberTrunkExtras,
  type SpliceClosure,
} from "./fiberModel.js";
import { readRackLinks } from "../ipplans/model.js";

export const CABLEMAP_EXT = ".cablemap.json";
export const CABLEMAP_KIND = "nerdgram.cablemap";
export const DEFAULT_LABEL_PATTERN = "{building}-{floor}-{room}-{rack}-{panel}-{port}";
export const DEFAULT_PANEL_SIZE = 48;

export const MEDIA_CHOICES = ["Cat5e", "Cat6", "Cat6A", "OM3", "OM4", "OS2", "coax"] as const;
export const CONNECTOR_CHOICES = ["RJ45", "LC", "SC", "MPO"] as const;
export const JACKET_CHOICES = ["plenum", "riser", "OSP"] as const;
export const STATUS_CHOICES = ["planned", "installed", "tested", "abandoned"] as const;

export type CableEnd = {
  building: string;
  floor: string;
  room: string;
  rack: string;
  ru: string;
  panel: string;
  port: string;
  /** front, rear, or interface when the source names a face. */
  side: string;
  outlet: string;
};

export type CableRun = {
  id: string;
  label: string;
  source: CableEnd;
  destination: CableEnd;
  media: string;
  connector: string;
  pairs: string;
  length: string;
  jacket: string;
  color: string;
  pathway: string;
  status: string;
  testResult: string;
  testDate: string;
  notes: string;
  trunkId: string;
  strand: string;
  /** The circuit this cable carries. Omitted when blank, so older maps save unchanged. */
  circuit?: string;
};

export type FiberTrunk = {
  id: string;
  label: string;
  media: string;
  connector: string;
  strands: number;
  /** The A end. A splice point whose label matches puts this cable in it. */
  sourcePanel: string;
  /** The Z end. */
  destinationPanel: string;
} & FiberTrunkExtras;

export type CableMapDocument = {
  kind: typeof CABLEMAP_KIND;
  version: 1;
  schemaVersion?: 1;
  name: string;
  labelPattern: string;
  panelSize: number;
  hiddenColumns: string[];
  runs: CableRun[];
  trunks: FiberTrunk[];
  /** Omitted when the file has no tags, so older maps stay unchanged. */
  tags?: string[];
  /** Strand status and assignment. Only strands with data have a record. Omitted when empty. */
  strands?: FiberStrand[];
  /** Splice closures and patch or termination panels. Omitted when empty. */
  closures?: SpliceClosure[];
  /** Rack elevations whose racks and units the schedule is checked against. Library paths. Omitted when empty. */
  rackElevations?: string[];
  /** Strand-to-strand splices inside a splice point. Omitted when empty. */
  splices?: FiberSplice[];
  /** Check warnings are hidden for this document. Omitted when they are not. */
  warningsMuted?: true;
};

export type CableWarning = {
  runId: string;
  message: string;
};

export const SCHEDULE_COLUMNS: { id: string; label: string }[] = [
  { id: "label", label: "Cable ID" },
  { id: "source.building", label: "Source building" },
  { id: "source.floor", label: "Source floor" },
  { id: "source.room", label: "Source room" },
  { id: "source.rack", label: "Source rack" },
  { id: "source.ru", label: "Source RU" },
  { id: "source.panel", label: "Source panel" },
  { id: "source.port", label: "Source port" },
  { id: "source.side", label: "Source side" },
  { id: "destination.building", label: "Destination building" },
  { id: "destination.floor", label: "Destination floor" },
  { id: "destination.room", label: "Destination room" },
  { id: "destination.rack", label: "Destination rack" },
  { id: "destination.ru", label: "Destination RU" },
  { id: "destination.panel", label: "Destination panel" },
  { id: "destination.port", label: "Destination port" },
  { id: "destination.side", label: "Destination side" },
  { id: "destination.outlet", label: "Outlet" },
  { id: "media", label: "Media" },
  { id: "connector", label: "Connector" },
  { id: "pairs", label: "Pairs" },
  { id: "length", label: "Length" },
  { id: "jacket", label: "Jacket" },
  { id: "color", label: "Color" },
  { id: "pathway", label: "Pathway" },
  { id: "status", label: "Status" },
  { id: "testResult", label: "Test result" },
  { id: "testDate", label: "Test date" },
  { id: "notes", label: "Notes" },
  { id: "trunkId", label: "Trunk" },
  { id: "strand", label: "Strand" },
  { id: "circuit", label: "Circuit" },
];

const END_KEYS: (keyof CableEnd)[] = ["building", "floor", "room", "rack", "ru", "panel", "port", "side", "outlet"];
const RUN_KEYS = [
  "label",
  "media",
  "connector",
  "pairs",
  "length",
  "jacket",
  "color",
  "pathway",
  "status",
  "testResult",
  "testDate",
  "notes",
  "trunkId",
  "strand",
] as const;

export function isCableMapPath(value: string): boolean {
  return value.trim().toLowerCase().endsWith(CABLEMAP_EXT);
}

export function blankEnd(): CableEnd {
  return { building: "", floor: "", room: "", rack: "", ru: "", panel: "", port: "", side: "", outlet: "" };
}

export function runId(index: number): string {
  return `r${index + 1}`;
}

export function blankRun(id: string): CableRun {
  return {
    id,
    label: "",
    source: blankEnd(),
    destination: blankEnd(),
    media: "",
    connector: "",
    pairs: "",
    length: "",
    jacket: "",
    color: "",
    pathway: "",
    status: "",
    testResult: "",
    testDate: "",
    notes: "",
    trunkId: "",
    strand: "",
  };
}

export function emptyCableMap(name = "Cable map"): CableMapDocument {
  return {
    kind: CABLEMAP_KIND,
    version: 1,
    schemaVersion: 1,
    name: name.trim() || "Cable map",
    labelPattern: DEFAULT_LABEL_PATTERN,
    panelSize: DEFAULT_PANEL_SIZE,
    hiddenColumns: [],
    runs: [],
    trunks: [],
  };
}

function text(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, 500);
}

function readEnd(value: unknown): CableEnd {
  const end = blankEnd();
  if (!value || typeof value !== "object") return end;
  const record = value as Record<string, unknown>;
  for (const key of END_KEYS) end[key] = text(record[key]);
  return end;
}

export function normalizeDocument(value: unknown): CableMapDocument | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== CABLEMAP_KIND) return null;
  if (typeof record.schemaVersion === "number" && record.schemaVersion > 1) return null;
  if (record.version !== 1 && record.schemaVersion !== 1) return null;
  const runsIn = Array.isArray(record.runs) ? record.runs : [];
  const runs: CableRun[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < runsIn.length && runs.length < 20000; index += 1) {
    const item = runsIn[index];
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    let id = text(row.id) || runId(runs.length);
    if (seen.has(id)) id = `${id}-${runs.length + 1}`;
    seen.add(id);
    const run = blankRun(id);
    for (const key of RUN_KEYS) run[key] = text(row[key]);
    run.source = readEnd(row.source);
    run.destination = readEnd(row.destination);
    const circuit = text(row.circuit);
    if (circuit.trim()) run.circuit = circuit;
    runs.push(run);
  }
  const trunksIn = Array.isArray(record.trunks) ? record.trunks : [];
  const trunks: FiberTrunk[] = [];
  for (const item of trunksIn) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const id = text(row.id);
    if (!id) continue;
    const strands = Number(row.strands);
    trunks.push({
      id,
      label: text(row.label) || id,
      media: text(row.media),
      connector: text(row.connector),
      strands: Number.isFinite(strands) ? Math.max(1, Math.min(288, Math.floor(strands))) : 1,
      sourcePanel: text(row.sourcePanel),
      destinationPanel: text(row.destinationPanel),
      ...readTrunkExtras(row),
    });
  }
  const hidden = Array.isArray(record.hiddenColumns)
    ? record.hiddenColumns.filter((item): item is string => typeof item === "string").slice(0, 40)
    : [];
  const panelSize = Number(record.panelSize);
  const tags = readTags(record.tags);
  const strands = readStrands(record.strands);
  const closures = readClosures(record.closures);
  const splices = readSplices(record.splices);
  const rackElevations = readRackLinks(record.rackElevations);
  return {
    kind: CABLEMAP_KIND,
    version: 1,
    schemaVersion: 1,
    name: text(record.name) || "Cable map",
    labelPattern: text(record.labelPattern) || DEFAULT_LABEL_PATTERN,
    panelSize: Number.isFinite(panelSize) && panelSize > 0 ? Math.min(288, Math.floor(panelSize)) : DEFAULT_PANEL_SIZE,
    hiddenColumns: hidden,
    runs,
    trunks,
    ...(tags ? { tags } : {}),
    ...readWarningsMuted(record),
    ...(strands ? { strands } : {}),
    ...(closures ? { closures } : {}),
    ...(splices ? { splices } : {}),
    ...(rackElevations.length > 0 ? { rackElevations } : {}),
  };
}

function tagText(item: unknown): string | null {
  if (typeof item === "string") return item;
  if (typeof item === "number" || typeof item === "boolean") return String(item);
  return null;
}

/** Absent or non-array tags stay absent. An empty array stays absent too. Numbers and booleans are kept as text, the same way diagram tags are. */
function readTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags: string[] = [];
  for (const item of value) {
    const tag = tagText(item)?.trim();
    if (!tag || tags.includes(tag)) continue;
    tags.push(tag);
  }
  return tags.length > 0 ? tags : undefined;
}

export function columnById(id: string): { id: string; label: string } | undefined {
  return SCHEDULE_COLUMNS.find((column) => column.id === id);
}

export function visibleColumns(doc: CableMapDocument): { id: string; label: string }[] {
  const hidden = new Set(doc.hiddenColumns);
  return SCHEDULE_COLUMNS.filter((column) => !hidden.has(column.id));
}

export function fieldValue(run: CableRun, id: string): string {
  if (id.startsWith("source.")) return run.source[id.slice("source.".length) as keyof CableEnd] ?? "";
  if (id.startsWith("destination.")) return run.destination[id.slice("destination.".length) as keyof CableEnd] ?? "";
  if (id === "circuit") return run.circuit ?? "";
  const key = id as (typeof RUN_KEYS)[number];
  return RUN_KEYS.includes(key) ? run[key] : "";
}

export function withField(run: CableRun, id: string, value: string): CableRun {
  const next = text(value);
  if (id.startsWith("source.")) {
    const key = id.slice("source.".length) as keyof CableEnd;
    if (!END_KEYS.includes(key)) return run;
    return { ...run, source: { ...run.source, [key]: next } };
  }
  if (id.startsWith("destination.")) {
    const key = id.slice("destination.".length) as keyof CableEnd;
    if (!END_KEYS.includes(key)) return run;
    return { ...run, destination: { ...run.destination, [key]: next } };
  }
  if (id === "circuit") {
    const { circuit: _old, ...rest } = run;
    return next.trim() ? { ...rest, circuit: next } : rest;
  }
  const key = id as (typeof RUN_KEYS)[number];
  if (!RUN_KEYS.includes(key)) return run;
  return { ...run, [key]: next };
}

export function endpointText(end: CableEnd): string {
  return [end.building, end.floor, end.room, end.rack, end.ru, end.panel, end.port, end.outlet]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

export function cableMapFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"|?*\\/]/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  const base = cleaned || "Cable map";
  return base.toLowerCase().endsWith(CABLEMAP_EXT) ? base : `${base}${CABLEMAP_EXT}`;
}
