import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { importIpPlanTable, ipPlanCsvRows, tableCsvRows } from "../src/ipplans/csv.js";
import { diffIpPlanText } from "../src/ipplans/diff.js";
import { addRow, approveOverlaps, duplicateRow, groupRows, sortRows, unapprovedOverlaps, validateIpPlan } from "../src/ipplans/grid.js";
import {
  addHostRows,
  checkHosts,
  hostAddressText,
  hostSubnetColumn,
  isMacAddress,
  nextFreeHostAddress,
  rackDeviceNames,
  rackDeviceSuggestions,
  rackHostCandidates,
  readHostAddress,
  subnetHostUse,
} from "../src/ipplans/hosts.js";
import {
  blankRow,
  emptyIpPlan,
  ipPlanFileText,
  normalizeIpPlan,
  type IpPlanDocument,
  type IpPlanHost,
  type IpPlanSubnet,
} from "../src/ipplans/model.js";
import { rewriteRackLinks } from "../src/ipplans/rackLinks.js";
import { checkToolDocument } from "../src/toolDocuments.js";
import { blankRow as blankRackRow, emptyRackElevation, type RackDevice } from "../src/racks/model.js";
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

function subnet(id: string, fields: Partial<IpPlanSubnet>): IpPlanSubnet {
  return { ...(blankRow("subnets", id) as IpPlanSubnet), ...fields };
}

function host(id: string, fields: Partial<IpPlanHost>): IpPlanHost {
  return { ...(blankRow("hosts", id) as IpPlanHost), ...fields };
}

function device(id: string, fields: Partial<RackDevice>): RackDevice {
  return { ...(blankRackRow("devices", id) as RackDevice), ...fields };
}

/** A small synthetic plan. Names and addresses are made up. */
function sample(): IpPlanDocument {
  const doc = emptyIpPlan("Lab hosts");
  doc.subnets = [
    subnet("s1", { prefix: "10.30.0.0/16", name: "Site block", status: "Active" }),
    subnet("s2", { prefix: "10.30.10.0/24", name: "Users", gateway: "10.30.10.1", dhcpStart: "10.30.10.100", dhcpEnd: "10.30.10.199", reserved: "10.30.10.2-10.30.10.9", status: "Active" }),
    subnet("s3", { prefix: "10.30.10.0/24", vrf: "LAB", name: "Lab users", gateway: "10.30.10.1", status: "Active" }),
    subnet("s4", { prefix: "2001:db8:30:10::/64", name: "Users v6", gateway: "2001:db8:30:10::1", status: "Active" }),
  ];
  doc.hosts = [
    host("h1", { address: "10.30.10.1", hostname: "core-gw", device: "lab-core-1", interface: "Vlan10", role: "Gateway", status: "Active" }),
    host("h2", { address: "10.30.10.10", hostname: "printer-1", role: "Printer", status: "Active", mac: "00:1a:2b:3c:4d:5e" }),
    host("h3", { address: "10.30.10.10", vrf: "LAB", hostname: "lab-printer", role: "Printer", status: "Planned" }),
  ];
  // The site block holds the Users subnet: an approved overlap.
  return approveOverlaps(doc, unapprovedOverlaps(doc), "Site block", new Date("2026-01-01T00:00:00Z"));
}

