/**
 * Check a configuration against an IP and VLAN plan.
 *
 * Reads the interface addresses, VLANs, and VRFs of a pasted configuration
 * and compares them with one plan. The Config explorer runs it in the page,
 * so a paste there is not sent anywhere. The automation API and MCP run the
 * same code on the server, which does not save or log the configuration. Findings carry line numbers and the
 * names of interfaces, VLANs, and VRFs only, never other configuration text.
 *
 * First scope: IPv4 and IPv6 primary interface addresses written as
 * `address mask` or `address/length`, and VLAN IDs and names. Secondary
 * addresses are skipped.
 */
import { expandVlanIds, parseVlanList, type ConfigFormat } from "../configText.js";
import { parseIpAddress, parsePrefix, type IpPrefix } from "./address.js";
import type { IpPlanDocument, IpPlanSubnet, IpPlanVlan } from "./model.js";

/** One interface address in the configuration. `vlan` is set for an SVI or IRB interface. */
export type ConfigAddress = { iface: string; address: string; length: number; vrf: string; vlan: number | null; line: number };

/** Where a VLAN appears: defined, allowed on a trunk, an access or native VLAN, or an SVI. */
export type ConfigVlanHow = "vlan" | "trunk" | "access" | "native" | "svi";

export type ConfigVlanUse = { id: number; how: ConfigVlanHow; iface: string; line: number };

export type ConfigVlanName = { id: number; name: string; line: number };

export type ConfigFacts = { addresses: ConfigAddress[]; vlans: ConfigVlanUse[]; names: ConfigVlanName[] };

export type PlanFindingKind = "no-subnet" | "prefix-length" | "gateway" | "vrf" | "duplicate" | "vlan-missing" | "vlan-name";

export type PlanFinding = {
  kind: PlanFindingKind;
  /** Line in the configuration, counted from 1. */
  line: number;
  message: string;
  /** The plan table to open, and the row when one plan row is involved. */
  table: "subnets" | "vlans";
  rowId: string | null;
};

/** A trunk range wider than this is read as "all VLANs" and not listed one by one. */
const MAX_TRUNK_RANGE = 256;

/** No real Junos statement sits deeper than this. A deeper one is skipped. */
const MAX_JUNOS_DEPTH = 64;

/** VLAN 1 and the IOS FDDI and Token Ring defaults exist on every switch, so a plan need not list them. */
const DEFAULT_VLANS = new Set([1, 1002, 1003, 1004, 1005]);

export function readConfigFacts(text: string, format: ConfigFormat): ConfigFacts {
  if (format === "junos") return readJunosBraces(text);
  if (format === "junos-set") return readJunosSet(text);
  return readCisco(text);
}

/* Cisco IOS, IOS-XE, NX-OS, and Arista EOS */

type CiscoInterface = {
  name: string;
  vrf: string;
  svi: number | null;
  addresses: Omit<ConfigAddress, "vrf" | "vlan" | "iface">[];
};

