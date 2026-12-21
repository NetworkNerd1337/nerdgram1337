/** Read what circuit ends are checked against. A document that cannot be read is skipped. Nothing is written. */
import { readLibrarySources } from "../valueFindStore.js";
import { NO_CIRCUIT_ENDS, circuitEnds, type CircuitEnds } from "./ends.js";

export async function readCircuitEnds(): Promise<CircuitEnds> {
  const elevations = (await readLibrarySources(["racks"])).flatMap((source) => (source.kind === "racks" ? [source] : []));
  if (elevations.length === 0) return NO_CIRCUIT_ENDS;
  const maps = (await readLibrarySources(["cablemap"])).flatMap((source) => (source.kind === "cablemap" ? [source] : []));
  return circuitEnds(elevations, maps);
}
