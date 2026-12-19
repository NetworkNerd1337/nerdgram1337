import { describe, expect, it } from "vitest";
import {
  documentChanges,
  escalationSubject,
  isToolSubject,
  toolDiffHasChanges,
  toolDiffRunbook,
  toolItemChanges,
  toolStem,
  type ToolDiffForRunbook,
  type ToolSubject,
} from "../src/lib/toolDiffRunbook";
import { MAX_ESCALATION_STEPS } from "../src/lib/diffRunbook";
import { blankRun, emptyCableMap, type CableMapDocument } from "../../server/src/cableMap/model.ts";
import { blankClosure, blankSplice, blankStrand } from "../../server/src/cableMap/fiberModel.ts";
import { diffCableText } from "../../server/src/cableMap/diff.ts";
import { blankCircuit, emptyCircuitInventory } from "../../server/src/circuits/model.ts";
import { diffCircuitText } from "../../server/src/circuits/diff.ts";
import { blankRow as rackRow, emptyRackElevation, type RackElevationDocument } from "../../server/src/racks/model.ts";
import { diffRackElevationText } from "../../server/src/racks/diff.ts";
import { blankRow as planRow, emptyIpPlan, type IpPlanDocument } from "../../server/src/ipplans/model.ts";
import { diffIpPlanText } from "../../server/src/ipplans/diff.ts";
import { normalizeRunbook } from "../../server/src/runbooks/model.ts";

const describeEndpoint = (endpoint: { label: string }) => endpoint.label;

const DIFFERS: Record<ToolSubject, (from: string, to: string) => { summary: string[]; text: ToolDiffForRunbook["text"] }> = {
  "cable map": diffCableText,
  "circuit inventory": diffCircuitText,
  "rack elevation": diffRackElevationText,
  "IP and VLAN plan": diffIpPlanText,
};

/** A history comparison as the server returns it, built with the tool's own diff. */
function comparison(subject: ToolSubject, path: string, fromDoc: unknown, toDoc: unknown): ToolDiffForRunbook {
  const fromSource = JSON.stringify(fromDoc);
  const toSource = JSON.stringify(toDoc);
  const diff = DIFFERS[subject](fromSource, toSource);
  return {
    path,
    from: { ref: "rev-1", id: "rev-1", name: "Pre-change", label: "Pre-change", createdAt: "2026-11-14T12:00:00.000Z" },
    to: { ref: "current", id: null, name: null, label: "Current", createdAt: "2026-11-21T15:00:00.000Z" },
    summary: diff.summary,
    text: diff.text,
    fromSource,
    toSource,
  };
}

function run(id: string, label: string, extra: Partial<ReturnType<typeof blankRun>> = {}) {
  return { ...blankRun(id), label, ...extra };
}

function cableMaps(): { from: CableMapDocument; to: CableMapDocument } {
  const base = emptyCableMap("Lab");
  const trunk = { id: "t1", label: "OSP-01", media: "SMF", connector: "LC", strands: 12, sourcePanel: "MDF", destinationPanel: "IDF" };
  const from: CableMapDocument = {
    ...base,
    runs: [run("r1", "MDF-001", { length: "3 m" }), run("r2", "MDF-002"), run("r3", "MDF-003")],
    trunks: [trunk],
    strands: [{ ...blankStrand("t1", 1), status: "Spare" }],
    closures: [{ ...blankClosure("sp1"), label: "Vault 1" }],
    splices: [],
  };
  const to: CableMapDocument = {
    ...base,
    runs: [run("r1", "MDF-001", { length: "5 m" }), run("r3", "MDF-003"), run("r4", "MDF-004", { media: "Cat6" })],
    trunks: [trunk],
    strands: [{ ...blankStrand("t1", 1), status: "In use", circuit: "WAN-7" }],
    closures: [{ ...blankClosure("sp1"), label: "Vault 1" }],
    splices: [{ ...blankSplice("s1", "sp1"), fromTrunk: "t1", fromStrand: 1, toTrunk: "t1", toStrand: 2 }],
    tags: ["lab"],
  };
  return { from, to };
}

