/** Read the library to compare a cable map with CDP or LLDP output. The output is not saved or logged, and nothing is written. */
import { detectNeighborKind, parseNeighborSource } from "../neighbors/index.js";
import { httpFail } from "../storage.js";
import { requireToolPath } from "../toolDocuments.js";
import { readLibrarySources } from "../valueFindStore.js";
import { compareNeighbors, neighborSummary, type NeighborCheckResult } from "./neighborCheck.js";
import { readCableMap } from "./store.js";

/** The largest neighbor output the check reads, in bytes. */
export const NEIGHBOR_CHECK_MAX_BYTES = 5 * 1024 * 1024;
const MAX_DEVICE_NAME = 255;
/** A 4 MB file from a large network holds more neighbors than one diagram can show. */
const MAX_CHECK_NEIGHBORS = 50_000;
/** Neighbors that could not be read, named before the rest are counted. */
const SHOWN_SKIPPED = 5;

/** No error here repeats any of the output. */
export async function checkCableMapNeighbors(input: { path?: unknown; output?: unknown; localDevice?: unknown }): Promise<NeighborCheckResult> {
  const target = requireToolPath(input.path, "cablemaps");
  const { output } = input;
  if (typeof output !== "string" || !output.trim()) throw httpFail(400, "output is required: CDP or LLDP neighbor detail as text.", "invalid");
  if (Buffer.byteLength(output) > NEIGHBOR_CHECK_MAX_BYTES) throw httpFail(413, "That output is larger than 5 MB.", "too_large");
  const localDevice = typeof input.localDevice === "string" ? input.localDevice.trim() : "";
  if (localDevice.length > MAX_DEVICE_NAME) throw httpFail(400, `localDevice is at most ${MAX_DEVICE_NAME} characters.`, "invalid");
  const map = await readCableMap(target.path);

  const protocol = detectNeighborKind(output);
  if (!protocol) throw httpFail(400, "That text is not CDP or LLDP detail. Use show cdp neighbors detail or show lldp neighbors detail.", "unsupported");
  const parsed = parseNeighborSource(protocol, output, { maxNeighbors: MAX_CHECK_NEIGHBORS, ...(localDevice ? { localDevice } : {}) });
  if (parsed.links.length === 0) {
    if (parsed.errors.some((item) => /is missing local device/.test(item.message))) {
      throw httpFail(400, "The output has no prompt that names the device it came from. Give the device name.", "local_device");
    }
    // A message about one line names a neighbor. The rest are fixed text.
    const fixed = parsed.errors.find((item) => !item.message.startsWith("Line "));
    throw httpFail(400, fixed?.message ?? "No neighbor in that output has both ports and both device names.", "unsupported");
  }

  const sources = await readLibrarySources(["cablemap", "racks"]);
  const result = compareNeighbors(map.path, parsed.links, parsed.reporters ?? [], sources);
  const skipped = parsed.errors.map((item) => item.message);
  if (skipped.length > SHOWN_SKIPPED) skipped.splice(SHOWN_SKIPPED, skipped.length, `${skipped.length - SHOWN_SKIPPED} more neighbors could not be read.`);
  result.notes.push(...skipped);
  return { path: map.path, protocol, ...result, summary: neighborSummary(result) };
}