function readCisco(text: string): ConfigFacts {
  const facts: ConfigFacts = { addresses: [], vlans: [], names: [] };
  let iface: CiscoInterface | null = null;
  let vlanBlock: number[] | null = null;
  const trunked = new Set<number>();
  const closeInterface = () => {
    if (!iface) return;
    for (const item of iface.addresses) facts.addresses.push({ ...item, iface: iface.name, vrf: iface.vrf, vlan: iface.svi });
    iface = null;
  };
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = index + 1;
    const body = raw.trim();
    if (!body) return;
    if (!/^\s/.test(raw)) {
      closeInterface();
      vlanBlock = null;
      const header = /^interface\s+(\S.*)$/i.exec(body);
      if (header?.[1]) {
        const name = header[1];
        const svi = /^vlan\s*(\d+)$/i.exec(name);
        const vlan = svi?.[1] ? Number(svi[1]) : null;
        iface = { name, vrf: "", svi: vlan, addresses: [] };
        if (vlan != null) facts.vlans.push({ id: vlan, how: "svi", iface: name, line });
        return;
      }
      const define = /^vlan\s+(\d+(?:\s*-\s*\d+)?(?:\s*,\s*\d+(?:\s*-\s*\d+)?)*)\s*$/i.exec(body);
      if (define?.[1]) {
        const ids = vlanIds(define[1]);
        for (const id of ids) facts.vlans.push({ id, how: "vlan", iface: "", line });
        vlanBlock = ids.length === 1 ? ids : null;
      }
      return;
    }
    if (vlanBlock) {
      const name = /^name\s+(\S.*)$/i.exec(body);
      if (name?.[1] && vlanBlock[0] != null) facts.names.push({ id: vlanBlock[0], name: unquote(name[1]), line });
      return;
    }
    const current: CiscoInterface | null = iface;
    if (!current) return;
    const address = readCiscoAddress(body);
    if (address) {
      current.addresses.push({ ...address, line });
      return;
    }
    const vrf = /^(?:ip\s+)?vrf\s+(?:forwarding|member)\s+(\S+)/i.exec(body) ?? /^vrf\s+(?!forwarding\b|member\b)(\S+)\s*$/i.exec(body);
    if (vrf?.[1]) {
      current.vrf = vrf[1];
      return;
    }
    const access = /^switchport access vlan\s+(\d+)\s*$/i.exec(body);
    if (access?.[1]) {
      facts.vlans.push({ id: Number(access[1]), how: "access", iface: current.name, line });
      return;
    }
    const native = /^switchport trunk native vlan\s+(\d+)\s*$/i.exec(body);
    if (native?.[1]) {
      facts.vlans.push({ id: Number(native[1]), how: "native", iface: current.name, line });
      return;
    }
    const trunk = /^switchport trunk allowed vlan\s+(\S.*)$/i.exec(body);
    if (trunk?.[1]) {
      const spec = parseVlanList(trunk[1]);
      if (spec.mode !== "set" && spec.mode !== "add") return;
      for (const id of vlanIdsFrom(spec.explicit, spec.intervals)) {
        // Only the first trunk that allows a VLAN is reported, so later ones are not kept.
        if (trunked.has(id)) continue;
        trunked.add(id);
        facts.vlans.push({ id, how: "trunk", iface: current.name, line });
      }
    }
  });
  closeInterface();
  return facts;
}

/** `ip address A M` or `ip address A/L`. A secondary, DHCP, or unnumbered address is skipped. */
function readCiscoAddress(body: string): { address: string; length: number } | null {
  const match = /^ip(?:v4)? address\s+(\S+)(?:\s+(\S+))?(\s+secondary)?\s*$/i.exec(body);
  if (!match?.[1] || match[3]) return null;
  if (match[2] && /^secondary$/i.test(match[2])) return null;
  const first = match[1];
  if (first.includes("/")) {
    if (match[2] && !/^tag$/i.test(match[2])) return null;
    return splitCidr(first);
  }
  const length = match[2] ? maskLength(match[2]) : null;
  if (length == null || !parseIpAddress(first)) return null;
  return { address: first, length };
}

/* Junos */

type JunosState = {
  facts: ConfigFacts;
  /** VLAN name to ID, from `vlans NAME vlan-id N`. */
  vlanIds: Map<string, number>;
  /** IRB or VLAN unit to VLAN name, from `l3-interface`. */
  l3: Map<string, string>;
  /** VLANs a trunk range already listed. */
  ranged: Set<number>;
  /** Logical interface to routing instance. */
  vrfs: Map<string, string>;
  /** VLAN members named by VLAN name, resolved once every VLAN is read. */
  namedMembers: { name: string; how: ConfigVlanHow; iface: string; line: number }[];
  addresses: Omit<ConfigAddress, "vrf" | "vlan">[];
};

