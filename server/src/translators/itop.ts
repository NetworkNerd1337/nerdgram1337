import type { NetworkDevice, NetworkInterface, NetworkLink, NetworkVlan } from "../network/types.js";
import { canonicalIp } from "../network/ip.js";
import {
  blankDevice,
  blankInterface,
  blankLink,
  dedupeLinks,
  ensureLinkEnds,
  formatRate,
  hostAddress,
  isRecord,
  publishDocument,
  pushWarning,
  sortWarnings,
  textOf,
  vlanId,
} from "./helpers.js";
import { translatorFail } from "./limits.js";
import type { TranslatorModule, TranslatorResult, TranslatorWarning } from "./types.js";

/**
 * Saved iTop REST core/get export. TeemIP is iTop plus IPAM, so the same
 * file shape covers both. Nothing in this file calls rest.php.
 */

const DEVICE_LIMIT = 2000;
const MESSAGE_CAP = 180;

const DEVICE_USED = new Set([
  "id",
  "name",
  "location_name",
  "model_name",
  "managementip",
  "managementip_id",
  "managementip_id_friendlyname",
  "osfamily_name",
]);
const SKIP_KEYS = new Set(["__proto__", "constructor", "prototype"]);

type ItopRow = {
  className: string;
  key: string;
  fields: Record<string, unknown>;
  pointer: string;
};

function capMessage(value: unknown): string {
  const text = textOf(value).replace(/\s+/g, " ");
  if (text.length <= MESSAGE_CAP) return text;
  return `${text.slice(0, MESSAGE_CAP - 1)}…`;
}

function firstLine(value: unknown): string {
  const text = textOf(value);
  return (text.split(/\r?\n/)[0] ?? "").trim();
}

function fieldKeys(fields: Record<string, unknown>): string[] {
  return Object.keys(fields).filter((key) => !SKIP_KEYS.has(key));
}

function responseCode(record: Record<string, unknown>): number | null {
  if (!("code" in record)) return null;
  const code = record.code;
  if (typeof code === "number" && Number.isFinite(code)) return code;
  if (typeof code === "string" && /^-?\d+$/.test(code.trim())) return Number(code.trim());
  return Number.NaN;
}

function readObjects(warnings: TranslatorWarning[], value: unknown, section: string): ItopRow[] {
  if (value == null) return [];
  if (!isRecord(value)) {
    pushWarning(warnings, `/${section}`, `The ${section} section is not an iTop response.`);
    return [];
  }
  const code = responseCode(value);
  if (code != null && code !== 0) {
    const message = capMessage(value.message) || "iTop returned an error.";
    throw translatorFail(400, `The ${section} response failed: ${message}`);
  }
  const objects = value.objects;
  if (objects == null) {
    pushWarning(warnings, `/${section}`, `The ${section} section is empty.`);
    return [];
  }
  if (!isRecord(objects)) {
    pushWarning(warnings, `/${section}`, `The ${section} section is not an iTop response.`);
    return [];
  }
  const keys = fieldKeys(objects);
  if (keys.length === 0) {
    pushWarning(warnings, `/${section}`, `The ${section} section is empty.`);
    return [];
  }
  const rows: ItopRow[] = [];
  keys.forEach((objectKey, index) => {
    const pointer = `/${section}/${index}`;
    const item = objects[objectKey];
    if (!isRecord(item)) {
      pushWarning(warnings, pointer, "Skipped an iTop object that is not a record.");
      return;
    }
    const itemCode = responseCode(item);
    if (itemCode != null && itemCode !== 0) {
      pushWarning(warnings, pointer, "Skipped an iTop object whose code is not 0.");
      return;
    }
    if (!isRecord(item.fields)) {
      pushWarning(warnings, pointer, "Skipped an iTop object with no fields.");
      return;
    }
    const className = textOf(item.class) || objectKey.split("::")[0] || "ConnectableCI";
    const key = textOf(item.key) || objectKey.split("::")[1] || "";
    rows.push({ className, key, fields: item.fields, pointer });
  });
  return rows;
}

type SectionKind = "devices" | "interfaces" | "connections" | "vlans" | "addresses" | "speeds";

