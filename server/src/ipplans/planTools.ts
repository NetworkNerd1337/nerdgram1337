/**
 * Read-only helpers the automation API and MCP run against one IP and VLAN
 * plan in the library. They read the file and never write it.
 */
import { httpFail } from "../storage.js";
import { nextFreePrefixes, NEXT_FREE_MAX } from "./freeSpace.js";
import { readIpPlan } from "./store.js";

function text(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function wholeNumber(value: unknown, name: string, required: boolean): number | undefined {
  const raw = text(value).trim().replace(/^\//, "");
  if (!raw) {
    if (required) throw httpFail(400, `${name} is required.`, "invalid");
    return undefined;
  }
  if (!/^\d{1,3}$/.test(raw)) throw httpFail(400, `${name} must be a whole number.`, "invalid");
  return Number(raw);
}

/** Next free subnet for the automation API and MCP. `length` may be written `/24` or `24`. */
export async function readNextFree(
  path: string,
  query: { block?: unknown; vrf?: unknown; length?: unknown; count?: unknown },
): Promise<{ path: string; block: string; vrf: string; length: number; prefixes: unknown[]; message: string | null }> {
  const block = text(query.block).trim();
  if (!block) throw httpFail(400, "block is required, such as 10.20.0.0/16.", "invalid");
  const length = wholeNumber(query.length, "length", true)!;
  const count = wholeNumber(query.count, "count", false);
  if (count !== undefined && (count < 1 || count > NEXT_FREE_MAX)) throw httpFail(400, `count must be from 1 to ${NEXT_FREE_MAX}.`, "invalid");
  const plan = await readIpPlan(path);
  const result = nextFreePrefixes(plan.document, { block, vrf: text(query.vrf), length, count });
  if (!result.ok) throw httpFail(400, result.error, "invalid");
  return { path: plan.path, block: result.block, vrf: result.vrf, length: result.length, prefixes: result.prefixes, message: result.message };
}
