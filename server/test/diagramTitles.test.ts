import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { blankRun, emptyCableMap, type CableMapDocument } from "../src/cableMap/model.js";
import { isoDay } from "../src/circuits/grid.js";
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { sourceWithBakedLabels } from "../src/diagramLabelSource.js";
import { bakeDiagramLabels } from "../src/diagramLabels.js";
import {
  diagramTitles,
  TITLE_LINE_LIMIT,
  TITLE_NOT_IN_CABLE_MAP,
  TITLE_NOT_IN_INVENTORY,
  TITLE_NOT_IN_PLAN,
  TITLE_VLAN_LIMIT,
  titleText,
} from "../src/diagramTitles.js";
import { parseDiagram } from "../src/frontMatter.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../src/ipplans/model.js";
import { writeIpPlan } from "../src/ipplans/store.js";
import { makeTempDataDir } from "./helpers.js";

const TODAY = isoDay("2026-12-18") ?? 0;

function vlan(id: string, fields: Partial<IpPlanVlan>): IpPlanVlan {
  return { ...(blankRow("vlans", id) as IpPlanVlan), ...fields };
}

function subnet(id: string, fields: Partial<IpPlanSubnet>): IpPlanSubnet {
  return { ...(blankRow("subnets", id) as IpPlanSubnet), ...fields };
}

/** A small synthetic plan. Names and addresses are made up. */
function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab plan");
  doc.vlans = [
    vlan("v1", { vlanId: "10", name: "Users", vrf: "CORP", purpose: "Users", status: "Active" }),
    vlan("v2", { vlanId: "20", name: "Voice", vrf: "CORP" }),
  ];
  doc.subnets = [
    subnet("s1", {
      prefix: "10.20.10.0/24",
      name: "Users",
      vlan: "10",
      vrf: "CORP",
      gateway: "10.20.10.1",
      dhcpStart: "10.20.10.100",
      dhcpEnd: "10.20.10.200",
      dhcpServer: "10.0.5.10",
      status: "Active",
    }),
    subnet("s2", { prefix: "10.0.0.0/31", name: "Core to Dist", purpose: "Point-to-point", vrf: "CORP" }),
  ];
  return doc;
}

/** A small synthetic cable map. IDs and lengths are made up. */
function cables(): CableMapDocument {
  const doc = emptyCableMap("Lab cables");
  const run = blankRun("r1");
  doc.runs = [
    {
      ...run,
      label: "B1-02-R3-P1-12",
      media: "OS2",
      connector: "LC",
      length: "30 m",
      status: "Installed",
      source: { ...run.source, rack: "R3", panel: "P1", port: "12" },
      destination: { ...run.destination, rack: "R7", panel: "P2", port: "4" },
    },
  ];
  doc.trunks = [{ id: "t1", label: "TRUNK-A", media: "OM4", connector: "LC", strands: 24, sourcePanel: "MDF-P1", destinationPanel: "IDF2-P1", length: "120 m" }];
  return doc;
}

/** A small synthetic inventory. Carriers and IDs are made up. */
function circuits(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Lab circuits");
  doc.circuits = [
    {
      ...blankCircuit("c1"),
      circuitId: "EXA-200",
      carrier: "Example Fiber",
      serviceType: "DIA",
      bandwidth: "500 Mbps",
      status: "Active",
      aSite: "HQ",
      aDevice: "edge-1",
      aPort: "Gi0/0",
      zSite: "Carrier POP",
      contractEnd: "2027-01-15",
    },
  ];
  return doc;
}

const FLOW = "flowchart LR\n  Core --> Dist\n  Dist --> WAN\n";

