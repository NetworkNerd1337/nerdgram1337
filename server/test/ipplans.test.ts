import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { dataFileExtension } from "../src/dataFiles.js";
import {
  choiceId,
  clearLayerTags,
  layerChoices,
  layersLockMessage,
  mapLayerTags,
  parseChoiceId,
  parseElementTags,
  subnetTagPrefix,
} from "../src/diagramLayers.js";
import { applyDiagramPatch, parseDiagram } from "../src/frontMatter.js";
import { listWorkspaceTags } from "../src/tags.js";
import {
  canonicalPrefix,
  formatCount,
  parseIpAddress,
  parsePrefix,
  prefixesOverlap,
  usableRange,
  formatIp,
} from "../src/ipplans/address.js";
import { importIpPlanTable, ipPlanCsvRows, ipPlanImportSummary } from "../src/ipplans/csv.js";
import { diffIpPlanText } from "../src/ipplans/diff.js";
import {
  addRow,
  approveOverlaps,
  approvedOverlapRows,
  deleteRows,
  duplicateRow,
  filterRows,
  ipPlanOverview,
  ipPlanSummary,
  newUnapprovedOverlaps,
  pruneApprovals,
  revokeOverlap,
  subnetFacts,
  subnetOverlaps,
  unapprovedOverlaps,
  updateRow,
  validateIpPlan,
} from "../src/ipplans/grid.js";
import { ipPlanUsage, retagDiagram, vlanTag, withIpPlanRewrites } from "../src/ipplans/links.js";
import {
  IPPLAN_KIND,
  blankRow,
  emptyIpPlan,
  ipPlanFileName,
  isIpPlanPath,
  normalizeIpPlan,
  withPlanField,
  type IpPlanDocument,
  type IpPlanSubnet,
  type IpPlanVlan,
} from "../src/ipplans/model.js";
import { ipPlanPreviewSvg } from "../src/ipplans/preview.js";
import {
  IPPLAN_TEMPLATES,
  IPPLAN_TEMPLATE_CATEGORY,
  ipPlanTemplateById,
  ipPlanTemplateSummary,
  isIpPlanTemplateId,
} from "../src/ipplans/templates.js";
import { makeTempDataDir } from "./helpers.js";

const HOST = "127.0.0.1:8787";
const json = { Host: HOST, "Content-Type": "application/json" };

function app() {
  return createApp({
    mode: "production",
    port: 8787,
    bindHosts: ["127.0.0.1", "::1"],
    allowedHosts: [],
    allowedOrigins: [],
  });
}

function vlan(id: string, fields: Partial<IpPlanVlan>): IpPlanVlan {
  return { ...(blankRow("vlans", id) as IpPlanVlan), ...fields };
}

function subnet(id: string, fields: Partial<IpPlanSubnet>): IpPlanSubnet {
  return { ...(blankRow("subnets", id) as IpPlanSubnet), ...fields };
}

/** A small synthetic plan. Names and addresses are made up. */
function sample(name = "Lab plan"): IpPlanDocument {
  let doc = emptyIpPlan(name);
  doc = withPlanField(doc, "site", "LAB1");
  doc = withPlanField(doc, "ipv4Allocation", "10.20.0.0/16");
  doc = withPlanField(doc, "ipv6Allocation", "2001:db8:20::/48");
  doc.vlans = [
    vlan("v1", { vlanId: "10", name: "Users", purpose: "Users", status: "Active" }),
    vlan("v2", { vlanId: "20", name: "Voice", purpose: "Voice", status: "Active" }),
    vlan("v3", { vlanId: "99", name: "Management", purpose: "Management", status: "Active" }),
  ];
  doc.subnets = [
    subnet("s1", { prefix: "10.20.10.0/24", name: "Users", vlan: "10", gateway: "10.20.10.1", dhcpStart: "10.20.10.100", dhcpEnd: "10.20.10.199", status: "Active" }),
    subnet("s2", { prefix: "10.20.20.0/24", name: "Voice", vlan: "20", gateway: "10.20.20.1", status: "Active" }),
    subnet("s3", { prefix: "10.20.99.0/24", name: "Management", vlan: "99", gateway: "10.20.99.1", status: "Active" }),
    subnet("s4", { prefix: "2001:db8:20:10::/64", name: "Users v6", vlan: "10", status: "Active" }),
  ];
  return doc;
}

