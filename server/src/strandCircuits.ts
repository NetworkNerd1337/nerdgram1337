/**
 * Fiber strand and cable run circuits checked against the circuit inventories
 * in the library. A strand's or a run's Circuit field is free text: these
 * functions read it, they never rewrite it. `idDocuments.ts` rewrites it when
 * an inventory changes an ID and someone chooses the cable map. They touch no
 * disk.
 */
import { traceStrand } from "./cableMap/fiber.js";
import { endpointText, type CableMapDocument, type CableRun } from "./cableMap/model.js";

/** A strand's path from its A end through each splice point to its Z end. */
export type StrandRoute = {
  /** The A end: its panel, then its termination when the strand names one. */
  from: string;
  /** The Z end, written the same way. */
  to: string;
  /** Splice point labels, A to Z. */
  splices: string[];
  /** Sum of the splice losses that have a number, in dB. Null when none has one. */
  totalLoss: number | null;
};

/** One strand that carries a circuit an inventory defines. */
export type StrandCircuitUse = {
  /** The cable map, as a library path. */
  path: string;
  /** The cable map's name. */
  map: string;
  trunkId: string;
  /** The fiber cable's label, or its id when it has none. */
  trunk: string;
  strand: number;
  status: string;
  /** The circuit ID as the inventory writes it. */
  circuit: string;
  /** The strand's path across the map's splice points. */
  route: StrandRoute;
};

/** One cable run that carries a circuit an inventory defines. */
export type RunCircuitUse = {
  /** The cable map, as a library path. */
  path: string;
  /** The cable map's name. */
  map: string;
  runId: string;
  /** The Cable ID, or the run's id when it has none. */
  label: string;
  /** The source end: building, floor, room, rack, RU, panel, and port. */
  from: string;
  /** The destination end, written the same way, with the outlet. */
  to: string;
  status: string;
  /** The circuit ID as the inventory writes it. */
  circuit: string;
  /** Set when the run's own Circuit is blank and the strand it is patched to carries the circuit. */
  via?: { trunkId: string; trunk: string; strand: number };
};

/** The key a circuit ID matches on: trimmed, with case ignored. */
export function circuitKey(value: string): string {
  return value.trim().toLowerCase();
}

/** Where a circuit ID is defined: the spelling and path of the first inventory, by path, that lists it. */
export type CircuitHome = { id: string; path: string };

/**
 * Circuit IDs across inventories, keyed by `circuitKey`. Inventories are read
 * in path order, and the first that defines an ID wins. A blank ID is left out.
 */
export function circuitDirectory(inventories: readonly { path: string; circuitIds: readonly string[] }[]): Map<string, CircuitHome> {
  const ids = new Map<string, CircuitHome>();
  for (const inventory of [...inventories].sort((a, b) => a.path.localeCompare(b.path))) {
    for (const id of inventory.circuitIds) {
      const key = circuitKey(id);
      if (key && !ids.has(key)) ids.set(key, { id: id.trim(), path: inventory.path });
    }
  }
  return ids;
}

/** A strand circuit that no inventory defines. */
export type UnknownStrandCircuit = { trunkId: string; trunk: string; strand: number; circuit: string };

/**
 * Strands whose Circuit is not in `known`, in trunk and strand order. A blank
 * Circuit is not checked. Strands on a fiber cable that no longer exists are
 * skipped, the way the strand table skips them.
 */
export function unknownStrandCircuits(doc: CableMapDocument, known: ReadonlyMap<string, unknown>): UnknownStrandCircuit[] {
  const out: UnknownStrandCircuit[] = [];
  for (const trunk of doc.trunks) {
    const strands = (doc.strands ?? []).filter((item) => item.trunkId === trunk.id).sort((a, b) => a.strand - b.strand);
    for (const item of strands) {
      const key = circuitKey(item.circuit);
      if (!key || known.has(key)) continue;
      out.push({ trunkId: trunk.id, trunk: trunk.label || trunk.id, strand: item.strand, circuit: item.circuit.trim() });
    }
  }
  return out;
}

/** A cable run's own circuit that no inventory defines. */
export type UnknownRunCircuit = { runId: string; label: string; circuit: string };

/** Runs whose own Circuit is not in `known`, in schedule order. A blank Circuit is not checked. */
export function unknownRunCircuits(doc: CableMapDocument, known: ReadonlyMap<string, unknown>): UnknownRunCircuit[] {
  const out: UnknownRunCircuit[] = [];
  for (const run of doc.runs) {
    const key = circuitKey(run.circuit ?? "");
    if (!key || known.has(key)) continue;
    out.push({ runId: run.id, label: run.label.trim() || run.id, circuit: (run.circuit ?? "").trim() });
  }
  return out;
}

