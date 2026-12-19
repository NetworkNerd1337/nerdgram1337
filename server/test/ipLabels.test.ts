import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { flowchartStatements } from "../src/diagramLint.js";
import { applyDiagramPatch, parseDiagram } from "../src/frontMatter.js";
import {
  applyIpLabels,
  isPointToPoint,
  planIpLabels,
  vlanRangeText,
  withIpLabels,
} from "../src/ipplans/diagramLabels.js";
import { writeIpPlan } from "../src/ipplans/store.js";
import { sourceWithDiagramLabels } from "../src/diagramLabelSource.js";
import { makeTempDataDir } from "./helpers.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../src/ipplans/model.js";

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
    vlan("v1", { vlanId: "10", name: "Users", vrf: "CORP" }),
    vlan("v2", { vlanId: "11", name: "Printers", vrf: "CORP" }),
    vlan("v3", { vlanId: "12", name: "Cameras", vrf: "CORP" }),
    vlan("v4", { vlanId: "20", name: "Voice", vrf: "CORP" }),
    vlan("v5", { vlanId: "50", name: "Guest", vrf: "GUEST" }),
  ];
  doc.subnets = [
    subnet("s1", { prefix: "10.20.10.0/24", name: "Users", vlan: "10", vrf: "CORP" }),
    subnet("s2", { prefix: "10.0.0.0/31", name: "Core to Dist", purpose: "Point-to-point", vrf: "CORP" }),
    subnet("s3", { prefix: "10.0.1.0/29", name: "Edge transit", purpose: "Transit" }),
  ];
  return doc;
}

const HEAD = "---\nnerdgram:\n  layers: true\n  ipLabels: true\n---\n";

describe("ipLabels setting", () => {
  it("reads true as the defaults and an object as options", () => {
    expect(parseDiagram(`${HEAD}flowchart LR\n  A --> B\n`).ipLabels).toEqual({ names: false, vrf: false, links: true });
    expect(parseDiagram("---\nnerdgram:\n  ipLabels:\n    names: true\n---\nflowchart LR\n").ipLabels).toEqual({ names: true, vrf: false, links: true });
    expect(parseDiagram("flowchart LR\n  A --> B\n").ipLabels).toBeNull();
  });

  it("writes true for the defaults, only the changed keys otherwise, and removes the key when off", () => {
    const on = applyDiagramPatch("flowchart LR\n  A --> B\n", { ipLabels: { names: false, vrf: false, links: true } });
    expect(on.source).toContain("ipLabels: true");
    const custom = applyDiagramPatch(on.source, { ipLabels: { names: true, vrf: true, links: true } });
    expect(parseDiagram(custom.source).ipLabels).toEqual({ names: true, vrf: true, links: true });
    expect(custom.source).toMatch(/ipLabels:\n\s+names: true\n\s+vrf: true/);
    expect(custom.source).not.toContain("links:");
    const off = applyDiagramPatch(custom.source, { ipLabels: null });
    expect(off.source).not.toContain("ipLabels");
    expect(off.source).toContain("flowchart LR\n  A --> B\n");
  });
});

