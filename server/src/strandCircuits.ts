/**
 * Fiber strand circuits checked against the circuit inventories in the
 * library. A strand's Circuit field is free text: these functions read it,
 * they never rewrite it. They touch no disk.
 */
import type { CableMapDocument } from "./cableMap/model.js";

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
        });
      }
    }
  }
  return out;
}
