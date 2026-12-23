/**
 * Host rows: one planned address each, with the device, interface, and role.
 *
 * This is IPAM-lite. It documents a plan. Nothing here discovers, pings, or
 * resolves anything, and there is no lease or address history.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import {
  familyBits,
  formatCount,
  formatIp,
  parseIpAddress,
  parsePrefix,
  parseRanges,
  prefixFirst,
  prefixLast,
  usableRange,
  type IpAddress,
  type IpPrefix,
} from "./address.js";
import { blankRow, type IpPlanDocument, type IpPlanHost, type IpPlanSubnet, type IpPlanWarning } from "./model.js";
import type { RackElevationDocument } from "../racks/model.js";

/** Most rows one Add from rack devices adds. */
export const RACK_HOST_IMPORT_MAX = 2000;

function vrfKey(value: string): string {
  return value.trim().toLowerCase();
}

/** An address from a host cell. A trailing `/len` is allowed and ignored, so `10.0.0.5/24` reads as 10.0.0.5. */
export function readHostAddress(value: string): IpAddress | null {
  const text = value.trim();
  if (!text) return null;
  const slash = text.indexOf("/");
  const bare = slash >= 0 ? text.slice(0, slash) : text;
  if (slash >= 0 && !/^\d{1,3}$/.test(text.slice(slash + 1))) return null;
  return parseIpAddress(bare);
}

/** The canonical text of a host address, or null. */
export function hostAddressText(value: string): string | null {
  const address = readHostAddress(value);
  return address ? formatIp(address.family, address.value) : null;
}

/** A MAC address in any common form: `aa:bb:cc:dd:ee:ff`, `aa-bb-…`, `aabb.ccdd.eeff`, or 12 hex digits. */
export function isMacAddress(value: string): boolean {
  const text = value.trim();
  return (
    /^[0-9a-f]{2}([:-])[0-9a-f]{2}(\1[0-9a-f]{2}){4}$/i.test(text) ||
    /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/i.test(text) ||
    /^[0-9a-f]{12}$/i.test(text)
  );
}

type SubnetIndex = {
  /** Prefix lengths in use per `vrf|family`, longest first. */
  lengths: Map<string, number[]>;
  /** Subnet per `vrf|family|length|network`. The first row wins. */
  byNetwork: Map<string, IpPlanSubnet>;
};

function indexSubnets(subnets: readonly IpPlanSubnet[]): SubnetIndex {
  const lengths = new Map<string, Set<number>>();
  const byNetwork = new Map<string, IpPlanSubnet>();
  for (const row of subnets) {
    const prefix = parsePrefix(row.prefix);
    if (!prefix) continue;
    const bucket = `${vrfKey(row.vrf)}|${prefix.family}`;
    const set = lengths.get(bucket) ?? new Set<number>();
    set.add(prefix.length);
    lengths.set(bucket, set);
    const key = `${bucket}|${prefix.length}|${prefix.network}`;
    if (!byNetwork.has(key)) byNetwork.set(key, row);
  }
  const sorted = new Map<string, number[]>();
  for (const [bucket, set] of lengths) sorted.set(bucket, [...set].sort((a, b) => b - a));
  return { lengths: sorted, byNetwork };
}

function networkOf(address: IpAddress, length: number): bigint {
  const bits = familyBits(address.family);
  const hostBits = BigInt(bits - length);
  return (address.value >> hostBits) << hostBits;
}

function lookup(index: SubnetIndex, vrf: string, address: IpAddress): IpPlanSubnet | null {
  const bucket = `${vrfKey(vrf)}|${address.family}`;
  for (const length of index.lengths.get(bucket) ?? []) {
    const row = index.byNetwork.get(`${bucket}|${length}|${networkOf(address, length)}`);
    if (row) return row;
  }
  return null;
}

/**
 * The subnet each host sits in: the longest subnet in the plan, in the host's
 * VRF, that holds its address. Hosts with no such subnet are left out.
 */