describe("IP addresses and prefixes", () => {
  it("parses and formats IPv4 and IPv6", () => {
    expect(parseIpAddress("10.0.0.1")?.family).toBe(4);
    expect(parseIpAddress("10.0.0.256")).toBeNull();
    expect(parseIpAddress("2001:0db8:0000:0000:0000:0000:0000:0001")?.family).toBe(6);
    const v6 = parseIpAddress("2001:db8::1")!;
    expect(formatIp(6, v6.value)).toBe("2001:db8::1");
    expect(canonicalPrefix("2001:DB8:0:0::/64")).toBe("2001:db8::/64");
    expect(canonicalPrefix("10.20.10.5/24")).toBe("10.20.10.0/24");
    expect(parsePrefix("10.20.10.5/24")?.hostBits).toBe(true);
    expect(parsePrefix("10.0.0.0/33")).toBeNull();
    expect(parsePrefix("nope")).toBeNull();
  });

  it("counts usable hosts and finds overlaps", () => {
    const p24 = parsePrefix("10.0.0.0/24")!;
    const range = usableRange(p24);
    expect(formatIp(4, range.first)).toBe("10.0.0.1");
    expect(formatIp(4, range.last)).toBe("10.0.0.254");
    expect(formatIp(4, usableRange(parsePrefix("10.0.0.0/31")!).first)).toBe("10.0.0.0");
    expect(prefixesOverlap(p24, parsePrefix("10.0.0.128/25")!)).toBe(true);
    expect(prefixesOverlap(p24, parsePrefix("10.0.1.0/24")!)).toBe(false);
    expect(prefixesOverlap(p24, parsePrefix("2001:db8::/32")!)).toBe(false);
    expect(formatCount(254n)).toBe("254");
    expect(formatCount(2n ** 64n)).toBe("2^64");
  });
});

describe("IP and VLAN plan model", () => {
  it("recognizes the extension and names files", () => {
    expect(isIpPlanPath("Sites/Lab.ipplan.json")).toBe(true);
    expect(isIpPlanPath("Lab.racks.json")).toBe(false);
    expect(ipPlanFileName("Lab plan")).toBe("Lab plan.ipplan.json");
  });

  it("refuses other documents and cleans what it keeps", () => {
    expect(normalizeIpPlan({ kind: "nerdgram.cablemap" })).toBeNull();
    expect(normalizeIpPlan(null)).toBeNull();
    const kept = normalizeIpPlan({ ...sample(), extra: "x", subnets: [{ id: "s1", prefix: "10.1.0.0/24", bogus: 1 }] })!;
    expect(kept.kind).toBe(IPPLAN_KIND);
    expect(kept.subnets[0]?.prefix).toBe("10.1.0.0/24");
    expect("bogus" in (kept.subnets[0] ?? {})).toBe(false);
  });

  it("draws a card preview that escapes text", () => {
    const svg = ipPlanPreviewSvg({ ...sample("<b>Lab</b>") });
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("<b>");
  });
});

