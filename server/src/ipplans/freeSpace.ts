/**
 * Free address space in an IP and VLAN plan: what a block holds, what is
 * left, and the next free prefix of a given size. The Next free subnet
 * dialog, the block usage map, and the automation routes share this code.
 * It reads only the plan text and never contacts a network.
 */

import { familyBits, formatCount, formatIp, parsePrefix, prefixFirst, prefixLast, usableRange, type IpFamily, type IpPrefix } from "./address.js";
import { vrfKey } from "./grid.js";
import type { IpPlanDocument, IpPlanSubnet } from "./model.js";

/** Inclusive address range. */
export type AddressSpan = { first: bigint; last: bigint };

/** Most prefixes one Next free subnet call returns. */
export const NEXT_FREE_MAX = 64;

/** Subnets of the plan in this VRF and family that touch the block. VRF compares as the grid does. */
export function subnetsInBlock(doc: Pick<IpPlanDocument, "subnets">, block: IpPrefix, vrf: string): { row: IpPlanSubnet; prefix: IpPrefix }[] {
  const wanted = vrfKey(vrf);
  const out: { row: IpPlanSubnet; prefix: IpPrefix }[] = [];
  for (const row of doc.subnets) {
    if (vrfKey(row.vrf) !== wanted) continue;
    const prefix = parsePrefix(row.prefix);
    if (!prefix || prefix.family !== block.family) continue;
    if (prefixFirst(prefix) > prefixLast(block) || prefixLast(prefix) < prefixFirst(block)) continue;
    // The block itself as a subnet does not use up its own space.
    if (prefix.network === block.network && prefix.length === block.length) continue;
    out.push({ row, prefix });
  }
  return out;
}

/** Address spans the prefixes take inside the block, merged and sorted. */
export function usedSpans(block: IpPrefix, prefixes: readonly IpPrefix[]): AddressSpan[] {
  const start = prefixFirst(block);
  const end = prefixLast(block);
  const spans = prefixes
    .map((prefix) => ({ first: prefixFirst(prefix) < start ? start : prefixFirst(prefix), last: prefixLast(prefix) > end ? end : prefixLast(prefix) }))
    .filter((span) => span.first <= span.last)
    .sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
  const merged: AddressSpan[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span.first <= last.last + 1n) {
      if (span.last > last.last) last.last = span.last;
    } else merged.push({ ...span });
  }
  return merged;
}

/** The gaps in the block between the used spans. */
export function freeSpans(block: IpPrefix, used: readonly AddressSpan[]): AddressSpan[] {
  const out: AddressSpan[] = [];
  let cursor = prefixFirst(block);
  const end = prefixLast(block);
  for (const span of used) {
    if (span.first > cursor) out.push({ first: cursor, last: span.first - 1n });
    if (span.last + 1n > cursor) cursor = span.last + 1n;
  }
  if (cursor <= end) out.push({ first: cursor, last: end });
  return out;
}

/** A span as the fewest CIDR prefixes, in address order. */
export function spanPrefixes(family: IpFamily, span: AddressSpan): IpPrefix[] {
  const bits = familyBits(family);
  const out: IpPrefix[] = [];
  let first = span.first;
  while (first <= span.last) {
    let size = 1n;
    let length = bits;
    // Grow while the start stays aligned and the block stays inside the span.
    while (length > 0 && first % (size * 2n) === 0n && first + size * 2n - 1n <= span.last) {
      size *= 2n;
      length -= 1;
    }
    const prefix = parsePrefix(`${formatIp(family, first)}/${length}`);
    if (prefix) out.push(prefix);
    first += size;
  }
  return out;
}

/**
 * The smallest prefix length whose subnet holds `hosts` usable addresses.
 * IPv4 keeps the network and broadcast addresses out below /31, so 2 hosts
 * fit a /31 and 1 host a /32. Null when no prefix of the family is big enough.
 */
export function lengthForHosts(family: IpFamily, hosts: number): number | null {
  if (!Number.isInteger(hosts) || hosts < 1) return null;
  const bits = familyBits(family);
  if (family === 4) {
    if (hosts === 1) return 32;
    if (hosts === 2) return 31;
  }
  const need = BigInt(hosts) + (family === 4 ? 2n : 0n);
  for (let length = bits; length >= 0; length -= 1) {
    if (1n << BigInt(bits - length) >= need) return length;
  }
  return null;
}

export type NextFreeRequest = {
  /** The parent block, such as `10.20.0.0/16`. */
  block: string;
  /** The VRF name. Blank is the global table. */
  vrf: string;
  /** Prefix length of each new subnet. */
  length: number;
  /** How many prefixes, 1 to NEXT_FREE_MAX. */
  count?: number;
};

export type FreePrefix = { prefix: string; firstUsable: string; lastUsable: string; usable: string };

export type NextFreeResult =
  | { ok: true; block: string; vrf: string; length: number; prefixes: FreePrefix[]; message: string | null }
  | { ok: false; error: string };

function vrfPhrase(vrf: string): string {
  return vrf.trim() ? `VRF ${vrf.trim()}` : "the global table";
}

/**
 * The lowest free prefixes of the requested size inside the block, each
 * aligned to its size. Every subnet of the plan in the same VRF and family
 * counts as taken, whatever its status, so a result never overlaps one.
 * Fewer prefixes than asked for come back with a message; none is still ok.
 */
export function nextFreePrefixes(doc: Pick<IpPlanDocument, "subnets">, request: NextFreeRequest): NextFreeResult {
  const block = parsePrefix(request.block);
  if (!block) return { ok: false, error: `${request.block.trim() || "The block"} is not a valid prefix. Use CIDR, such as 10.20.0.0/16.` };
  if (block.hostBits) return { ok: false, error: `${request.block.trim()} has host bits set. The block is ${block.text}.` };
  const bits = familyBits(block.family);
  const length = request.length;
  if (!Number.isInteger(length) || length < 0 || length > bits) return { ok: false, error: `/${length} is not an IPv${block.family} prefix length.` };
  if (length < block.length) return { ok: false, error: `A /${length} does not fit in ${block.text}.` };
  const count = Math.max(1, Math.min(NEXT_FREE_MAX, Math.floor(request.count ?? 1)));
  const used = usedSpans(
    block,
    subnetsInBlock(doc, block, request.vrf).map((item) => item.prefix),
  );
  const size = 1n << BigInt(bits - length);
  const prefixes: FreePrefix[] = [];
  for (const span of freeSpans(block, used)) {
    let candidate = ((span.first + size - 1n) / size) * size;
    while (prefixes.length < count && candidate + size - 1n <= span.last) {
      const prefix = parsePrefix(`${formatIp(block.family, candidate)}/${length}`)!;
      const usable = usableRange(prefix);
      prefixes.push({
        prefix: prefix.text,
        firstUsable: formatIp(block.family, usable.first),
        lastUsable: formatIp(block.family, usable.last),
        usable: formatCount(usable.count),
      });
      candidate += size;
    }
    if (prefixes.length >= count) break;
  }
  const where = `${block.text} in ${vrfPhrase(request.vrf)}`;
  const message =
    prefixes.length === 0
      ? `No free /${length} left in ${where}.`
      : prefixes.length < count
        ? `Only ${prefixes.length} free /${length} ${prefixes.length === 1 ? "is" : "are"} left in ${where}.`
        : null;
  return { ok: true, block: block.text, vrf: request.vrf.trim(), length, prefixes, message };
}