export function hostSubnets(doc: Pick<IpPlanDocument, "subnets" | "hosts">): Map<string, IpPlanSubnet> {
  const index = indexSubnets(doc.subnets);
  const out = new Map<string, IpPlanSubnet>();
  for (const host of doc.hosts) {
    const address = readHostAddress(host.address);
    if (!address) continue;
    const subnet = lookup(index, host.vrf, address);
    if (subnet) out.set(host.id, subnet);
  }
  return out;
}

/** The read-only Subnet column: the canonical prefix of each host's subnet, keyed by host row id. */
export function hostSubnetColumn(doc: Pick<IpPlanDocument, "subnets" | "hosts">): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, subnet] of hostSubnets(doc)) out.set(id, parsePrefix(subnet.prefix)?.text ?? subnet.prefix.trim());
  return out;
}

/** How many host rows sit in each subnet, keyed by subnet row id. */
export function hostCounts(doc: Pick<IpPlanDocument, "subnets" | "hosts">): Map<string, number> {
  const counts = new Map<string, number>();
  for (const subnet of hostSubnets(doc).values()) counts.set(subnet.id, (counts.get(subnet.id) ?? 0) + 1);
  return counts;
}

type Span = { first: bigint; last: bigint };

/** Spans merged and clipped to `[first, last]`. */
function mergeSpans(spans: Span[], first: bigint, last: bigint): Span[] {
  const clipped = spans
    .map((span) => ({ first: span.first < first ? first : span.first, last: span.last > last ? last : span.last }))
    .filter((span) => span.first <= span.last)
    .sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  const out: Span[] = [];
  for (const span of clipped) {
    const prev = out[out.length - 1];
    if (prev && span.first <= prev.last + 1n) {
      if (span.last > prev.last) prev.last = span.last;
    } else out.push({ ...span });
  }
  return out;
}

function spanCount(spans: readonly Span[]): bigint {
  return spans.reduce((sum, span) => sum + (span.last - span.first + 1n), 0n);
}

/** The DHCP scope of a subnet as a span, or null when it is blank or does not parse. */
function dhcpSpan(subnet: IpPlanSubnet, prefix: IpPrefix): Span | null {
  const start = parseIpAddress(subnet.dhcpStart);
  const end = parseIpAddress(subnet.dhcpEnd);
  if (!start || !end || start.family !== prefix.family || end.family !== prefix.family || start.value > end.value) return null;
  return { first: start.value, last: end.value };
}

/** Addresses a new host must not take in a subnet: the gateway, the DHCP scope, reserved ranges, and listed hosts in the subnet's VRF. */
function takenSpans(doc: Pick<IpPlanDocument, "hosts">, subnet: IpPlanSubnet, prefix: IpPrefix): Span[] {
  const spans: Span[] = [];
  const gateway = parseIpAddress(subnet.gateway);
  if (gateway && gateway.family === prefix.family) spans.push({ first: gateway.value, last: gateway.value });
  const dhcp = dhcpSpan(subnet, prefix);
  if (dhcp) spans.push(dhcp);
  for (const range of parseRanges(subnet.reserved).ranges) if (range.family === prefix.family) spans.push({ first: range.first, last: range.last });
  const vrf = vrfKey(subnet.vrf);
  for (const host of doc.hosts) {
    if (vrfKey(host.vrf) !== vrf) continue;
    const address = readHostAddress(host.address);
    if (address && address.family === prefix.family) spans.push({ first: address.value, last: address.value });
  }
  return spans;
}

/**
 * The lowest usable address in the subnet that is not the gateway, not in the
 * DHCP scope, not in a reserved range, and not already a host in its VRF. An
 * IPv6 subnet skips its first address, the subnet-router anycast address.
 * Null when the prefix does not parse or nothing is free.
 */
