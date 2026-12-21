import { describe, expect, it } from "vitest";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { emptyCircuitInventory, normalizeCircuitInventory } from "../src/circuits/model.js";
import { emptyIpPlan, normalizeIpPlan } from "../src/ipplans/model.js";
import { emptyRackElevation, normalizeRackElevation } from "../src/racks/model.js";
import { emptyRunbook, normalizeRunbook } from "../src/runbooks/model.js";
import {
  findInDocument,
  findValue,
  matchField,
  MAX_FIND_MATCHES,
  parseFindKinds,
  parseFindQuery,
  type FindQuery,
  type FindSource,
} from "../src/valueFind.js";

function q(text: string): FindQuery {
  const query = parseFindQuery(text);
  if (!query) throw new Error(`no query for ${text}`);
  return query;
}

function plan(): FindSource {
  const document = normalizeIpPlan({
    ...emptyIpPlan("Campus plan"),
    subnets: [
      { id: "s1", prefix: "10.20.30.0/24", name: "Users", vlan: "30" },
      { id: "s2", prefix: "10.20.40.0/24", name: "Voice", vlan: "40" },
      { id: "s3", prefix: "2001:db8:30::/64", name: "Users v6", vlan: "30" },
    ],
    vlans: [{ id: "v1", vlanId: "30", name: "USERS" }],
    hosts: [{ id: "h1", address: "10.20.30.5", hostname: "printer-1" }],
  });
  if (!document) throw new Error("plan did not normalize");
  return { kind: "ipplan", path: "net/campus.ipplan.json", name: "Campus plan", document };
}

function cables(): FindSource {
  const document = normalizeDocument({
    ...emptyCableMap("Core cables"),
    runs: [
      { id: "r1", label: "C-12", notes: "core-sw1 to edge-sw1", circuit: "CKT-1001" },
      { id: "r2", label: "C-13", notes: "core-sw1 to edge-sw2" },
    ],
  });
  if (!document) throw new Error("cable map did not normalize");
  return { kind: "cablemap", path: "core.cablemap.json", name: "Core cables", document };
}

describe("parseFindQuery", () => {
  it("reads a prefix, an address, VLAN forms, and text", () => {
    expect(q("10.20.30.0/24").as).toBe("prefix");
    expect(q("10.20.30.5").as).toBe("address");
    expect(q("2001:db8:30::1").as).toBe("address");
    expect(q("VLAN 30")).toMatchObject({ as: "vlan", vlan: 30 });
    expect(q("vlan:30")).toMatchObject({ as: "vlan", vlan: 30 });
    expect(q("30")).toMatchObject({ as: "vlan", vlan: 30 });
    expect(q("CKT-1001")).toMatchObject({ as: "text", needle: "ckt-1001" });
  });

  it("treats a number outside 1 to 4094 as text, and refuses a blank or one-letter query", () => {
    expect(q("5000").as).toBe("text");
    expect(parseFindQuery("   ")).toBeNull();
    expect(parseFindQuery("a")).toBeNull();
  });
});

describe("matchField", () => {
  it("matches an address to the subnet that holds it and to the same address", () => {
    const address = q("10.20.30.5");
    expect(matchField(address, "10.20.30.0/24")).toBe("contains");
    expect(matchField(address, "host 10.20.30.5 on port 3")).toBe("equal");
    expect(matchField(address, "10.20.40.0/24")).toBeNull();
    expect(matchField(address, "10.20.30.50")).toBeNull();
  });

  it("matches a prefix to itself, to subnets and hosts inside it, and to a block that holds it", () => {
    const prefix = q("10.20.0.0/16");
    expect(matchField(prefix, "10.20.0.0/16")).toBe("equal");
    expect(matchField(prefix, "10.20.30.0/24")).toBe("inside");
    expect(matchField(prefix, "10.20.30.5")).toBe("inside");
    expect(matchField(prefix, "10.0.0.0/8")).toBe("contains");
    expect(matchField(prefix, "10.21.0.0/24")).toBeNull();
  });

  it("keeps IPv4 and IPv6 apart", () => {
    expect(matchField(q("2001:db8:30::1"), "2001:db8:30::/64")).toBe("contains");
    expect(matchField(q("10.20.30.5"), "2001:db8:30::/64")).toBeNull();
  });

  it("matches a VLAN in a VLAN field, in a list or range, and as vlan text elsewhere", () => {
    const vlan = q("30");
    expect(matchField(vlan, "30", true)).toBe("equal");
    expect(matchField(vlan, "10, 30, 50", true)).toBe("equal");
    expect(matchField(vlan, "20-40", true)).toBe("equal");
    expect(matchField(vlan, "300", true)).toBeNull();
    expect(matchField(vlan, "trunk carries vlan:30", false)).toBe("text");
    expect(matchField(vlan, "Room 30", false)).toBeNull();
    expect(matchField(vlan, "vlan 300", false)).toBeNull();
  });

  it("matches text with case ignored", () => {
    expect(matchField(q("ckt-1001"), "CKT-1001")).toBe("equal");
    expect(matchField(q("core"), "core-sw1")).toBe("text");
    expect(matchField(q("core"), "")).toBeNull();
  });
});