function classifyBare(value: Record<string, unknown>): SectionKind {
  const objects = isRecord(value.objects) ? value.objects : null;
  const firstKey = objects ? fieldKeys(objects)[0] : "";
  const first = firstKey && objects ? objects[firstKey] : null;
  const className = isRecord(first) ? textOf(first.class) || firstKey.split("::")[0] : firstKey.split("::")[0];
  if (className === "PhysicalInterface") return "interfaces";
  if (className === "lnkConnectableCIToNetworkDevice") return "connections";
  if (className === "VLAN") return "vlans";
  if (className === "InterfaceSpeed") return "speeds";
  if (className === "IPAddress" || className === "IPv4Address" || className === "IPv6Address") return "addresses";
  return "devices";
}

function sections(input: Record<string, unknown>): {
  devices: unknown;
  interfaces: unknown;
  connections: unknown;
  vlans: unknown;
  addresses: unknown;
  speeds: unknown;
} {
  const wrapped =
    "devices" in input ||
    "interfaces" in input ||
    "connections" in input ||
    "vlans" in input ||
    "addresses" in input ||
    "speeds" in input;
  if (wrapped) {
    return {
      devices: input.devices,
      interfaces: input.interfaces,
      connections: input.connections,
      vlans: input.vlans,
      addresses: input.addresses,
      speeds: input.speeds,
    };
  }
  if ("objects" in input) {
    const kind = classifyBare(input);
    return {
      devices: kind === "devices" ? input : undefined,
      interfaces: kind === "interfaces" ? input : undefined,
      connections: kind === "connections" ? input : undefined,
      vlans: kind === "vlans" ? input : undefined,
      addresses: kind === "addresses" ? input : undefined,
      speeds: kind === "speeds" ? input : undefined,
    };
  }
  throw translatorFail(
    400,
    "This does not look like a saved iTop REST export. Expected devices, interfaces, connections, vlans, addresses, or speeds, or a core/get objects list.",
  );
}

function refKey(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  return textOf(value);
}

function indexByKey(rows: ItopRow[]): Map<string, ItopRow> {
  const indexed = new Map<string, ItopRow>();
  for (const row of rows) {
    if (row.key) indexed.set(row.key, row);
  }
  return indexed;
}

const SPEED_UNIT: Record<string, number> = {
  bps: 1,
  kbps: 1_000,
  mbps: 1_000_000,
  gbps: 1_000_000_000,
  tbps: 1_000_000_000_000,
  k: 1_000,
  m: 1_000_000,
  g: 1_000_000_000,
  t: 1_000_000_000_000,
};

/** "1 Gbps", "100 Mbps", and "10G" become bits per second. Anything else is null. */
function parseSpeedName(value: unknown): number | null {
  const text = textOf(value).replace(/\s+/g, "").toLowerCase();
  const match = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(text);
  if (!match) return null;
  const number = Number(match[1]);
  const unit = SPEED_UNIT[match[2] ?? ""];
  if (!Number.isFinite(number) || number <= 0 || unit == null) return null;
  const bps = number * unit;
  return Number.isFinite(bps) && bps > 0 ? bps : null;
}

function rawBits(value: unknown): number | null {
  const bits = typeof value === "number" ? value : Number(textOf(value));
  if (!Number.isFinite(bits) || bits <= 0) return null;
  return bits;
}

function ipv4MaskPrefix(mask: string): number | "bad" | null {
  const parts = mask.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  let prefix = 0;
  let seenZero = false;
  for (let bit = 31; bit >= 0; bit -= 1) {
    const on = Math.floor(value / 2 ** bit) % 2 === 1;
    if (on) {
      if (seenZero) return "bad";
      prefix += 1;
    } else {
      seenZero = true;
    }
  }
  return prefix;
}

