/**
 * Fiber strands, splice points, and splices: the 3.2.5 Sextant part of a cable
 * map. Every field here is optional in the file, so a map without fiber data
 * keeps the JSON it had before.
 */

export const FIBER_TYPE_CHOICES = ["OS2", "OM3", "OM4", "OM5"] as const;
export const CABLE_TYPE_CHOICES = ["loose tube", "tight buffer", "ribbon", "micro"] as const;
export const FIBER_JACKET_CHOICES = ["plenum", "riser", "OSP"] as const;
export const STRAND_STATUS_CHOICES = ["lit", "dark", "spare", "reserved", "damaged"] as const;
export const CLOSURE_KIND_CHOICES = ["splice closure", "patch panel", "termination panel", "pedestal", "vault"] as const;
export const CLOSURE_STATUS_CHOICES = ["planned", "installed", "tested", "abandoned"] as const;
export const SPLICE_TYPE_CHOICES = ["fusion", "mechanical", "connector", "express"] as const;

export const DEFAULT_STRANDS_PER_TUBE = 12;
export const MAX_STRANDS = 288;

/** Optional fields a fiber trunk gains. The trunk's own fields stay in model.ts. */
export type FiberTrunkExtras = {
  /** Loose tube, tight buffer, ribbon, or micro. */
  cableType?: string;
  /** Strands in each buffer tube. Omitted when it is the default 12. */
  strandsPerTube?: number;
  length?: string;
  jacket?: string;
  notes?: string;
};

/** One strand's own data. A strand with nothing set has no record. */
export type FiberStrand = {
  trunkId: string;
  strand: number;
  status: string;
  circuit: string;
  service: string;
  aEnd: string;
  zEnd: string;
  wavelength: string;
  loss: string;
  notes: string;
};

/** A splice closure, patch panel, termination panel, pedestal, or vault. */
export type SpliceClosure = {
  id: string;
  label: string;
  kind: string;
  building: string;
  room: string;
  location: string;
  model: string;
  trays: string;
  status: string;
  /** Fiber cables (trunk ids) that enter this splice point. */
  cables: string[];
  notes: string;
};

/** One strand joined to another inside a splice point. */
export type FiberSplice = {
  id: string;
  closureId: string;
  tray: string;
  slot: string;
  fromTrunk: string;
  fromStrand: number;
  toTrunk: string;
  toStrand: number;
  type: string;
  loss: string;
  date: string;
  notes: string;
};

export const STRAND_TEXT_FIELDS = ["status", "circuit", "service", "aEnd", "zEnd", "wavelength", "loss", "notes"] as const;
export type StrandField = (typeof STRAND_TEXT_FIELDS)[number];

export const CLOSURE_TEXT_FIELDS = ["label", "kind", "building", "room", "location", "model", "trays", "status", "notes"] as const;
export type ClosureField = (typeof CLOSURE_TEXT_FIELDS)[number];

export const SPLICE_TEXT_FIELDS = ["tray", "slot", "fromTrunk", "toTrunk", "type", "loss", "date", "notes"] as const;
export const SPLICE_NUMBER_FIELDS = ["fromStrand", "toStrand"] as const;
export type SpliceField = (typeof SPLICE_TEXT_FIELDS)[number] | (typeof SPLICE_NUMBER_FIELDS)[number];

export const TRUNK_EXTRA_FIELDS = ["cableType", "length", "jacket", "notes"] as const;

const LIMIT_RECORDS = 20000;
const LIMIT_CLOSURES = 2000;

export function fiberText(value: unknown, max = 500): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/\r\n/g, "\n").replace(/\u0000/g, "").slice(0, max);
}

/** A whole number from 1 to max, or 0 when the value is not one. */
export function strandNumber(value: unknown, max = MAX_STRANDS): number {
  const number = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(number)) return 0;
  const whole = Math.floor(number);
  return whole >= 1 && whole <= max ? whole : 0;
}

