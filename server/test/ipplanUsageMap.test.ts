import { describe, expect, it } from "vitest";
import { parsePrefix } from "../src/ipplans/address.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet } from "../src/ipplans/model.js";
import {
  blockUsageMap,
  planUsageMaps,
  usageCellLength,
  usageCellText,
  usageCellTone,
  usageMapSvg,
  usagePurposes,
  usageSummaryText,
} from "../src/ipplans/usageMap.js";

/** A synthetic plan. Prefixes come from the documentation and private ranges. */
function plan(rows: [string, string, string?, string?][]): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.subnets = rows.map(([prefix, vrf, purpose = "", name = ""], index) => ({
    ...(blankRow("subnets", `s${index + 1}`) as IpPlanSubnet),
    prefix,
    vrf,
    purpose,
    name,
  }));
  return doc;
}

describe("block usage map", () => {
  it("keeps each block at 256 cells or fewer", () => {
    expect(usageCellLength(parsePrefix("10.20.0.0/16")!)).toBe(24);
    expect(usageCellLength(parsePrefix("10.20.0.0/22")!)).toBe(30);
    expect(usageCellLength(parsePrefix("192.0.2.0/28")!)).toBe(32);
    expect(usageCellLength(parsePrefix("2001:db8::/48")!)).toBe(56);
    expect(blockUsageMap(plan([]), parsePrefix("192.0.2.0/28")!, "").cells).toHaveLength(16);
    expect(blockUsageMap(plan([]), parsePrefix("2001:db8::/32")!, "").cells).toHaveLength(256);
  });

  it("marks cells used, partly used, or free, and names the most specific subnet", () => {
    const doc = plan([
      ["10.20.0.0/23", "CORP", "Users", "Floor 1"],
      ["10.20.1.0/24", "CORP", "Voice", "Phones"],
      ["10.20.2.0/26", "CORP", "Servers"],
      ["10.20.2.64/26", "CORP", "Servers"],
      ["10.20.3.0/25", "CORP"],
      ["10.20.3.128/25", "CORP", "Users"],
      ["10.20.5.0/24", "GUEST", "Guest"],
    ]);
    const map = blockUsageMap(doc, parsePrefix("10.20.0.0/16")!, "corp");
    const [zero, one, two, three, four, five] = map.cells;
    expect(map.cellLength).toBe(24);
    expect(map.cells).toHaveLength(256);
    expect(zero).toMatchObject({ prefix: "10.20.0.0/24", state: "used" });
    expect(zero!.row?.name).toBe("Floor 1");
    expect(one!.row?.name).toBe("Phones");
    expect(two).toMatchObject({ prefix: "10.20.2.0/24", state: "partial", used: 128n });
    expect(two!.inside.map((row) => row.prefix)).toEqual(["10.20.2.0/26", "10.20.2.64/26"]);
    expect(three).toMatchObject({ state: "used", row: null });
    expect(three!.inside).toHaveLength(2);
    expect(four!.state).toBe("free");
    // The GUEST subnet is in another VRF.
    expect(five!.state).toBe("free");

    const purposes = usagePurposes(doc);
    expect(purposes).toEqual(["Guest", "Servers", "Users", "Voice"]);
    expect(usageCellTone(zero!, purposes)).toBe("2");
    expect(usageCellTone(one!, purposes)).toBe("3");
    expect(usageCellTone(two!, purposes)).toBe("partial");
    expect(usageCellTone(three!, purposes)).toBe("several");
    expect(usageCellTone(four!, purposes)).toBe("free");

    expect(usageCellText(zero!)).toBe("10.20.0.0/24 is in 10.20.0.0/23 · Floor 1 · Users");
    expect(usageCellText(two!)).toBe("10.20.2.0/24 is partly used, 128 of 256 addresses free: 10.20.2.0/26 · Servers, 10.20.2.64/26 · Servers");
    expect(usageCellText(three!)).toBe("10.20.3.0/24 is filled by 2 subnets");
    expect(usageCellText(four!)).toBe("10.20.4.0/24 is free");
  });

  it("lists free ranges as CIDR, largest first, and spots fragmentation", () => {
    const doc = plan([
      ["10.20.0.0/24", ""],
      ["10.20.1.128/25", ""],
      ["10.20.2.0/24", ""],
    ]);
    const map = blockUsageMap(doc, parsePrefix("10.20.0.0/22")!, "");
    expect(map.size).toBe(1024n);
    expect(map.used).toBe(640n);
    expect(map.free).toBe(384n);
    expect(map.percent).toBe(62.5);
    expect(map.freeRanges).toBe(2);
    expect(map.freePrefixes.map((prefix) => prefix.text)).toEqual(["10.20.3.0/24", "10.20.1.0/25"]);
    expect(map.largestFree?.text).toBe("10.20.3.0/24");
    expect(map.fragmented).toBe(false);
    expect(usageSummaryText(map)).toBe("62.5% used · 2 free ranges · largest free 10.20.3.0/24");

    const scattered = plan([
      ["10.20.0.0/26", ""],
      ["10.20.0.128/26", ""],
      ["10.20.1.0/26", ""],
      ["10.20.1.128/26", ""],
    ]);
    const split = blockUsageMap(scattered, parsePrefix("10.20.0.0/23")!, "");
    expect(split.freeRanges).toBe(4);
    expect(split.largestFree?.text).toBe("10.20.0.64/26");
    expect(split.fragmented).toBe(true);

    const full = blockUsageMap(plan([["192.0.2.0/24", ""]]), parsePrefix("192.0.2.0/25")!, "");
    expect(full).toMatchObject({ free: 0n, freeRanges: 0, largestFree: null, fragmented: false, percent: 100 });
  });

  it("draws a map for each allocation and each outside subnet that holds others", () => {
    const doc = plan([
      ["10.20.0.0/24", "CORP"],
      ["172.16.0.0/22", "CORP"],
      ["172.16.1.0/24", "CORP"],
      ["198.51.100.0/24", "CORP"],
      ["10.20.9.0/24", ""],
    ]);
    doc.fields.ipv4Allocation = "10.20.0.0/16";
    const maps = planUsageMaps(doc);
    expect(maps.map((entry) => [entry.vrf, entry.maps.map((map) => map.block.text)])).toEqual([
      ["", ["10.20.0.0/16"]],
      ["CORP", ["10.20.0.0/16", "172.16.0.0/22"]],
    ]);
    // A subnet as the block does not count itself as used.
    const outside = maps[1]!.maps[1]!;
    expect(outside.used).toBe(256n);
  });

  it("draws an escaped SVG for Print", () => {
    const doc = plan([["192.0.2.0/25", "", "<Users & more>"]]);
    const svg = usageMapSvg(blockUsageMap(doc, parsePrefix("192.0.2.0/24")!, ""), usagePurposes(doc));
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("&lt;Users &amp; more&gt;");
    expect(svg).not.toContain("<Users");
    expect(svg).toContain("50% used · 1 free range · largest free 192.0.2.128/25");
    expect(svg.match(/<rect [^>]*rx="3"/g)).toHaveLength(256);
  });
});
