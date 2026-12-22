/**
 * Read-only helpers the automation API and MCP run against one IP and VLAN
 * plan in the library. They read the file and never write it.
 */
import { CONFIG_FORMATS, detectConfig, isConfigFormat, type ConfigFormat } from "../configText.js";
import { httpFail } from "../storage.js";
import { CONFIG_VENDORS, ipPlanConfig, isConfigVendor, type ConfigResult, type ConfigSections } from "./config.js";
import { checkConfigAgainstPlan, planFindingSummary, readConfigFacts, type PlanFinding } from "./configCheck.js";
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

const SECTION_NAMES: (keyof ConfigSections)[] = ["vlans", "interfaces", "dhcp"];

function flag(value: unknown): boolean {
  return value === true || text(value).trim().toLowerCase() === "true";
}

/**
 * Config snippets for the automation API and MCP. A `vrf` that is present,
 * even blank, keeps one VRF (blank is the global table). `sections` is a list
 * or a comma-separated string of vlans, interfaces, and dhcp.
 */
export async function readIpPlanConfig(
  path: string,
  query: { vendor?: unknown; vrf?: unknown; includeDeprecated?: unknown; sections?: unknown },
): Promise<{ path: string } & ConfigResult> {
  const vendor = text(query.vendor).trim().toLowerCase();
  if (!isConfigVendor(vendor)) throw httpFail(400, `vendor must be one of ${CONFIG_VENDORS.join(", ")}.`, "invalid");
  let sections: Partial<ConfigSections> | undefined;
  if (query.sections !== undefined) {
    const list = (Array.isArray(query.sections) ? query.sections.map(text) : text(query.sections).split(","))
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    const unknown = list.filter((item) => !(SECTION_NAMES as string[]).includes(item));
    if (unknown.length > 0 || list.length === 0) throw httpFail(400, `sections must list ${SECTION_NAMES.join(", ")}.`, "invalid");
    sections = Object.fromEntries(SECTION_NAMES.map((name) => [name, list.includes(name)]));
  }
  const plan = await readIpPlan(path);
  const result = ipPlanConfig(plan.document, {
    vendor,
    vrf: query.vrf === undefined ? null : text(query.vrf),
    skipDeprecated: !flag(query.includeDeprecated),
    sections,
  });
  return { path: plan.path, ...result };
}

/** The largest configuration the check reads, in bytes. */
export const CONFIG_CHECK_MAX_BYTES = 2 * 1024 * 1024;

export type ConfigCheckResult = { path: string; format: ConfigFormat; addresses: number; vlans: number; findings: PlanFinding[]; summary: string };

/**
 * Compare device configuration text with a plan, as the Config explorer does.
 * The text is not saved or logged, and no error here repeats any of it.
 */
export async function checkConfigText(path: string, input: { config?: unknown; format?: unknown }): Promise<ConfigCheckResult> {
  const { config } = input;
  if (typeof config !== "string" || !config.trim()) throw httpFail(400, "config is required: the device configuration as text.", "invalid");
  if (Buffer.byteLength(config) > CONFIG_CHECK_MAX_BYTES) throw httpFail(413, "That configuration is larger than 2 MB.", "too_large");
  const named = text(input.format).trim().toLowerCase();
  if (named && !isConfigFormat(named)) throw httpFail(400, `format must be one of ${CONFIG_FORMATS.join(", ")}.`, "invalid");
  const format = isConfigFormat(named) ? named : detectConfig(config);
  if (!format) {
    throw httpFail(400, `That text is not a Cisco IOS, IOS-XE, NX-OS, Arista EOS, or Junos configuration. Send format to choose one of ${CONFIG_FORMATS.join(", ")}.`, "unsupported");
  }
  const plan = await readIpPlan(path);
  const facts = readConfigFacts(config, format);
  const findings = checkConfigAgainstPlan(facts, plan.document);
  return {
    path: plan.path,
    format,
    addresses: facts.addresses.length,
    vlans: new Set(facts.vlans.map((use) => use.id)).size,
    findings,
    summary: planFindingSummary(findings, facts),
  };
}
