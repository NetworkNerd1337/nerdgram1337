import { describe, expect, it } from "vitest";
import { parsePrefix } from "../src/ipplans/address.js";
import { freeSpans, lengthForHosts, nextFreePrefixes, spanPrefixes, usedSpans } from "../src/ipplans/freeSpace.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet } from "../src/ipplans/model.js";

/** A synthetic plan. Prefixes come from the documentation and private ranges. */
function plan(rows: [string, string][]): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.subnets = rows.map(([prefix, vrf], index) => ({ ...(blankRow("subnets", `s${index + 1}`) as IpPlanSubnet), prefix, vrf }));
  return doc;
}

describe("free space", () => {
  it("merges used spans and lists the gaps as the fewest prefixes", () => {
    const block = parsePrefix("10.20.0.0/22")!;
    const used = usedSpans(block, ["10.20.0.0/24", "10.20.1.0/25", "10.20.0.128/25", "10.20.3.0/24"].map((text) => parsePrefix(text)!));
    expect(used).toHaveLength(2);
    const free = freeSpans(block, used);
    expect(free.flatMap((span) => spanPrefixes(4, span)).map((prefix) => prefix.text)).toEqual(["10.20.1.128/25", "10.20.2.0/24"]);
  });

  it("finds the lowest aligned free prefix, skipping taken space in the same VRF only", () => {
    const doc = plan([
      ["10.20.0.0/24", "CORP"],
      ["10.20.1.0/24", "corp"],
      ["10.20.2.0/26", "CORP"],
      ["10.20.2.0/24", "GUEST"],
    ]);
    const result = nextFreePrefixes(doc, { block: "10.20.0.0/16", vrf: "CORP", length: 24, count: 2 });
    expect(result).toMatchObject({ ok: true, block: "10.20.0.0/16", message: null });
    if (!result.ok) throw new Error("not ok");
    expect(result.prefixes.map((item) => item.prefix)).toEqual(["10.20.3.0/24", "10.20.4.0/24"]);
    expect(result.prefixes[0]).toMatchObject({ firstUsable: "10.20.3.1", lastUsable: "10.20.3.254", usable: "254" });
    const guest = nextFreePrefixes(doc, { block: "10.20.0.0/16", vrf: "GUEST", length: 24 });
    expect(guest.ok && guest.prefixes.map((item) => item.prefix)).toEqual(["10.20.0.0/24"]);
    const small = nextFreePrefixes(doc, { block: "10.20.0.0/16", vrf: "CORP", length: 26 });
    expect(small.ok && small.prefixes.map((item) => item.prefix)).toEqual(["10.20.2.64/26"]);
  });

  it("ignores the block itself listed as a subnet, and reports a full or too-small block", () => {
    const doc = plan([
      ["192.0.2.0/24", ""],
      ["192.0.2.0/25", ""],
    ]);
    const half = nextFreePrefixes(doc, { block: "192.0.2.0/24", vrf: "", length: 25, count: 3 });
    expect(half).toMatchObject({ ok: true, message: "Only 1 free /25 is left in 192.0.2.0/24 in the global table." });
    const none = nextFreePrefixes(plan([["192.0.2.0/25", ""], ["192.0.2.128/25", ""]]), { block: "192.0.2.0/24", vrf: "", length: 26 });
    expect(none).toMatchObject({ ok: true, prefixes: [], message: "No free /26 left in 192.0.2.0/24 in the global table." });
    expect(nextFreePrefixes(doc, { block: "192.0.2.0/24", vrf: "", length: 16 })).toEqual({ ok: false, error: "A /16 does not fit in 192.0.2.0/24." });
    expect(nextFreePrefixes(doc, { block: "192.0.2.9/24", vrf: "", length: 25 })).toMatchObject({ ok: false });
    expect(nextFreePrefixes(doc, { block: "nope", vrf: "", length: 25 })).toMatchObject({ ok: false });
  });

  it("works for IPv6 and caps the count", () => {
    const doc = plan([["2001:db8:10::/64", ""]]);
    const result = nextFreePrefixes(doc, { block: "2001:db8:10::/48", vrf: "", length: 64, count: 500 });
    if (!result.ok) throw new Error("not ok");
    expect(result.prefixes).toHaveLength(64);
    expect(result.prefixes[0]?.prefix).toBe("2001:db8:10:1::/64");
  });

  it("turns a host count into the smallest prefix length", () => {
    expect(lengthForHosts(4, 1)).toBe(32);
    expect(lengthForHosts(4, 2)).toBe(31);
    expect(lengthForHosts(4, 3)).toBe(29);
    expect(lengthForHosts(4, 254)).toBe(24);
    expect(lengthForHosts(4, 255)).toBe(23);
    expect(lengthForHosts(6, 2)).toBe(127);
    expect(lengthForHosts(4, 0)).toBeNull();
  });
});
