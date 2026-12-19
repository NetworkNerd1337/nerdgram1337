/**
 * The block usage map of an IP and VLAN plan. Each address block is split
 * into at most 256 equal cells, and each cell is used, partly used, or free.
 * Under the map: how much is used, the free ranges as CIDR, the largest free
 * prefix, and whether the free space is fragmented. The Overview, Present,
 * and Print share this code. It reads only the plan text.
 */

import { escapeXml } from "../cableMap/svg.js";
import { familyBits, formatCount, formatIp, prefixFirst, prefixLast, prefixSize, type IpPrefix } from "./address.js";
import { freeSpans, spanPrefixes, subnetsInBlock, usedSpans } from "./freeSpace.js";
import { ipPlanOverview, type OverviewNode } from "./grid.js";
import type { IpPlanDocument, IpPlanSubnet } from "./model.js";

/** Most cells one block map draws. */
export const USAGE_MAP_MAX_CELLS = 256;
/** Free ranges listed under a map before "+N more". */
export const USAGE_MAP_FREE_SHOWN = 16;
/** Purpose colors before they repeat. */
export const USAGE_MAP_TONES = 8;

export type UsageCellState = "used" | "partial" | "free";

export type UsageCell = {
  /** The cell as CIDR, such as `10.20.3.0/24`. */
  prefix: string;
  first: bigint;
  last: bigint;
  state: UsageCellState;
  /** Addresses of the cell inside subnets. */
  used: bigint;
  /** The most specific subnet that holds the whole cell. */
  row: IpPlanSubnet | null;
  /** Subnets that sit inside the cell, smaller than it. */
  inside: IpPlanSubnet[];
};

export type BlockUsageMap = {
  vrf: string;
  block: IpPrefix;
  /** Prefix length of each cell. */
  cellLength: number;
  cells: UsageCell[];
  size: bigint;
  used: bigint;
  free: bigint;
  /** Percent of the block in subnets, to one decimal, as the Overview meter shows it. */
  percent: number;
  /** Separate free stretches of address space. */
  freeRanges: number;
  /** The free space as the fewest CIDR prefixes, largest first. */
  freePrefixes: IpPrefix[];
  largestFree: IpPrefix | null;
  /** True when the largest free prefix is less than half the free space. */
  fragmented: boolean;
};

export type VrfUsageMaps = { vrf: string; maps: BlockUsageMap[] };

/** The smallest prefix length that keeps the block at 256 cells or fewer. A /16 has /24 cells. */
export function usageCellLength(block: IpPrefix): number {
  return Math.min(familyBits(block.family), block.length + 8);
}

function compareRows(a: { prefix: IpPrefix }, b: { prefix: IpPrefix }): number {
  if (a.prefix.network !== b.prefix.network) return a.prefix.network < b.prefix.network ? -1 : 1;
  return a.prefix.length - b.prefix.length;
}

/** The usage map of one block in one VRF. The block itself listed as a subnet does not count as used. */
export function blockUsageMap(doc: Pick<IpPlanDocument, "subnets">, block: IpPrefix, vrf: string): BlockUsageMap {
  const subnets = subnetsInBlock(doc, block, vrf).sort(compareRows);
  const spans = usedSpans(
    block,
    subnets.map((item) => item.prefix),
  );
  const bits = familyBits(block.family);
  const cellLength = usageCellLength(block);
  const cellSize = 1n << BigInt(bits - cellLength);
  const count = 1 << (cellLength - block.length);
  const start = prefixFirst(block);
  const cells: UsageCell[] = [];
  let spanIndex = 0;
  for (let index = 0; index < count; index += 1) {
    const first = start + BigInt(index) * cellSize;
    const last = first + cellSize - 1n;
    while (spanIndex < spans.length && spans[spanIndex]!.last < first) spanIndex += 1;
    let used = 0n;
    for (let at = spanIndex; at < spans.length && spans[at]!.first <= last; at += 1) {
      const span = spans[at]!;
      const from = span.first > first ? span.first : first;
      const to = span.last < last ? span.last : last;
      if (from <= to) used += to - from + 1n;
    }
    let row: IpPlanSubnet | null = null;
    let rowLength = -1;
    const inside: IpPlanSubnet[] = [];
    for (const item of subnets) {
      const itemFirst = prefixFirst(item.prefix);
      if (itemFirst > last) break;
      const itemLast = prefixLast(item.prefix);
      if (itemLast < first) continue;
      if (itemFirst <= first && itemLast >= last) {
        if (item.prefix.length > rowLength) {
          row = item.row;
          rowLength = item.prefix.length;
        }
      } else inside.push(item.row);
    }
    cells.push({
      prefix: `${formatIp(block.family, first)}/${cellLength}`,
      first,
      last,
      state: used === 0n ? "free" : used === cellSize ? "used" : "partial",
      used,
      row,
      inside,
    });
  }
  const size = prefixSize(block);
  const used = spans.reduce((total, span) => total + (span.last - span.first + 1n), 0n);
  const free = size - used;
  const gaps = freeSpans(block, spans);
  const freePrefixes = gaps
    .flatMap((span) => spanPrefixes(block.family, span))
    .sort((a, b) => (a.length !== b.length ? a.length - b.length : a.network < b.network ? -1 : a.network > b.network ? 1 : 0));
  const largestFree = freePrefixes[0] ?? null;
  return {
    vrf,
    block,
    cellLength,
    cells,
    size,
    used,
    free,
    percent: Number((used * 1000n) / size) / 10,
    freeRanges: gaps.length,
    freePrefixes,
    largestFree,
    fragmented: largestFree !== null && prefixSize(largestFree) * 2n < free,
  };
}