describe("subjects", () => {
  it("knows the four tools and the path kinds", () => {
    expect(isToolSubject("cable map")).toBe(true);
    expect(isToolSubject("IP and VLAN plan")).toBe(true);
    expect(isToolSubject("diagram")).toBe(false);
    expect(isToolSubject("change runbook")).toBe(false);
    expect(escalationSubject("Sites/Lab.cablemap.json")).toBe("cable map");
    expect(escalationSubject("Sites/Lab.circuits.json")).toBe("circuit inventory");
    expect(escalationSubject("Sites/Lab.racks.json")).toBe("rack elevation");
    expect(escalationSubject("Sites/Lab.ipplan.json")).toBe("IP and VLAN plan");
    expect(escalationSubject("Sites/Lab.mmd")).toBe("diagram");
    expect(toolStem("Sites/Lab floor 2.racks.json", "rack elevation")).toBe("Lab floor 2");
    expect(toolStem(".ipplan.json", "IP and VLAN plan")).toBe("IP and VLAN plan");
  });
});

describe("cable map", () => {
  const { from, to } = cableMaps();
  const diff = comparison("cable map", "Sites/Lab.cablemap.json", from, to);

  it("lists added, removed, and changed cables, strands, and splices", () => {
    const changes = toolItemChanges("cable map", diff);
    expect(changes.map((change) => `${change.kind} ${change.noun} ${change.name}`)).toEqual([
      "changed cable MDF-001 (r1)",
      "removed cable MDF-002 (r2)",
      "added cable MDF-004 (r4)",
      "changed strand t1 1",
      "added splice s1",
    ]);
    expect(changes[0]?.details).toEqual(["Length: 3 m → 5 m"]);
    expect(changes[2]?.details).toContain("Media: Cat6");
  });

  it("drafts a runbook with cables as configuration items and one step per change", () => {
    const runbook = toolDiffRunbook("cable map", diff, describeEndpoint);
    expect(runbook.name).toBe("Lab change");
    expect(runbook.fields.shortDescription).toBe("Update Lab");
    expect(runbook.fields.configurationItems).toBe("MDF-001 (r1), MDF-002 (r2), MDF-004 (r4)");
    expect(runbook.fields.description).toContain("Escalated from the version history of Sites/Lab.cablemap.json.");
    expect(runbook.fields.description).toContain("Compared Pre-change (from) with Current (to).");
    expect(runbook.fields.inScope).toContain("Cables changed: MDF-001 (r1)");
    expect(runbook.fields.inScope).toContain("Cables removed: MDF-002 (r2)");
    expect(runbook.fields.inScope).toContain("Strands changed: t1 1");
    expect(runbook.fields.inScope).toContain("Splices added: s1");
    expect(runbook.fields.implementationPlan).toContain("Change cable MDF-001 (r1): Length: 3 m → 5 m");
    expect(runbook.fields.backoutPlan).toBe(
      "Open Version history for Sites/Lab.cablemap.json and restore Pre-change. That puts the cable map back to how it was before this change.",
    );
    const tasks = runbook.steps.map((step) => `${step.phase}: ${step.task}`);
    expect(tasks).toEqual([
      "Implementation: Change cable MDF-001 (r1)",
      "Implementation: Remove cable MDF-002 (r2)",
      "Implementation: Add cable MDF-004 (r4)",
      "Implementation: Change strand t1 1",
      "Implementation: Add splice s1",
      'Implementation: Changed tags from no tags to "lab".',
      'Implementation: Added tag "lab".',
      "Validation: Check the cable map shows the change",
      "Rollback: Restore the previous cable map version",
    ]);
    expect(runbook.steps.every((step) => step.target === "Sites/Lab.cablemap.json")).toBe(true);
    expect(runbook.steps.at(-1)?.details).toBe("Version history → restore Pre-change");
    expect(runbook.steps.at(-1)?.expectedResult).toBe("The cable map matches Pre-change.");
    // The draft is a valid runbook document as saved.
    expect(normalizeRunbook(JSON.parse(JSON.stringify(runbook)))?.steps).toHaveLength(runbook.steps.length);
  });
});

