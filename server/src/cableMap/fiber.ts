/**
 * Fiber strands and splices inside a cable map (3.2.5 Sextant): colors,
 * editing, tracing a strand across splices, checks, reports, and pictures.
 * Fiber cables are the map's trunks. Nothing here adds a document type.
 */
import { escapeXml } from "./svg.js";
import { blankRun, type CableEnd, type CableMapDocument, type CableRun, type FiberTrunk } from "./model.js";
import {
  CLOSURE_TEXT_FIELDS,
  DEFAULT_STRANDS_PER_TUBE,
  MAX_STRANDS,
  SPLICE_TEXT_FIELDS,
  STRAND_TEXT_FIELDS,
  blankClosure,
  blankSplice,
  blankStrand,
  fiberText,
  strandIsEmpty,
  strandNumber,
  type ClosureField,
  type FiberSplice,
  type FiberStrand,
  type SpliceClosure,
  type SpliceField,
  type StrandField,
} from "./fiberModel.js";

export * from "./fiberModel.js";

/* ------------------------------------------------------------------ colors */

/** TIA-598 position colors, 1 through 12. Fixed on purpose: they name the glass. */
const TIA_598: readonly { name: string; hex: string }[] = [
  { name: "Blue", hex: "#1565c0" },
  { name: "Orange", hex: "#f57c00" },
  { name: "Green", hex: "#2e7d32" },
  { name: "Brown", hex: "#795548" },
  { name: "Slate", hex: "#78909c" },
  { name: "White", hex: "#ffffff" },
  { name: "Red", hex: "#d32f2f" },
  { name: "Black", hex: "#212121" },
  { name: "Yellow", hex: "#fdd835" },
  { name: "Violet", hex: "#7b1fa2" },
  { name: "Rose", hex: "#f48fb1" },
  { name: "Aqua", hex: "#00acc1" },
];

export type TiaColor = {
  /** "Blue", or "Blue with black tracer" past position 12. */
  name: string;
  /** The base color's short name, such as "Blue". */
  base: string;
  hex: string;
  /** Black or white, whichever reads better on hex. */
  text: string;
  /** Tracer stripe color, or "" for positions 1 through 12. */
  tracer: string;
};

function channel(hex: string, start: number): number {
  const value = parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex: string): number {
  return 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
}