/**
 * Maps for every block the Overview shows: each allocation that holds
 * subnets in a VRF, and each top-level subnet outside the allocations that
 * holds smaller subnets.
 */
export function planUsageMaps(doc: IpPlanDocument): VrfUsageMaps[] {
  const out: VrfUsageMaps[] = [];
  for (const entry of ipPlanOverview(doc)) {
    const maps: BlockUsageMap[] = [];
    for (const block of entry.blocks) {
      if (block.allocation) {
        maps.push(blockUsageMap(doc, block.allocation, entry.vrf));
        continue;
      }
      const holders: OverviewNode[] = block.nodes.filter((node) => node.prefix && node.children.length > 0);
      for (const node of holders) maps.push(blockUsageMap(doc, node.prefix!, entry.vrf));
    }
    if (maps.length > 0) out.push({ vrf: entry.vrf, maps });
  }
  return out;
}

/** Distinct subnet purposes in the plan, ignoring case, sorted. Each gets a color in turn. */
export function usagePurposes(doc: Pick<IpPlanDocument, "subnets">): string[] {
  const seen = new Map<string, string>();
  for (const row of doc.subnets) {
    const purpose = row.purpose.trim();
    if (purpose && !seen.has(purpose.toLowerCase())) seen.set(purpose.toLowerCase(), purpose);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

/**
 * The color of a cell: a purpose tone 0 to 7, "none" for a subnet with no
 * purpose, "several" for a cell that several smaller subnets fill, or the
 * cell state for partly used and free cells.
 */
export function usageCellTone(cell: UsageCell, purposes: readonly string[]): string {
  if (cell.state !== "used") return cell.state;
  if (!cell.row) return "several";
  const purpose = cell.row.purpose.trim().toLowerCase();
  if (!purpose) return "none";
  const index = purposes.findIndex((item) => item.toLowerCase() === purpose);
  return index < 0 ? "none" : String(index % USAGE_MAP_TONES);
}

function subnetName(row: IpPlanSubnet): string {
  return [row.prefix.trim(), row.name.trim(), row.purpose.trim()].filter(Boolean).join(" · ");
}

/** What a cell holds, in words, for its tooltip and accessible name. */
export function usageCellText(cell: UsageCell): string {
  if (cell.state === "free") return `${cell.prefix} is free`;
  const size = cell.last - cell.first + 1n;
  if (cell.state === "partial") {
    const names = cell.inside.slice(0, 3).map(subnetName);
    const more = cell.inside.length > 3 ? `, and ${cell.inside.length - 3} more` : "";
    return `${cell.prefix} is partly used, ${formatCount(size - cell.used)} of ${formatCount(size)} addresses free: ${names.join(", ")}${more}`;
  }
  if (cell.row) return `${cell.prefix} is in ${subnetName(cell.row)}`;
  return `${cell.prefix} is filled by ${cell.inside.length} subnets`;
}

/** The summary line under a map. */
export function usageSummaryText(map: BlockUsageMap): string {
  const parts = [`${map.percent}% used`];
  parts.push(map.freeRanges === 1 ? "1 free range" : `${map.freeRanges} free ranges`);
  if (map.largestFree) parts.push(`largest free ${map.largestFree.text}`);
  return parts.join(" · ");
}

// Print colors. A printed page is white, whatever the app theme is.
const PRINT = {
  ink: "#1c2420",
  soft: "#5a675f",
  line: "#b9c4bd",
  free: "#ffffff",
  partial: "#d9e2dc",
  none: "#7b8a81",
  several: "#5c5346",
  tones: ["#1e5c86", "#2a6a4a", "#a33d3d", "#6a4e86", "#8a5a12", "#1f6a78", "#9a6230", "#3e5c74"],
};

function printFill(tone: string): string {
  if (tone === "free") return PRINT.free;
  if (tone === "partial") return PRINT.partial;
  if (tone === "none") return PRINT.none;
  if (tone === "several") return PRINT.several;
  return PRINT.tones[Number(tone) % PRINT.tones.length] ?? PRINT.none;
}

/** The map as SVG for Print, with a legend and the summary. Every label is escaped. */
export function usageMapSvg(map: BlockUsageMap, purposes: readonly string[]): string {
  const columns = Math.min(16, map.cells.length);
  const rows = Math.ceil(map.cells.length / columns);
  const cell = 26;
  const gap = 3;
  const left = 8;
  const top = 34;
  const gridWidth = columns * (cell + gap) - gap;
  const tones = map.cells.map((item) => usageCellTone(item, purposes));
  const legend: { tone: string; label: string }[] = [];
  const seen = new Set<string>();
  for (const [index, tone] of tones.entries()) {
    if (seen.has(tone)) continue;
    seen.add(tone);
    const row = map.cells[index]!.row;
    const label =
      tone === "free" ? "Free" : tone === "partial" ? "Partly used" : tone === "several" ? "Several subnets" : tone === "none" ? "No purpose" : row?.purpose.trim() || "Used";
    legend.push({ tone, label });
  }
  legend.sort((a, b) => (a.tone === "free" ? 1 : b.tone === "free" ? -1 : a.label.localeCompare(b.label)));
  const legendTop = top + rows * (cell + gap) + 12;
  const legendRows = Math.ceil(legend.length / 3);
  const summaryTop = legendTop + legendRows * 20 + 10;
  const width = Math.max(gridWidth + left * 2, 480);
  const height = summaryTop + 30;
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(`${map.block.text} usage map`)}" font-family="IBM Plex Sans, Segoe UI, sans-serif">`,
  );
  out.push(`<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`);
  out.push(
    `<text x="${left}" y="20" font-size="14" font-weight="600" fill="${PRINT.ink}">${escapeXml(`${map.block.text}${map.vrf ? ` in VRF ${map.vrf}` : " in the global table"}`)}</text>`,
  );
  out.push(`<text x="${left + gridWidth}" y="20" font-size="11" text-anchor="end" fill="${PRINT.soft}">${escapeXml(`Each cell is a /${map.cellLength}`)}</text>`);
  for (const [index, item] of map.cells.entries()) {
    const x = left + (index % columns) * (cell + gap);
    const y = top + Math.floor(index / columns) * (cell + gap);
    out.push(
      `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${printFill(tones[index]!)}" stroke="${PRINT.line}"><title>${escapeXml(usageCellText(item))}</title></rect>`,
    );
  }
  for (const [index, item] of legend.entries()) {
    const x = left + (index % 3) * 160;
    const y = legendTop + Math.floor(index / 3) * 20;
    out.push(`<rect x="${x}" y="${y}" width="12" height="12" rx="2" fill="${printFill(item.tone)}" stroke="${PRINT.line}"/>`);
    out.push(`<text x="${x + 18}" y="${y + 10}" font-size="11" fill="${PRINT.ink}">${escapeXml(item.label)}</text>`);
  }
  const summary = `${usageSummaryText(map)}${map.fragmented ? " · Fragmented" : ""}`;
  out.push(`<text x="${left}" y="${summaryTop + 12}" font-size="12" fill="${PRINT.ink}">${escapeXml(summary)}</text>`);
  out.push("</svg>");
  return out.join("");
}