describe("circuit inventory", () => {
  it("lists changed circuits by circuit ID", () => {
    const base = emptyCircuitInventory("WAN");
    const from = { ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100", bandwidth: "100M" }, { ...blankCircuit("c2"), circuitId: "WAN-200" }] };
    const to = { ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100", bandwidth: "1G" }, { ...blankCircuit("c3"), circuitId: "" , carrier: "Example Carrier" }] };
    const diff = comparison("circuit inventory", "WAN.circuits.json", from, to);
    const runbook = toolDiffRunbook("circuit inventory", diff, describeEndpoint);
    expect(runbook.name).toBe("WAN change");
    expect(runbook.fields.configurationItems).toBe("WAN-100, WAN-200, c3");
    expect(runbook.steps.filter((step) => step.phase === "Implementation").map((step) => step.task)).toEqual([
      "Change circuit WAN-100",
      "Remove circuit WAN-200",
      "Add circuit c3",
    ]);
    expect(runbook.steps[0]?.details).toBe("Bandwidth: 100M → 1G");
    expect(runbook.steps.at(-2)?.task).toBe("Check the circuit inventory shows the change");
  });
});

describe("rack elevation", () => {
  it("lists changed racks, devices, and PDUs with their kind", () => {
    const base: RackElevationDocument = emptyRackElevation("Lab");
    const from = {
      ...base,
      racks: [{ ...rackRow("racks", "r1"), name: "R01" }],
      devices: [{ ...rackRow("devices", "d1"), name: "core-sw-01", rack: "R01", position: "40" }],
      pdus: [{ ...rackRow("pdus", "p1"), name: "PDU-A", rack: "R01" }],
    } as RackElevationDocument;
    const to = {
      ...base,
      racks: [{ ...rackRow("racks", "r1"), name: "R01" }],
      devices: [
        { ...rackRow("devices", "d1"), name: "core-sw-01", rack: "R01", position: "38" },
        { ...rackRow("devices", "d2"), name: "core-sw-02", rack: "R01", position: "36" },
      ],
      pdus: [],
    } as RackElevationDocument;
    const diff = comparison("rack elevation", "Sites/Lab.racks.json", from, to);
    const runbook = toolDiffRunbook("rack elevation", diff, describeEndpoint);
    expect(runbook.fields.configurationItems).toBe("Device core-sw-01, Device core-sw-02, PDU PDU-A");
    expect(runbook.fields.inScope).toBe("Devices added: core-sw-02\nDevices changed: core-sw-01\nPDUs removed: PDU-A");
    expect(runbook.steps.filter((step) => step.phase === "Implementation").map((step) => step.task)).toEqual([
      "Change device core-sw-01",
      "Add device core-sw-02",
      "Remove PDU PDU-A",
    ]);
    expect(runbook.steps[0]?.details).toBe("Position (U): 40 → 38");
  });
});

describe("IP and VLAN plan", () => {
  it("lists changed subnets, VLANs, and hosts and keeps plan field changes as steps", () => {
    const base: IpPlanDocument = emptyIpPlan("Campus");
    const from = {
      ...base,
      subnets: [{ ...planRow("subnets", "s1"), prefix: "10.0.0.0/24", name: "Users" }],
      vlans: [{ ...planRow("vlans", "v1"), vlanId: "10", name: "Users" }],
      hosts: [],
    } as IpPlanDocument;
    const to = {
      ...base,
      fields: { ...base.fields, site: "Example campus" },
      subnets: [{ ...planRow("subnets", "s1"), prefix: "10.0.0.0/24", name: "Users", gateway: "10.0.0.1" }],
      vlans: [{ ...planRow("vlans", "v1"), vlanId: "10", name: "Users" }, { ...planRow("vlans", "v2"), vlanId: "20", name: "Voice" }],
      hosts: [{ ...planRow("hosts", "h1"), address: "10.0.0.5", hostname: "printer-1" }],
    } as IpPlanDocument;
    const diff = comparison("IP and VLAN plan", "Campus.ipplan.json", from, to);
    const runbook = toolDiffRunbook("IP and VLAN plan", diff, describeEndpoint);
    expect(runbook.fields.configurationItems).toBe("Subnet 10.0.0.0/24 (Users), VLAN 20 (Voice), Host 10.0.0.5 (printer-1)");
    const tasks = runbook.steps.filter((step) => step.phase === "Implementation").map((step) => step.task);
    expect(tasks.slice(0, 3)).toEqual(["Change subnet 10.0.0.0/24 (Users)", "Add VLAN 20 (Voice)", "Add host 10.0.0.5 (printer-1)"]);
    expect(tasks[3]).toMatch(/^Changed Site from none to "Example campus"\.$/);
    expect(runbook.steps[0]?.details).toBe("Gateway: none → 10.0.0.1");
    expect(runbook.fields.backoutPlan).toContain("That puts the IP and VLAN plan back");
  });
});

describe("no difference", () => {
  it("has nothing to escalate when the versions are the same", () => {
    const { from } = cableMaps();
    const same = comparison("cable map", "Sites/Lab.cablemap.json", from, from);
    expect(toolDiffHasChanges("cable map", same)).toBe(false);
    expect(toolItemChanges("cable map", same)).toEqual([]);
  });

  it("does not count formatting alone as a change", () => {
    const base = emptyCircuitInventory("WAN");
    const doc = { ...base, circuits: [{ ...blankCircuit("c1"), circuitId: "WAN-100" }] };
    const diff = comparison("circuit inventory", "WAN.circuits.json", doc, doc);
    const reformatted = { ...diff, toSource: JSON.stringify(doc, null, 2) };
    expect(reformatted.fromSource).not.toBe(reformatted.toSource);
    expect(documentChanges(reformatted)).toEqual([]);
    expect(toolDiffHasChanges("circuit inventory", reformatted)).toBe(false);
  });

  it("still drafts a runbook with one summary step when asked directly", () => {
    const { from } = cableMaps();
    const runbook = toolDiffRunbook("cable map", comparison("cable map", "Sites/Lab.cablemap.json", from, from), describeEndpoint);
    expect(runbook.steps.map((step) => step.task)).toEqual([
      "Make the cable map changes in the implementation plan",
      "Check the cable map shows the change",
      "Restore the previous cable map version",
    ]);
  });
});

describe("step cap", () => {
  it("keeps 100 implementation steps and sums up the rest in one more", () => {
    const base = emptyCircuitInventory("WAN");
    const to = { ...base, circuits: Array.from({ length: 130 }, (_, index) => ({ ...blankCircuit(`c${index + 1}`), circuitId: `WAN-${index + 1}` })) };
    const diff = comparison("circuit inventory", "WAN.circuits.json", base, to);
    const runbook = toolDiffRunbook("circuit inventory", diff, describeEndpoint);
    const implementation = runbook.steps.filter((step) => step.phase === "Implementation");
    expect(implementation).toHaveLength(MAX_ESCALATION_STEPS + 1);
    expect(implementation[MAX_ESCALATION_STEPS - 1]?.task).toBe("Add circuit WAN-100");
    expect(implementation.at(-1)?.task).toBe("Make the other 30 changes in the implementation plan");
    expect(runbook.steps.map((step) => step.phase).slice(-2)).toEqual(["Validation", "Rollback"]);
    // Every circuit is still a configuration item and is still in the plan.
    expect(runbook.fields.configurationItems.split(", ")).toHaveLength(130);
    expect(runbook.fields.implementationPlan).toContain("Add circuit WAN-130");
  });
});