function junosState(): JunosState {
  return { facts: { addresses: [], vlans: [], names: [] }, vlanIds: new Map(), l3: new Map(), ranged: new Set(), vrfs: new Map(), namedMembers: [], addresses: [] };
}

function readJunosBraces(text: string): ConfigFacts {
  const state = junosState();
  const path: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = index + 1;
    let body = raw.trim();
    if (!body || body.startsWith("#") || body.startsWith("/*")) return;
    body = body.replace(/^(?:inactive|protect):\s*/i, "");
    if (/^\}+;?$/.test(body)) {
      for (const char of body) if (char === "}") path.pop();
      return;
    }
    const opens = /\{\s*(?:#|$)/.test(body);
    const statement = body.replace(/\{[\s\S]*$/, "").replace(/;\s*(?:#[\s\S]*)?$/, "").trim();
    if (!statement) return;
    if (path.length <= MAX_JUNOS_DEPTH) junosStatement(state, path, statement, line);
    if (opens) path.push(statement);
    if (opens && /\}\s*$/.test(body)) path.pop();
  });
  return finishJunos(state);
}

function junosStatement(state: JunosState, path: readonly string[], statement: string, line: number) {
  const root = path[0] ?? "";
  if (root === "interfaces" && path[1]) {
    const physical = path[1].split(/\s+/)[0] ?? "";
    const unit = path.find((item) => /^unit\s+\d+$/.test(item))?.split(/\s+/)[1];
    const logical = unit != null ? `${physical}.${unit}` : physical;
    const inet = path.some((item) => item === "family inet" || item === "family inet6");
    const address = /^address\s+(\S+)/.exec(statement);
    if (inet && address?.[1]) {
      const cidr = splitCidr(address[1]);
      if (cidr && !/\bsecondary\b/.test(statement)) state.addresses.push({ ...cidr, iface: logical, line });
      return;
    }
    const switching = path.some((item) => item === "family ethernet-switching");
    const members = /^(?:vlan\s+)?members\s+(\S.*)$/.exec(statement);
    if (members?.[1] && (switching || path[path.length - 1] === "vlan")) {
      addJunosMembers(state, members[1], "trunk", logical, line);
      return;
    }
    const native = /^native-vlan-id\s+(\S+)/.exec(statement);
    if (native?.[1]) addJunosMembers(state, native[1], "native", physical, line);
    return;
  }
  if (root === "vlans" && path[1]) {
    const name = path[1];
    const id = /^vlan-id\s+(\d+)$/.exec(statement);
    if (id?.[1]) {
      state.vlanIds.set(name.toLowerCase(), Number(id[1]));
      state.facts.vlans.push({ id: Number(id[1]), how: "vlan", iface: "", line });
      state.facts.names.push({ id: Number(id[1]), name, line });
      return;
    }
    const l3 = /^l3-interface\s+(\S+)$/.exec(statement);
    if (l3?.[1]) state.l3.set(l3[1].toLowerCase(), name);
    return;
  }
  if (root === "routing-instances" && path[1]) {
    const iface = /^interface\s+(\S+)$/.exec(statement);
    if (iface?.[1]) state.vrfs.set(iface[1].toLowerCase(), path[1]);
  }
}

function readJunosSet(text: string): ConfigFacts {
  const state = junosState();
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  lines.forEach((raw, index) => {
    const line = index + 1;
    const body = raw.trim();
    if (!/^set\s+/i.test(body)) return;
    const parts = body.replace(/^set\s+/i, "").split(/\s+/).filter(Boolean);
    if (parts[0] === "interfaces" && parts[1]) {
      const physical = parts[1];
      const unitAt = parts.indexOf("unit");
      const unit = unitAt >= 0 ? parts[unitAt + 1] : undefined;
      const logical = unit != null ? `${physical}.${unit}` : physical;
      const familyAt = parts.indexOf("family");
      const family = familyAt >= 0 ? parts[familyAt + 1] : "";
      const addressAt = parts.indexOf("address");
      if ((family === "inet" || family === "inet6") && addressAt >= 0 && parts[addressAt + 1]) {
        const cidr = splitCidr(parts[addressAt + 1] ?? "");
        if (cidr && !parts.includes("secondary")) state.addresses.push({ ...cidr, iface: logical, line });
        return;
      }
      const membersAt = parts.indexOf("members");
      if (membersAt >= 0 && parts[membersAt - 1] === "vlan") {
        addJunosMembers(state, parts.slice(membersAt + 1).join(" "), "trunk", logical, line);
        return;
      }
      const nativeAt = parts.indexOf("native-vlan-id");
      if (nativeAt >= 0 && parts[nativeAt + 1]) addJunosMembers(state, parts[nativeAt + 1] ?? "", "native", physical, line);
      return;
    }
    if (parts[0] === "vlans" && parts[1]) {
      const name = parts[1];
      if (parts[2] === "vlan-id" && /^\d+$/.test(parts[3] ?? "")) {
        const id = Number(parts[3]);
        state.vlanIds.set(name.toLowerCase(), id);
        state.facts.vlans.push({ id, how: "vlan", iface: "", line });
        state.facts.names.push({ id, name, line });
      } else if (parts[2] === "l3-interface" && parts[3]) {
        state.l3.set(parts[3].toLowerCase(), name);
      }
      return;
    }
    if (parts[0] === "routing-instances" && parts[1] && parts[2] === "interface" && parts[3]) {
      state.vrfs.set(parts[3].toLowerCase(), parts[1]);
    }
  });
  return finishJunos(state);
}

function addJunosMembers(state: JunosState, raw: string, how: ConfigVlanHow, iface: string, line: number) {
  const items = raw.replaceAll("[", " ").replaceAll("]", " ").split(/\s+/).filter(Boolean);
  for (const item of items) {
    if (/^all$/i.test(item)) continue;
    const range = /^(\d+)-(\d+)$/.exec(item);
    if (range?.[1] && range[2]) {
      for (const id of vlanIdsFrom([], [[Number(range[1]), Number(range[2])]])) {
        if (state.ranged.has(id)) continue;
        state.ranged.add(id);
        state.facts.vlans.push({ id, how, iface, line });
      }
      continue;
    }
    if (/^\d+$/.test(item)) state.facts.vlans.push({ id: Number(item), how, iface, line });
    else state.namedMembers.push({ name: item, how, iface, line });
  }
}

function finishJunos(state: JunosState): ConfigFacts {
  const { facts } = state;
  for (const member of state.namedMembers) {
    const id = state.vlanIds.get(member.name.toLowerCase());
    if (id != null) facts.vlans.push({ id, how: member.how, iface: member.iface, line: member.line });
  }
  for (const item of state.addresses) {
    const vlanName = state.l3.get(item.iface.toLowerCase());
    const vlan = vlanName ? (state.vlanIds.get(vlanName.toLowerCase()) ?? null) : null;
    if (vlan != null) facts.vlans.push({ id: vlan, how: "svi", iface: item.iface, line: item.line });
    facts.addresses.push({ ...item, vrf: state.vrfs.get(item.iface.toLowerCase()) ?? "", vlan });
  }
  facts.vlans.sort((a, b) => a.line - b.line);
  facts.addresses.sort((a, b) => a.line - b.line);
  return facts;
}

/* Shared readers */

function vlanIds(raw: string): number[] {
  const spec = parseVlanList(raw);
  return vlanIdsFrom(spec.explicit, spec.intervals);
}

function vlanIdsFrom(explicit: string[], intervals: Array<[number, number]>): number[] {
  const narrow = intervals.filter(([start, end]) => end - start < MAX_TRUNK_RANGE);
  return expandVlanIds(explicit, narrow)
    .map(Number)
    .filter((id) => Number.isInteger(id) && id >= 1 && id <= 4094)
    .sort((a, b) => a - b);
}

function splitCidr(raw: string): { address: string; length: number } | null {
  const slash = raw.indexOf("/");
  if (slash <= 0) return null;
  const address = raw.slice(0, slash);
  const lengthText = raw.slice(slash + 1);
  if (!/^\d{1,3}$/.test(lengthText) || !parseIpAddress(address) || !parsePrefix(raw)) return null;
  return { address, length: Number(lengthText) };
}

/** Prefix length of a dotted mask such as 255.255.255.0, or null for a wildcard or broken mask. */
export function maskLength(mask: string): number | null {
  const parsed = parseIpAddress(mask);
  if (!parsed || parsed.family !== 4) return null;
  const bits = parsed.value.toString(2).padStart(32, "0");
  if (!/^1*0*$/.test(bits)) return null;
  return bits.indexOf("0") < 0 ? 32 : bits.indexOf("0");
}

function unquote(value: string): string {
  const text = value.trim();
  return /^".*"$/.test(text) ? text.slice(1, -1) : text;
}

/* The comparison */

type PlanSubnet = { row: IpPlanSubnet; prefix: IpPrefix; vrf: string };

function vrfKey(value: string): string {
  const text = value.trim().toLowerCase();
  return text === "default" || text === "global" ? "" : text;
}

function vrfText(value: string): string {
  return vrfKey(value) ? `in VRF ${value.trim()}` : "in the global table";
}

/** Finds the longest subnet that holds an address, in one VRF or in any (null). The first row wins a tie. */
function subnetFinder(subnets: readonly PlanSubnet[]) {
  const byPrefix = new Map<string, PlanSubnet>();
  const lengths = new Set<number>();
  const keyOf = (vrf: string | null, family: number, length: number, value: bigint) =>
    `${family}/${length}/${value >> BigInt((family === 4 ? 32 : 128) - length)}/${vrf === null ? "any" : `vrf ${vrf}`}`;
  for (const item of subnets) {
    lengths.add(item.prefix.length);
    for (const vrf of [item.vrf, null]) {
      const key = keyOf(vrf, item.prefix.family, item.prefix.length, item.prefix.network);
      if (!byPrefix.has(key)) byPrefix.set(key, item);
    }
  }
  const longestFirst = [...lengths].sort((a, b) => b - a);
  return (vrf: string | null, family: 4 | 6, value: bigint): PlanSubnet | null => {
    for (const length of longestFirst) {
      if (family === 4 && length > 32) continue;
      const found = byPrefix.get(keyOf(vrf, family, length, value));
      if (found) return found;
    }
    return null;
  };
}

export function checkConfigAgainstPlan(facts: ConfigFacts, plan: Pick<IpPlanDocument, "subnets" | "vlans">): PlanFinding[] {
  const findings: PlanFinding[] = [];
  const subnets: PlanSubnet[] = [];
  for (const row of plan.subnets) {
    const prefix = parsePrefix(row.prefix);
    if (prefix) subnets.push({ row, prefix, vrf: vrfKey(row.vrf) });
  }
  const find = subnetFinder(subnets);
  const seen = new Map<string, ConfigAddress>();
  for (const item of facts.addresses) {
    const address = parseIpAddress(item.address);
    if (!address) continue;
    const cidr = `${item.address}/${item.length}`;
    const duplicateKey = `${vrfKey(item.vrf)}|${address.family}|${address.value}`;
    const first = seen.get(duplicateKey);
    if (first) {
      findings.push({
        kind: "duplicate",
        line: item.line,
        message: `${item.address} is on both ${first.iface} (line ${first.line}) and ${item.iface}.`,
        table: "subnets",
        rowId: null,
      });
    } else {
      seen.set(duplicateKey, item);
    }
    const match = find(vrfKey(item.vrf), address.family, address.value);
    if (!match) {
      const elsewhere = find(null, address.family, address.value);
      if (elsewhere) {
        findings.push({
          kind: "vrf",
          line: item.line,
          message: `${item.iface}: ${cidr} is ${vrfText(item.vrf)}, but the plan puts ${elsewhere.prefix.text} ${vrfText(elsewhere.row.vrf)}.`,
          table: "subnets",
          rowId: elsewhere.row.id,
        });
      } else {
        findings.push({
          kind: "no-subnet",
          line: item.line,
          message: `${item.iface}: ${cidr} is in no subnet of the plan${vrfKey(item.vrf) ? ` in VRF ${item.vrf}` : ""}.`,
          table: "subnets",
          rowId: null,
        });
      }
      continue;
    }
    if (item.length !== match.prefix.length) {
      findings.push({
        kind: "prefix-length",
        line: item.line,
        message: `${item.iface}: ${cidr} is a /${item.length}, but the plan subnet ${match.prefix.text} is a /${match.prefix.length}.`,
        table: "subnets",
        rowId: match.row.id,
      });
    }
    const gatewayText = match.row.gateway.trim();
    const gateway = gatewayText ? parseIpAddress(gatewayText) : null;
    if (item.vlan != null && gateway && (gateway.family !== address.family || gateway.value !== address.value)) {
      findings.push({
        kind: "gateway",
        line: item.line,
        message: `${item.iface}: ${item.address} is not the gateway of ${match.prefix.text}. The plan's gateway is ${gatewayText}.`,
        table: "subnets",
        rowId: match.row.id,
      });
    }
  }

  const planVlans = new Map<number, IpPlanVlan>();
  for (const row of plan.vlans) {
    const id = /^\d+$/.test(row.vlanId.trim()) ? Number(row.vlanId.trim()) : null;
    if (id != null && !planVlans.has(id)) planVlans.set(id, row);
  }
  const reported = new Set<number>();
  for (const use of facts.vlans) {
    if (planVlans.has(use.id) || reported.has(use.id) || DEFAULT_VLANS.has(use.id)) continue;
    reported.add(use.id);
    findings.push({ kind: "vlan-missing", line: use.line, message: missingVlanMessage(use), table: "vlans", rowId: null });
  }
  for (const name of facts.names) {
    const row = planVlans.get(name.id);
    const planned = row?.name.trim() ?? "";
    if (!row || !planned || !name.name.trim() || planned.toLowerCase() === name.name.trim().toLowerCase()) continue;
    findings.push({
      kind: "vlan-name",
      line: name.line,
      message: `VLAN ${name.id} is named ${name.name.trim()} in the configuration and ${planned} in the plan.`,
      table: "vlans",
      rowId: row.id,
    });
  }
  return findings.sort((a, b) => a.line - b.line);
}

function missingVlanMessage(use: ConfigVlanUse): string {
  if (use.how === "trunk") return `VLAN ${use.id} is allowed on trunk ${use.iface} but is not in the plan.`;
  if (use.how === "access") return `VLAN ${use.id} is the access VLAN of ${use.iface} but is not in the plan.`;
  if (use.how === "native") return `VLAN ${use.id} is the native VLAN of ${use.iface} but is not in the plan.`;
  if (use.how === "svi") return `VLAN ${use.id} has interface ${use.iface} but is not in the plan.`;
  return `VLAN ${use.id} is defined in the configuration but not in the plan.`;
}

/** Counts by finding kind, for the summary line. */
export function planFindingSummary(findings: readonly PlanFinding[], facts: ConfigFacts): string {
  const addresses = facts.addresses.length;
  const vlans = new Set(facts.vlans.map((use) => use.id)).size;
  const read = `Read ${addresses} ${addresses === 1 ? "interface address" : "interface addresses"} and ${vlans} ${vlans === 1 ? "VLAN" : "VLANs"}.`;
  if (findings.length === 0) return `${read} Everything matches the plan.`;
  return `${read} ${findings.length} ${findings.length === 1 ? "difference" : "differences"} from the plan.`;
}