export function nextFreeHostAddress(doc: Pick<IpPlanDocument, "hosts">, subnet: IpPlanSubnet): string | null {
  const prefix = parsePrefix(subnet.prefix);
  if (!prefix) return null;
  const usable = usableRange(prefix);
  if (usable.count <= 0n) return null;
  let candidate = prefix.family === 6 && prefix.length <= 126 ? usable.first + 1n : usable.first;
  for (const span of mergeSpans(takenSpans(doc, subnet, prefix), usable.first, usable.last)) {
    if (candidate < span.first) break;
    if (candidate <= span.last) candidate = span.last + 1n;
  }
  return candidate <= usable.last ? formatIp(prefix.family, candidate) : null;
}

/** Address use in one subnet, for the Overview and the Subnets grid. Counts are text, such as `254` or `2^64`. */
export type SubnetHostUse = {
  hosts: number;
  /** Usable addresses taken by hosts, the gateway, the DHCP scope, or reserved ranges. */
  used: string;
  /** Usable addresses left. */
  free: string;
  /** Addresses in the DHCP scope. */
  dhcp: string;
};

/** Address use per subnet, keyed by subnet row id. Subnets whose prefix does not parse are left out. */
export function subnetHostUse(doc: Pick<IpPlanDocument, "subnets" | "hosts">): Map<string, SubnetHostUse> {
  const counts = hostCounts(doc);
  const out = new Map<string, SubnetHostUse>();
  for (const subnet of doc.subnets) {
    const prefix = parsePrefix(subnet.prefix);
    if (!prefix) continue;
    const usable = usableRange(prefix);
    const taken = usable.count > 0n ? spanCount(mergeSpans(takenSpans(doc, subnet, prefix), usable.first, usable.last)) : 0n;
    const dhcp = dhcpSpan(subnet, prefix);
    const dhcpCount = dhcp ? spanCount(mergeSpans([dhcp], prefixFirst(prefix), prefixLast(prefix))) : 0n;
    out.set(subnet.id, {
      hosts: counts.get(subnet.id) ?? 0,
      used: formatCount(taken),
      free: formatCount(usable.count > taken ? usable.count - taken : 0n),
      dhcp: formatCount(dhcpCount),
    });
  }
  return out;
}

/** A short name for a host row, for warnings: the address, or `Host row 3`. */
function hostLabel(host: IpPlanHost, index: number): string {
  return host.address.trim() || `Host row ${index + 1}`;
}

/** Linked rack elevations, for the device check. */
export type HostCheckContext = {
  /** Device names from the linked rack elevations, lower case. Null or absent skips the device check. */
  rackDevices?: ReadonlySet<string> | null;
  /**
   * Each linked device's management addresses, keyed by lower-case device
   * name, in canonical text. Null or absent skips the address check.
   */
  rackAddresses?: ReadonlyMap<string, readonly string[]> | null;
  /** Linked rack elevations that could not be read, as library paths. */
  missingRacks?: readonly string[];
};

/** The check context for a plan's linked rack elevations. Empty when it links none. */
export function rackHostContext(racks: readonly Pick<RackElevationDocument, "devices">[]): HostCheckContext {
  if (racks.length === 0) return {};
  return { rackDevices: rackDeviceNames(racks), rackAddresses: rackDeviceAddresses(racks) };
}

/** Management addresses per device, keyed by lower-case device name. Devices with no valid address are left out. */
export function rackDeviceAddresses(racks: readonly Pick<RackElevationDocument, "devices">[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const rack of racks) {
    for (const device of rack.devices) {
      const name = device.name.trim().toLowerCase();
      const text = hostAddressText(device.mgmtAddress);
      if (!name || !text) continue;
      const list = out.get(name) ?? [];
      if (!list.includes(text)) list.push(text);
      out.set(name, list);
    }
  }
  return out;
}

/** A row that records a device's management address: role Management, or an interface named Mgmt or Management. */
function isManagementRow(host: IpPlanHost): boolean {
  return host.role.trim().toLowerCase() === "management" || /^(mgmt|management)\b/i.test(host.interface.trim());
}

/**
 * Hosts whose device has a different management address in a linked rack
 * elevation. A device with several host rows is fine when any of them holds
 * that address. Otherwise its management rows are flagged, or its first row
 * when it has none.
 */