describe("placement rules", () => {
  it("puts a shared point-to-point subnet on the link and not on either node", () => {
    const source = `${HEAD}flowchart LR\n  Core --> Dist\n  %% nerdgram:tag Core subnet:10.0.0.0/31\n  %% nerdgram:tag Dist subnet:10.0.0.0/31\n`;
    const labels = planIpLabels(source, [plan()]);
    expect(labels.links.get("Core>Dist#0")).toEqual(["10.0.0.0/31"]);
    expect(labels.nodes.has("Core")).toBe(false);
    expect(labels.nodes.has("Dist")).toBe(false);
  });

  it("keeps a shared LAN subnet on its nodes, because it is not the link's addressing", () => {
    const source = `${HEAD}flowchart LR\n  Core --> Access\n  %% nerdgram:tag Core subnet:10.20.10.0/24\n  %% nerdgram:tag Access subnet:10.20.10.0/24\n`;
    const labels = planIpLabels(source, [plan()]);
    expect(labels.links.size).toBe(0);
    expect(labels.nodes.get("Core")).toEqual(["10.20.10.0/24"]);
    expect(labels.nodes.get("Access")).toEqual(["10.20.10.0/24"]);
  });

  it("puts shared VLANs on the link as ranges and leaves each node its own", () => {
    const source = `${HEAD}flowchart LR\n  Dist --> Access\n  %% nerdgram:tag Dist vlan:10-12,20,50\n  %% nerdgram:tag Access vlan:10-12,20\n`;
    const labels = planIpLabels(source, [plan()]);
    expect(labels.links.get("Dist>Access#0")).toEqual(["VLAN 10-12, 20"]);
    expect(labels.nodes.get("Dist")).toEqual(["VLAN 50"]);
    expect(labels.nodes.has("Access")).toBe(false);
  });

  it("always puts a link's own tags on the link", () => {
    const source = `${HEAD}flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 subnet:10.20.10.0/24 vlan:10\n`;
    expect(planIpLabels(source, [plan()]).links.get("A>B#0")).toEqual(["VLAN 10 · 10.20.10.0/24"]);
  });

  it("draws VLANs and leaves out subnets for the Switching lens", () => {
    const source = `${HEAD}flowchart LR\n  A --> B\n  %% nerdgram:tag A>B#0 subnet:10.20.10.0/24 vlan:10\n  %% nerdgram:tag B subnet:10.20.11.0/24\n`;
    const labels = planIpLabels(source, [plan()], undefined, "vlans");
    expect(labels.links.get("A>B#0")).toEqual(["VLAN 10"]);
    expect(labels.nodes.has("B")).toBe(false);
  });

  it("moves nothing with links off", () => {
    const source = `${HEAD}flowchart LR\n  Core --> Dist\n  %% nerdgram:tag Core subnet:10.0.0.0/31 vlan:10\n  %% nerdgram:tag Dist subnet:10.0.0.0/31 vlan:10\n`;
    const labels = planIpLabels(source, [plan()], { names: false, vrf: false, links: false });
    expect(labels.links.size).toBe(0);
    expect(labels.nodes.get("Core")).toEqual(["VLAN 10 · 10.0.0.0/31"]);
  });

  it("adds names and VRFs when asked, grouping VLANs by VRF", () => {
    const source = `${HEAD}flowchart LR\n  A\n  %% nerdgram:tag A vlan:10,50\n  %% nerdgram:tag B subnet:10.20.10.0/24\n  B\n`;
    const labels = planIpLabels(source, [plan()], { names: true, vrf: true, links: true });
    expect(labels.nodes.get("A")).toEqual(["CORP: VLAN 10 Users", "GUEST: VLAN 50 Guest"]);
    expect(labels.nodes.get("B")).toEqual(["CORP: 10.20.10.0/24 Users"]);
  });

  it("caps a label at two lines and counts the rest", () => {
    const source = `${HEAD}flowchart LR\n  A\n  %% nerdgram:tag A vlan:10 subnet:10.20.10.0/24 subnet:10.0.0.0/31 subnet:10.0.1.0/29 subnet:10.9.0.0/24 subnet:10.9.1.0/24\n`;
    const lines = planIpLabels(source, [plan()]).nodes.get("A") ?? [];
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/\+\d+ more$/);
  });

  it("shows tag values that no linked plan lists", () => {
    const source = `${HEAD}flowchart LR\n  A\n  %% nerdgram:tag A vlan:999\n`;
    expect(planIpLabels(source, []).nodes.get("A")).toEqual(["VLAN 999"]);
  });
});

describe("helpers", () => {
  it("compacts VLAN ranges", () => {
    expect(vlanRangeText([20, 10, 11, 12, 30, 31])).toBe("10-12, 20, 30, 31");
    expect(vlanRangeText([])).toBe("");
  });

  it("knows point-to-point subnets by purpose or size", () => {
    expect(isPointToPoint("10.0.0.0/31")).toBe(true);
    expect(isPointToPoint("10.0.0.0/30")).toBe(true);
    expect(isPointToPoint("10.0.0.0/29")).toBe(false);
    expect(isPointToPoint("10.0.0.0/29", { purpose: "Transit" })).toBe(true);
    expect(isPointToPoint("2001:db8::/127")).toBe(true);
    expect(isPointToPoint("2001:db8::/64")).toBe(false);
  });
});