export function blankStrand(trunkId: string, strand: number): FiberStrand {
  return { trunkId, strand, status: "", circuit: "", service: "", aEnd: "", zEnd: "", wavelength: "", loss: "", notes: "" };
}

export function blankClosure(id: string): SpliceClosure {
  return {
    id,
    label: "",
    kind: "splice closure",
    building: "",
    room: "",
    location: "",
    model: "",
    trays: "",
    status: "",
    cables: [],
    notes: "",
  };
}

export function blankSplice(id: string, closureId: string): FiberSplice {
  return {
    id,
    closureId,
    tray: "",
    slot: "",
    fromTrunk: "",
    fromStrand: 0,
    toTrunk: "",
    toStrand: 0,
    type: "fusion",
    loss: "",
    date: "",
    notes: "",
  };
}

export function strandIsEmpty(strand: FiberStrand): boolean {
  return STRAND_TEXT_FIELDS.every((key) => !strand[key].trim());
}

/** The trunk extras that have a value. Nothing is added for a trunk without them. */
export function readTrunkExtras(record: Record<string, unknown>): FiberTrunkExtras {
  const extras: FiberTrunkExtras = {};
  for (const key of TRUNK_EXTRA_FIELDS) {
    const value = fiberText(record[key]).trim();
    if (value) extras[key] = value;
  }
  const perTube = strandNumber(record.strandsPerTube, 48);
  if (perTube && perTube !== DEFAULT_STRANDS_PER_TUBE) extras.strandsPerTube = perTube;
  return extras;
}

export function readStrands(value: unknown): FiberStrand[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strands: FiberStrand[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (strands.length >= LIMIT_RECORDS) break;
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const trunkId = fiberText(row.trunkId, 200).trim();
    const number = strandNumber(row.strand);
    if (!trunkId || !number) continue;
    const key = `${trunkId}\u0000${number}`;
    if (seen.has(key)) continue;
    const strand = blankStrand(trunkId, number);
    for (const field of STRAND_TEXT_FIELDS) strand[field] = fiberText(row[field]);
    if (strandIsEmpty(strand)) continue;
    seen.add(key);
    strands.push(strand);
  }
  return strands.length > 0 ? strands : undefined;
}

export function readClosures(value: unknown): SpliceClosure[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const closures: SpliceClosure[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (closures.length >= LIMIT_CLOSURES) break;
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    let id = fiberText(row.id, 200).trim() || `closure-${closures.length + 1}`;
    if (seen.has(id)) id = `${id}-${closures.length + 1}`;
    seen.add(id);
    const closure = blankClosure(id);
    for (const field of CLOSURE_TEXT_FIELDS) closure[field] = fiberText(row[field]);
    closure.label = closure.label || id;
    const cables = Array.isArray(row.cables) ? row.cables : [];
    closure.cables = [...new Set(cables.map((cable) => fiberText(cable, 200).trim()).filter(Boolean))].slice(0, 500);
    closures.push(closure);
  }
  return closures.length > 0 ? closures : undefined;
}

export function readSplices(value: unknown): FiberSplice[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const splices: FiberSplice[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (splices.length >= LIMIT_RECORDS) break;
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const closureId = fiberText(row.closureId, 200).trim();
    if (!closureId) continue;
    let id = fiberText(row.id, 200).trim() || `splice-${splices.length + 1}`;
    if (seen.has(id)) id = `${id}-${splices.length + 1}`;
    seen.add(id);
    const splice = blankSplice(id, closureId);
    for (const field of SPLICE_TEXT_FIELDS) splice[field] = fiberText(row[field]);
    splice.fromTrunk = splice.fromTrunk.trim();
    splice.toTrunk = splice.toTrunk.trim();
    splice.fromStrand = strandNumber(row.fromStrand);
    splice.toStrand = strandNumber(row.toStrand);
    splices.push(splice);
  }
  return splices.length > 0 ? splices : undefined;
}