describe("IP and VLAN plan grid helpers", () => {
  it("adds VLANs with the next free ID and subnets after the last one", () => {
    const withVlan = addRow(sample(), "vlans");
    expect(withVlan.vlans.at(-1)?.vlanId).toBe("100");
    const withSubnet = addRow(sample(), "subnets");
    expect(withSubnet.subnets).toHaveLength(5);
  });

  it("carries a VLAN ID change to the subnets that use it", () => {
    const next = updateRow(sample(), "vlans", "v1", "vlanId", "110");
    expect(next.vlans[0]?.vlanId).toBe("110");
    expect(next.subnets.filter((row) => row.vlan === "110")).toHaveLength(2);
    expect(next.subnets.filter((row) => row.vlan === "10")).toHaveLength(0);
  });

  it("duplicates a subnet with a blank prefix, and deletes and filters rows", () => {
    const copied = duplicateRow(sample(), "subnets", "s1");
    expect(copied.subnets).toHaveLength(5);
    expect(copied.subnets[1]?.prefix).toBe("");
    expect(copied.subnets[1]?.name).toBe("Users");
    const removed = deleteRows(sample(), "subnets", ["s1", "s2"]);
    expect(removed.subnets.map((row) => row.id)).toEqual(["s3", "s4"]);
    expect(filterRows("subnets", sample().subnets, "voice").map((row) => row.id)).toEqual(["s2"]);
  });

  it("works out subnet facts", () => {
    const facts = subnetFacts({ prefix: "10.20.10.0/24", dhcpStart: "10.20.10.100", dhcpEnd: "10.20.10.199" });
    expect(facts).toMatchObject({ family: 4, mask: "255.255.255.0", usable: "254", firstUsable: "10.20.10.1", lastUsable: "10.20.10.254", dhcpPool: "100" });
  });

  it("finds overlaps only inside one VRF and one family", () => {
    const doc = sample();
    doc.subnets.push(subnet("s5", { prefix: "10.20.10.128/25", name: "Inside users" }));
    doc.subnets.push(subnet("s6", { prefix: "10.20.20.0/24", vrf: "GUEST", name: "Same prefix, other VRF" }));
    doc.subnets.push(subnet("s7", { prefix: "10.20.20.0/24", vrf: "guest", name: "Same VRF, other case" }));
    const overlaps = subnetOverlaps(doc);
    const pairs = overlaps.map((item) => `${item.vrf}|${item.prefixes.join(" ")}`);
    expect(pairs).toContain("|10.20.10.0/24 10.20.10.128/25");
    expect(pairs.some((pair) => pair.toLowerCase().startsWith("guest|10.20.20.0/24 10.20.20.0/24"))).toBe(true);
    expect(overlaps).toHaveLength(2);
    expect(unapprovedOverlaps(doc)).toHaveLength(2);
  });

  it("approves, revokes, and prunes overlap approvals", () => {
    const before = sample();
    const after = { ...sample(), subnets: [...sample().subnets, subnet("s5", { prefix: "10.20.10.0/25", name: "Overlap" })] };
    const fresh = newUnapprovedOverlaps(before, after);
    expect(fresh).toHaveLength(1);
    const approved = approveOverlaps(after, fresh, "Migration window", new Date("2026-12-01T00:00:00Z"));
    expect(approved.overlapApprovals).toEqual([
      { vrf: "", prefixes: ["10.20.10.0/24", "10.20.10.0/25"], approvedAt: "2026-12-01T00:00:00.000Z", note: "Migration window" },
    ]);
    expect(unapprovedOverlaps(approved)).toEqual([]);
    expect([...approvedOverlapRows(approved).keys()].sort()).toEqual(["s1", "s5"]);
    expect(validateIpPlan(approved).some((warning) => /overlap/i.test(warning.message))).toBe(false);
    // Changing a prefix makes the approval lapse.
    const moved = updateRow(approved, "subnets", "s5", "prefix", "10.20.10.0/26");
    expect(unapprovedOverlaps(moved)).toHaveLength(1);
    expect(pruneApprovals(moved).overlapApprovals).toEqual([]);
    expect(revokeOverlap(approved, fresh[0]!).overlapApprovals).toEqual([]);
  });

  it("has no warnings for a clean plan and warns about mistakes", () => {
    expect(validateIpPlan(sample())).toEqual([]);
    const doc = sample();
    doc.subnets.push(subnet("s5", { prefix: "10.30.0.5/24", vlan: "42", gateway: "10.31.0.1", dhcpStart: "10.30.0.200", dhcpEnd: "10.30.0.100" }));
    doc.vlans.push(vlan("v4", { vlanId: "10", name: "Duplicate" }));
    doc.vlans.push(vlan("v5", { vlanId: "5000", name: "Too big" }));
    const messages = validateIpPlan(doc).map((warning) => warning.message).join("\n");
    expect(messages).toMatch(/host bits/i);
    expect(messages).toMatch(/outside/i);
    expect(messages).toMatch(/VLAN 42/);
    expect(messages).toMatch(/gateway/i);
    expect(messages).toMatch(/DHCP/);
    expect(messages).toMatch(/4094/);
    expect(messages).toMatch(/more than once|duplicate|already/i);
  });

  it("summarizes and nests the plan", () => {
    const summary = ipPlanSummary(sample());
    expect(summary).toMatchObject({ subnets: 4, vlans: 3 });
    const overview = ipPlanOverview(sample());
    expect(overview).toHaveLength(1);
  });
});