/** The schedule's warnings for runs whose circuit no inventory lists. */
export function runCircuitWarnings(doc: CableMapDocument, known: ReadonlyMap<string, unknown>): { runId: string; message: string }[] {
  return unknownRunCircuits(doc, known).map((item) => ({
    runId: item.runId,
    message: `${item.label} carries ${item.circuit}, which is not in any circuit inventory.`,
  }));
}

/** The strand table's warnings for strands whose circuit no inventory lists. */
export function strandCircuitWarnings(doc: CableMapDocument, known: ReadonlyMap<string, unknown>): { fiberId: string; message: string }[] {
  return unknownStrandCircuits(doc, known).map((item) => ({
    fiberId: item.trunkId,
    message: `Strand ${item.strand} of ${item.trunk} carries ${item.circuit}, which is not in any circuit inventory.`,
  }));
}

function routeText(place: string, detail: string): string {
  return [place, detail].filter((part) => part.trim()).join(" · ");
}

/** A strand's route, read from its trace. */
export function strandRoute(doc: CableMapDocument, trunkId: string, strand: number): StrandRoute {
  const trace = traceStrand(doc, trunkId, strand);
  let from = "";
  let to = "";
  const splices: string[] = [];
  for (const hop of trace.hops) {
    if (hop.kind === "end" && hop.side === "A") from = routeText(hop.place, hop.detail);
    else if (hop.kind === "end") to = routeText(hop.place, hop.detail);
    else if (hop.kind === "splice") splices.push(hop.place);
  }
  return { from, to, splices, totalLoss: trace.totalLoss };
}

/** The circuit a run carries: its own Circuit, or else the Circuit of the strand it is patched to. */
export function runCircuit(doc: CableMapDocument, run: CableRun): { circuit: string; via?: RunCircuitUse["via"] } {
  const own = (run.circuit ?? "").trim();
  if (own) return { circuit: own };
  const strand = Number(run.strand);
  if (!run.trunkId || !Number.isInteger(strand) || strand < 1) return { circuit: "" };
  const record = (doc.strands ?? []).find((item) => item.trunkId === run.trunkId && item.strand === strand);
  const trunk = doc.trunks.find((item) => item.id === run.trunkId);
  if (!record || !trunk || !record.circuit.trim()) return { circuit: "" };
  return { circuit: record.circuit.trim(), via: { trunkId: trunk.id, trunk: trunk.label || trunk.id, strand } };
}

/**
 * Cable runs in these cable maps that carry one of `ids`, keyed by
 * `circuitKey` to the inventory's spelling, directly or through the strand
 * they are patched to. Ordered by cable map path, then schedule order.
 */
export function runCircuitUses(
  maps: readonly { path: string; document: CableMapDocument }[],
  ids: ReadonlyMap<string, string>,
): RunCircuitUse[] {
  const out: RunCircuitUse[] = [];
  for (const { path, document } of [...maps].sort((a, b) => a.path.localeCompare(b.path))) {
    for (const run of document.runs) {
      const carried = runCircuit(document, run);
      const circuit = ids.get(circuitKey(carried.circuit));
      if (!circuit) continue;
      out.push({
        path,
        map: document.name,
        runId: run.id,
        label: run.label.trim() || run.id,
        from: endpointText(run.source),
        to: endpointText(run.destination),
        status: run.status,
        circuit,
        ...(carried.via ? { via: carried.via } : {}),
      });
    }
  }
  return out;
}

/**
 * Strands in these cable maps that carry one of `ids`, keyed by `circuitKey`
 * to the inventory's spelling. Ordered by cable map path, then fiber cable
 * order in the map, then strand.
 */
export function strandCircuitUses(
  maps: readonly { path: string; document: CableMapDocument }[],
  ids: ReadonlyMap<string, string>,
): StrandCircuitUse[] {
  const out: StrandCircuitUse[] = [];
  const ordered = [...maps].sort((a, b) => a.path.localeCompare(b.path));
  for (const { path, document } of ordered) {
    for (const trunk of document.trunks) {
      const strands = (document.strands ?? []).filter((item) => item.trunkId === trunk.id).sort((a, b) => a.strand - b.strand);
      for (const item of strands) {
        const circuit = ids.get(circuitKey(item.circuit));
        if (!circuit) continue;
        out.push({
          path,
          map: document.name,
          trunkId: trunk.id,
          trunk: trunk.label || trunk.id,
          strand: item.strand,
          status: item.status,
          circuit,
          route: strandRoute(document, trunk.id, item.strand),
        });
      }
    }
  }
  return out;
}