describe("source transform", () => {
  it("adds lines under quoted, unquoted, and shaped labels and keeps each shape", () => {
    const source = `${HEAD}flowchart LR\n  A[Core 1] --> B((Dist))\n  C["Access"] --> D[(Store)]\n  %% nerdgram:tag A vlan:50\n  %% nerdgram:tag B vlan:51\n  %% nerdgram:tag C vlan:52\n  %% nerdgram:tag D vlan:53\n`;
    const out = applyIpLabels(source, [plan()]);
    expect(out).toContain('A["Core 1<br/>VLAN 50"]');
    expect(out).toContain('B(("Dist<br/>VLAN 51"))');
    expect(out).toContain('C["Access<br/>VLAN 52"]');
    expect(out).toContain('D[("Store<br/>VLAN 53")]');
  });

  it("gives a bare node a label with its id at its first mention", () => {
    const source = `${HEAD}flowchart LR\n  A --> B\n  B --> C\n  %% nerdgram:tag B vlan:50\n`;
    const out = applyIpLabels(source, [plan()]);
    expect(out).toContain('A --> B["B<br/>VLAN 50"]\n  B --> C');
  });

  it("labels a plain link, keeps an existing pipe label, and converts inline text", () => {
    const source = `${HEAD}flowchart LR\n  A --> B\n  B -->|"Gi0/1 ↔ Gi0/2"| C\n  C -- uplink --> D\n  D ---|plain| E\n  %% nerdgram:tag A>B#0 vlan:10\n  %% nerdgram:tag B>C#0 vlan:11\n  %% nerdgram:tag C>D#0 vlan:12\n  %% nerdgram:tag D>E#0 vlan:20\n`;
    const out = applyIpLabels(source, [plan()]);
    expect(out).toContain('A -->|"VLAN 10"| B');
    expect(out).toContain('B -->|"Gi0/1 ↔ Gi0/2<br/>VLAN 11"| C');
    expect(out).toContain('C -->|"uplink<br/>VLAN 12"| D');
    expect(out).toContain('D ---|"plain<br/>VLAN 20"| E');
  });

  it("labels each link of a chain and skips a statement that joins nodes with &", () => {
    const source = `${HEAD}flowchart LR\n  A --> B --> C\n  A & B --> D\n  %% nerdgram:tag A>B#0 vlan:10\n  %% nerdgram:tag B>C#0 vlan:11\n  %% nerdgram:tag A>D#0 vlan:12\n`;
    const out = applyIpLabels(source, [plan()]);
    expect(out).toContain('A -->|"VLAN 10"| B -->|"VLAN 11"| C');
    expect(out).toContain("A & B --> D");
  });

  it("numbers repeated links between the same pair like link tags", () => {
    const source = `${HEAD}flowchart LR\n  A --> B\n  A --> B\n  %% nerdgram:tag A>B#1 vlan:20\n`;
    const out = applyIpLabels(source, [plan()]);
    expect(out).toContain('  A --> B\n  A -->|"VLAN 20"| B');
  });

  it("escapes plan names and leaves classes, edge ids, and metadata shapes working", () => {
    const named = plan();
    const first = named.vlans[0];
    if (first) first.name = 'Lab "A" <one|two>';
    const source = `---\nnerdgram:\n  ipLabels:\n    names: true\n---\nflowchart LR\n  A:::hot --> B@{ shape: cyl, label: "Store" }\n  B e1@--> C\n  %% nerdgram:tag A vlan:10\n  %% nerdgram:tag B vlan:20\n  %% nerdgram:tag B>C#0 vlan:50\n`;
    const out = withIpLabels(source, [named]);
    expect(out).toContain('A["A<br/>VLAN 10 Lab #quot;A#quot; #lt;one#124;two#gt;"]:::hot');
    expect(out).toContain('B@{ shape: cyl, label: "Store<br/>VLAN 20 Voice" }');
    expect(out).toContain('B e1@-->|"VLAN 50 Guest"| C');
  });

  it("adds lines inside a Markdown string label", () => {
    const source = `${HEAD}flowchart LR\n  A["\`**Core**\`"]\n  %% nerdgram:tag A vlan:10\n`;
    expect(applyIpLabels(source, [plan()])).toContain('A["`**Core**\nVLAN 10`"]');
  });

  it("returns the source unchanged when labels are off, nothing is tagged, or it is not a flowchart", () => {
    const off = "flowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:10\n";
    expect(withIpLabels(off, [plan()])).toBe(off);
    const untagged = `${HEAD}flowchart LR\n  A --> B\n`;
    expect(withIpLabels(untagged, [plan()])).toBe(untagged);
    const sequence = `${HEAD}sequenceDiagram\n  A->>B: hi\n`;
    expect(withIpLabels(sequence, [plan()])).toBe(sequence);
  });

  it("keeps every node id and link, so layer views still match the drawing", () => {
    const source = `${HEAD}flowchart LR\n  A[One] --> B\n  B --> C\n  %% nerdgram:tag A vlan:10\n  %% nerdgram:tag B vlan:10\n  %% nerdgram:tag C subnet:10.0.0.0/31\n`;
    const before = flowchartStatements(source) ?? [];
    const after = flowchartStatements(applyIpLabels(source, [plan()])) ?? [];
    const shape = (list: typeof before) => list.map((statement) => statement.groups.map((group) => group.map((node) => node.id)));
    expect(shape(after)).toEqual(shape(before));
  });
});

describe("server renders", () => {
  let cleanup = async () => {};

  beforeEach(async () => {
    cleanup = (await makeTempDataDir()).cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("reads the linked plans and skips a plan that is missing", async () => {
    await writeIpPlan("Plans/Lab.ipplan.json", plan());
    const head = "---\nnerdgram:\n  ipLabels:\n    names: true\n  ipPlans:\n    - Plans/Lab.ipplan.json\n    - Plans/Gone.ipplan.json\n---\n";
    const source = `${head}flowchart LR\n  A\n  %% nerdgram:tag A vlan:10\n`;
    expect(await sourceWithDiagramLabels(source)).toContain('A["A<br/>VLAN 10 Users"]');
    const off = source.replace("  ipLabels:\n    names: true\n", "");
    expect(await sourceWithDiagramLabels(off)).toBe(off);
  });
});
