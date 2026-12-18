import { describe, expect, it, vi } from "vitest";
import { blankRow, emptyIpPlan, type IpPlanVlan } from "../../server/src/ipplans/model.ts";

const plan = emptyIpPlan("Lab campus");
plan.vlans = [{ ...(blankRow("vlans", "v1") as IpPlanVlan), vlanId: "10", name: "Users" }];
const reads: string[] = [];

vi.mock("../src/api", async () => {
  const actual = await vi.importActual<typeof import("../src/api")>("../src/api");
  return {
    ...actual,
    api: {
      ...actual.api,
      readIpPlan: async (path: string) => {
        reads.push(path);
        if (path !== "Lab.ipplan.json") throw new Error("missing");
        return { path, hash: "h", document: plan };
      },
    },
  };
});

const { ipLabelPlanPaths, labeledSource, loadLabeledSource } = await import("../src/lib/ipLabels");
const { linksBetween } = await import("../src/lib/ipPlanLink");

const HEAD = "---\nnerdgram:\n  ipLabels:\n    names: true\n  ipPlans:\n    - Lab.ipplan.json\n    - Gone.ipplan.json\n---\n";
const SOURCE = `${HEAD}flowchart LR\n  A --> B\n  %% nerdgram:tag A vlan:10\n`;

describe("IP labels in the client", () => {
  it("draws names from ready plans only and never changes the file text", () => {
    expect(labeledSource(SOURCE, { ipPlans: [{ path: "Lab.ipplan.json", status: "ready", document: plan }] })).toContain('A["A<br/>VLAN 10 Users"]');
    expect(labeledSource(SOURCE, { ipPlans: [{ path: "Lab.ipplan.json", status: "loading" }] })).toContain('A["A<br/>VLAN 10"]');
  });

  it("loads plans for thumbnails only when labels are on, and skips a plan it cannot read", async () => {
    const off = SOURCE.replace("  ipLabels:\n    names: true\n", "");
    expect(ipLabelPlanPaths(off)).toEqual([]);
    expect(await loadLabeledSource(off)).toBe(off);
    expect(reads).toEqual([]);
    expect(await loadLabeledSource(SOURCE)).toContain('A["A<br/>VLAN 10 Users"]');
    expect(reads).toEqual(["Lab.ipplan.json", "Gone.ipplan.json"]);
  });

  it("finds the links between picked nodes that are not picked themselves", () => {
    const targets = [
      { ref: "A", kind: "node" as const, label: "A" },
      { ref: "B", kind: "node" as const, label: "B" },
      { ref: "C", kind: "node" as const, label: "C" },
      { ref: "A>B#0", kind: "link" as const, label: "A → B" },
      { ref: "A>B#1", kind: "link" as const, label: "A → B (link 2)" },
      { ref: "B>C#0", kind: "link" as const, label: "B → C" },
    ];
    expect(linksBetween(targets, new Set(["A", "B"]))).toEqual(["A>B#0", "A>B#1"]);
    expect(linksBetween(targets, new Set(["A", "B", "A>B#1"]))).toEqual(["A>B#0"]);
    expect(linksBetween(targets, new Set(["A"]))).toEqual([]);
  });
});