function prefixFor(mask: unknown, family: "ipv4" | "ipv6"): { prefix: number; fallback: boolean } {
  const max = family === "ipv4" ? 32 : 128;
  const text = textOf(mask);
  if (!text) return { prefix: max, fallback: true };
  if (/^\d+$/.test(text)) {
    const length = Number(text);
    if (length >= 0 && length <= max) return { prefix: length, fallback: false };
    return { prefix: max, fallback: true };
  }
  if (family === "ipv4") {
    const parsed = ipv4MaskPrefix(text);
    if (typeof parsed === "number") return { prefix: parsed, fallback: false };
    return { prefix: max, fallback: true };
  }
  return { prefix: max, fallback: true };
}

function managementAddress(
  fields: Record<string, unknown>,
  addresses: Map<string, ItopRow> | null,
): { address: string; invalid: boolean; present: boolean; missingRef: boolean } {
  const hasString = "managementip" in fields;
  const hasRef = "managementip_id" in fields || "managementip_id_friendlyname" in fields;
  if (!hasString && !hasRef) return { address: "", invalid: false, present: false, missingRef: false };
  const stringAddress = hasString ? hostAddress(fields.managementip) : "";
  if (stringAddress) return { address: stringAddress, invalid: false, present: true, missingRef: false };

  const rawId = fields.managementip_id;
  const id = refKey(rawId);
  let missingRef = false;
  if (addresses && id) {
    const row = addresses.get(id);
    if (!row) missingRef = true;
    else {
      const resolved = hostAddress(row.fields.ip);
      if (resolved) return { address: resolved, invalid: false, present: true, missingRef: false };
      if (textOf(row.fields.ip)) return { address: "", invalid: true, present: true, missingRef: false };
    }
  }

  const friendly = hostAddress(fields.managementip_id_friendlyname);
  if (friendly) return { address: friendly, invalid: false, present: true, missingRef };
  const idText = typeof rawId === "string" && !/^\d+$/.test(rawId.trim()) ? hostAddress(rawId) : "";
  if (idText) return { address: idText, invalid: false, present: true, missingRef };
  const raw = textOf(fields.managementip) || textOf(fields.managementip_id_friendlyname);
  const numericOnly = rawId != null && rawId !== "" && !idText && !friendly && !stringAddress;
  return { address: "", invalid: Boolean(raw) || numericOnly, present: true, missingRef };
}

function mapDevices(rows: ItopRow[], addresses: Map<string, ItopRow> | null, warnings: TranslatorWarning[]) {
  const devices: NetworkDevice[] = [];
  const byKey = new Map<string, string[]>();
  const byName = new Map<string, string>();
  const unused = new Set<string>();
  let badManagement = false;
  let missingAddress = false;
  rows.forEach((row) => {
    for (const key of fieldKeys(row.fields)) {
      if (key.endsWith("_list") || DEVICE_USED.has(key)) continue;
      unused.add(key);
    }
    const name = textOf(row.fields.name);
    if (!name) {
      pushWarning(warnings, row.pointer, "Skipped a device with no name.");
      return;
    }
    if (byName.has(name.toLowerCase())) {
      pushWarning(warnings, row.pointer, `Skipped duplicate device "${name}".`);
      return;
    }
    const address = managementAddress(row.fields, addresses);
    if (address.invalid) badManagement = true;
    if (address.missingRef) missingAddress = true;
    const platform = textOf(row.fields.osfamily_name);
    const stored = blankDevice(name, {
      role: row.className,
      site: textOf(row.fields.location_name),
      model: textOf(row.fields.model_name),
      managementIp: address.address,
      ...(platform ? { platform } : {}),
    });
    devices.push(stored);
    byName.set(name.toLowerCase(), name);
    if (row.key) {
      const list = byKey.get(row.key) ?? [];
      list.push(name);
      byKey.set(row.key, list);
    }
  });
  if (unused.size > 0) {
    const sample = [...unused].sort().slice(0, 5).join(", ");
    pushWarning(warnings, "/devices", `Ignored ${unused.size} unmapped device fields (for example: ${sample}).`);
  }
  if (badManagement) {
    pushWarning(warnings, "/devices", "A management address was not an IP, so it was left empty.");
  }
  if (missingAddress) {
    pushWarning(warnings, "/devices", "A managementip_id was not in the addresses export, so the friendly name was used.");
  }
  return { devices, byKey, byName };
}