export function contrastRatio(left: string, right: string): number {
  const a = luminance(left);
  const b = luminance(right);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function textOn(hex: string): string {
  return contrastRatio(hex, "#000000") >= contrastRatio(hex, "#ffffff") ? "#000000" : "#ffffff";
}

/**
 * The TIA-598 color for a position counted from 1. Positions 13 to 24 repeat
 * the colors with a black tracer (a yellow one on black), and so on.
 */
export function tiaColor(position: number): TiaColor {
  const index = Math.max(0, Math.floor(position) - 1);
  const base = TIA_598[index % 12] ?? TIA_598[0]!;
  const set = Math.floor(index / 12);
  if (set === 0) return { name: base.name, base: base.name, hex: base.hex, text: textOn(base.hex), tracer: "" };
  const tracerName = base.name === "Black" ? "yellow" : "black";
  const tracer = base.name === "Black" ? "#fdd835" : "#212121";
  const suffix = set === 1 ? "" : `, set ${set + 1}`;
  return { name: `${base.name} with ${tracerName} tracer${suffix}`, base: base.name, hex: base.hex, text: textOn(base.hex), tracer };
}

/* ---------------------------------------------------------- strand layout */

export function strandsPerTube(trunk: FiberTrunk): number {
  const value = trunk.strandsPerTube ?? DEFAULT_STRANDS_PER_TUBE;
  return Math.max(1, Math.min(48, Math.floor(value) || DEFAULT_STRANDS_PER_TUBE));
}

/** "Tube", "Ribbon", or "Subunit", from the cable construction. */
export function unitName(trunk: FiberTrunk): string {
  const type = (trunk.cableType ?? "").toLowerCase();
  if (type.includes("ribbon")) return "Ribbon";
  if (type.includes("tight")) return "Subunit";
  return "Tube";
}

export function tubeCount(trunk: FiberTrunk): number {
  return Math.ceil(trunk.strands / strandsPerTube(trunk));
}

export type StrandPosition = { tube: number; inTube: number; tubeColor: TiaColor; fiberColor: TiaColor };

export function strandPosition(trunk: FiberTrunk, strand: number): StrandPosition {
  const perTube = strandsPerTube(trunk);
  const tube = Math.floor((strand - 1) / perTube) + 1;
  const inTube = ((strand - 1) % perTube) + 1;
  return { tube, inTube, tubeColor: tiaColor(tube), fiberColor: tiaColor(inTube) };
}

/** "Blue / Orange": tube color, then fiber color. */
export function strandColorText(trunk: FiberTrunk, strand: number): string {
  const position = strandPosition(trunk, strand);
  return `${position.tubeColor.name} / ${position.fiberColor.name}`;
}

/* ---------------------------------------------------------------- lookups */

export function trunkById(doc: CableMapDocument, id: string): FiberTrunk | undefined {
  return doc.trunks.find((trunk) => trunk.id === id);
}

export function trunkName(doc: CableMapDocument, id: string): string {
  const trunk = trunkById(doc, id);
  return trunk ? trunk.label || trunk.id : id || "No cable";
}

export function closureById(doc: CableMapDocument, id: string): SpliceClosure | undefined {
  return (doc.closures ?? []).find((closure) => closure.id === id);
}

export function closureName(doc: CableMapDocument, id: string): string {
  const closure = closureById(doc, id);
  return closure ? closure.label || closure.id : id;
}

export function strandRecord(doc: CableMapDocument, trunkId: string, strand: number): FiberStrand {
  return (doc.strands ?? []).find((item) => item.trunkId === trunkId && item.strand === strand) ?? blankStrand(trunkId, strand);
}

function sameName(left: string, right: string): boolean {
  return left.trim().toLowerCase() !== "" && left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function closureMatchesEnd(closure: SpliceClosure, end: string): boolean {
  return sameName(end, closure.label) || sameName(end, closure.id);
}

/**
 * Fiber cables in a splice point: the ones it lists, the ones whose A or Z
 * end names it, and any a splice in it uses. In map order.
 */
export function cablesAtClosure(doc: CableMapDocument, closureId: string): FiberTrunk[] {
  const closure = closureById(doc, closureId);
  if (!closure) return [];
  const ids = new Set(closure.cables);
  for (const trunk of doc.trunks) {
    if (closureMatchesEnd(closure, trunk.sourcePanel) || closureMatchesEnd(closure, trunk.destinationPanel)) ids.add(trunk.id);
  }
  for (const splice of doc.splices ?? []) {
    if (splice.closureId !== closureId) continue;
    if (splice.fromTrunk) ids.add(splice.fromTrunk);
    if (splice.toTrunk) ids.add(splice.toTrunk);
  }
  return doc.trunks.filter((trunk) => ids.has(trunk.id));
}

export function splicesInClosure(doc: CableMapDocument, closureId: string): FiberSplice[] {
  return (doc.splices ?? []).filter((splice) => splice.closureId === closureId);
}

/** Schedule rows that patch this strand, by label. */
export function strandPatches(doc: CableMapDocument, trunkId: string, strand: number): CableRun[] {
  return doc.runs.filter((run) => run.trunkId === trunkId && Number(run.strand) === strand);
}

/** Splices that use this strand, on either side. */
export function strandSplices(doc: CableMapDocument, trunkId: string, strand: number): FiberSplice[] {
  return (doc.splices ?? []).filter(
    (splice) =>
      (splice.fromTrunk === trunkId && splice.fromStrand === strand) || (splice.toTrunk === trunkId && splice.toStrand === strand),
  );
}

export type StrandRow = {
  strand: number;
  position: StrandPosition;
  record: FiberStrand;
  /** Labels of schedule rows that patch the strand. */
  patches: string[];
  /** Splice point labels where the strand is spliced. */
  splicedAt: string[];
};

export function strandRows(doc: CableMapDocument, trunkId: string): StrandRow[] {
  const trunk = trunkById(doc, trunkId);
  if (!trunk) return [];
  const records = new Map((doc.strands ?? []).filter((item) => item.trunkId === trunkId).map((item) => [item.strand, item]));
  const patches = new Map<number, string[]>();
  for (const run of doc.runs) {
    if (run.trunkId !== trunkId) continue;
    const number = strandNumber(run.strand);
    if (!number) continue;
    patches.set(number, [...(patches.get(number) ?? []), run.label || run.id]);
  }
  const spliced = new Map<number, string[]>();
  for (const splice of doc.splices ?? []) {
    const name = closureName(doc, splice.closureId);
    for (const [cable, number] of [
      [splice.fromTrunk, splice.fromStrand],
      [splice.toTrunk, splice.toStrand],
    ] as const) {
      if (cable !== trunkId || !number) continue;
      const list = spliced.get(number) ?? [];
      if (!list.includes(name)) list.push(name);
      spliced.set(number, list);
    }
  }
  const rows: StrandRow[] = [];
  for (let strand = 1; strand <= trunk.strands; strand += 1) {
    rows.push({
      strand,
      position: strandPosition(trunk, strand),
      record: records.get(strand) ?? blankStrand(trunkId, strand),
      patches: patches.get(strand) ?? [],
      splicedAt: spliced.get(strand) ?? [],
    });
  }
  return rows;
}

/* ---------------------------------------------------------------- editing */

function withList<K extends "strands" | "closures" | "splices">(
  doc: CableMapDocument,
  key: K,
  list: NonNullable<CableMapDocument[K]>,
): CableMapDocument {
  const next = { ...doc };
  if (list.length > 0) (next as Record<string, unknown>)[key] = list;
  else delete (next as Record<string, unknown>)[key];
  return next;
}

/** The next free id with this prefix, such as trunk-3. */
export function nextFiberId(prefix: string, used: Iterable<string>): string {
  const taken = new Set(used);
  let highest = 0;
  for (const id of taken) {
    const match = new RegExp(`^${prefix}-(\\d+)$`).exec(id);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  let next = highest + 1;
  while (taken.has(`${prefix}-${next}`)) next += 1;
  return `${prefix}-${next}`;
}

export function setStrandField(doc: CableMapDocument, trunkId: string, strand: number, field: StrandField, value: string): CableMapDocument {
  if (!STRAND_TEXT_FIELDS.includes(field)) return doc;
  const trunk = trunkById(doc, trunkId);
  if (!trunk || strand < 1 || strand > trunk.strands) return doc;
  const list = [...(doc.strands ?? [])];
  const index = list.findIndex((item) => item.trunkId === trunkId && item.strand === strand);
  const current = index >= 0 ? list[index]! : blankStrand(trunkId, strand);
  const next = { ...current, [field]: fiberText(value) };
  if (index >= 0) list.splice(index, 1);
  if (!strandIsEmpty(next)) {
    const at = list.findIndex((item) => item.trunkId === trunkId ? item.strand > strand : false);
    if (index >= 0) list.splice(index, 0, next);
    else if (at >= 0) list.splice(at, 0, next);
    else list.push(next);
  }
  return withList(doc, "strands", list);
}

/** The same change to many strands. A blank field in the patch is left alone. */
export function bulkStrandEdit(
  doc: CableMapDocument,
  trunkId: string,
  strands: readonly number[],
  patch: Partial<Record<StrandField, string>>,
): CableMapDocument {
  let next = doc;
  for (const strand of strands) {
    for (const field of STRAND_TEXT_FIELDS) {
      const value = patch[field];
      if (value === undefined || value === "") continue;
      next = setStrandField(next, trunkId, strand, field, value);
    }
  }
  return next;
}

const TRUNK_TEXT_KEYS = ["label", "media", "connector", "sourcePanel", "destinationPanel", "cableType", "length", "jacket", "notes"] as const;
export type TrunkField = (typeof TRUNK_TEXT_KEYS)[number] | "strands" | "strandsPerTube";

export function updateTrunkField(doc: CableMapDocument, trunkId: string, field: TrunkField, value: string): CableMapDocument {
  const index = doc.trunks.findIndex((trunk) => trunk.id === trunkId);
  if (index < 0) return doc;
  const current = doc.trunks[index]!;
  let trunk: FiberTrunk = { ...current };
  if (field === "strands") {
    const count = strandNumber(value);
    if (!count) return doc;
    trunk.strands = count;
  } else if (field === "strandsPerTube") {
    const perTube = strandNumber(value, 48);
    if (!perTube) return doc;
    if (perTube === DEFAULT_STRANDS_PER_TUBE) delete trunk.strandsPerTube;
    else trunk.strandsPerTube = perTube;
  } else if ((TRUNK_TEXT_KEYS as readonly string[]).includes(field)) {
    const text = fiberText(value);
    if (field === "cableType" || field === "length" || field === "jacket" || field === "notes") {
      if (text.trim()) trunk[field] = text;
      else delete trunk[field];
    } else {
      trunk = { ...trunk, [field]: field === "label" ? text || trunk.id : text };
    }
  } else return doc;
  const trunks = [...doc.trunks];
  trunks[index] = trunk;
  let next: CableMapDocument = { ...doc, trunks };
  if (field === "strands" && doc.strands) {
    // Records past a shorter cable would be hidden forever, so they go.
    next = withList(next, "strands", doc.strands.filter((item) => item.trunkId !== trunkId || item.strand <= trunk.strands));
  }
  return next;
}

export type NewFiberCable = {
  label: string;
  strands: number;
  strandsPerTube?: number;
  media: string;
  connector?: string;
  cableType?: string;
  jacket?: string;
  length?: string;
  aEnd?: string;
  zEnd?: string;
  /** Also add one schedule row per strand, the way Fiber trunk on the schedule does. */
  scheduleRows?: boolean;
  source?: Partial<CableEnd>;
  destination?: Partial<CableEnd>;
};

/** Add a fiber cable. With scheduleRows, each strand also gets a patch row on the schedule. */
export function addFiberCable(doc: CableMapDocument, input: NewFiberCable): { doc: CableMapDocument; id: string } {
  const id = nextFiberId("trunk", doc.trunks.map((trunk) => trunk.id));
  const strands = strandNumber(input.strands) || 12;
  const trunk: FiberTrunk = {
    id,
    label: input.label.trim() || id,
    media: input.media.trim() || "OS2",
    connector: (input.connector ?? "").trim() || "LC",
    strands,
    sourcePanel: (input.aEnd ?? input.source?.panel ?? "").trim(),
    destinationPanel: (input.zEnd ?? input.destination?.panel ?? "").trim(),
  };
  const perTube = strandNumber(input.strandsPerTube, 48);
  if (perTube && perTube !== DEFAULT_STRANDS_PER_TUBE) trunk.strandsPerTube = perTube;
  for (const key of ["cableType", "jacket", "length"] as const) {
    const value = (input[key] ?? "").trim();
    if (value) trunk[key] = value;
  }
  const runs = [...doc.runs];
  if (input.scheduleRows) {
    const used = new Set(runs.map((run) => run.id));
    let counter = runs.length;
    for (let strand = 1; strand <= strands; strand += 1) {
      let runId = `r${++counter}`;
      while (used.has(runId)) runId = `r${++counter}`;
      used.add(runId);
      const run = blankRun(runId);
      run.trunkId = id;
      run.strand = String(strand);
      run.media = trunk.media;
      run.connector = trunk.connector;
      run.pairs = "1";
      run.status = "planned";
      run.source = { ...run.source, ...(input.source ?? {}), panel: trunk.sourcePanel, port: String(strand) };
      run.destination = { ...run.destination, ...(input.destination ?? {}), panel: trunk.destinationPanel, port: String(strand) };
      run.label = `${trunk.label}-${String(strand).padStart(2, "0")}`;
      runs.push(run);
    }
  }
  return { doc: { ...doc, runs, trunks: [...doc.trunks, trunk] }, id };
}

/**
 * Remove a fiber cable with its strand records and splices. Schedule rows that
 * name it stay: they are the patching record.
 */
export function deleteFiberCable(doc: CableMapDocument, trunkId: string): CableMapDocument {
  let next: CableMapDocument = { ...doc, trunks: doc.trunks.filter((trunk) => trunk.id !== trunkId) };
  if (doc.strands) next = withList(next, "strands", doc.strands.filter((item) => item.trunkId !== trunkId));
  if (doc.splices) {
    next = withList(next, "splices", doc.splices.filter((splice) => splice.fromTrunk !== trunkId && splice.toTrunk !== trunkId));
  }
  if (doc.closures) {
    next = withList(
      next,
      "closures",
      doc.closures.map((closure) => (closure.cables.includes(trunkId) ? { ...closure, cables: closure.cables.filter((id) => id !== trunkId) } : closure)),
    );
  }
  return next;
}

export function addClosure(doc: CableMapDocument, input: Partial<Omit<SpliceClosure, "id">> = {}): { doc: CableMapDocument; id: string } {
  const closures = doc.closures ?? [];
  const id = nextFiberId("closure", closures.map((closure) => closure.id));
  const closure = blankClosure(id);
  for (const field of CLOSURE_TEXT_FIELDS) {
    const value = input[field];
    if (typeof value === "string") closure[field] = fiberText(value);
  }
  closure.label = closure.label.trim() || `SC-${closures.length + 1}`;
  closure.cables = (input.cables ?? []).filter((cable) => doc.trunks.some((trunk) => trunk.id === cable));
  return { doc: withList(doc, "closures", [...closures, closure]), id };
}

export function updateClosureField(doc: CableMapDocument, closureId: string, field: ClosureField, value: string): CableMapDocument {
  if (!CLOSURE_TEXT_FIELDS.includes(field) || !doc.closures) return doc;
  return withList(
    doc,
    "closures",
    doc.closures.map((closure) =>
      closure.id === closureId ? { ...closure, [field]: field === "label" ? fiberText(value) || closure.id : fiberText(value) } : closure,
    ),
  );
}

export function setClosureCables(doc: CableMapDocument, closureId: string, cables: readonly string[]): CableMapDocument {
  if (!doc.closures) return doc;
  const known = new Set(doc.trunks.map((trunk) => trunk.id));
  const list = [...new Set(cables)].filter((id) => known.has(id));
  return withList(
    doc,
    "closures",
    doc.closures.map((closure) => (closure.id === closureId ? { ...closure, cables: list } : closure)),
  );
}

/** Remove a splice point and every splice in it. */
export function deleteClosure(doc: CableMapDocument, closureId: string): CableMapDocument {
  let next = withList(doc, "closures", (doc.closures ?? []).filter((closure) => closure.id !== closureId));
  if (doc.splices) next = withList(next, "splices", doc.splices.filter((splice) => splice.closureId !== closureId));
  return next;
}

function strandUsedIn(splices: readonly FiberSplice[], trunkId: string, strand: number): boolean {
  return splices.some(
    (splice) =>
      (splice.fromTrunk === trunkId && splice.fromStrand === strand) || (splice.toTrunk === trunkId && splice.toStrand === strand),
  );
}

function firstFreeStrand(trunk: FiberTrunk | undefined, splices: readonly FiberSplice[]): number {
  if (!trunk) return 0;
  for (let strand = 1; strand <= trunk.strands; strand += 1) {
    if (!strandUsedIn(splices, trunk.id, strand)) return strand;
  }
  return 0;
}

function nextSlot(splices: readonly FiberSplice[], tray: string): string {
  const slots = splices.filter((splice) => splice.tray === tray).map((splice) => Number(splice.slot)).filter(Number.isFinite);
  return String(slots.length > 0 ? Math.max(...slots) + 1 : 1);
}

/**
 * Add one splice to a splice point. It starts on the first two cables there,
 * on the first strand of each that is not yet spliced in this splice point.
 */
export function addSplice(doc: CableMapDocument, closureId: string): { doc: CableMapDocument; id: string } {
  if (!closureById(doc, closureId)) return { doc, id: "" };
  const all = doc.splices ?? [];
  const here = splicesInClosure(doc, closureId);
  const cables = cablesAtClosure(doc, closureId);
  const from = cables[0];
  const to = cables[1] ?? cables[0];
  const id = nextFiberId("splice", all.map((splice) => splice.id));
  const splice = blankSplice(id, closureId);
  const last = here[here.length - 1];
  splice.tray = last?.tray || "1";
  splice.slot = nextSlot(here, splice.tray);
  splice.type = last?.type || "fusion";
  if (from) {
    splice.fromTrunk = from.id;
    splice.fromStrand = firstFreeStrand(from, here);
  }
  if (to) {
    splice.toTrunk = to.id;
    const used = from && to.id === from.id ? [...here, { ...splice }] : here;
    splice.toStrand = firstFreeStrand(to, used);
  }
  return { doc: withList(doc, "splices", [...all, splice]), id };
}

export function updateSpliceField(doc: CableMapDocument, spliceId: string, field: SpliceField, value: string): CableMapDocument {
  if (!doc.splices) return doc;
  return withList(
    doc,
    "splices",
    doc.splices.map((splice) => {
      if (splice.id !== spliceId) return splice;
      if (field === "fromStrand" || field === "toStrand") return { ...splice, [field]: strandNumber(value) };
      if (!(SPLICE_TEXT_FIELDS as readonly string[]).includes(field)) return splice;
      return { ...splice, [field]: fiberText(value) };
    }),
  );
}

export function deleteSplices(doc: CableMapDocument, ids: readonly string[]): CableMapDocument {
  if (!doc.splices) return doc;
  const gone = new Set(ids);
  return withList(doc, "splices", doc.splices.filter((splice) => !gone.has(splice.id)));
}

export type StraightThrough = {
  fromTrunk: string;
  fromStart: number;
  toTrunk: string;
  toStart: number;
  count: number;
  type?: string;
  tray?: string;
};

/**
 * Splice a block of strands 1:1, such as strands 1 to 12 of one cable to 13
 * to 24 of another. A strand already spliced in this splice point is skipped.
 */
export function spliceStraightThrough(
  doc: CableMapDocument,
  closureId: string,
  input: StraightThrough,
): { doc: CableMapDocument; added: number; skipped: number } {
  const from = trunkById(doc, input.fromTrunk);
  const to = trunkById(doc, input.toTrunk);
  if (!closureById(doc, closureId) || !from || !to) return { doc, added: 0, skipped: 0 };
  const all = [...(doc.splices ?? [])];
  const here = all.filter((splice) => splice.closureId === closureId);
  const count = Math.max(0, Math.min(MAX_STRANDS, Math.floor(input.count) || 0));
  const tray = (input.tray ?? "").trim() || here[here.length - 1]?.tray || "1";
  let added = 0;
  let skipped = 0;
  for (let offset = 0; offset < count; offset += 1) {
    const fromStrand = Math.floor(input.fromStart) + offset;
    const toStrand = Math.floor(input.toStart) + offset;
    if (fromStrand < 1 || toStrand < 1 || fromStrand > from.strands || toStrand > to.strands) {
      skipped += 1;
      continue;
    }
    if (strandUsedIn(here, from.id, fromStrand) || strandUsedIn(here, to.id, toStrand)) {
      skipped += 1;
      continue;
    }
    const splice = blankSplice(nextFiberId("splice", all.map((item) => item.id)), closureId);
    splice.tray = tray;
    splice.slot = nextSlot(here, tray);
    splice.fromTrunk = from.id;
    splice.fromStrand = fromStrand;
    splice.toTrunk = to.id;
    splice.toStrand = toStrand;
    splice.type = (input.type ?? "").trim() || "fusion";
    all.push(splice);
    here.push(splice);
    added += 1;
  }
  return { doc: withList(doc, "splices", all), added, skipped };
}

/* ---------------------------------------------------------------- tracing */

export type StrandHop =
  | { kind: "end"; side: "A" | "Z"; place: string; detail: string }
  | {
      kind: "strand";
      trunkId: string;
      cable: string;
      strand: number;
      colors: string;
      tube: TiaColor;
      fiber: TiaColor;
      status: string;
      circuit: string;
    }
  | { kind: "splice"; closureId: string; place: string; detail: string; type: string; loss: string };

export type StrandTrace = {
  hops: StrandHop[];
  splices: number;
  /** Sum of the splice losses that have a number, in dB. Null when none has one. */
  totalLoss: number | null;
  /** Splices with a loss, out of all splices on the path. */
  lossCount: number;
  warning: string;
};

type Segment = { trunkId: string; strand: number };

function segmentKey(segment: Segment): string {
  return `${segment.trunkId}\u0000${segment.strand}`;
}

function otherSide(splice: FiberSplice, segment: Segment): Segment {
  return splice.fromTrunk === segment.trunkId && splice.fromStrand === segment.strand
    ? { trunkId: splice.toTrunk, strand: splice.toStrand }
    : { trunkId: splice.fromTrunk, strand: splice.fromStrand };
}

function lossNumber(loss: string): number | null {
  const match = /-?\d+(?:\.\d+)?/.exec(loss.replace(",", "."));
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

/** Walk one way from a segment across splices, never reusing a splice or a strand. */
function walk(doc: CableMapDocument, start: Segment, first: FiberSplice | undefined, seen: Set<string>, used: Set<string>) {
  const chain: { splice: FiberSplice; segment: Segment }[] = [];
  let splice = first;
  let current = start;
  for (let guard = 0; splice && guard < 400; guard += 1) {
    used.add(splice.id);
    const next = otherSide(splice, current);
    if (!trunkById(doc, next.trunkId) || !next.strand) {
      chain.push({ splice, segment: next });
      break;
    }
    const key = segmentKey(next);
    if (seen.has(key)) break;
    seen.add(key);
    chain.push({ splice, segment: next });
    current = next;
    splice = strandSplices(doc, current.trunkId, current.strand).find((item) => !used.has(item.id));
  }
  return chain;
}

/**
 * Whether the free end of a segment is its A end. The free end is the one that
 * is not at the splice point the path passes through. Without a match, the
 * fallback decides.
 */
function freeEndIsA(doc: CableMapDocument, segment: Segment, viaClosure: string | undefined, fallback: boolean): boolean {
  const trunk = trunkById(doc, segment.trunkId);
  const closure = viaClosure ? closureById(doc, viaClosure) : undefined;
  if (trunk && closure) {
    if (closureMatchesEnd(closure, trunk.sourcePanel)) return false;
    if (closureMatchesEnd(closure, trunk.destinationPanel)) return true;
  }
  return fallback;
}

function endFor(doc: CableMapDocument, segment: Segment, viaClosure: string | undefined, side: "A" | "Z"): StrandHop {
  const trunk = trunkById(doc, segment.trunkId);
  const record = strandRecord(doc, segment.trunkId, segment.strand);
  const useA = freeEndIsA(doc, segment, viaClosure, side === "A");
  const panel = trunk ? (useA ? trunk.sourcePanel : trunk.destinationPanel) : "";
  const termination = useA ? record.aEnd : record.zEnd;
  return {
    kind: "end",
    side,
    place: panel.trim() || (side === "A" ? "A end" : "Z end"),
    detail: termination.trim() || (trunk ? `${useA ? "A" : "Z"} end of ${trunk.label || trunk.id}` : ""),
  };
}

function strandHop(doc: CableMapDocument, segment: Segment): StrandHop {
  const trunk = trunkById(doc, segment.trunkId);
  const record = strandRecord(doc, segment.trunkId, segment.strand);
  const position = trunk ? strandPosition(trunk, segment.strand) : { tubeColor: tiaColor(1), fiberColor: tiaColor(segment.strand || 1) };
  return {
    kind: "strand",
    trunkId: segment.trunkId,
    cable: trunk ? trunk.label || trunk.id : segment.trunkId || "Unknown cable",
    strand: segment.strand,
    colors: trunk ? strandColorText(trunk, segment.strand) : "",
    tube: position.tubeColor,
    fiber: position.fiberColor,
    status: record.status,
    circuit: [record.circuit, record.service].filter((part) => part.trim()).join(" · "),
  };
}

function spliceHop(doc: CableMapDocument, splice: FiberSplice): StrandHop {
  const closure = closureById(doc, splice.closureId);
  const where = [closure?.kind, [closure?.building, closure?.room, closure?.location].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
  const slot = [splice.tray ? `Tray ${splice.tray}` : "", splice.slot ? `slot ${splice.slot}` : ""].filter(Boolean).join(", ");
  return {
    kind: "splice",
    closureId: splice.closureId,
    place: closure ? closure.label || closure.id : splice.closureId,
    detail: [where, slot].filter(Boolean).join(" · "),
    type: splice.type,
    loss: splice.loss.trim(),
  };
}

/** Follow one strand across every splice on the map, from its A end to its Z end. */
export function traceStrand(doc: CableMapDocument, trunkId: string, strand: number): StrandTrace {
  const trunk = trunkById(doc, trunkId);
  if (!trunk) return { hops: [], splices: 0, totalLoss: null, lossCount: 0, warning: "Choose a fiber cable." };
  if (!strand || strand > trunk.strands) {
    return { hops: [], splices: 0, totalLoss: null, lossCount: 0, warning: `Choose a strand from 1 to ${trunk.strands}.` };
  }
  const start: Segment = { trunkId, strand };
  const seen = new Set<string>([segmentKey(start)]);
  const used = new Set<string>();
  const own = strandSplices(doc, trunkId, strand);
  const forward = walk(doc, start, own[0], seen, used);
  const backward = walk(doc, start, own.find((splice) => !used.has(splice.id)), seen, used);
  const segments = [...backward.map((step) => step.segment).reverse(), start, ...forward.map((step) => step.segment)];
  const pathSplices = [...backward.map((step) => step.splice).reverse(), ...forward.map((step) => step.splice)];
  // Read the path from A to Z: flip it when it starts at a Z end and finishes at an A end.
  if (pathSplices.length > 0) {
    const startsAtA = freeEndIsA(doc, segments[0]!, pathSplices[0]!.closureId, true);
    const endsAtA = freeEndIsA(doc, segments[segments.length - 1]!, pathSplices[pathSplices.length - 1]!.closureId, false);
    if (!startsAtA && endsAtA) {
      segments.reverse();
      pathSplices.reverse();
    }
  }
  const hops: StrandHop[] = [];
  hops.push(endFor(doc, segments[0]!, pathSplices[0]?.closureId, "A"));
  segments.forEach((segment, index) => {
    if (index > 0) hops.push(spliceHop(doc, pathSplices[index - 1]!));
    hops.push(strandHop(doc, segment));
  });
  hops.push(endFor(doc, segments[segments.length - 1]!, pathSplices[pathSplices.length - 1]?.closureId, "Z"));
  const losses = pathSplices.map((splice) => lossNumber(splice.loss)).filter((value): value is number => value !== null);
  const totalLoss = losses.length > 0 ? Math.round(losses.reduce((sum, value) => sum + value, 0) * 1000) / 1000 : null;
  const broken = segments.some((segment) => !trunkById(doc, segment.trunkId) || !segment.strand);
  return {
    hops,
    splices: pathSplices.length,
    totalLoss,
    lossCount: losses.length,
    warning: broken ? "A splice on this path names a cable or strand that is not on the map." : "",
  };
}

/** The splice count and loss on a trace, in one line. */
export function traceSummary(trace: Pick<StrandTrace, "splices" | "totalLoss" | "lossCount">): string {
  const count = trace.splices === 1 ? "1 splice" : `${trace.splices} splices`;
  if (trace.totalLoss === null) return trace.splices > 0 ? `${count} · No splice on this path has a loss yet.` : count;
  const partial = trace.lossCount < trace.splices ? ` (${trace.lossCount} of ${trace.splices} splices have a loss)` : "";
  return `${count} · Splice loss ${trace.totalLoss} dB${partial}.`;
}

/** One line per hop, for a text trace. */
export function traceLines(trace: Pick<StrandTrace, "hops">): string[] {
  return trace.hops.map((hop) => {
    if (hop.kind === "end") return `${hop.side} end: ${[hop.place, hop.detail].filter(Boolean).join(" · ")}`;
    if (hop.kind === "splice") {
      const extra = [hop.type, hop.loss ? `${hop.loss} dB` : ""].filter(Boolean).join(", ");
      return `Splice: ${hop.place}${hop.detail ? ` · ${hop.detail}` : ""}${extra ? ` (${extra})` : ""}`;
    }
    const tail = [hop.status, hop.circuit].filter(Boolean).join(" · ");
    return `Strand: ${hop.cable} ${hop.strand} · ${hop.colors}${tail ? ` · ${tail}` : ""}`;
  });
}

/* ----------------------------------------------------------------- checks */

export type FiberWarning = { id: string; message: string };

export function validateFiber(doc: CableMapDocument): FiberWarning[] {
  const warnings: FiberWarning[] = [];
  const closures = new Set((doc.closures ?? []).map((closure) => closure.id));
  const uses = new Map<string, FiberSplice[]>();
  for (const splice of doc.splices ?? []) {
    const name = `Splice ${[closureName(doc, splice.closureId), splice.tray && `tray ${splice.tray}`, splice.slot && `slot ${splice.slot}`].filter(Boolean).join(" ")}`;
    if (!closures.has(splice.closureId)) warnings.push({ id: splice.id, message: `${name} is in a splice point that is not on the map.` });
    for (const [side, cable, strand] of [
      ["from", splice.fromTrunk, splice.fromStrand],
      ["to", splice.toTrunk, splice.toStrand],
    ] as const) {
      const trunk = trunkById(doc, cable);
      if (!cable) warnings.push({ id: splice.id, message: `${name} has no ${side} cable.` });
      else if (!trunk) warnings.push({ id: splice.id, message: `${name} uses ${cable}, which is not a fiber cable on this map.` });
      else if (!strand) warnings.push({ id: splice.id, message: `${name} has no ${side} strand.` });
      else if (strand > trunk.strands) {
        warnings.push({ id: splice.id, message: `${name} uses strand ${strand} of ${trunk.label}, which has ${trunk.strands}.` });
      }
      if (trunk && strand) {
        const key = `${cable}\u0000${strand}`;
        uses.set(key, [...(uses.get(key) ?? []), splice]);
      }
    }
    if (splice.fromTrunk && splice.fromTrunk === splice.toTrunk && splice.fromStrand && splice.fromStrand === splice.toStrand) {
      warnings.push({ id: splice.id, message: `${name} splices a strand to itself.` });
    }
  }
  for (const [key, list] of uses) {
    const [cable = "", strandText = ""] = key.split("\u0000");
    const label = `Strand ${strandText} of ${trunkName(doc, cable)}`;
    if (list.length > 2) warnings.push({ id: list[0]!.id, message: `${label} is spliced ${list.length} times. A strand has two ends.` });
    const byClosure = new Map<string, number>();
    for (const splice of list) byClosure.set(splice.closureId, (byClosure.get(splice.closureId) ?? 0) + 1);
    for (const [closureId, count] of byClosure) {
      if (count > 1) warnings.push({ id: list[0]!.id, message: `${label} is spliced ${count} times in ${closureName(doc, closureId)}.` });
    }
  }
  for (const record of doc.strands ?? []) {
    const trunk = trunkById(doc, record.trunkId);
    if (!trunk) warnings.push({ id: `${record.trunkId}:${record.strand}`, message: `Strand data for ${record.trunkId} names a cable that is not on the map.` });
  }
  return warnings;
}

/* ---------------------------------------------------------------- reports */

export const STRAND_REPORT_HEADER = [
  "Cable",
  "Strand",
  "Tube",
  "Tube color",
  "Fiber color",
  "Fiber type",
  "Status",
  "Circuit",
  "Service",
  "A end",
  "Z end",
  "Wavelength",
  "Loss (dB)",
  "Patched as",
  "Spliced at",
  "Notes",
] as const;

/** Every strand of one cable, or of every fiber cable, one row each. */
export function strandReportRows(doc: CableMapDocument, trunkId?: string): string[][] {
  const trunks = trunkId ? doc.trunks.filter((trunk) => trunk.id === trunkId) : doc.trunks;
  const rows: string[][] = [[...STRAND_REPORT_HEADER]];
  for (const trunk of trunks) {
    for (const row of strandRows(doc, trunk.id)) {
      rows.push([
        trunk.label || trunk.id,
        String(row.strand),
        String(row.position.tube),
        row.position.tubeColor.name,
        row.position.fiberColor.name,
        trunk.media,
        row.record.status,
        row.record.circuit,
        row.record.service,
        row.record.aEnd || trunk.sourcePanel,
        row.record.zEnd || trunk.destinationPanel,
        row.record.wavelength,
        row.record.loss,
        row.patches.join(", "),
        row.splicedAt.join(", "),
        row.record.notes,
      ]);
    }
  }
  return rows;
}

export const SPLICE_REPORT_HEADER = [
  "Splice point",
  "Kind",
  "Location",
  "Tray",
  "Slot",
  "From cable",
  "From strand",
  "From color",
  "To cable",
  "To strand",
  "To color",
  "Type",
  "Loss (dB)",
  "Date",
  "Notes",
] as const;

function colorOf(doc: CableMapDocument, trunkId: string, strand: number): string {
  const trunk = trunkById(doc, trunkId);
  return trunk && strand >= 1 && strand <= trunk.strands ? strandColorText(trunk, strand) : "";
}

function compareSplices(left: FiberSplice, right: FiberSplice): number {
  const tray = left.tray.localeCompare(right.tray, undefined, { numeric: true });
  if (tray !== 0) return tray;
  return left.slot.localeCompare(right.slot, undefined, { numeric: true });
}

/** Splices in tray and slot order, per splice point. One splice point, or all of them. */
export function spliceReportRows(doc: CableMapDocument, closureId?: string): string[][] {
  const closures = (doc.closures ?? []).filter((closure) => !closureId || closure.id === closureId);
  const rows: string[][] = [[...SPLICE_REPORT_HEADER]];
  for (const closure of closures) {
    const where = [closure.building, closure.room, closure.location].filter((part) => part.trim()).join(" ");
    for (const splice of [...splicesInClosure(doc, closure.id)].sort(compareSplices)) {
      rows.push([
        closure.label || closure.id,
        closure.kind,
        where,
        splice.tray,
        splice.slot,
        trunkName(doc, splice.fromTrunk),
        splice.fromStrand ? String(splice.fromStrand) : "",
        colorOf(doc, splice.fromTrunk, splice.fromStrand),
        trunkName(doc, splice.toTrunk),
        splice.toStrand ? String(splice.toStrand) : "",
        colorOf(doc, splice.toTrunk, splice.toStrand),
        splice.type,
        splice.loss,
        splice.date,
        splice.notes,
      ]);
    }
  }
  return rows;
}

/** Text library search reads: splice points, circuits, and services. */
export function fiberSearchText(doc: CableMapDocument): string {
  const parts: string[] = [];
  for (const trunk of doc.trunks) parts.push(trunk.cableType ?? "", trunk.notes ?? "");
  for (const closure of doc.closures ?? []) parts.push(closure.label, closure.kind, closure.location, closure.building, closure.room, closure.model);
  for (const strand of doc.strands ?? []) parts.push(strand.circuit, strand.service, strand.aEnd, strand.zEnd);
  return parts.filter((part) => part.trim()).join(" ");
}

/** One line per strand record, splice point, and splice, keyed for history compare. */
export function fiberDiffLines(doc: CableMapDocument): Map<string, { label: string; line: string }> {
  const lines = new Map<string, { label: string; line: string }>();
  for (const strand of doc.strands ?? []) {
    lines.set(`strand:${strand.trunkId}:${strand.strand}`, {
      label: `strand ${strand.trunkId} ${strand.strand}`,
      line: STRAND_TEXT_FIELDS.map((field) => strand[field]).join(" | "),
    });
  }
  for (const closure of doc.closures ?? []) {
    lines.set(`closure:${closure.id}`, {
      label: `splice point ${closure.id}`,
      line: [...CLOSURE_TEXT_FIELDS.map((field) => closure[field]), closure.cables.join(", ")].join(" | "),
    });
  }
  for (const splice of doc.splices ?? []) {
    lines.set(`splice:${splice.id}`, {
      label: `splice ${splice.id}`,
      line: [
        splice.closureId,
        splice.tray,
        splice.slot,
        `${splice.fromTrunk} ${splice.fromStrand || ""}`.trim(),
        `${splice.toTrunk} ${splice.toStrand || ""}`.trim(),
        splice.type,
        splice.loss,
        splice.date,
        splice.notes,
      ].join(" | "),
    });
  }
  return lines;
}

/* --------------------------------------------------------------- pictures */

export type FiberSvgOptions = {
  /** Page fill. Null leaves the page transparent. */
  background?: string | null;
  ink?: string;
  inkSoft?: string;
  /** Title block. Default on. */
  title?: boolean;
};

const FONT = 'font-family="system-ui, -apple-system, Segoe UI, sans-serif"';

function svgOpen(width: number, height: number, options: FiberSvgOptions, label: string): string[] {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(label)}">`,
  ];
  if (options.background) parts.push(`<rect data-page-background="true" width="100%" height="100%" fill="${options.background}"/>`);
  return parts;
}

/** A fiber or tube color mark: the color, an outline that reads on any page, and a tracer when there is one. */
function colorDot(cx: number, cy: number, r: number, color: TiaColor, outline: string, number?: number): string {
  const parts = [`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color.hex}" stroke="${outline}" stroke-width="1.2"/>`];
  if (color.tracer) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r - 3}" fill="none" stroke="${color.tracer}" stroke-width="2.5" stroke-dasharray="4 3"/>`);
  }
  if (number !== undefined) {
    parts.push(
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle" ${FONT} font-size="11" font-weight="600" fill="${color.text}">${number}</text>`,
    );
  }
  return parts.join("");
}

function statusMark(x: number, y: number, status: string, ink: string): string {
  const value = status.trim().toLowerCase();
  if (value === "lit") return `<line x1="${x - 10}" y1="${y}" x2="${x + 10}" y2="${y}" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>`;
  if (value === "reserved") {
    return `<line x1="${x - 10}" y1="${y}" x2="${x + 10}" y2="${y}" stroke="${ink}" stroke-width="3" stroke-dasharray="4 3"/>`;
  }
  if (value === "spare") {
    return `<line x1="${x - 9}" y1="${y}" x2="${x + 9}" y2="${y}" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-dasharray="0.1 5"/>`;
  }
  if (value === "damaged") {
    return `<path d="M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  return "";
}

function assignedMark(x: number, y: number, ink: string): string {
  return `<path d="M${x} ${y - 4}L${x + 4} ${y}L${x} ${y + 4}L${x - 4} ${y}Z" fill="${ink}"/>`;
}

const STRAND_LEGEND: { status: string; label: string }[] = [
  { status: "lit", label: "Lit" },
  { status: "reserved", label: "Reserved" },
  { status: "spare", label: "Spare" },
  { status: "damaged", label: "Damaged" },
];

/** Buffer tubes and strands of one fiber cable, in TIA-598 colors, with each strand's status. */
export function strandsSvg(doc: CableMapDocument, trunkId: string, options: FiberSvgOptions = {}): string {
  const trunk = trunkById(doc, trunkId);
  const ink = options.ink ?? "#1c2420";
  const inkSoft = options.inkSoft ?? "#4a5650";
  const background = options.background === undefined ? "#ffffff" : options.background;
  const opts = { ...options, background };
  if (!trunk) {
    const parts = svgOpen(480, 80, opts, "Fiber strands");
    parts.push(`<text x="16" y="44" ${FONT} font-size="14" fill="${ink}">Choose a fiber cable.</text></svg>`);
    return parts.join("");
  }
  const rows = strandRows(doc, trunkId);
  const perTube = strandsPerTube(trunk);
  const perLine = Math.min(12, perTube);
  const pitch = 36;
  const labelWidth = 196;
  const lineHeight = 54;
  const width = Math.max(560, labelWidth + perLine * pitch + 32);
  const tubes = tubeCount(trunk);
  const titleHeight = options.title === false ? 12 : 64;
  const linesPerTube = Math.ceil(perTube / perLine);
  const tubeHeight = linesPerTube * lineHeight + 10;
  const legendHeight = 44;
  const height = titleHeight + tubes * tubeHeight + legendHeight;
  const unit = unitName(trunk);
  const parts = svgOpen(width, height, opts, `Strands of ${trunk.label || trunk.id}`);
  if (options.title !== false) {
    parts.push(`<text x="16" y="28" ${FONT} font-size="17" font-weight="600" fill="${ink}">${escapeXml(trunk.label || trunk.id)}</text>`);
    const facts = [
      `${trunk.strands} strands`,
      trunk.media,
      trunk.cableType ?? "",
      `${tubes} ${unit.toLowerCase()}${tubes === 1 ? "" : "s"} of ${perTube}`,
      [trunk.sourcePanel, trunk.destinationPanel].filter(Boolean).join(" to "),
    ].filter((part) => part.trim());
    parts.push(`<text x="16" y="50" ${FONT} font-size="12" fill="${inkSoft}">${escapeXml(facts.join(" · "))}</text>`);
  }
  for (let tube = 1; tube <= tubes; tube += 1) {
    const top = titleHeight + (tube - 1) * tubeHeight;
    const color = tiaColor(tube);
    parts.push(`<g data-tube="${tube}">`);
    parts.push(
      `<rect x="16" y="${top + 6}" width="${width - 32}" height="${tubeHeight - 10}" rx="10" fill="none" stroke="${inkSoft}" stroke-width="1"/>`,
    );
    parts.push(colorDot(36, top + 30, 10, color, inkSoft));
    parts.push(`<text x="54" y="${top + 28}" ${FONT} font-size="12" font-weight="600" fill="${ink}">${unit} ${tube}</text>`);
    parts.push(`<text x="54" y="${top + 43}" ${FONT} font-size="11" fill="${inkSoft}">${escapeXml(color.name)}</text>`);
    for (let inTube = 1; inTube <= perTube; inTube += 1) {
      const strand = (tube - 1) * perTube + inTube;
      if (strand > trunk.strands) break;
      const row = rows[strand - 1]!;
      const line = Math.floor((inTube - 1) / perLine);
      const col = (inTube - 1) % perLine;
      const cx = labelWidth + col * pitch + pitch / 2;
      const cy = top + 26 + line * lineHeight;
      const fiber = row.position.fiberColor;
      const hint = [
        `Strand ${strand}`,
        `${unit} ${tube} ${color.name}`,
        `Fiber ${fiber.name}`,
        row.record.status,
        row.record.circuit,
        row.record.service,
      ].filter((part) => part.trim());
      parts.push(`<g data-strand="${strand}" data-status="${escapeXml(row.record.status.trim().toLowerCase())}">`);
      parts.push(`<title>${escapeXml(hint.join(" · "))}</title>`);
      parts.push(colorDot(cx, cy, 13, fiber, inkSoft, strand));
      parts.push(statusMark(cx, cy + 22, row.record.status, ink));
      if (row.record.circuit.trim() || row.record.service.trim()) parts.push(assignedMark(cx + 13, cy - 13, ink));
      parts.push("</g>");
    }
    parts.push("</g>");
  }
  const legendY = height - 20;
  let x = 16;
  for (const item of STRAND_LEGEND) {
    parts.push(statusMark(x + 10, legendY - 4, item.status, ink));
    parts.push(`<text x="${x + 26}" y="${legendY}" ${FONT} font-size="11" fill="${ink}">${item.label}</text>`);
    x += 40 + item.label.length * 7;
  }
  parts.push(assignedMark(x + 6, legendY - 4, ink));
  parts.push(`<text x="${x + 16}" y="${legendY}" ${FONT} font-size="11" fill="${ink}">Assigned to a circuit or service</text>`);
  parts.push(`<text x="${width - 16}" y="${legendY}" text-anchor="end" ${FONT} font-size="11" fill="${inkSoft}">Colors: TIA-598</text>`);
  parts.push("</svg>");
  return parts.join("");
}

/** A splice point's splice diagram: each pair of cables, strand to strand, in tray and slot order. */
export function spliceDiagramSvg(doc: CableMapDocument, closureId: string, options: FiberSvgOptions = {}): string {
  const closure = closureById(doc, closureId);
  const ink = options.ink ?? "#1c2420";
  const inkSoft = options.inkSoft ?? "#4a5650";
  const background = options.background === undefined ? "#ffffff" : options.background;
  const opts = { ...options, background };
  const width = 820;
  if (!closure) {
    const parts = svgOpen(width, 80, opts, "Splice diagram");
    parts.push(`<text x="16" y="44" ${FONT} font-size="14" fill="${ink}">Choose a splice point.</text></svg>`);
    return parts.join("");
  }
  const splices = [...splicesInClosure(doc, closureId)].sort(compareSplices);
  const groups = new Map<string, FiberSplice[]>();
  for (const splice of splices) {
    const key = `${splice.fromTrunk}\u0000${splice.toTrunk}`;
    groups.set(key, [...(groups.get(key) ?? []), splice]);
  }
  const titleHeight = options.title === false ? 12 : 66;
  const rowHeight = 30;
  const groupHead = 40;
  let height = titleHeight + 16;
  for (const list of groups.values()) height += groupHead + list.length * rowHeight + 14;
  if (splices.length === 0) height += 30;
  const parts = svgOpen(width, height, opts, `Splice diagram for ${closure.label || closure.id}`);
  if (options.title !== false) {
    parts.push(`<text x="16" y="28" ${FONT} font-size="17" font-weight="600" fill="${ink}">${escapeXml(closure.label || closure.id)}</text>`);
    const facts = [
      closure.kind,
      [closure.building, closure.room, closure.location].filter((part) => part.trim()).join(" "),
      closure.model,
      `${cablesAtClosure(doc, closureId).length} cables`,
      `${splices.length} splice${splices.length === 1 ? "" : "s"}`,
    ].filter((part) => part.trim());
    parts.push(`<text x="16" y="50" ${FONT} font-size="12" fill="${inkSoft}">${escapeXml(facts.join(" · "))}</text>`);
  }
  let y = titleHeight + 8;
  if (splices.length === 0) {
    parts.push(`<text x="16" y="${y + 18}" ${FONT} font-size="13" fill="${inkSoft}">No splices yet.</text>`);
  }
  const leftDot = 300;
  const rightDot = 520;
  for (const list of groups.values()) {
    const sample = list[0]!;
    parts.push(`<g data-splice-group="${escapeXml(`${sample.fromTrunk} ${sample.toTrunk}`)}">`);
    parts.push(`<line x1="16" y1="${y + 6}" x2="${width - 16}" y2="${y + 6}" stroke="${inkSoft}" stroke-width="1"/>`);
    parts.push(
      `<text x="${leftDot + 16}" y="${y + 28}" text-anchor="end" ${FONT} font-size="13" font-weight="600" fill="${ink}">${escapeXml(trunkName(doc, sample.fromTrunk))}</text>`,
    );
    parts.push(
      `<text x="${rightDot - 16}" y="${y + 28}" ${FONT} font-size="13" font-weight="600" fill="${ink}">${escapeXml(trunkName(doc, sample.toTrunk))}</text>`,
    );
    parts.push(`<text x="16" y="${y + 28}" ${FONT} font-size="11" fill="${inkSoft}">Tray · slot</text>`);
    y += groupHead;
    for (const splice of list) {
      const cy = y + rowHeight / 2;
      const fromTrunk = trunkById(doc, splice.fromTrunk);
      const toTrunk = trunkById(doc, splice.toTrunk);
      const fromColor = fromTrunk && splice.fromStrand ? strandPosition(fromTrunk, splice.fromStrand) : null;
      const toColor = toTrunk && splice.toStrand ? strandPosition(toTrunk, splice.toStrand) : null;
      const express = splice.type.trim().toLowerCase() === "express";
      parts.push(`<g data-splice="${escapeXml(splice.id)}">`);
      parts.push(
        `<text x="16" y="${cy + 4}" ${FONT} font-size="11" fill="${inkSoft}">${escapeXml([splice.tray, splice.slot].filter(Boolean).join(" · ") || "—")}</text>`,
      );
      const fromText = fromColor
        ? `${splice.fromStrand} · ${fromColor.tubeColor.base} / ${fromColor.fiberColor.base}`
        : `${splice.fromStrand || "?"}`;
      const toText = toColor ? `${splice.toStrand} · ${toColor.tubeColor.base} / ${toColor.fiberColor.base}` : `${splice.toStrand || "?"}`;
      parts.push(`<text x="${leftDot - 18}" y="${cy + 4}" text-anchor="end" ${FONT} font-size="12" fill="${ink}">${escapeXml(fromText)}</text>`);
      parts.push(`<text x="${rightDot + 18}" y="${cy + 4}" ${FONT} font-size="12" fill="${ink}">${escapeXml(toText)}</text>`);
      parts.push(
        `<line x1="${leftDot + 10}" y1="${cy}" x2="${rightDot - 10}" y2="${cy}" stroke="${ink}" stroke-width="1.6"${express ? ' stroke-dasharray="6 4"' : ""}/>`,
      );
      const middle = [splice.type, splice.loss.trim() ? `${splice.loss.trim()} dB` : ""].filter(Boolean).join(" · ");
      if (middle) {
        parts.push(
          `<text x="${(leftDot + rightDot) / 2}" y="${cy - 5}" text-anchor="middle" ${FONT} font-size="10" fill="${inkSoft}">${escapeXml(middle)}</text>`,
        );
      }
      parts.push(colorDot(leftDot, cy, 9, fromColor?.fiberColor ?? tiaColor(1), inkSoft));
      parts.push(colorDot(rightDot, cy, 9, toColor?.fiberColor ?? tiaColor(1), inkSoft));
      parts.push("</g>");
      y += rowHeight;
    }
    parts.push("</g>");
    y += 14;
  }
  parts.push("</svg>");
  return parts.join("");
}