describe("diagram hover titles", () => {
  it("describes VLAN and subnet tags on nodes from the linked plans", () => {
    const source = `${FLOW}  %% nerdgram:tag Core vlan:10 subnet:10.20.10.0/24\n`;
    const titles = diagramTitles(source, { ipPlans: [plan()] });
    expect(titles.nodes.get("Core")).toEqual([
      "VLAN 10 · Users",
      "VRF: CORP · Purpose: Users · Status: Active",
      "Subnets: 10.20.10.0/24",
      "",
      "10.20.10.0/24 · Users",
      "VRF: CORP · VLAN: 10 · Status: Active",
      "Gateway: 10.20.10.1 · DHCP: 10.20.10.100-10.20.10.200 · DHCP server: 10.0.5.10",
    ]);
    expect(titles.links.size).toBe(0);
  });

  it("marks a tag no linked plan defines", () => {
    const source = `${FLOW}  %% nerdgram:tag Dist vlan:99 subnet:192.0.2.0/24\n`;
    const titles = diagramTitles(source, { ipPlans: [plan()] });
    expect(titles.nodes.get("Dist")).toEqual([`VLAN 99 · ${TITLE_NOT_IN_PLAN}`, "", `192.0.2.0/24 · ${TITLE_NOT_IN_PLAN}`]);
  });

  it("describes a wide VLAN range in part and counts the rest", () => {
    const source = `${FLOW}  %% nerdgram:tag Core>Dist#0 vlan:100-120\n`;
    const lines = diagramTitles(source, { ipPlans: [plan()] }).links.get("Core>Dist#0") ?? [];
    expect(lines.filter((line) => line.startsWith("VLAN "))).toHaveLength(TITLE_VLAN_LIMIT);
    expect(lines.at(-1)).toBe(`+${21 - TITLE_VLAN_LIMIT} more VLANs`);
  });

  it("describes cable runs, trunks, and circuits on links", () => {
    const source = `${FLOW}  %% nerdgram:tag Core>Dist#0 cable:b1-02-r3-p1-12 cable:TRUNK-A cable:GONE-1\n  %% nerdgram:tag Dist>WAN#0 circuit:EXA-200 circuit:EXA-999\n`;
    const titles = diagramTitles(source, { cableMaps: [cables()], circuitInventories: [circuits()], today: TODAY });
    expect(titles.links.get("Core>Dist#0")).toEqual([
      "Cable B1-02-R3-P1-12",
      "OS2 · LC · 30 m · Status: Installed",
      "A: rack R3 P1 port 12 → Z: rack R7 P2 port 4",
      "",
      "Fiber trunk TRUNK-A",
      "OM4 · 120 m · Strands: 24",
      "MDF-P1 → IDF2-P1",
      "",
      `Cable GONE-1 · ${TITLE_NOT_IN_CABLE_MAP}`,
    ]);
    expect(titles.links.get("Dist>WAN#0")).toEqual([
      "Circuit EXA-200",
      "Example Fiber · DIA · 500 Mbps · Status: Active",
      "A: HQ edge-1 port Gi0/0 → Z: Carrier POP",
      "Contract end: 2027-01-15",
      "⚠ ends 2027-01-15",
      "",
      `Circuit EXA-999 · ${TITLE_NOT_IN_INVENTORY}`,
    ]);
  });

  it("adds nothing for a kind with no linked documents, while loading, or for a diagram that is not a flowchart", () => {
    const source = `${FLOW}  %% nerdgram:tag Core vlan:10\n  %% nerdgram:tag Core>Dist#0 cable:TRUNK-A\n`;
    expect(diagramTitles(source, {}).nodes.size).toBe(0);
    const ipOnly = diagramTitles(source, { ipPlans: [plan()], cableMaps: null });
    expect(ipOnly.nodes.has("Core")).toBe(true);
    expect(ipOnly.links.size).toBe(0);
    expect(diagramTitles("sequenceDiagram\n  A->>B: hi\n", { ipPlans: [plan()] }).nodes.size).toBe(0);
  });

  it("caps the lines one element holds", () => {
    const ids = Array.from({ length: 30 }, (_, index) => `cable:C-${index}`).join(" ");
    const lines = diagramTitles(`${FLOW}  %% nerdgram:tag Core>Dist#0 ${ids}\n`, { cableMaps: [cables()] }).links.get("Core>Dist#0") ?? [];
    expect(lines).toHaveLength(TITLE_LINE_LIMIT);
    expect(lines.at(-1)).toMatch(/^\+\d+ more lines$/);
    expect(titleText(["a", "b"])).toBe("a\nb");
  });
});

describe("write labels into the file", () => {
  const head = "---\nnerdgram:\n  layers: true\n  ipLabels:\n    names: true\n  ipPlans:\n    - Plans/Lab.ipplan.json\n---\n";

  it("writes the labels in, removes the label settings, and keeps links, layers, and tags", () => {
    const source = `${head}flowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:10\n`;
    const baked = bakeDiagramLabels(source, { ipPlans: [plan()] });
    expect(baked.ok).toBe(true);
    if (!baked.ok) return;
    expect(baked.changed).toBe(true);
    expect(baked.source).toContain('A["A<br/>VLAN 10 Users"]');
    const parsed = parseDiagram(baked.source);
    expect(parsed.ipLabels).toBeNull();
    expect(parsed.layers).toBe(true);
    expect(parsed.ipPlans).toEqual(["Plans/Lab.ipplan.json"]);
    expect(baked.source).toContain("%% nerdgram:tag A vlan:10");
    // Baking again adds nothing: the setting is gone.
    const again = bakeDiagramLabels(baked.source, { ipPlans: [plan()] });
    expect(again.ok && again.source).toBe(baked.source);
  });

  it("leaves a diagram with no label setting unchanged", () => {
    const source = "flowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:10\n";
    expect(bakeDiagramLabels(source, { ipPlans: [plan()] })).toEqual({ ok: true, source, changed: false });
  });

  describe("on the server", () => {
    let cleanup = async () => {};

    beforeEach(async () => {
      cleanup = (await makeTempDataDir()).cleanup;
    });

    afterEach(async () => {
      await cleanup();
    });

    it("reads the linked plans", async () => {
      await writeIpPlan("Plans/Lab.ipplan.json", plan());
      const source = `${head}flowchart LR\n  A\n  %% nerdgram:tag A vlan:10\n`;
      const baked = await sourceWithBakedLabels(source);
      expect(baked).toContain('A["A<br/>VLAN 10 Users"]');
      expect(parseDiagram(baked).ipLabels).toBeNull();
    });
  });
});