function resolveDevice(
  byKey: Map<string, string[]>,
  byName: Map<string, string>,
  id: unknown,
  name: unknown,
): string {
  const key = textOf(id) || (typeof id === "number" && Number.isFinite(id) ? String(id) : "");
  const named = textOf(name);
  if (key) {
    const names = byKey.get(key) ?? [];
    if (names.length === 1 && names[0]) return names[0];
    if (named) {
      const hit = names.find((item) => item.toLowerCase() === named.toLowerCase());
      if (hit) return hit;
    }
  }
  if (!named) return "";
  return byName.get(named.toLowerCase()) ?? "";
}

function interfaceSpeed(
  fields: Record<string, unknown>,
  speeds: Map<string, ItopRow> | null,
  flags: { bare: boolean; badName: boolean; missing: boolean },
): string {
  const id = refKey(fields.interfacespeed_id);
  const name = textOf(fields.interfacespeed_name);
  if (id && speeds) {
    const row = speeds.get(id);
    if (!row) flags.missing = true;
    else {
      const bits = rawBits(row.fields.raw);
      if (bits != null) return formatRate(bits, "bps");
    }
  }
  if (name) {
    const bits = parseSpeedName(name);
    if (bits != null) return formatRate(bits, "bps");
    flags.badName = true;
    return "";
  }
  const bare = fields.speed;
  if (bare != null && bare !== "" && bare !== 0 && bare !== "0") flags.bare = true;
  return "";
}

function mapInterfaces(
  rows: ItopRow[],
  byKey: Map<string, string[]>,
  byName: Map<string, string>,
  speeds: Map<string, ItopRow> | null,
  warnings: TranslatorWarning[],
): NetworkInterface[] {
  const interfaces: NetworkInterface[] = [];
  const seen = new Set<string>();
  let badMask = false;
  const speedFlags = { bare: false, badName: false, missing: false };
  rows.forEach((row) => {
    const speed = interfaceSpeed(row.fields, speeds, speedFlags);
    const device = resolveDevice(byKey, byName, row.fields.connectableci_id, row.fields.connectableci_name);
    const name = textOf(row.fields.name);
    if (!device || !name) {
      pushWarning(warnings, row.pointer, "Skipped an interface whose device is not in this export.");
      return;
    }
    const pair = `${device.toLowerCase()}\0${name}`;
    if (seen.has(pair)) {
      pushWarning(warnings, row.pointer, `Skipped duplicate interface "${name}" on "${device}".`);
      return;
    }
    seen.add(pair);
    const address = textOf(row.fields.ipaddress);
    const iface = blankInterface(device, name, { description: firstLine(row.fields.comment), ...(speed ? { speed } : {}) });
    if (address) {
      const family = address.includes(":") ? "ipv6" : "ipv4";
      const host = canonicalIp(address, family);
      if (!host) {
        pushWarning(warnings, row.pointer, "Skipped an address that is not a valid IP.");
      } else {
        const length = prefixFor(row.fields.ipmask, family);
        if (length.fallback) badMask = true;
        const target = family === "ipv6" ? iface.ipv6 : iface.ipv4;
        target.push({ address: host, prefix: length.prefix });
      }
    }
    interfaces.push(iface);
  });
  if (badMask) {
    pushWarning(warnings, "/interfaces", "A missing or non-contiguous mask was saved as a host route.");
  }
  if (speedFlags.bare) {
    pushWarning(warnings, "/interfaces", "iTop does not define the unit of speed, so speed was left empty.");
  }
  if (speedFlags.badName) {
    pushWarning(warnings, "/interfaces", "An interfacespeed_name could not be read as a speed, so speed was left empty.");
  }
  if (speedFlags.missing) {
    pushWarning(warnings, "/interfaces", "An interfacespeed_id was not in the speeds export.");
  }
  return interfaces;
}

function portName(value: unknown, other: string, warnings: TranslatorWarning[], pointer: string): string {
  const name = textOf(value);
  if (name) return name;
  pushWarning(warnings, pointer, "An empty port name was filled in from the other device.");
  return `to-${other}`;
}