function checkRackAddresses(doc: Pick<IpPlanDocument, "hosts">, addresses: ReadonlyMap<string, readonly string[]>, warnings: IpPlanWarning[]): void {
  const byDevice = new Map<string, { host: IpPlanHost; index: number }[]>();
  doc.hosts.forEach((host, index) => {
    const device = host.device.trim().toLowerCase();
    if (!device || !addresses.has(device)) return;
    const rows = byDevice.get(device) ?? [];
    rows.push({ host, index });
    byDevice.set(device, rows);
  });
  for (const [device, rows] of byDevice) {
    const wanted = addresses.get(device) ?? [];
    if (rows.some(({ host }) => wanted.includes(hostAddressText(host.address) ?? ""))) continue;
    const management = rows.filter(({ host }) => isManagementRow(host));
    for (const { host, index } of management.length > 0 ? management : rows.slice(0, 1)) {
      warnings.push({
        table: "hosts",
        rowId: host.id,
        column: "address",
        message: `${hostLabel(host, index)}: device ${host.device.trim()} has management address ${wanted.join(" or ")} in a linked rack elevation.`,
      });
    }
  }
}

/**
 * The subnet that holds an address, in any VRF: the longest match in the
 * global table first, then in each VRF in plan order. Null when none does.
 */
export function addressSubnet(subnets: readonly IpPlanSubnet[], value: string): IpPlanSubnet | null {
  const address = readHostAddress(value);
  if (!address) return null;
  const index = indexSubnets(subnets);
  const vrfs = ["", ...new Set(subnets.map((row) => row.vrf.trim()).filter(Boolean))];
  for (const vrf of vrfs) {
    const found = lookup(index, vrf, address);
    if (found) return found;
  }
  return null;
}

/** Every warning for the Hosts table. */
export function checkHosts(doc: Pick<IpPlanDocument, "subnets" | "hosts">, context: HostCheckContext = {}): IpPlanWarning[] {
  const warnings: IpPlanWarning[] = [];
  const index = indexSubnets(doc.subnets);
  const seen = new Map<string, string>();
  doc.hosts.forEach((host, rowIndex) => {
    const push = (column: string, message: string) => warnings.push({ table: "hosts", rowId: host.id, column, message });
    const label = hostLabel(host, rowIndex);
    const raw = host.address.trim();
    if (!raw) push("address", `Host row ${rowIndex + 1} has no address.`);
    const address = raw ? readHostAddress(raw) : null;
    if (raw && !address) push("address", `${raw} is not a valid address.`);
    const mac = host.mac.trim();
    if (mac && !isMacAddress(mac)) push("mac", `${label}: MAC address ${mac} is not valid. Use a form such as 00:1a:2b:3c:4d:5e.`);
    const device = host.device.trim();
    if (device && context.rackDevices && !context.rackDevices.has(device.toLowerCase())) {
      push("device", `${label}: device ${device} is not in a linked rack elevation.`);
    }
    if (!address) return;
    const text = formatIp(address.family, address.value);
    const key = `${vrfKey(host.vrf)}|${text}`;
    if (seen.has(key)) push("address", `${text} is listed more than once${host.vrf.trim() ? ` in VRF ${host.vrf.trim()}` : ""}.`);
    else seen.set(key, host.id);

    const subnet = lookup(index, host.vrf, address);
    if (!subnet) {
      const where = host.vrf.trim() ? `VRF ${host.vrf.trim()}` : "the global table";
      push("address", `${text} is in no subnet of ${where}.`);
      return;
    }
    const prefix = parsePrefix(subnet.prefix)!;
    if (prefix.family === 4 && prefix.length <= 30) {
      if (address.value === prefixFirst(prefix)) push("address", `${text} is the network address of ${prefix.text}.`);
      else if (address.value === prefixLast(prefix)) push("address", `${text} is the broadcast address of ${prefix.text}.`);
    }
    const dhcp = dhcpSpan(subnet, prefix);
    if (dhcp && address.value >= dhcp.first && address.value <= dhcp.last) {
      push("address", `${text} is inside the DHCP scope of ${prefix.text}.`);
    }
    if (host.role.trim().toLowerCase() === "gateway") {
      const gateway = parseIpAddress(subnet.gateway);
      if (gateway && gateway.value !== address.value) {
        push("role", `${text} has the role Gateway, but the gateway of ${prefix.text} is ${subnet.gateway.trim()}.`);
      }
    }
  });
  if (context.rackAddresses) checkRackAddresses(doc, context.rackAddresses, warnings);
  return warnings;
}

