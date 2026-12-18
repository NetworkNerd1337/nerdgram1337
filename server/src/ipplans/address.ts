/**
 * IPv4 and IPv6 address math for IP and VLAN plans. Addresses are BigInt, so
 * one set of functions covers both families. Nothing here touches the
 * network: it only reads and compares text a person typed.
 */

export type IpFamily = 4 | 6;

export type IpAddress = { family: IpFamily; value: bigint };

export type IpPrefix = {
  family: IpFamily;
  /** The network address, with host bits cleared. */
  network: bigint;
  length: number;
  /** The canonical form, such as `10.20.30.0/24` or `2001:db8::/64`. */
  text: string;
  /** True when the text had host bits set, such as `10.20.30.5/24`. */
  hostBits: boolean;
};

export type IpRange = { family: IpFamily; first: bigint; last: bigint; text: string };

const BITS: Record<IpFamily, number> = { 4: 32, 6: 128 };

export function familyBits(family: IpFamily): number {
  return BITS[family];
}

function allOnes(bits: number): bigint {
  return (1n << BigInt(bits)) - 1n;
}

function parseIpv4(text: string): bigint | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8n) | BigInt(octet);
  }
  return value;
}

function parseIpv6(text: string): bigint | null {
  if (!/^[0-9a-fA-F:.]+$/.test(text)) return null;
  const doubles = text.split("::");
  if (doubles.length > 2) return null;
  const readGroups = (part: string): number[] | null => {
    if (part === "") return [];
    const groups: number[] = [];
    const pieces = part.split(":");
    for (let index = 0; index < pieces.length; index += 1) {
      const piece = pieces[index]!;
      if (piece.includes(".")) {
        // An IPv4 tail, such as ::ffff:192.0.2.1, is only allowed last.
        if (index !== pieces.length - 1) return null;
        const v4 = parseIpv4(piece);
        if (v4 === null) return null;
        groups.push(Number(v4 >> 16n), Number(v4 & 0xffffn));
        continue;
      }
      if (!/^[0-9a-fA-F]{1,4}$/.test(piece)) return null;
      groups.push(parseInt(piece, 16));
    }
    return groups;
  };
  const head = readGroups(doubles[0]!);
  if (!head) return null;
  let groups: number[];
  if (doubles.length === 2) {
    const tail = readGroups(doubles[1]!);
    if (!tail) return null;
    const missing = 8 - head.length - tail.length;
    if (missing < 1) return null;
    groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  let value = 0n;
  for (const group of groups) value = (value << 16n) | BigInt(group);
  return value;
}

/** An IPv4 or IPv6 address, or null. A zone id such as `%eth0` is refused. */
export function parseIpAddress(raw: string): IpAddress | null {
  const text = raw.trim();
  if (!text) return null;
  if (text.includes(":")) {
    const value = parseIpv6(text);
    return value === null ? null : { family: 6, value };
  }
  const value = parseIpv4(text);
  return value === null ? null : { family: 4, value };
}

function formatIpv4(value: bigint): string {
  return [24n, 16n, 8n, 0n].map((shift) => String(Number((value >> shift) & 0xffn))).join(".");
}

/** RFC 5952: lower case, no leading zeros, the longest run of two or more zero groups as `::`. */
function formatIpv6(value: bigint): string {
  const groups: number[] = [];
  for (let index = 7; index >= 0; index -= 1) groups.push(Number((value >> BigInt(index * 16)) & 0xffffn));
  let bestStart = -1;
  let bestLength = 0;
  for (let index = 0; index < 8; ) {
    if (groups[index] !== 0) {
      index += 1;
      continue;
    }
    let end = index;
    while (end < 8 && groups[end] === 0) end += 1;
    if (end - index > bestLength && end - index >= 2) {
      bestStart = index;
      bestLength = end - index;
    }
    index = end;
  }
  const hex = groups.map((group) => group.toString(16));
  if (bestStart < 0) return hex.join(":");
  const left = hex.slice(0, bestStart).join(":");
  const right = hex.slice(bestStart + bestLength).join(":");
  return `${left}::${right}`;
}

export function formatIp(family: IpFamily, value: bigint): string {
  return family === 4 ? formatIpv4(value) : formatIpv6(value);
}

/** A CIDR prefix such as `10.20.30.0/24`. A bare address is not a prefix. */
export function parsePrefix(raw: string): IpPrefix | null {
  const text = raw.trim();
  const slash = text.indexOf("/");
  if (slash <= 0 || slash !== text.lastIndexOf("/")) return null;
  const address = parseIpAddress(text.slice(0, slash));
  const lengthText = text.slice(slash + 1);
  if (!address || !/^\d{1,3}$/.test(lengthText)) return null;
  const length = Number(lengthText);
  const bits = BITS[address.family];
  if (length > bits) return null;
  const hostMask = allOnes(bits - length);
  const network = address.value & ~hostMask & allOnes(bits);
  return {
    family: address.family,
    network,
    length,
    text: `${formatIp(address.family, network)}/${length}`,
    hostBits: network !== address.value,
  };
}

/** The canonical text of a prefix, or null when the text is not one. */
export function canonicalPrefix(raw: string): string | null {
  return parsePrefix(raw)?.text ?? null;
}

export function prefixFirst(prefix: IpPrefix): bigint {
  return prefix.network;
}

export function prefixLast(prefix: IpPrefix): bigint {
  return prefix.network | allOnes(BITS[prefix.family] - prefix.length);
}

export function prefixSize(prefix: IpPrefix): bigint {
  return 1n << BigInt(BITS[prefix.family] - prefix.length);
}

export function prefixContainsAddress(prefix: IpPrefix, address: IpAddress): boolean {
  return prefix.family === address.family && address.value >= prefixFirst(prefix) && address.value <= prefixLast(prefix);
}

/** True when `outer` holds every address of `inner`. A prefix holds itself. */
export function prefixContainsPrefix(outer: IpPrefix, inner: IpPrefix): boolean {
  return outer.family === inner.family && outer.length <= inner.length && prefixFirst(inner) >= prefixFirst(outer) && prefixLast(inner) <= prefixLast(outer);
}

/** Two CIDR prefixes overlap when one holds the other. */
export function prefixesOverlap(a: IpPrefix, b: IpPrefix): boolean {
  return a.family === b.family && prefixFirst(a) <= prefixLast(b) && prefixFirst(b) <= prefixLast(a);
}

export function comparePrefixes(a: IpPrefix, b: IpPrefix): number {
  if (a.family !== b.family) return a.family - b.family;
  if (a.network !== b.network) return a.network < b.network ? -1 : 1;
  return a.length - b.length;
}

/** The network mask, such as `255.255.255.0`, for IPv4. IPv6 uses the prefix length. */
export function maskText(prefix: IpPrefix): string {
  if (prefix.family === 6) return `/${prefix.length}`;
  const mask = allOnes(32) ^ allOnes(32 - prefix.length);
  return formatIpv4(mask);
}

/**
 * The addresses hosts can use. IPv4 leaves out the network and broadcast
 * addresses, except /31 (RFC 3021) and /32. IPv6 has no broadcast, so every
 * address counts.
 */
export function usableRange(prefix: IpPrefix): { first: bigint; last: bigint; count: bigint } {
  const first = prefixFirst(prefix);
  const last = prefixLast(prefix);
  if (prefix.family === 4 && prefix.length <= 30) return { first: first + 1n, last: last - 1n, count: last - first - 1n };
  return { first, last, count: last - first + 1n };
}

/** A count for people: `254`, `65,534`, or `2^64` past a trillion. */
export function formatCount(count: bigint): string {
  if (count < 1_000_000_000_000n) return Number(count).toLocaleString("en-US");
  const power = count.toString(2).length - 1;
  return 1n << BigInt(power) === count ? `2^${power}` : `about 2^${power}`;
}

/** One address, or `first-last`. Spaces around the dash are allowed. */
export function parseRange(raw: string): IpRange | null {
  const text = raw.trim();
  if (!text) return null;
  const dash = text.indexOf("-");
  if (dash < 0) {
    const address = parseIpAddress(text);
    return address ? { family: address.family, first: address.value, last: address.value, text } : null;
  }
  const first = parseIpAddress(text.slice(0, dash));
  const last = parseIpAddress(text.slice(dash + 1));
  if (!first || !last || first.family !== last.family || first.value > last.value) return null;
  return { family: first.family, first: first.value, last: last.value, text };
}

/** A list such as `10.0.0.1-10.0.0.20, 10.0.0.250`, split on commas, semicolons, or new lines. */
export function parseRanges(raw: string): { ranges: IpRange[]; invalid: string[] } {
  const ranges: IpRange[] = [];
  const invalid: string[] = [];
  for (const part of raw.split(/[,;\n]+/)) {
    const text = part.trim();
    if (!text) continue;
    const range = parseRange(text);
    if (range) ranges.push(range);
    else invalid.push(text);
  }
  return { ranges, invalid };
}

export function rangeInsidePrefix(range: IpRange, prefix: IpPrefix): boolean {
  return range.family === prefix.family && range.first >= prefixFirst(prefix) && range.last <= prefixLast(prefix);
}

export function rangeHolds(range: Pick<IpRange, "first" | "last">, value: bigint): boolean {
  return value >= range.first && value <= range.last;
}

export function rangesIntersect(a: Pick<IpRange, "first" | "last">, b: Pick<IpRange, "first" | "last">): boolean {
  return a.first <= b.last && b.first <= a.last;
}
