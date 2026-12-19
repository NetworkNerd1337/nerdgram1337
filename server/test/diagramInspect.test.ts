import { describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument } from "../src/cableMap/model.js";
import { isoDay } from "../src/circuits/grid.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { INSPECT_KINDS, INSPECT_VLAN_LIMIT, inspectTags } from "../src/diagramInspect.js";
import { TITLE_NOT_IN_CABLE_MAP, TITLE_NOT_IN_INVENTORY, TITLE_NOT_IN_PLAN } from "../src/diagramTitles.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../src/ipplans/model.js";

const TODAY = isoDay("2026-12-18") ?? 0;

/** Synthetic plans, maps, and inventories. Every name and address is made up. */
function plan(vlans: [string, string][], subnets: [string, string][] = []): IpPlanDocument {
  const doc = emptyIpPlan("Lab plan");
  doc.vlans = vlans.map(([id, name], index) => ({ ...(blankRow("vlans", `v${index}`) as IpPlanVlan), vlanId: id, name }));
  doc.subnets = subnets.map(([prefix, name], index) => ({ ...(blankRow("subnets", `s${index}`) as IpPlanSubnet), prefix, name }));
  return doc;
}

function cables(id: string): CableMapDocument {
  const doc = emptyCableMap("Lab cables");
  doc.runs = [{ ...blankRun("r1"), label: id, media: "OM4", length: "40 m" }];
  return doc;
}

function circuits(id: string): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Lab circuits");
  doc.circuits = [{ ...blankCircuit("c1"), circuitId: id, carrier: "Example Fiber", bandwidth: "500 Mbps" }];
  return doc;
}

describe("inspector entries", () => {
  it("lists the kinds in lens order", () => {
    expect(INSPECT_KINDS).toEqual(["physical", "switching", "routing", "wan"]);
  });

  it("groups each tag under its lens and names the document that defines it", () => {
    const entries = inspectTags(["l1", "l2", "cable:B1-07", "vlan:10", "subnet:10.20.0.0/24", "vrf:CORP", "circuit:EXA-1", "site:HQ", "uplink"], {
      ipPlans: [{ path: "Lab/Plan.ipplan.json", document: plan([["10", "Users"]], [["10.20.0.0/24", "Users"]]) }],
      cableMaps: [{ path: "Lab/Cables.cablemap.json", document: cables("B1-07") }],
      circuitInventories: [{ path: "Lab/Circuits.circuits.json", document: circuits("EXA-1") }],
      today: TODAY,
    });
    expect(entries.map((entry) => [entry.kind, entry.tag, entry.known, entry.path])).toEqual([
      ["physical", "cable:B1-07", true, "Lab/Cables.cablemap.json"],
      ["switching", "vlan:10", true, "Lab/Plan.ipplan.json"],
      ["routing", "subnet:10.20.0.0/24", true, "Lab/Plan.ipplan.json"],
      ["routing", "vrf:CORP", true, undefined],
      ["wan", "circuit:EXA-1", true, "Lab/Circuits.circuits.json"],
    ]);
    expect(entries[0]?.lines[0]).toBe("Cable B1-07");
    expect(entries[1]?.lines[0]).toBe("VLAN 10 · Users");
    expect(entries[2]?.lines[0]).toBe("10.20.0.0/24 · Users");
    expect(entries[3]?.lines).toEqual(["VRF CORP"]);
    expect(entries[4]?.lines[0]).toBe("Circuit EXA-1");
  });

  it("uses the first linked document that defines a value", () => {
    const entries = inspectTags(["vlan:20"], {
      ipPlans: [
        { path: "A.ipplan.json", document: plan([["10", "Users"]]) },
        { path: "B.ipplan.json", document: plan([["20", "Voice"]]) },
        { path: "C.ipplan.json", document: plan([["20", "Other"]]) },
      ],
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]?.path).toBe("B.ipplan.json");
    expect(entries[0]?.lines[0]).toBe("VLAN 20 · Voice");
  });

  it("marks a value no linked document defines, with no path", () => {
    const entries = inspectTags(["vlan:99", "subnet:10.9.9.0/24", "cable:NOPE", "circuit:NOPE"], { today: TODAY });
    expect(entries.map((entry) => [entry.kind, entry.known, entry.path])).toEqual([
      ["switching", false, undefined],
      ["routing", false, undefined],
      ["physical", false, undefined],
      ["wan", false, undefined],
    ]);
    expect(entries.map((entry) => entry.lines[0])).toEqual([
      `VLAN 99 · ${TITLE_NOT_IN_PLAN}`,
      `10.9.9.0/24 · ${TITLE_NOT_IN_PLAN}`,
      `Cable NOPE · ${TITLE_NOT_IN_CABLE_MAP}`,
      `Circuit NOPE · ${TITLE_NOT_IN_INVENTORY}`,
    ]);
  });

  it("lists each VLAN in a range once, and counts the ones past the limit", () => {
    const entries = inspectTags(["vlan:1-10", "vlan:3"], {});
    const vlans = entries.filter((entry) => entry.kind === "switching");
    expect(vlans).toHaveLength(INSPECT_VLAN_LIMIT + 1);
    expect(vlans.at(-1)?.lines).toEqual([`+${10 - INSPECT_VLAN_LIMIT} more VLANs`]);
  });

  it("skips repeated cables and circuits, case ignored", () => {
    const entries = inspectTags(["cable:b1-07", "cable:B1-07", "circuit:exa-1", "circuit:EXA-1"], {});
    expect(entries.map((entry) => entry.tag)).toEqual(["cable:b1-07", "circuit:exa-1"]);
  });

  it("adds nothing for layer, site, and free tags", () => {
    expect(inspectTags(["l1", "l2", "l3", "site:HQ", "uplink"], {})).toEqual([]);
  });
});