describe("findInDocument", () => {
  it("lists every IP plan row that holds an address, with where and field", () => {
    const found = findInDocument(q("10.20.30.5"), plan());
    expect(found?.matches.map((match) => `${match.where} · ${match.field} · ${match.relation}`)).toEqual([
      "Subnet 10.20.30.0/24 · Prefix · contains",
      "Host 10.20.30.5 · Address · equal",
    ]);
  });

  it("finds VLAN 30 in subnet and VLAN rows, not in other numbers", () => {
    const found = findInDocument(q("VLAN 30"), plan());
    const places = found?.matches.map((match) => match.where) ?? [];
    expect(places).toContain("Subnet 10.20.30.0/24");
    expect(places).toContain("Subnet 2001:db8:30::/64");
    expect(places).toContain("VLAN 30");
    expect(places).not.toContain("Subnet 10.20.40.0/24");
  });

  it("finds a circuit on a cable run, with a target that opens the schedule on that run", () => {
    const found = findInDocument(q("CKT-1001"), cables());
    expect(found?.matches).toEqual([
      { where: "Cable C-12", field: "Circuit", value: "CKT-1001", relation: "equal", target: { cable: "C-12" } },
    ]);
  });

  it("finds a circuit inventory row, a runbook step, and a rack device serial", () => {
    const inventory = normalizeCircuitInventory({ ...emptyCircuitInventory("WAN"), circuits: [{ id: "c1", circuitId: "CKT-1001", carrier: "Carrier A" }] });
    const runbook = normalizeRunbook({ ...emptyRunbook("Cutover"), steps: [{ id: "st1", task: "Move CKT-1001 to edge-sw2" }] });
    const racks = normalizeRackElevation({
      ...emptyRackElevation("Row A"),
      racks: [{ id: "k1", name: "A1", heightU: "42" }],
      devices: [{ id: "d1", rack: "A1", position: "10", heightU: "1", name: "core-sw1", serial: "SN-TEST-0001" }],
    });
    expect(inventory && runbook && racks).toBeTruthy();
    expect(findInDocument(q("CKT-1001"), { kind: "circuits", path: "wan.circuits.json", name: "WAN", document: inventory! })?.matches[0])
      .toMatchObject({ where: "Circuit CKT-1001", relation: "equal", target: { row: "c1", field: "circuitId" } });
    expect(findInDocument(q("CKT-1001"), { kind: "runbook", path: "cut.runbook.json", name: "Cutover", document: runbook! })?.matches[0])
      .toMatchObject({ field: "Task", relation: "text", target: { view: "steps", row: "st1", field: "task" } });
    expect(findInDocument(q("sn-test-0001"), { kind: "racks", path: "row-a.racks.json", name: "Row A", document: racks! })?.matches[0])
      .toMatchObject({ where: "Device core-sw1", field: "Serial", value: "SN-TEST-0001", target: { view: "devices", row: "d1", field: "serial" } });
  });

  it("gives a form field, a plan row, and a splice point a target", () => {
    const runbook = normalizeRunbook({ ...emptyRunbook("Cutover"), fields: { changeNumber: "CHG-TEST-9" } });
    expect(findInDocument(q("chg-test-9"), { kind: "runbook", path: "cut.runbook.json", name: "Cutover", document: runbook! })?.matches[0])
      .toMatchObject({ where: "Change record", target: { view: "record", field: expect.any(String) } });
    for (const match of findInDocument(q("10.20.0.0/16"), plan())?.matches ?? []) {
      expect(match.target).toMatchObject({ view: expect.stringMatching(/^(plan|subnets|vlans|hosts)$/), field: expect.any(String) });
    }
    const map = normalizeDocument({ ...emptyCableMap("Ring"), closures: [{ id: "sc1", label: "SC-TEST-1" }] });
    expect(findInDocument(q("sc-test-1"), { kind: "cablemap", path: "ring.cablemap.json", name: "Ring", document: map! })?.matches[0])
      .toMatchObject({ where: "Splice point SC-TEST-1", target: { splicePoint: "sc1" } });
  });

  it("gives a diagram match its source line", () => {
    const found = findInDocument(q("10.20.30.0/24"), {
      kind: "diagram",
      path: "campus.mmd",
      name: "Campus",
      source: "flowchart LR\n  a[core-sw1<br/>10.20.30.1] --> b[edge]\n",
    });
    expect(found?.matches).toEqual([
      { where: "Line 2", field: "", value: "a[core-sw1<br/>10.20.30.1] --> b[edge]", relation: "inside", target: { line: 2 } },
    ]);
  });

  it("caps the matches it lists and counts the rest", () => {
    const source = Array.from({ length: MAX_FIND_MATCHES + 5 }, (_, index) => `n${index}[core-sw${index}]`).join("\n");
    const found = findInDocument(q("core-sw"), { kind: "diagram", path: "many.mmd", name: "Many", source });
    expect(found?.matches).toHaveLength(MAX_FIND_MATCHES);
    expect(found?.more).toBe(5);
  });

  it("returns null when nothing matches", () => {
    expect(findInDocument(q("192.0.2.1"), plan())).toBeNull();
  });
});

describe("findValue", () => {
  it("sorts documents by kind, then path", () => {
    const result = findValue(q("core-sw1"), [
      cables(),
      { kind: "diagram", path: "b.mmd", name: "B", source: "a[core-sw1]" },
      { kind: "diagram", path: "a.mmd", name: "A", source: "a[core-sw1]" },
    ]);
    expect(result.documents.map((doc) => doc.path)).toEqual(["a.mmd", "b.mmd", "core.cablemap.json"]);
    expect(result).toMatchObject({ query: "core-sw1", as: "text", truncated: false });
  });
});

describe("parseFindKinds", () => {
  it("reads a comma list and refuses an unknown kind", () => {
    expect(parseFindKinds(undefined)).toHaveLength(6);
    expect(parseFindKinds("cablemap, ipplan")).toEqual(["cablemap", "ipplan"]);
    expect(parseFindKinds("cablemap,spreadsheets")).toBeNull();
  });
});
