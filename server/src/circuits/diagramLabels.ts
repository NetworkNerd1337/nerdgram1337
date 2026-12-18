/**
 * Circuit inventory labels on a flowchart's links.
 *
 * A link carries `circuit:<Circuit ID>` tags. When a diagram sets
 * `nerdgram.circuitLabels: true`, each tagged circuit becomes a label on the
 * link: carrier, bandwidth, and circuit ID, from the linked inventories. A
 * warning line follows when the contract ends within the inventory's warning
 * window or has ended. An ID no linked inventory has is still shown, with a
 * warning. Dates are written out in full, so a cached render never shows a
 * stale day count.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { circuitTagId, parseElementTags } from "../diagramLayers.js";
import { emptyLabelPlan, type LabelPlan } from "../labelEdits.js";
import { CONTRACT_WARNING_DAYS, isoDay, todayDay } from "./grid.js";
import type { Circuit, CircuitInventoryDocument } from "./model.js";

export const CIRCUIT_NOT_FOUND = "⚠ not in inventory";

/** A contract that needs a look: ending within the warning window, or already ended. */
export type ContractState = { kind: "ends" | "ended"; date: string; days: number };

/** Circuits the inventories define, keyed by lower-case circuit ID. The first inventory that names an ID wins. */
export function circuitIndex(inventories: readonly CircuitInventoryDocument[]): Map<string, Circuit> {
  const index = new Map<string, Circuit>();
  for (const inventory of inventories) {
    for (const circuit of inventory.circuits) {
      const key = circuit.circuitId.trim().toLowerCase();
      if (key && !index.has(key)) index.set(key, circuit);
    }
  }
  return index;
}

/**
 * Whether a circuit's contract ends soon or has ended. A disconnected circuit
 * and a blank or unreadable end date give null, the same as the inventory's checks.
 */
export function contractState(circuit: Circuit, today = todayDay()): ContractState | null {
  if (circuit.status.trim().toLowerCase() === "disconnected") return null;
  const end = isoDay(circuit.contractEnd);
  if (end === null) return null;
  const date = circuit.contractEnd.trim();
  if (end < today) return { kind: "ended", date, days: end - today };
  if (end - today <= CONTRACT_WARNING_DAYS) return { kind: "ends", date, days: end - today };
  return null;
}

/** `⚠ ends 2027-01-10` or `⚠ ended 2026-11-30`. */
export function contractBadge(state: ContractState): string {
  return `⚠ ${state.kind} ${state.date}`;
}

/** `Acme Fiber · 1 Gbps · ACME-100234`, then a contract warning line when one applies. */
export function circuitLabelLines(circuit: Circuit, today = todayDay()): string[] {
  const lines = [[circuit.carrier.trim(), circuit.bandwidth.trim(), circuit.circuitId.trim()].filter(Boolean).join(" · ")];
  const state = contractState(circuit, today);
  if (state) lines.push(contractBadge(state));
  return lines;
}

/** Label lines for every link that carries a `circuit:` tag. Node tags are ignored. */
/** `inventories` is null while linked inventories are still loading: tagged IDs then show alone, with no warning. */
export function planCircuitLabels(source: string, inventories: readonly CircuitInventoryDocument[] | null, today = todayDay()): LabelPlan {
  const plan = emptyLabelPlan();
  const index = circuitIndex(inventories ?? []);
  for (const [ref, tags] of parseElementTags(source).links) {
    const lines: string[] = [];
    for (const tag of tags) {
      const id = circuitTagId(tag);
      if (id == null) continue;
      const circuit = index.get(id.toLowerCase());
      for (const line of circuit ? circuitLabelLines(circuit, today) : inventories == null ? [id] : [`${id} ${CIRCUIT_NOT_FOUND}`]) {
        if (!lines.includes(line)) lines.push(line);
      }
    }
    if (lines.length > 0) plan.links.set(ref, lines);
  }
  return plan;
}
