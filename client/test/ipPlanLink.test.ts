import { describe, expect, it } from "vitest";
import {
  ipPlanCountsByFolder,
  ipPlanMatchReason,
  ipPlanRenameMessage,
  ipPlanRenameTarget,
  ipPlanSectionStorageKey,
  ipPlanTagSections,
  ipPlansMatching,
} from "../src/lib/ipPlanLibrary";
import {
  addPlanTags,
  checkPlanTags,
  linkPlanInSource,
  orderPlansForDiagram,
  planChoices,
  planMatchesQuery,
  planNames,
  planValues,
  removePlanTags,
  tagTargets,
  unlinkPlanInSource,
  valuesOnlyIn,
  type LinkedPlanState,
} from "../src/lib/ipPlanLink";
import { libraryEditHref } from "../src/lib/circuitPaths";
import { ipPlanEditHref, nextFreeIpPlanPath } from "../src/lib/ipPlanPaths";
import { folderCountLabel } from "../src/lib/diagramLabel";
import { selectionBreakdown, selectionCounts } from "../src/lib/dashboardSelection";
import { choiceAvailable } from "../src/lib/layerPreview";
import { displayName } from "../src/lib/paths";
import { applyDiagramPatch, DEFAULT_IP_LABELS, parseDiagram } from "../src/lib/frontMatter";
import { layerChoices, parseElementTags } from "../../server/src/diagramLayers.ts";
import { blankRow, emptyIpPlan, type IpPlanSubnet, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import type { IpPlanIndex } from "../src/hooks/useWorkspace";
import type { IpPlanListItem } from "../src/api";

function item(path: string, tags: string[] = [], extra: Partial<IpPlanIndex> = {}): IpPlanIndex {
  return {
    path,
    name: displayName(path),
    mtimeMs: 1,
    subnets: 0,
    vlans: 0,
    site: "",
    owner: "",
    subnetNames: [],
    vlanNames: [],
    preview: "",
    tags,
    ...extra,
  };
}

/** A synthetic plan. Names and prefixes are documentation ranges. */
function plan() {
  const doc = emptyIpPlan("Lab campus");
  doc.vlans = [
    { ...(blankRow("vlans", "v2") as IpPlanVlan), vlanId: "20", name: "Voice" },
    { ...(blankRow("vlans", "v1") as IpPlanVlan), vlanId: "10", name: "Users", vrf: "CORP" },
    { ...(blankRow("vlans", "v3") as IpPlanVlan), vlanId: "", name: "Blank" },
  ];
  doc.subnets = [
    { ...(blankRow("subnets", "s1") as IpPlanSubnet), prefix: "192.0.2.0/24", name: "Users", vlan: "10" },
    { ...(blankRow("subnets", "s2") as IpPlanSubnet), prefix: "2001:DB8:10::/64", name: "Users v6" },
  ];
  return doc;
}

const DIAGRAM = ["flowchart LR", "  core --> access", "  core --> access", "  access --> host", ""].join("\n");
const FACTS = {
  kind: "flowchart" as const,
  nodes: [
    { id: "core", label: "Core switch" },
    { id: "access", label: null },
    { id: "host", label: "host" },
  ],
  edges: [
    { from: "core", to: "access" },
    { from: "core", to: "access" },
    { from: "access", to: "host" },
  ],
};

describe("IP and VLAN plan library", () => {
  it("renames with the plan extension and refuses other document types", () => {
    expect(ipPlanRenameTarget("Campus")).toBe("Campus.ipplan.json");
    expect(ipPlanRenameTarget("Campus.ipplan.json")).toBe("Campus.ipplan.json");
    expect(ipPlanRenameMessage("Campus.mmd")).toBe("IP and VLAN plans are not .mmd files.");
    expect(ipPlanRenameMessage("Campus.racks.json")).toBe("IP and VLAN plans are not rack elevations.");
    expect(ipPlanRenameMessage("Sites/Campus")).toBe("Type a file name, not a folder path.");
    expect(ipPlanRenameMessage(" ")).toBe("Name is required");
    expect(displayName("Sites/Campus.ipplan.json")).toBe("Campus");
  });

  it("counts, matches, and sections plans", () => {
    const counts = ipPlanCountsByFolder([{ path: "Sites/A.ipplan.json" }, { path: "Sites/B.ipplan.json" }, { path: "C.ipplan.json" }]);
    expect(counts.get("Sites")).toBe(2);
    expect(counts.get("")).toBe(1);
    const entry = item("Sites/Campus.ipplan.json", ["dc"], { site: "LAB1", subnetNames: ["Printers"], vlanNames: ["Voice"] });
    expect(ipPlanMatchReason(entry, "lab1")?.label).toBe("Site");
    expect(ipPlanMatchReason(entry, "printers")?.label).toBe("Subnet");
    expect(ipPlanMatchReason(entry, "voice")?.label).toBe("VLAN");
    expect(ipPlanMatchReason(entry, "voice", true)).toBeNull();
    expect(ipPlansMatching([entry, item("Other.ipplan.json")], "printers").map((plan) => plan.path)).toEqual(["Sites/Campus.ipplan.json"]);
    const sections = ipPlanTagSections([item("z.ipplan.json"), item("a.ipplan.json", ["core"])]);
    expect(sections.map((section) => section.title)).toEqual(["core", "Untagged"]);
    expect(ipPlanSectionStorageKey({ title: "Untagged", untagged: true })).toBe("nerdgram.ipPlanStart.untagged");
  });

  it("opens plans in their own editor and names them in counts", () => {
    expect(nextFreeIpPlanPath("Sites", "Campus", ["Sites/Campus.ipplan.json"])).toBe("Sites/Campus 2.ipplan.json");
    expect(libraryEditHref("Sites/Campus.ipplan.json")).toBe(ipPlanEditHref("Sites/Campus.ipplan.json"));
    expect(ipPlanEditHref("Sites/Campus.ipplan.json")).toBe("/tools/ipplans/edit/Sites/Campus.ipplan.json");
    const folder = { name: "Sites", path: "Sites", type: "folder" as const, children: [] };
    expect(folderCountLabel(folder, 0, 0, 0, 0, 2)).toContain("2 IP plans");
    const counts = selectionCounts([
      { path: "a.ipplan.json", kind: "ipplans" },
      { path: "b.mmd", kind: "diagram" },
    ]);
    expect(selectionBreakdown(counts)).toBe("1 diagram, 1 IP plan");
  });
});

describe("Add from IP plan", () => {
  it("lists the plan's VLANs and subnets in order, without blanks", () => {
    const choices = planChoices(plan());
    expect(choices.vlans.map((vlan) => vlan.id)).toEqual([10, 20]);
    expect(choices.vlans[0]?.detail).toBe("Users · VRF CORP");
    expect(choices.subnets.map((subnet) => subnet.prefix)).toEqual(["192.0.2.0/24", "2001:db8:10::/64"]);
    expect(choices.subnets[0]?.detail).toBe("Users · VLAN 10");
  });

  it("puts linked plans first and searches names, sites, and value names", () => {
    const list: IpPlanListItem[] = [
      { path: "b.ipplan.json", name: "Beta", mtimeMs: 1, subnets: 0, vlans: 0, site: "", owner: "", subnetNames: [], vlanNames: ["Voice"] },
      { path: "a.ipplan.json", name: "Alpha", mtimeMs: 1, subnets: 0, vlans: 0, site: "LAB1", owner: "", subnetNames: [], vlanNames: [] },
      { path: "Sites/c.ipplan.json", name: "Gamma", mtimeMs: 1, subnets: 0, vlans: 0, site: "", owner: "", subnetNames: [], vlanNames: [] },
    ];
    const ordered = orderPlansForDiagram(list, ["/Sites/c.ipplan.json"]);
    expect(ordered.linked.map((entry) => entry.name)).toEqual(["Gamma"]);
    expect(ordered.other.map((entry) => entry.name)).toEqual(["Alpha", "Beta"]);
    expect(planMatchesQuery(list[0]!, "voice")).toBe(true);
    expect(planMatchesQuery(list[1]!, "lab1")).toBe(true);
    expect(planMatchesQuery(list[1]!, "voice")).toBe(false);
  });

  it("offers each node and each parallel link as a target", () => {
    const targets = tagTargets(FACTS);
    expect(targets.map((target) => target.ref)).toEqual(["core", "access", "host", "core>access#0", "core>access#1", "access>host#0"]);
    expect(targets[0]?.label).toBe("Core switch (core)");
    expect(targets[2]?.label).toBe("host");
    expect(targets[4]?.label).toBe("core → access (link 2)");
    expect(tagTargets({ kind: "sequence", nodes: [], edges: [] })).toEqual([]);
  });

  it("adds tags on new lines, merges VLAN IDs, and skips values already there", () => {
    const first = addPlanTags(DIAGRAM, ["core", "core>access#1"], { vlans: [10, 11, 12], subnets: ["192.0.2.0/24"] });
    expect(first.added).toBe(8);
    expect(first.source).toContain("  %% nerdgram:tag core vlan:10-12 subnet:192.0.2.0/24");
    expect(first.source).toContain("  %% nerdgram:tag core>access#1 vlan:10-12 subnet:192.0.2.0/24");
    const tags = parseElementTags(first.source);
    expect(tags.links.get("core>access#1")).toEqual(["vlan:10-12", "subnet:192.0.2.0/24"]);
    const again = addPlanTags(first.source, ["core"], { vlans: [10, 20], subnets: ["192.0.2.0/24", "2001:db8:10::/64"] });
    expect(again.added).toBe(2);
    expect(again.source).toContain("%% nerdgram:tag core vlan:10-12 subnet:192.0.2.0/24 vlan:20 subnet:2001:db8:10::/64");
    expect(addPlanTags(again.source, ["core"], { vlans: [11], subnets: ["192.0.2.0/24"] }).added).toBe(0);
  });

  it("links the plan, turns layers on, and the new views are available", () => {
    const tagged = addPlanTags(DIAGRAM, ["access"], { vlans: [20], subnets: ["2001:db8:10::/64"] }).source;
    const linked = linkPlanInSource(tagged, "Sites/Campus.ipplan.json");
    const parsed = parseDiagram(linked);
    expect(parsed.ipPlans).toEqual(["Sites/Campus.ipplan.json"]);
    expect(parsed.layers).toBe(true);
    expect(linkPlanInSource(linked, "Sites/Campus.ipplan.json")).toBe(linked);
    const catalog = layerChoices(parseElementTags(linked));
    expect(choiceAvailable({ kind: "subnet", prefix: "2001:DB8:10::/64" }, catalog)).toBe(true);
    expect(choiceAvailable({ kind: "vlan", id: 20 }, catalog)).toBe(true);
    const unlinked = unlinkPlanInSource(linked, "Sites/Campus.ipplan.json");
    expect(parseDiagram(unlinked).ipPlans).toEqual([]);
    expect(unlinked).toContain("%% nerdgram:tag access vlan:20");
  });

  it("turns IP labels off with the last plan, and keeps them while another plan stays linked", () => {
    const two = linkPlanInSource(linkPlanInSource(DIAGRAM, "Sites/Campus.ipplan.json"), "Sites/Branch.ipplan.json");
    const labeled = applyDiagramPatch(two, { ipLabels: DEFAULT_IP_LABELS });
    expect(labeled.ok).toBe(true);
    const source = labeled.ok ? labeled.source : two;
    expect(parseDiagram(source).ipLabels).not.toBeNull();
    const one = unlinkPlanInSource(source, "Sites/Campus.ipplan.json");
    expect(parseDiagram(one).ipPlans).toEqual(["Sites/Branch.ipplan.json"]);
    expect(parseDiagram(one).ipLabels).not.toBeNull();
    const none = unlinkPlanInSource(one, "Sites/Branch.ipplan.json");
    expect(parseDiagram(none).ipPlans).toEqual([]);
    expect(parseDiagram(none).ipLabels).toBeNull();
    expect(none).not.toContain("ipLabels");
    expect(parseDiagram(none).layers).toBe(true);
  });

  it("unlinking takes out every VLAN and subnet the plan added and keeps everything else", () => {
    const source = [
      "---",
      "nerdgram:",
      "  layers: true",
      "  ipPlans:",
      "    - Sites/Campus.ipplan.json",
      "---",
      "flowchart LR",
      "  core --> access",
      "  core --> access",
      "  access --> host",
      "  %% nerdgram:tag core l2 vlan:10-12,20 subnet:192.0.2.0/24 subnet:2001:db8:10::/64",
      "  %% nerdgram:tag access vlan:10 subnet:198.51.100.0/24",
      "  %% nerdgram:tag core>access#0 vlan:20",
      "  %% nerdgram:tag host l3",
      "",
    ].join("\n");
    const values = planValues(plan());
    const result = removePlanTags(unlinkPlanInSource(source, "Sites/Campus.ipplan.json"), values);
    const parsed = parseDiagram(result.source);
    expect(parsed.ipPlans).toEqual([]);
    expect(parsed.layers).toBe(true);
    expect(result.source).not.toContain("ipPlans");
    // VLAN 11 and 12 are not in the plan, so the range keeps them. Layer tags and hand-typed values stay.
    expect(result.source).toContain("  %% nerdgram:tag core l2 vlan:11,12\n");
    expect(result.source).toContain("  %% nerdgram:tag access subnet:198.51.100.0/24\n");
    expect(result.source).not.toContain("core>access#0");
    expect(result.source).toContain("  %% nerdgram:tag host l3\n");
    // Nothing the plan defines is left on any node or link.
    const tags = parseElementTags(result.source);
    const left = [...tags.nodes.values(), ...tags.links.values()].flat();
    expect(left.some((tag) => /vlan:(10|20)\b/.test(tag) || tag.includes("192.0.2.0/24") || tag.toLowerCase().includes("2001:db8:10::/64"))).toBe(false);
    expect(result.removed).toBe(6);
    expect(result.elements).toBe(3);
  });

  it("keeps values another linked plan still defines, and leaves the source alone when nothing matches", () => {
    const other = emptyIpPlan("Branch");
    other.vlans = [{ ...(blankRow("vlans", "o1") as IpPlanVlan), vlanId: "20", name: "Voice" }];
    const only = valuesOnlyIn(plan(), [other]);
    expect([...only.vlans]).toEqual([10]);
    expect([...only.subnets].sort()).toEqual(["192.0.2.0/24", "2001:db8:10::/64"]);
    const source = "flowchart LR\n  a --> b\n  %% nerdgram:tag a vlan:10,20\n";
    expect(removePlanTags(source, only).source).toBe("flowchart LR\n  a --> b\n  %% nerdgram:tag a vlan:20\n");
    const untouched = "flowchart LR\r\n  a --> b\r\n  %% nerdgram:tag a vlan:30\r\n";
    expect(removePlanTags(untouched, only)).toEqual({ source: untouched, removed: 0, elements: 0 });
  });

  it("checks tags against linked plans and names values for the picker", () => {
    const source = linkPlanInSource(addPlanTags(DIAGRAM, ["core"], { vlans: [10, 99], subnets: ["198.51.100.0/24"] }).source, "a.ipplan.json");
    const ready: LinkedPlanState[] = [{ path: "a.ipplan.json", status: "ready", document: plan() }];
    expect(checkPlanTags(source, ready)).toEqual({ missing: [], unknownVlans: [99], unknownSubnets: ["198.51.100.0/24"] });
    expect(checkPlanTags(source, [...ready, { path: "b.ipplan.json", status: "loading" }]).unknownVlans).toEqual([]);
    expect(checkPlanTags(source, [{ path: "gone.ipplan.json", status: "missing" }])).toEqual({
      missing: ["gone.ipplan.json"],
      unknownVlans: [],
      unknownSubnets: [],
    });
    const names = planNames(ready);
    expect(names.vlans.get(10)).toBe("Users");
    expect(names.subnets.get("2001:db8:10::/64")).toBe("Users v6");
  });
});