function mapConnections(
  rows: ItopRow[],
  byKey: Map<string, string[]>,
  byName: Map<string, string>,
  warnings: TranslatorWarning[],
): NetworkLink[] {
  const links: NetworkLink[] = [];
  rows.forEach((row) => {
    const ci = resolveDevice(byKey, byName, row.fields.connectableci_id, row.fields.connectableci_name);
    const network = resolveDevice(byKey, byName, row.fields.networkdevice_id, row.fields.networkdevice_name);
    if (!ci || !network) {
      pushWarning(warnings, row.pointer, "Skipped a connection whose device is not in this export.");
      return;
    }
    if (ci.toLowerCase() === network.toLowerCase()) {
      pushWarning(warnings, row.pointer, "Skipped a connection from a device to itself.");
      return;
    }
    const devicePort = portName(row.fields.device_port, network, warnings, row.pointer);
    const networkPort = portName(row.fields.network_port, ci, warnings, row.pointer);
    links.push(blankLink(network, networkPort, ci, devicePort));
  });
  return dedupeLinks(links);
}

function mapVlans(rows: ItopRow[], warnings: TranslatorWarning[]): NetworkVlan[] {
  const vlans: NetworkVlan[] = [];
  const seen = new Set<number>();
  rows.forEach((row) => {
    const id = vlanId(row.fields.vlan_tag);
    if (id == null) {
      pushWarning(warnings, row.pointer, "Skipped a VLAN whose tag is not from 1 to 4094.");
      return;
    }
    if (seen.has(id)) {
      pushWarning(warnings, row.pointer, `Skipped duplicate VLAN ${id}.`);
      return;
    }
    seen.add(id);
    vlans.push({ id, name: firstLine(row.fields.description) });
  });
  return vlans;
}

function convertItop(input: unknown): TranslatorResult {
  if (!isRecord(input)) {
    throw translatorFail(
      400,
      "This does not look like a saved iTop REST export. Expected devices, interfaces, connections, vlans, addresses, or speeds, or a core/get objects list.",
    );
}
  const warnings: TranslatorWarning[] = [];
  const parts = sections(input);
  const deviceRows = readObjects(warnings, parts.devices, "devices");
  const interfaceRows = readObjects(warnings, parts.interfaces, "interfaces");
  const connectionRows = readObjects(warnings, parts.connections, "connections");
  const vlanRows = readObjects(warnings, parts.vlans, "vlans");
  const addresses = "addresses" in input || parts.addresses != null ? indexByKey(readObjects(warnings, parts.addresses, "addresses")) : null;
  const speeds = "speeds" in input || parts.speeds != null ? indexByKey(readObjects(warnings, parts.speeds, "speeds")) : null;
  const { devices, byKey, byName } = mapDevices(deviceRows, addresses, warnings);
  const interfaces = mapInterfaces(interfaceRows, byKey, byName, speeds, warnings);
  const links = mapConnections(connectionRows, byKey, byName, warnings);
  const vlans = mapVlans(vlanRows, warnings);
  ensureLinkEnds(devices, interfaces, links);
  if (links.length === 0) pushWarning(warnings, "", "No links in this export. No links were created.");
  if (devices.length > DEVICE_LIMIT) {
    pushWarning(
      warnings,
      "/devices",
      `This export has ${devices.length} devices. A diagram stops at 2,000 nodes. Narrow the key with OQL, for example SELECT ConnectableCI WHERE status = 'production', and save it again.`,
    );
  }
  return { document: publishDocument({ devices, interfaces, links, vlans }), warnings: sortWarnings(warnings) };
}

const itop: TranslatorModule = {
  id: "itop",
  name: "iTop / TeemIP",
  formatHint: "Saved iTop REST core/get export (devices, interfaces, connections)",
  acceptedExtensions: [".json"],
  placeholder: `{
  "devices": { "code": 0, "message": "Found: 1", "objects": {
    "NetworkDevice::1": { "code": 0, "message": "", "class": "NetworkDevice", "key": 1,
      "fields": { "name": "core-rtr", "location_name": "hq", "managementip": "192.0.2.1" } }
  } }
}`,
  convert: convertItop,
};

export default itop;