describe("host addresses", () => {
  it("reads addresses with or without a prefix length", () => {
    expect(readHostAddress("10.0.0.5/24")?.family).toBe(4);
    expect(hostAddressText(" 10.0.0.5/24 ")).toBe("10.0.0.5");
    expect(hostAddressText("2001:DB8::0001")).toBe("2001:db8::1");
    expect(readHostAddress("10.0.0.5/abc")).toBeNull();
    expect(readHostAddress("")).toBeNull();
    expect(readHostAddress("printer")).toBeNull();
  });

  it("accepts the common MAC address forms", () => {
    expect(isMacAddress("00:1a:2b:3c:4d:5e")).toBe(true);
    expect(isMacAddress("00-1A-2B-3C-4D-5E")).toBe(true);
    expect(isMacAddress("001a.2b3c.4d5e")).toBe(true);
    expect(isMacAddress("001a2b3c4d5e")).toBe(true);
    expect(isMacAddress("00:1a-2b:3c:4d:5e")).toBe(false);
    expect(isMacAddress("00:1a:2b:3c:4d")).toBe(false);
  });

  it("loads an older plan with no hosts and writes it back unchanged", () => {
    const older = emptyIpPlan("Older plan");
    older.subnets = [subnet("s1", { prefix: "10.0.0.0/24" })];
    const { hosts: _hosts, rackElevations: _racks, hiddenColumns, ...rest } = older;
    const { hosts: _hidden, ...hiddenRest } = hiddenColumns;
    const olderText = `${JSON.stringify({ ...rest, hiddenColumns: hiddenRest })}\n`;
    const loaded = normalizeIpPlan(JSON.parse(olderText))!;
    expect(loaded.hosts).toEqual([]);
    expect(loaded.rackElevations).toEqual([]);
    expect(loaded.hiddenColumns.hosts).toEqual([]);
    expect(ipPlanFileText(loaded)).toBe(olderText);
  });

  it("keeps hosts and rack links, drops bad links, and orders keys before approvals", () => {
    const doc = sample();
    doc.rackElevations = ["Racks/Hall.racks.json", "racks/hall.racks.json", "../x.racks.json", "Lab.ipplan.json", "\\Racks\\Row2.racks.json"];
    const text = ipPlanFileText(normalizeIpPlan(doc)!);
    const parsed = JSON.parse(text);
    expect(parsed.hosts).toHaveLength(3);
    expect(parsed.rackElevations).toEqual(["Racks/Hall.racks.json", "Racks/Row2.racks.json"]);
    const keys = Object.keys(parsed);
    expect(keys.indexOf("hosts")).toBeLessThan(keys.indexOf("overlapApprovals"));
    expect(keys.indexOf("rackElevations")).toBeLessThan(keys.indexOf("overlapApprovals"));
  });

  it("maps each host to its longest-match subnet in its own VRF", () => {
    const doc = sample();
    doc.hosts.push(host("h4", { address: "10.30.99.5" }), host("h5", { address: "2001:db8:30:10::20" }), host("h6", { address: "192.0.2.1" }));
    const column = hostSubnetColumn(doc);
    expect(column.get("h1")).toBe("10.30.10.0/24");
    expect(column.get("h3")).toBe("10.30.10.0/24");
    expect(column.get("h4")).toBe("10.30.0.0/16");
    expect(column.get("h5")).toBe("2001:db8:30:10::/64");
    expect(column.has("h6")).toBe(false);
  });

  it("finds the next free address past the gateway, reserved ranges, hosts, and the DHCP scope", () => {
    const doc = sample();
    const users = doc.subnets[1]!;
    // .1 gateway, .2-.9 reserved, .10 a host: next is .11.
    expect(nextFreeHostAddress(doc, users)).toBe("10.30.10.11");
    // A host in another VRF does not take the address.
    const lab = doc.subnets[2]!;
    expect(nextFreeHostAddress({ hosts: [] }, lab)).toBe("10.30.10.2");
    expect(nextFreeHostAddress(doc, lab)).toBe("10.30.10.2");
    // A full /30: .1 gateway, .2 a host.
    const small = subnet("s9", { prefix: "10.40.0.0/30", gateway: "10.40.0.1" });
    expect(nextFreeHostAddress({ hosts: [host("x", { address: "10.40.0.2" })] }, small)).toBeNull();
    expect(nextFreeHostAddress({ hosts: [] }, subnet("bad", { prefix: "nope" }))).toBeNull();
    // DHCP covering the rest of the subnet skips to after the scope.
    const scoped = subnet("s8", { prefix: "10.50.0.0/29", gateway: "10.50.0.1", dhcpStart: "10.50.0.2", dhcpEnd: "10.50.0.5" });
    expect(nextFreeHostAddress({ hosts: [] }, scoped)).toBe("10.50.0.6");
    // IPv6 skips the subnet-router anycast address.
    expect(nextFreeHostAddress({ hosts: [] }, subnet("v6", { prefix: "2001:db8::/64", gateway: "2001:db8::1" }))).toBe("2001:db8::2");
    expect(nextFreeHostAddress({ hosts: [] }, subnet("p2p", { prefix: "2001:db8::/127" }))).toBe("2001:db8::");
  });

  it("counts used, free, and DHCP addresses per subnet", () => {
    const use = subnetHostUse(sample());
    // Users: 254 usable. Gateway 1, reserved 8, one host, DHCP 100.
    expect(use.get("s2")).toEqual({ hosts: 2, used: "110", free: "144", dhcp: "100" });
    expect(use.get("s3")).toEqual({ hosts: 1, used: "2", free: "252", dhcp: "0" });
    expect(use.get("s1")?.hosts).toBe(0);
  });

  it("warns about each host problem", () => {
    const doc = sample();
    doc.hosts.push(
      host("h4", { address: "" }),
      host("h5", { address: "10.30.10.300" }),
      host("h6", { address: "10.30.10.10" }),
      host("h7", { address: "192.0.2.10" }),
      host("h8", { address: "10.30.10.0" }),
      host("h9", { address: "10.30.10.255" }),
      host("h10", { address: "10.30.10.150" }),
      host("h11", { address: "10.30.10.20", role: "Gateway" }),
      host("h12", { address: "10.30.10.21", mac: "zz:zz", device: "ghost-1" }),
      host("h13", { address: "10.30.10.22", device: "LAB-CORE-1" }),
    );
    const messages = checkHosts(doc, { rackDevices: new Set(["lab-core-1"]) }).map((warning) => `${warning.rowId}:${warning.column}:${warning.message}`);
    expect(messages).toContain("h4:address:Host row 4 has no address.");
    expect(messages).toContain("h5:address:10.30.10.300 is not a valid address.");
    expect(messages).toContain("h6:address:10.30.10.10 is listed more than once.");
    expect(messages).toContain("h7:address:192.0.2.10 is in no subnet of the global table.");
    expect(messages).toContain("h8:address:10.30.10.0 is the network address of 10.30.10.0/24.");
    expect(messages).toContain("h9:address:10.30.10.255 is the broadcast address of 10.30.10.0/24.");
    expect(messages).toContain("h10:address:10.30.10.150 is inside the DHCP scope of 10.30.10.0/24.");
    expect(messages).toContain("h11:role:10.30.10.20 has the role Gateway, but the gateway of 10.30.10.0/24 is 10.30.10.1.");
    expect(messages.some((line) => line.startsWith("h12:mac:"))).toBe(true);
    expect(messages).toContain("h12:device:10.30.10.21: device ghost-1 is not in a linked rack elevation.");
    // Device names match without case. The same address in another VRF is fine.
    expect(messages.some((line) => line.startsWith("h13:"))).toBe(false);
    expect(messages.some((line) => line.startsWith("h3:"))).toBe(false);
    expect(messages.some((line) => line.startsWith("h1:"))).toBe(false);
    // With no linked racks, the device check is skipped.
    expect(checkHosts(doc).some((warning) => warning.column === "device")).toBe(false);
    // validateIpPlan carries host warnings.
    expect(validateIpPlan(doc).some((warning) => warning.table === "hosts")).toBe(true);
  });

  it("adds, duplicates, sorts, and groups host rows", () => {
    let doc = sample();
    doc = addRow(doc, "hosts");
    const added = doc.hosts[doc.hosts.length - 1]!;
    expect(added.vrf).toBe("LAB");
    expect(added.status).toBe("Planned");
    expect(added.address).toBe("10.30.10.2");
    doc = duplicateRow(doc, "hosts", "h2");
    const copy = doc.hosts.find((row) => row.hostname === "printer-1" && row.id !== "h2")!;
    expect(copy.address).toBe("");
    doc = sortRows(doc, "hosts");
    expect(doc.hosts.map((row) => row.address)).toEqual(["10.30.10.1", "10.30.10.10", "10.30.10.2", "10.30.10.10", ""]);
    const groups = groupRows(doc.hosts, "subnet", hostSubnetColumn(doc));
    expect(groups.map((group) => group.key)).toContain("10.30.10.0/24");
    expect(groupRows(doc.hosts, "role").map((group) => group.key)).toContain("Printer");
  });

  it("round-trips hosts through CSV and ignores the derived Subnet column", () => {
    const doc = sample();
    const rows = tableCsvRows(doc, "hosts");
    expect(rows[0]).toContain("Subnet");
    expect(rows[1]).toContain("10.30.10.0/24");
    const csv = rows.map((row) => row.join(",")).join("\n");
    const imported = importIpPlanTable(csv, "Imported");
    expect(imported.document.hosts.map((row) => [row.address, row.vrf, row.hostname, row.role])).toEqual([
      ["10.30.10.1", "", "core-gw", "Gateway"],
      ["10.30.10.10", "", "printer-1", "Printer"],
      ["10.30.10.10", "LAB", "lab-printer", "Printer"],
    ]);
    expect(imported.ignored).toEqual([]);
    const aliased = importIpPlanTable("IP,Name,Port,Type,Description\n10.1.1.5,sw-1,Gi0/1,Switch,Closet\n", "Aliased");
    expect(aliased.document.hosts[0]).toMatchObject({ address: "10.1.1.5", hostname: "sw-1", interface: "Gi0/1", role: "Switch", notes: "Closet" });
    // The whole-document CSV has a Hosts section only when there are hosts.
    const whole = ipPlanCsvRows(doc).map((row) => row.join(","));
    expect(whole).toContain("Hosts");
    expect(ipPlanCsvRows(emptyIpPlan()).map((row) => row.join(","))).not.toContain("Hosts");
    const back = importIpPlanTable(ipPlanCsvRows(doc).map((row) => row.map((cell) => (/[,"\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(",")).join("\n"), "Back");
    expect(back.document.hosts).toHaveLength(3);
    expect(back.document.subnets).toHaveLength(4);
  });

  it("lists host and rack link changes in the diff", () => {
    const before = sample();
    const after = sample();
    after.hosts = [after.hosts[0]!, { ...after.hosts[1]!, hostname: "printer-2" }, host("h9", { address: "10.30.10.50" })];
    after.rackElevations = ["Racks/Hall.racks.json"];
    const diff = diffIpPlanText(ipPlanFileText(before), ipPlanFileText(after));
    expect(diff.text.unified).toContain("hosts: 1 added, 1 removed, 1 changed");
    expect(diff.text.unified).toContain("Linked rack elevation `Racks/Hall.racks.json`.");
  });

  it("builds host rows from rack devices with a management address", () => {
    const racks = [
      {
        devices: [
          device("d1", { name: "lab-core-1", mgmtAddress: "10.30.99.11/24", status: "Active" }),
          device("d2", { name: "lab-access-1", mgmtAddress: "10.30.99.12", status: "Planned" }),
          device("d3", { name: "lab-access-2", mgmtAddress: "10.30.99.12", status: "Active" }),
          device("d4", { name: "patch-1", mgmtAddress: "" }),
          device("d5", { name: "lab-fw-1", mgmtAddress: "10.30.10.10", status: "Active" }),
        ],
      },
    ];
    const doc = sample();
    const candidates = rackHostCandidates(doc, racks);
    expect(candidates).toEqual([
      { address: "10.30.99.11", device: "lab-core-1", status: "Active" },
      { address: "10.30.99.12", device: "lab-access-1", status: "Planned" },
    ]);
    const next = addHostRows(doc, candidates.map((item) => ({ ...item, role: "Management" })));
    expect(next.hosts.slice(3).map((row) => [row.id, row.address, row.role])).toEqual([
      ["h4", "10.30.99.11", "Management"],
      ["h5", "10.30.99.12", "Management"],
    ]);
    expect(addHostRows(doc, [])).toBe(doc);
    expect(rackDeviceNames(racks).has("lab-core-1")).toBe(true);
    expect(rackDeviceSuggestions([...racks, { devices: [device("x", { name: "LAB-CORE-1" })] }])).toEqual([
      "lab-access-1",
      "lab-access-2",
      "lab-core-1",
      "lab-fw-1",
      "patch-1",
    ]);
  });

  it("rewrites rack links for a file or folder rename", () => {
    const links = ["Racks/Hall.racks.json", "Other.racks.json"];
    expect(rewriteRackLinks(links, "Racks/Hall.racks.json", "Racks/Row.racks.json", false)).toEqual(["Racks/Row.racks.json", "Other.racks.json"]);
    expect(rewriteRackLinks(links, "Racks", "Sites/Racks", true)).toEqual(["Sites/Racks/Hall.racks.json", "Other.racks.json"]);
    expect(rewriteRackLinks(links, "Rack", "Sites", true)).toBeNull();
  });
});

describe("host rack links in the library", () => {
  let dir = "";
  let cleanup: () => Promise<void> = async () => {};
  let api: ReturnType<typeof app>;

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    api = app();
  });

  afterEach(async () => {
    await cleanup();
  });

  it("asks before a rack rename and rewrites the plans that link it", async () => {
    const rack = emptyRackElevation("Hall");
    rack.devices = [device("d1", { name: "lab-core-1", mgmtAddress: "10.30.99.11" })];
    await fs.mkdir(path.join(dir, "Racks"));
    const savedRack = await request(api).put("/api/racks/file").set(json).send({ path: "Racks/Hall.racks.json", document: rack });
    expect(savedRack.status).toBeLessThan(300);
    const plan = sample();
    plan.rackElevations = ["Racks/Hall.racks.json"];
    const savedPlan = await request(api).put("/api/ipplans/file").set(json).send({ path: "Lab.ipplan.json", document: plan });
    expect(savedPlan.status).toBeLessThan(300);

    const asks = await request(api).patch("/api/rename").set(json).send({ from: "Racks/Hall.racks.json", to: "Racks/Row1.racks.json" });
    expect(asks.status).toBe(409);
    expect(asks.body.code).toBe("links");
    expect(asks.body.files).toContain("Lab.ipplan.json");

    const renamed = await request(api).patch("/api/rename").set(json).send({ from: "Racks/Hall.racks.json", to: "Racks/Row1.racks.json", updateLinks: true });
    expect(renamed.status).toBe(200);
    expect(renamed.body.updated).toContain("Lab.ipplan.json");
    const stored = JSON.parse(await fs.readFile(path.join(dir, "Lab.ipplan.json"), "utf8"));
    expect(stored.rackElevations).toEqual(["Racks/Row1.racks.json"]);
    expect(stored.hosts).toHaveLength(3);

    // The API check uses the linked rack's device names, as the editor does.
    const checked = await checkToolDocument("Lab.ipplan.json", "ipplans");
    const messages = (checked.warnings as { message: string }[]).map((item) => item.message);
    expect(messages).not.toContain("10.30.10.1: device lab-core-1 is not in a linked rack elevation.");
    const withGhost = { ...JSON.parse(await fs.readFile(path.join(dir, "Lab.ipplan.json"), "utf8")) };
    withGhost.hosts[1].device = "ghost-9";
    await fs.writeFile(path.join(dir, "Lab.ipplan.json"), `${JSON.stringify(withGhost)}\n`);
    const ghost = await checkToolDocument("Lab.ipplan.json", "ipplans");
    expect((ghost.warnings as { message: string }[]).map((item) => item.message)).toContain(
      "10.30.10.10: device ghost-9 is not in a linked rack elevation.",
    );

    // Moving the folder carries the link along too.
    const moved = await request(api).patch("/api/rename").set(json).send({ from: "Racks", to: "Hall racks", updateLinks: true });
    expect(moved.status).toBe(200);
    const again = JSON.parse(await fs.readFile(path.join(dir, "Lab.ipplan.json"), "utf8"));
    expect(again.rackElevations).toEqual(["Hall racks/Row1.racks.json"]);

    // Renaming a diagram reads no plans for rack links.
    await request(api).put("/api/file").set(json).send({ path: "Net.mmd", content: "flowchart LR\n  a --> b\n" });
    const plain = await request(api).patch("/api/rename").set(json).send({ from: "Net.mmd", to: "Net2.mmd" });
    expect(plain.status).toBe(200);
  });
});