describe("IP and VLAN plan CSV and diff", () => {
  it("exports the plan and each table, and imports it back", () => {
    const rows = ipPlanCsvRows(sample());
    const text = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const imported = importIpPlanTable(text, "Copy");
    expect(imported.document.vlans.map((row) => row.vlanId)).toEqual(["10", "20", "99"]);
    expect(imported.document.subnets.map((row) => row.prefix)).toEqual(sample().subnets.map((row) => row.prefix));
    expect(imported.document.fields.site).toBe("LAB1");
    expect(imported.overlaps).toEqual([]);
    expect(ipPlanImportSummary(imported)).toMatch(/4 subnets/);
  });

  it("imports a plain subnet table, adds the VLANs it names, and lists overlaps", () => {
    const text = ["Prefix,Name,VLAN,Gateway", "10.1.0.0/24,A,10,10.1.0.1", "10.1.0.0/25,B,20,10.1.0.1", "10.1.1.0/24,C,10,"].join("\n");
    const imported = importIpPlanTable(text, "Plain");
    expect(imported.document.subnets).toHaveLength(3);
    expect(imported.addedVlans).toBe(2);
    expect(imported.document.vlans.map((row) => row.vlanId)).toEqual(["10", "20"]);
    expect(imported.overlaps).toHaveLength(1);
  });

  it("counts changed rows", () => {
    const before = `${JSON.stringify(sample())}\n`;
    const after = `${JSON.stringify(updateRow(sample(), "subnets", "s2", "gateway", "10.20.20.254"))}\n`;
    const diff = diffIpPlanText(before, after);
    expect(diff.diagramType).toBe("IP and VLAN plan");
    expect(diff.counts.nodesChanged).toBe(1);
  });
});

describe("IP and VLAN plan templates", () => {
  it("lists the templates in their own category, each a valid plan with no warnings", () => {
    expect(IPPLAN_TEMPLATE_CATEGORY).toBe("IP and VLAN plans");
    expect(IPPLAN_TEMPLATES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(IPPLAN_TEMPLATES.map((template) => template.id)).size).toBe(IPPLAN_TEMPLATES.length);
    for (const template of IPPLAN_TEMPLATES) {
      expect(isIpPlanTemplateId(template.id)).toBe(true);
      const doc = ipPlanTemplateById(template.id)!;
      expect(normalizeIpPlan(doc)).toEqual(doc);
      expect(validateIpPlan(doc)).toEqual([]);
      expect(unapprovedOverlaps(doc)).toEqual([]);
      expect(ipPlanTemplateSummary(doc)[0]).toMatch(/^\d+ subnets?$/);
      expect(ipPlanTemplateById(template.id)).not.toBe(doc);
    }
    expect(isIpPlanTemplateId("racks-small")).toBe(false);
  });
});