/** Device names in rack elevations, lower case, for the device check and suggestions. */
export function rackDeviceNames(racks: readonly Pick<RackElevationDocument, "devices">[]): Set<string> {
  const names = new Set<string>();
  for (const rack of racks) for (const device of rack.devices) if (device.name.trim()) names.add(device.name.trim().toLowerCase());
  return names;
}

/** Device names as written, for the Device column suggestions. The first spelling wins. */
export function rackDeviceSuggestions(racks: readonly Pick<RackElevationDocument, "devices">[]): string[] {
  const out = new Map<string, string>();
  for (const rack of racks) {
    for (const device of rack.devices) {
      const name = device.name.trim();
      if (name && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name);
    }
  }
  return [...out.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** A host row Add from rack devices would add: the device's Mgmt address. */
export type RackHostCandidate = { address: string; device: string; status: string };

/**
 * Host rows from the devices' Mgmt address. An address the Hosts table
 * already has, in any VRF, is skipped, and so is a second device with the
 * same address. A device that is Active stays Active; any other is Planned.
 */
export function rackHostCandidates(doc: Pick<IpPlanDocument, "hosts">, racks: readonly Pick<RackElevationDocument, "devices">[]): RackHostCandidate[] {
  const have = new Set(doc.hosts.map((host) => hostAddressText(host.address)).filter((text): text is string => text !== null));
  const out: RackHostCandidate[] = [];
  for (const rack of racks) {
    for (const device of rack.devices) {
      if (out.length >= RACK_HOST_IMPORT_MAX) return out;
      const text = hostAddressText(device.mgmtAddress);
      if (!text || have.has(text)) continue;
      have.add(text);
      out.push({
        address: text,
        device: device.name.trim(),
        status: device.status.trim().toLowerCase() === "active" ? "Active" : "Planned",
      });
    }
  }
  return out;
}

/** New host rows at the end of the table. Each gets the next row id. */
export function addHostRows(doc: IpPlanDocument, rows: readonly Partial<Omit<IpPlanHost, "id">>[]): IpPlanDocument {
  const used = new Set(doc.hosts.map((host) => host.id));
  let counter = doc.hosts.length;
  const added: IpPlanHost[] = [];
  for (const fields of rows) {
    let id = `h${counter + 1}`;
    while (used.has(id)) {
      counter += 1;
      id = `h${counter + 1}`;
    }
    used.add(id);
    counter += 1;
    const row = blankRow("hosts", id) as IpPlanHost;
    for (const [key, value] of Object.entries(fields)) if (typeof value === "string" && key in row && key !== "id") (row as Record<string, string>)[key] = value;
    added.push(row);
  }
  return added.length > 0 ? { ...doc, hosts: [...doc.hosts, ...added] } : doc;
}

/** Sort hosts by VRF, then family, then address. Rows that do not parse go last, in their order. */
export function compareHosts(a: IpPlanHost, b: IpPlanHost): number {
  const aa = readHostAddress(a.address);
  const ab = readHostAddress(b.address);
  if (!aa || !ab) return aa ? -1 : ab ? 1 : 0;
  const vrf = vrfKey(a.vrf).localeCompare(vrfKey(b.vrf));
  if (vrf !== 0) return vrf;
  if (aa.family !== ab.family) return aa.family - ab.family;
  return aa.value < ab.value ? -1 : aa.value > ab.value ? 1 : 0;
}