describe("subnet layer tags and plan links", () => {
  const diagram = [
    "---",
    "title: Lab",
    "nerdgram:",
    "  layers: true",
    "  ipPlans:",
    "    - Sites/Lab.ipplan.json",
    "---",
    "flowchart LR",
    "  sw1 --> fw1",
    "  %% nerdgram:tag sw1 l2 vlan:10,20 subnet:10.20.10.0/24",
    "  %% nerdgram:tag fw1 l3 subnet:2001:db8:20:10::/64 vlan:99",
    "  %% nerdgram:tag sw1>fw1 vlan:10-12 notes",
    "",
  ].join("\n");

  it("reads subnet tags as their own layer kind", () => {
    expect(subnetTagPrefix("subnet:10.0.0.0/24")).toBe("10.0.0.0/24");
    expect(subnetTagPrefix("subnet:2001:db8::/64")).toBe("2001:db8::/64");
    expect(subnetTagPrefix("subnet:core")).toBeNull();
    const catalog = layerChoices(parseElementTags(diagram));
    expect(catalog.subnets).toEqual(["10.20.10.0/24", "2001:db8:20:10::/64"]);
    expect(catalog.free).toBe(true);
    const choice = parseChoiceId("subnet:10.20.10.0/24");
    expect(choice).toEqual({ kind: "subnet", prefix: "10.20.10.0/24" });
    expect(choiceId(choice)).toBe("subnet:10.20.10.0/24");
    expect(layersLockMessage(diagram)).toMatch(/subnet/);
    const cleared = clearLayerTags(diagram, "subnet");
    expect(cleared.removed).toBe(2);
    expect(cleared.source).not.toContain("subnet:");
  });

  it("reads and writes linked plans in front matter", () => {
    expect(parseDiagram(diagram).ipPlans).toEqual(["Sites/Lab.ipplan.json"]);
    const added = applyDiagramPatch("flowchart LR\n  a --> b\n", { ipPlans: ["B.ipplan.json", "B.ipplan.json", "/A.ipplan.json"] });
    expect(added.ok).toBe(true);
    expect(parseDiagram(added.source).ipPlans).toEqual(["B.ipplan.json", "A.ipplan.json"]);
    const removed = applyDiagramPatch(added.source, { ipPlans: [] });
    expect(removed.source).toBe("flowchart LR\n  a --> b\n");
  });

  it("finds where the plan's VLANs and subnets are used", () => {
    const usage = ipPlanUsage("Sites/Lab.ipplan.json", sample(), [
      { path: "Lab.mmd", content: diagram },
      { path: "Other.mmd", content: "flowchart LR\n  %% nerdgram:tag a vlan:10\n" },
    ]);
    expect(usage.diagrams.map((item) => item.path)).toEqual(["Lab.mmd"]);
    const lab = usage.diagrams[0]!;
    expect(lab.title).toBe("Lab");
    expect(lab.vlans).toEqual([10, 20, 99]);
    expect(lab.subnets.sort()).toEqual(["10.20.10.0/24", "2001:db8:20:10::/64"]);
    expect(lab.elements.find((item) => item.ref === "sw1>fw1#0")?.vlans).toEqual([10]);
    expect(usage.vlans["10"]).toEqual(["Lab.mmd"]);
    expect(usage.subnets["10.20.10.0/24"]).toEqual(["Lab.mmd"]);
  });

  it("rewrites VLAN and subnet tags and leaves other lines alone", () => {
    expect(vlanTag([30, 10, 11, 12, 20])).toBe("vlan:10-12,20,30");
    const next = retagDiagram(diagram, [
      { kind: "vlan", from: 10, to: 110 },
      { kind: "subnet", from: "10.20.10.0/24", to: "10.20.110.0/24" },
    ]);
    expect(next.changed).toBe(3);
    expect(next.source).toContain("%% nerdgram:tag sw1 l2 vlan:20,110 subnet:10.20.110.0/24");
    expect(next.source).toContain("%% nerdgram:tag sw1>fw1 vlan:11,12,110 notes");
    expect(next.source).toContain("%% nerdgram:tag fw1 l3 subnet:2001:db8:20:10::/64 vlan:99");
    const same = mapLayerTags(diagram, (tag) => tag);
    expect(same).toEqual({ source: diagram, changed: 0 });
  });

  it("moves plan links along with a plan rename or a folder move", () => {
    const sources = [{ path: "Lab.mmd", content: diagram }];
    const renamed = withIpPlanRewrites(sources, [], "Sites/Lab.ipplan.json", "Sites/Hall.ipplan.json", false);
    expect(renamed).toHaveLength(1);
    expect(parseDiagram(renamed[0]!.content).ipPlans).toEqual(["Sites/Hall.ipplan.json"]);
    const folder = withIpPlanRewrites(sources, [], "Sites", "Regions/Sites", true);
    expect(parseDiagram(folder[0]!.content).ipPlans).toEqual(["Regions/Sites/Lab.ipplan.json"]);
    expect(withIpPlanRewrites(sources, [], "Other.ipplan.json", "Next.ipplan.json", false)).toEqual([]);
  });
});

describe("IP and VLAN plan files", () => {
  let dir = "";
  let cleanup = async () => {};
  const api = app();

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
  });

  afterEach(async () => {
    await cleanup();
  });

  it("is not treated as diagram data", () => {
    expect(dataFileExtension("Lab.ipplan.json")).toBe("");
  });

  it("creates, lists, reads, and refuses to overwrite by accident", async () => {
    const created = await request(api)
      .put("/api/ipplans/file")
      .set(json)
      .send({ path: "Sites/Lab", document: { ...sample(), tags: ["lab"] } });
    expect(created.status).toBe(200);
    expect(created.body.path).toBe("Sites/Lab.ipplan.json");

    const listed = await request(api).get("/api/ipplans").set("Host", HOST);
    expect(listed.status).toBe(200);
    expect(listed.body.plans).toHaveLength(1);
    const summary = listed.body.plans[0];
    expect(summary).toMatchObject({ path: "Sites/Lab.ipplan.json", name: "Lab plan", subnets: 4, vlans: 3, site: "LAB1", tags: ["lab"] });
    expect(summary.subnetNames).toContain("10.20.10.0/24");
    expect(summary.vlanNames).toContain("Voice");
    expect(summary.preview).toContain("<svg");

    const read = await request(api).get("/api/ipplans/file").query({ path: "Sites/Lab.ipplan.json" }).set("Host", HOST);
    expect(read.status).toBe(200);
    expect(read.body.hash).toBe(created.body.hash);

    const again = await request(api).put("/api/ipplans/file").set(json).send({ path: "Sites/Lab.ipplan.json", document: sample() });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("exists");
    expect(again.body.suggestedPath).toBe("Sites/Lab 2.ipplan.json");

    const stale = await request(api)
      .put("/api/ipplans/file")
      .set(json)
      .send({ path: "Sites/Lab.ipplan.json", document: sample("Changed"), expectedHash: "0".repeat(64) });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe("conflict");
  });

  it("refuses an overlap that nobody approved, and keeps one that was approved", async () => {
    const overlapping = { ...sample(), subnets: [...sample().subnets, subnet("s5", { prefix: "10.20.10.0/25", name: "Overlap" })] };
    const refused = await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab", document: overlapping });
    expect(refused.status).toBe(400);
    expect(refused.body.code).toBe("overlap");
    expect(refused.body.error).toMatch(/10\.20\.10\.0\/24 and 10\.20\.10\.0\/25 overlap/);
    expect(refused.body.overlaps).toEqual([{ vrf: "", prefixes: ["10.20.10.0/24", "10.20.10.0/25"] }]);
    const approved = approveOverlaps(overlapping, subnetOverlaps(overlapping), "Lab test");
    // An approval for an overlap that no longer exists is dropped on save.
    approved.overlapApprovals.push({ vrf: "", prefixes: ["10.99.0.0/24", "10.99.0.0/25"], approvedAt: "2026-01-01T00:00:00.000Z", note: "" });
    const saved = await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab", document: approved });
    expect(saved.status).toBe(200);
    const read = await request(api).get("/api/ipplans/file").query({ path: "Lab.ipplan.json" }).set("Host", HOST);
    expect(read.body.document.overlapApprovals).toHaveLength(1);
    expect(read.body.document.overlapApprovals[0].note).toBe("Lab test");
  });

  it("refuses bad paths and documents", async () => {
    for (const bad of ["Lab.mmd", "Lab.cablemap.json", "Lab.circuits.json", "Lab.runbook.json", "Lab.racks.json", "../outside"]) {
      const response = await request(api).put("/api/ipplans/file").set(json).send({ path: bad, document: sample() });
      expect(response.status).toBe(400);
    }
    for (const route of ["/api/runbooks/file", "/api/circuits/file", "/api/racks/file"]) {
      const response = await request(api).put(route).set(json).send({ path: "Lab.ipplan.json", document: {} });
      expect(response.status).toBe(400);
    }
    const notPlan = await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab", document: { kind: "other" } });
    expect(notPlan.status).toBe(400);
    expect(notPlan.body.code).toBe("invalid");
    const missing = await request(api).get("/api/ipplans/file").query({ path: "Nope.ipplan.json" }).set("Host", HOST);
    expect(missing.status).toBe(404);
    await fs.writeFile(path.join(dir, "Broken.ipplan.json"), "{not json");
    const broken = await request(api).get("/api/ipplans/file").query({ path: "Broken.ipplan.json" }).set("Host", HOST);
    expect(broken.status).toBe(400);
    expect(JSON.stringify(broken.body)).not.toContain(dir);
  });

  it("refuses a cross-site write", async () => {
    const response = await request(api)
      .put("/api/ipplans/file")
      .set({ ...json, Origin: "https://evil.example" })
      .send({ path: "Lab.ipplan.json", document: sample() });
    expect(response.status).toBe(403);
  });

  it("renames, moves, and copies only to the same extension, and carries diagram links along", async () => {
    await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: sample() });
    await request(api)
      .put("/api/file")
      .set(json)
      .send({ path: "Net.mmd", content: "---\nnerdgram:\n  ipPlans:\n    - Lab.ipplan.json\n---\nflowchart LR\n  a --> b\n" });
    const badRename = await request(api).patch("/api/rename").set(json).send({ from: "Lab.ipplan.json", to: "Lab.racks.json" });
    expect(badRename.status).toBe(400);
    const asks = await request(api).patch("/api/rename").set(json).send({ from: "Lab.ipplan.json", to: "Hall.ipplan.json" });
    expect(asks.status).toBe(409);
    expect(asks.body.code).toBe("links");
    expect(asks.body.files).toEqual(["Net.mmd"]);
    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Lab.ipplan.json", to: "Hall.ipplan.json", updateLinks: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.path).toBe("Hall.ipplan.json");
    expect(renamed.body.updated).toEqual(["Net.mmd"]);
    const diagram = await fs.readFile(path.join(dir, "Net.mmd"), "utf8");
    expect(parseDiagram(diagram).ipPlans).toEqual(["Hall.ipplan.json"]);
    await fs.mkdir(path.join(dir, "Sites"));
    const moved = await request(api).post("/api/move").set(json).send({ from: "Hall.ipplan.json", toFolder: "Sites", updateLinks: true });
    expect(moved.status).toBe(200);
    expect(moved.body.path).toBe("Sites/Hall.ipplan.json");
    const copied = await request(api).post("/api/duplicate").set(json).send({ path: "Sites/Hall.ipplan.json" });
    expect(copied.status).toBe(201);
    expect(copied.body.path).toMatch(/\.ipplan\.json$/);
    const listed = await request(api).get("/api/ipplans").set("Host", HOST);
    expect(listed.body.plans).toHaveLength(2);
  });

  it("reports where the plan is used and retags linked diagrams with history", async () => {
    await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: sample() });
    const linked = "---\nnerdgram:\n  layers: true\n  ipPlans:\n    - Lab.ipplan.json\n---\nflowchart LR\n  a --> b\n  %% nerdgram:tag a vlan:10 subnet:10.20.10.0/24\n";
    const unlinked = "flowchart LR\n  c --> d\n  %% nerdgram:tag c vlan:10\n";
    await request(api).put("/api/file").set(json).send({ path: "Net.mmd", content: linked });
    await request(api).put("/api/file").set(json).send({ path: "Other.mmd", content: unlinked });

    const usage = await request(api).get("/api/ipplans/usage").query({ path: "Lab.ipplan.json" }).set("Host", HOST);
    expect(usage.status).toBe(200);
    expect(usage.body.vlans).toEqual({ "10": ["Net.mmd"] });
    expect(usage.body.subnets).toEqual({ "10.20.10.0/24": ["Net.mmd"] });

    const bad = await request(api).post("/api/ipplans/retag").set(json).send({ path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: "10", to: "9999" }] });
    expect(bad.status).toBe(400);
    const retagged = await request(api)
      .post("/api/ipplans/retag")
      .set(json)
      .send({ path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: "10", to: "110" }, { kind: "subnet", from: "10.20.10.0/24", to: "10.20.110.0/24" }] });
    expect(retagged.status).toBe(200);
    expect(retagged.body).toEqual({ updated: ["Net.mmd"], skippedLocked: [], skippedChanged: [] });
    expect(await fs.readFile(path.join(dir, "Net.mmd"), "utf8")).toContain("%% nerdgram:tag a vlan:110 subnet:10.20.110.0/24");
    expect(await fs.readFile(path.join(dir, "Other.mmd"), "utf8")).toBe(unlinked);
    const history = await request(api).get("/api/history").query({ path: "Net.mmd" }).set("Host", HOST);
    expect(history.body.revisions.length).toBeGreaterThanOrEqual(1);

    const locked = await request(api).post("/api/lock").set(json).send({ path: "Net.mmd", sessionId: "tab-other" });
    expect(locked.status).toBe(200);
    const skipped = await request(api)
      .post("/api/ipplans/retag")
      .set(json)
      .send({ path: "Lab.ipplan.json", changes: [{ kind: "vlan", from: "110", to: "120" }] });
    expect(skipped.body).toEqual({ updated: [], skippedLocked: ["Net.mmd"], skippedChanged: [] });
  });

  it("moves to the trash and restores as an IP and VLAN plan", async () => {
    await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: sample() });
    const trashed = await request(api).delete("/api/ipplans/file").query({ path: "Lab.ipplan.json" }).set(json).send({});
    expect(trashed.status).toBe(200);
    expect(trashed.body.kind).toBe("ipplan");
    const items = await request(api).get("/api/trash").set("Host", HOST);
    const item = items.body.items.find((entry: { originalPath: string }) => entry.originalPath === "Lab.ipplan.json");
    expect(item.kind).toBe("ipplan");
    const badRestore = await request(api).post("/api/trash/restore").set(json).send({ id: item.id, path: "Lab.mmd" });
    expect(badRestore.status).toBe(400);
    const restored = await request(api).post("/api/trash/restore").set(json).send({ id: item.id });
    expect(restored.status).toBe(200);
    expect(restored.body.path).toBe("Lab.ipplan.json");
  });

  it("keeps history, diffs, and restores through the lock", async () => {
    const file = "Lab.ipplan.json";
    const created = await request(api).put("/api/ipplans/file").set(json).send({ path: file, document: sample() });
    const locked = await request(api).post("/api/lock").set(json).send({ path: file, sessionId: "tab-ipplan" });
    expect(locked.status).toBe(200);
    const next = updateRow(sample("Lab next"), "subnets", "s2", "gateway", "10.20.20.254");
    const unlocked = await request(api).put("/api/ipplans/file").set(json).send({ path: file, document: next, expectedHash: created.body.hash });
    expect(unlocked.status).toBe(423);
    const saved = await request(api)
      .put("/api/ipplans/file")
      .set(json)
      .send({ path: file, document: next, expectedHash: created.body.hash, lockToken: locked.body.token });
    expect(saved.status).toBe(200);
    const history = await request(api).get("/api/history").query({ path: file }).set("Host", HOST);
    expect(history.body.revisions).toHaveLength(1);
    const id = history.body.revisions[0].id as string;
    const diff = await request(api).get("/api/history/diff").query({ path: file, from: id }).set("Host", HOST);
    expect(diff.status).toBe(200);
    expect(diff.body.diagramType).toBe("IP and VLAN plan");
    expect(diff.body.counts.nodesChanged).toBe(1);
    const restored = await request(api).post("/api/history/restore").set(json).send({ path: file, id, lockToken: locked.body.token });
    expect(restored.status).toBe(200);
    const read = await request(api).get("/api/ipplans/file").query({ path: file }).set("Host", HOST);
    expect(read.body.document.name).toBe("Lab plan");
  });

  it("counts IP and VLAN plan tags with the other documents", async () => {
    await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: { ...sample(), tags: ["lab"] } });
    const listed = await listWorkspaceTags();
    expect(listed.tags.find((item) => item.tag === "lab")).toEqual({
      tag: "lab",
      count: 1,
      diagrams: 0,
      cableMaps: 0,
      circuitInventories: 0,
      runbooks: 0,
      rackElevations: 0,
      ipPlans: 1,
      sites: 0,
    });
  });

  it("creates, lists, opens, renames, and deletes a user template", async () => {
    const created = await request(api).post("/api/ipplans-templates").set(json).send({
      name: "Lab site",
      description: "Our lab",
      tags: ["lab", "lab"],
      document: sample("Old name"),
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: "lab-site", title: "Lab site", tags: ["lab"], category: "User created" });
    expect(created.body.document.name).toBe("Lab site");
    expect(created.body.summary[0]).toBe("4 subnets");
    const stored = path.join(dir, ".templates", "ipplans", "lab-site.json");
    expect(JSON.parse(await fs.readFile(stored, "utf8")).title).toBe("Lab site");
    const listed = await request(api).get("/api/ipplans-templates").set({ Host: HOST });
    expect(listed.body.templates.map((item: { id: string }) => item.id)).toEqual(["lab-site"]);
    const opened = await request(api).get("/api/ipplans-templates/lab-site").set({ Host: HOST });
    expect(opened.body.document.kind).toBe(IPPLAN_KIND);
    const renamed = await request(api).post("/api/ipplans-templates/lab-site/rename").set(json).send({ name: "Lab site two" });
    expect(renamed.status).toBe(200);
    expect(renamed.body.id).toBe("lab-site-two");
    const traversal = await request(api).get(`/api/ipplans-templates/${encodeURIComponent("../secret")}`).set({ Host: HOST });
    expect(traversal.status).toBe(400);
    const notPlan = await request(api).post("/api/ipplans-templates").set(json).send({ name: "Cable", document: { kind: "nerdgram.cablemap" } });
    expect(notPlan.status).toBe(400);
    const removed = await request(api).delete("/api/ipplans-templates/lab-site-two").set(json);
    expect(removed.status).toBe(204);
  });
});
