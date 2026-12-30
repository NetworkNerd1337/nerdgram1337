import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { blankCircuit, emptyCircuitInventory, type Circuit } from "../src/circuits/model.js";
import { findSubjects, impactOf, impactSubjects, type ImpactKind } from "../src/impact.js";
import { impactRunbook } from "../src/impactRunbook.js";
import { emptyIpPlan, normalizeIpPlan } from "../src/ipplans/model.js";
import { blankRow, emptyRackElevation, normalizeRackElevation } from "../src/racks/model.js";
import { blankStep, emptyRunbook, normalizeRunbook } from "../src/runbooks/model.js";
import type { FindSource } from "../src/valueFind.js";
import { makeTempDataDir } from "./helpers.js";

const DEVICES: [name: string, role: string, rack?: string][] = [
  ["sw1", "Switch"],
  ["sw2", "Switch"],
  ["rtr1", "Router"],
  ["PP-01", "Patch panel"],
  ["PP-02", "Patch panel"],
];

function hall(devices = DEVICES) {
  return normalizeRackElevation({
    ...emptyRackElevation("Hall"),
    racks: [{ id: "k1", name: "R1" }, { id: "k2", name: "R2" }],
    devices: devices.map(([name, role, rack = "R1"], index) => ({ ...blankRow("devices", `d${index + 1}`), rack, name, role, position: String(index + 1) })),
  })!;
}

type End = [panel: string, port: string, side?: string];
const end = ([panel, port, side = ""]: End) => ({ rack: "R1", panel, port, side });
const run = (label: string, a: End, z: End, extra: Record<string, unknown> = {}) => ({ id: label.toLowerCase(), label, source: end(a), destination: end(z), status: "installed", ...extra });
const circuit = (circuitId: string, fields: Partial<Circuit> = {}): Circuit => ({ ...blankCircuit(circuitId.toLowerCase()), circuitId, ...fields });

// sw1 -> PP-01 -> PP-02 -> rtr1, a second path sw1 -> sw2, and an abandoned run.
const RUNS = [
  run("C-1", ["sw1", "Gi1/0/1"], ["PP-01", "1", "front"]),
  run("C-2", ["PP-01", "1", "rear"], ["PP-02", "1", "rear"]),
  run("C-3", ["PP-02", "01", "front"], ["rtr1", "Gi0/0"], { circuit: "EXA-1" }),
  run("C-4", ["sw1", "Gi1/0/2"], ["sw2", "Gi1/0/2"]),
  run("C-9", ["sw2", "Gi1/0/9"], ["rtr1", "Gi0/9"], { status: "abandoned" }),
];

function library(options: { runs?: unknown[]; map?: Record<string, unknown>; devices?: typeof DEVICES; circuits?: Circuit[]; extra?: FindSource[] } = {}): FindSource[] {
  const map = normalizeDocument({ ...emptyCableMap("Campus"), runs: options.runs ?? RUNS, ...options.map })!;
  const inventory = { ...emptyCircuitInventory("Carriers"), circuits: options.circuits ?? [circuit("EXA-1", { carrier: "Example Fiber", zDevice: "far1" })] };
  return [
    { kind: "racks", path: "Hall.racks.json", name: "Hall", document: hall(options.devices), hash: "" },
    { kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", document: map, hash: "" },
    { kind: "circuits", path: "Carriers.circuits.json", name: "Carriers", document: inventory, hash: "" },
    ...(options.extra ?? []),
  ];
}

const HOME: Record<ImpactKind, string> = { device: "Hall.racks.json", cable: "Campus.cablemap.json", fiber: "Campus.cablemap.json", circuit: "Carriers.circuits.json", pdu: "Hall.racks.json" };
/** Several things out of service together. */
function outage(items: [kind: ImpactKind, id: string][], sources = library()) {
  return impactOf(items.map(([kind, id]) => findSubjects(sources, kind, HOME[kind], id)[0]!), sources);
}
function impact(kind: ImpactKind, id: string, sources = library()) {
  const [subject] = findSubjects(sources, kind, HOME[kind], id);
  return impactOf(subject!, sources);
}
const cables = (report: ReturnType<typeof impact>) => report.cabling.map((item) => item.where).sort();

describe("cabling impact", () => {
  it("follows a cable through patch panels to the next device and stops", () => {
    const report = impact("cable", "c-2");
    expect(cables(report)).toEqual(["Cable C-1", "Cable C-2", "Cable C-3"]);
    expect(report.cabling[0]).toMatchObject({ where: "Cable C-2", direct: true });
    expect(report.devices.map((item) => [item.name, item.lost.map((lost) => `${lost.where} ${lost.port}`), item.keeps])).toEqual([
      ["far1", ["Circuit EXA-1 "], 0],
      ["rtr1", ["Cable C-3 Gi0/0"], 0],
      ["sw1", ["Cable C-1 Gi1/0/1"], 1],
    ]);
    expect(report.circuits).toMatchObject([{ id: "EXA-1", why: "Carried on Cable C-3", listed: true }]);
  });

  it("does not join two cables on the same face of a panel port", () => {
    const report = impact("cable", "C-1", library({ runs: [RUNS[0], run("C-5", ["PP-01", "1", "front"], ["sw2", "Gi1/0/5"])] }));
    expect(cables(report)).toEqual(["Cable C-1"]);
  });

  it("reads a front or rear face as a panel when no rack elevation has it", () => {
    const report = impact("cable", "C-1", library({ devices: [["sw1", "Switch"]] }));
    expect(cables(report)).toEqual(["Cable C-1", "Cable C-2", "Cable C-3"]);
    expect(report.devices.map((item) => [item.name, Boolean(item.place)])).toEqual([["far1", false], ["rtr1", false], ["sw1", true]]);
  });

  it("follows a device's own cables, and a panel's through it", () => {
    expect(cables(impact("device", "sw1"))).toEqual(["Cable C-1", "Cable C-2", "Cable C-3", "Cable C-4"]);
    expect(impact("device", "sw1").devices.map((item) => item.name)).toEqual(["far1", "rtr1", "sw2"]);
    expect(impact("device", "PP-01").devices.map((item) => item.name)).toEqual(["far1", "rtr1", "sw1"]);
    expect(cables(impact("device", "sw2"))).toEqual(["Cable C-4"]);
  });

  it("follows strands across a splice, and only the strands in use", () => {
    const map = {
      trunks: [
        { id: "t1", label: "F-1", media: "OS2", connector: "LC", strands: 12, sourcePanel: "PP-01", destinationPanel: "SP-1" },
        { id: "t2", label: "F-2", media: "OS2", connector: "LC", strands: 12, sourcePanel: "SP-1", destinationPanel: "PP-02" },
      ],
      closures: [{ id: "s1", label: "SP-1" }],
      splices: [{ id: "x1", closureId: "s1", fromTrunk: "t1", fromStrand: 3, toTrunk: "t2", toStrand: 5 }],
      strands: [{ trunkId: "t1", strand: 1, circuit: "EXA-7" }],
    };
    const runs = [
      run("P-1", ["sw1", "Te1"], ["PP-01", "3"], { trunkId: "t1", strand: "3" }),
      run("P-2", ["PP-02", "5"], ["rtr1", "Te2"], { trunkId: "t2", strand: "5" }),
    ];
    const report = impact("fiber", "F-1", library({ runs, map }));
    expect(cables(report)).toEqual(["Cable P-1", "Cable P-2", "Fiber cable F-1, strands 1, 3", "Fiber cable F-2, strand 5"]);
    expect(report.devices.map((item) => item.name)).toEqual(["rtr1", "sw1"]);
    expect(report.circuits).toMatchObject([{ id: "EXA-7", listed: false, why: "Carried on strand 1 of F-1" }]);
  });
});

describe("circuit and document impact", () => {
  it("lists a circuit's cabling and end devices once each", () => {
    const report = impact("circuit", "exa-1", library({ circuits: [circuit("EXA-1", { aDevice: "rtr1", aPort: "Gi0/0", zDevice: "far1" })] }));
    expect(cables(report)).toEqual(["Cable C-1", "Cable C-2", "Cable C-3"]);
    expect(report.devices.map((item) => [item.name, item.lostCount])).toEqual([["far1", 1], ["rtr1", 2], ["sw1", 1]]);
    expect(report.circuits).toEqual([]);
  });

  it("lists circuits that end on a device, without disconnected ones", () => {
    const circuits = [circuit("EXA-2", { aDevice: "SW2", aPort: "Gi1/0/8" }), circuit("EXA-3", { zDevice: "sw2", status: "Disconnected" })];
    expect(impact("device", "sw2", library({ circuits })).circuits).toMatchObject([{ id: "EXA-2", why: "A end on SW2 Gi1/0/8", document: "Carriers" }]);
    const far = impact("device", "sw2", library({ runs: [], circuits: [circuit("EXA-2", { aDevice: "sw2", zDevice: "RTR1", zPort: "Gi0/2" })] }));
    expect(far.devices).toMatchObject([{ name: "RTR1", rack: "R1", lost: [{ where: "Circuit EXA-2", port: "Gi0/2" }], place: { path: "Hall.racks.json" } }]);
  });

  it("lists the device's addresses, tags, and open runbook steps", () => {
    const plan = normalizeIpPlan({ ...emptyIpPlan("Plan"), hosts: [{ id: "h1", address: "10.0.0.2", device: "sw1", hostname: "sw1-mgmt" }, { id: "h2", address: "10.0.0.3", device: "sw2" }] })!;
    const book = { ...emptyRunbook("Swap"), steps: [{ ...blankStep("s1"), target: "SW1" }, { ...blankStep("s2"), target: "C-4" }, { ...blankStep("s3"), target: "sw2" }] };
    const closed = { ...book, fields: { ...book.fields, outcome: "Successful" } };
    const extra: FindSource[] = [
      { kind: "ipplan", path: "Plan.ipplan.json", name: "Plan", document: plan, hash: "" },
      { kind: "runbook", path: "Swap.runbook.json", name: "Swap", document: book, hash: "" },
      { kind: "runbook", path: "Old.runbook.json", name: "Old", document: closed, hash: "" },
      { kind: "diagram", path: "wan.mmd", name: "wan", source: "flowchart LR\n  A --> B\n  %% nerdgram:tag A device:sw1\n  %% nerdgram:tag B device:sw2 circuit:EXA-1\n", hash: "" },
    ];
    const report = impact("device", "sw1", library({ extra }));
    expect(report.addresses.map((item) => item.address)).toEqual(["10.0.0.2"]);
    expect(report.documents.map((item) => [item.path, item.uses.map((use) => use.names)])).toEqual([
      ["Swap.runbook.json", ["SW1", "C-4"]],
      ["wan.mmd", ["Device sw1", "Circuit EXA-1"]],
    ]);
  });

  it("says when a name is shared or nothing is recorded", () => {
    const devices: typeof DEVICES = [["sw1", "Switch"], ["sw1", "Switch", "R2"], ["idle", "Server"]];
    const sources = library({ devices });
    const first = impactOf(findSubjects(sources, "device", HOME.device, "d1")[0]!, sources);
    const second = impactOf(findSubjects(sources, "device", HOME.device, "d2")[0]!, sources);
    expect(first.notes[0]).toContain("Another device is named sw1.");
    expect(cables(first)).toContain("Cable C-1");
    expect(second.cabling).toEqual([]);
    expect(impact("device", "idle", sources).notes).toEqual(["No cable map records cabling on idle."]);
    expect(findSubjects(sources, "device", HOME.device, "sw1")).toHaveLength(2);
  });

  it("finds subjects, exact names first", () => {
    const { subjects, more } = impactSubjects(library(), "sw1");
    expect(more).toBe(0);
    expect(subjects.map((item) => [item.kind, item.name])).toEqual([["device", "sw1"], ["cable", "C-1"], ["cable", "C-4"]]);
    expect(impactSubjects(library(), " ").subjects).toEqual([]);
  });
});

describe("power impact", () => {
  type Row = Record<string, string>;
  function powered(devices: Row[], pdus: Row[] = [], extra: FindSource[] = []) {
    const document = normalizeRackElevation({
      ...emptyRackElevation("Hall"),
      racks: [{ id: "k1", name: "R1" }, { id: "k2", name: "R2" }],
      devices: devices.map((row, index) => ({ ...blankRow("devices", `d${index + 1}`), rack: "R1", role: "Switch", ...row })),
      pdus: [{ name: "PDU-A", feed: "A" }, { name: "PDU-B", feed: "B" }, { name: "PDU-A", rack: "R2", feed: "A" }, ...pdus].map((row, index) => ({ ...blankRow("pdus", `p${index + 1}`), rack: "R1", voltage: "200", amps: "10", ...row })),
    })!;
    return [{ kind: "racks", path: "Hall.racks.json", name: "Hall", document, hash: "" } satisfies FindSource, ...library().slice(1), ...extra];
  }
  const results = (report: ReturnType<typeof impact>) => report.power.map((row) => [row.name, row.outcome, row.keeps.join()]);

  it("tells devices that go down from those another PDU feeds and those it cannot tell", () => {
    const report = impact("pdu", "p1", powered([
      { name: "dual", psu1Pdu: "PDU-A", psu1Outlet: "1", psu2Pdu: "PDU-B" },
      { name: "single", psu1Pdu: "pdu-a", psu1Outlet: "2" },
      { name: "both", psu1Pdu: "PDU-A", psu2Pdu: "PDU-A" },
      { name: "partial", psu1Pdu: "PDU-A", psuCount: "2" },
      { name: "typo", psu1Pdu: "PDU-A", psu2Pdu: "PDU-Z" },
      { name: "other", psu1Pdu: "PDU-B" },
      { name: "nextrack", rack: "R2", psu1Pdu: "PDU-A" },
    ]));
    expect(results(report)).toEqual([["both", "down", ""], ["single", "down", ""], ["partial", "check", ""], ["typo", "check", ""], ["dual", "stays", "PDU-B"]]);
    expect(report.power[1]).toMatchObject({ supplies: [{ psu: 1, outlet: "2" }], place: { target: { view: "devices", row: "d2" } } });
    expect(report.power.map((row) => row.why)).toEqual(["", "", "2 power supplies, but only 1 names a PDU", "PSU 2 names PDU-Z, which is not a PDU in rack R1", ""]);
    expect(report.totals).toMatchObject({ power: 5, powerDown: 2 });
    expect(report.notes).toContain("2 devices may lose power. The tables below follow only devices that lose every recorded feed.");
  });

  it("marks a PDU named from another rack to check, not down", () => {
    const sources = powered([{ name: "far", psu1Pdu: "PDU-C" }, { name: "farsafe", psu1Pdu: "PDU-C", psu2Pdu: "PDU-B" }], [{ name: "PDU-C", rack: "R2" }]);
    expect(results(impact("pdu", "PDU-C", sources))).toEqual([["far", "check", ""], ["farsafe", "stays", "PDU-B"]]);
  });

  it("follows every device that goes down, and no other", () => {
    const plan = normalizeIpPlan({ ...emptyIpPlan("Plan"), hosts: [{ id: "h1", address: "10.0.0.2", device: "SW1" }, { id: "h2", address: "10.0.0.3", device: "sw2" }] })!;
    const book = { ...emptyRunbook("Swap"), steps: [{ ...blankStep("s1"), target: "pdu-a" }] };
    const extra: FindSource[] = [
      { kind: "ipplan", path: "Plan.ipplan.json", name: "Plan", document: plan, hash: "" },
      { kind: "runbook", path: "Swap.runbook.json", name: "Swap", document: book, hash: "" },
    ];
    const rows = (psu2Pdu: string) => [
      { name: "sw1", psu1Pdu: "PDU-A" },
      { name: "sw2", psu1Pdu: "PDU-A", psu2Pdu },
      { name: "rtr1", role: "Router", psu1Pdu: "PDU-B" },
      { name: "PP-01", role: "Patch panel", psu1Pdu: "PDU-A" },
      { name: "PP-02", role: "Patch panel" },
    ];
    const one = impact("pdu", "p1", powered(rows("PDU-B"), [], extra));
    expect(one.devices.map((item) => item.name)).toEqual(["far1", "rtr1", "sw2"]);
    expect(one.circuits.map((item) => item.id)).toEqual(["EXA-1"]);
    expect(one.addresses).toMatchObject([{ address: "10.0.0.2", device: "sw1" }]);
    expect(one.documents.map((item) => item.path)).toEqual(["Swap.runbook.json"]);
    // The panel has no power and still passes its cabling, so nothing starts from it.
    expect(impact("pdu", "p1", powered([rows("")[3]!])).cabling).toEqual([]);
    const both = impact("pdu", "p1", powered(rows("PDU-A"), [], extra));
    expect(both.devices.map((item) => item.name)).toEqual(["far1", "rtr1"]);
    expect(both.addresses).toHaveLength(2);
  });

  it("takes down a dual-fed server only when both of its PDUs are chosen", () => {
    const sources = powered([{ name: "sw1", psu1Pdu: "PDU-A", psu1Outlet: "3", psu2Pdu: "PDU-B", psu2Outlet: "4" }]);
    expect(results(impact("pdu", "p1", sources))).toEqual([["sw1", "stays", "PDU-B"]]);
    expect(results(impact("pdu", "p2", sources))).toEqual([["sw1", "stays", "PDU-A"]]);
    const both = outage([["pdu", "p1"], ["pdu", "p2"]], sources);
    expect(results(both)).toEqual([["sw1", "down", ""]]);
    expect(both.power[0]!.supplies).toEqual([{ psu: 1, outlet: "3", pdu: "PDU-A" }, { psu: 2, outlet: "4", pdu: "PDU-B" }]);
    expect(both.devices.map((item) => item.name)).toEqual(["far1", "rtr1", "sw2"]);
    // The PDU of that name in the next rack does not count.
    expect(results(outage([["pdu", "p2"], ["pdu", "p3"]], sources))).toEqual([["sw1", "stays", "PDU-A"]]);
  });

  it("moves the load of two lost PDUs to a third", () => {
    const sources = powered([
      { name: "x", powerTypical: "1000", psu1Pdu: "PDU-A", psu2Pdu: "PDU-C" },
      { name: "y", powerTypical: "1000", psu1Pdu: "PDU-B", psu2Pdu: "PDU-C" },
    ], [{ name: "PDU-C" }]);
    expect(impact("pdu", "p1", sources).notes).toEqual([]);
    expect(outage([["pdu", "p1"], ["pdu", "p2"]], sources).notes).toEqual(["PDU-C would carry 2000 W without PDU-A and PDU-B, over 80% of its rating (1600 W)."]);
  });

  it("names a PDU the moved load would overload", () => {
    // 200 V at 10 A may carry 1600 W.
    const dual = { psu1Pdu: "PDU-A", psu2Pdu: "PDU-B" };
    expect(impact("pdu", "p1", powered([{ name: "x", powerTypical: "1000", ...dual }, { name: "y", powerTypical: "700", ...dual }])).notes).toEqual([
      "PDU-B would carry 1700 W without PDU-A, over 80% of its rating (1600 W).",
    ]);
    expect(impact("pdu", "p1", powered([{ name: "x", powerTypical: "1000", ...dual }])).notes).toEqual([]);
    expect(impact("pdu", "p1", powered([{ name: "x", powerTypical: "1700", psu1Pdu: "PDU-B" }])).notes).toEqual(["No power supply in Hall names PDU-A."]);
  });

  it("finds PDUs by name and needs a row id when two racks share one", () => {
    const sources = powered([]);
    expect(impactSubjects(sources, "pdu-a").subjects).toMatchObject([{ kind: "pdu", detail: "Rack R1 · Feed A" }, { kind: "pdu", detail: "Rack R2 · Feed A" }]);
    expect(findSubjects(sources, "pdu", HOME.pdu, "PDU-A")).toHaveLength(2);
    expect(findSubjects(sources, "pdu", HOME.pdu, "p3")).toMatchObject([{ id: "p3" }]);
  });
});

describe("several things at once", () => {
  it("counts a device's cables across the whole outage", () => {
    const keeps = (report: ReturnType<typeof impact>) => report.devices.find((item) => item.name === "sw1")!.keeps;
    expect([keeps(impact("cable", "C-1")), keeps(impact("cable", "C-4"))]).toEqual([1, 1]);
    const both = outage([["cable", "C-1"], ["cable", "C-4"]]);
    expect(keeps(both)).toBe(0);
    expect(both.subjects.map((item) => item.name)).toEqual(["C-1", "C-4"]);
    expect(both.devices[0]).toMatchObject({ name: "far1" });
  });

  it("leaves chosen devices and circuits out of what they affect", () => {
    const both = outage([["device", "sw1"], ["device", "sw2"], ["circuit", "EXA-1"]]);
    expect(both.devices.map((item) => item.name)).toEqual(["far1", "rtr1"]);
    expect(both.circuits).toEqual([]);
    expect(both.locations).toEqual(["Rack R1"]);
  });

  it("names a chosen thing with no cabling when the others have some", () => {
    const sources = library({ devices: [...DEVICES, ["idle", "Server"]] });
    expect(outage([["device", "sw2"], ["device", "idle"]], sources).notes).toEqual(["No cable map records cabling on idle."]);
  });
});

describe("change runbook from impact", () => {
  const steps = (doc: ReturnType<typeof impactRunbook>, phase: string) => doc.steps.filter((step) => step.phase === phase).map((step) => step.task);

  it("fills what the library records and leaves the rest blank", () => {
    const doc = impactRunbook(outage([["device", "sw1"], ["cable", "C-4"]]), "2026-01-05 09:30 UTC");
    expect(doc.name).toBe("Change to sw1 and 1 more");
    expect(doc.fields).toMatchObject({
      shortDescription: "Change to sw1 and 1 more",
      configurationItems: "sw1, C-4, far1, rtr1, sw2",
      affectedServices: "EXA-1 (Example Fiber)",
      locations: "Rack R1",
      state: "Draft",
      implementationPlan: "",
      backoutPlan: "",
      changeOwner: "",
      plannedStart: "",
      risk: "",
      impact: "",
    });
    expect(doc.fields.riskAnalysis).toContain("From Impact view on 2026-01-05 09:30 UTC.");
    expect(doc.fields.riskAnalysis).toContain("Out of service together: Device sw1 (Rack R1); Cable C-4");
    expect(doc.fields.riskAnalysis).toContain("Routing, spanning tree, and failover are not recorded");
    expect(steps(doc, "Pre-check")).toEqual(["sw1", "far1", "rtr1", "sw2"].map((name) => `Confirm the state of device ${name}`).concat("Confirm the state of circuit EXA-1"));
    expect(steps(doc, "Validation")).toHaveLength(5);
    expect(doc.steps).toHaveLength(10);
    expect(doc.steps[1]).toMatchObject({ id: "s2", target: "far1", details: "Loses Circuit EXA-1", status: "Not started" });
    expect(normalizeRunbook(doc)).toEqual(doc);
  });

  it("lists devices that stay up or need a check as such", () => {
    const report = outage([["device", "sw1"]]);
    const row = (name: string, outcome: "stays" | "check" | "down") => ({ name, rack: "R1", status: "", supplies: [], keeps: outcome === "stays" ? ["PDU-B"] : [], outcome, why: outcome === "check" ? "No PDU" : "", place: { kind: "racks" as const, path: HOME.device } });
    const doc = impactRunbook({ ...report, power: [row("dark", "down"), row("maybe", "check"), row("safe", "stays")], totals: { ...report.totals, power: 3, powerDown: 1 } }, "now");
    expect(doc.fields.riskAnalysis).toContain("Lose power:\n- dark, rack R1");
    expect(doc.fields.riskAnalysis).toContain("Not counted as losing power:\n- maybe, rack R1: check. No PDU\n- safe, rack R1: stays up, fed by PDU-B");
    expect(doc.fields.configurationItems).not.toMatch(/maybe|safe/);
    expect(doc.steps.map((step) => step.target)).not.toContain("safe");
  });

  it("groups many devices by rack, keeps to 100 steps, and says what it left out", () => {
    const base = impact("cable", "C-1");
    const device = (index: number, racks: number) => ({ name: `server-with-a-long-name-${index}`, rack: `R${index % racks}`, lost: [{ where: `Cable C-${index}`, port: "eth0", place: { kind: "cablemap" as const, path: "Campus.cablemap.json" } }], lostCount: 1, keeps: 0 });
    const many = (count: number, racks: number, total = count) => ({ ...base, circuits: [], devices: Array.from({ length: count }, (_, index) => device(index, racks)), totals: { ...base.totals, circuits: 0, devices: total } });
    const grouped = impactRunbook(many(40, 4), "now");
    expect(steps(grouped, "Pre-check")).toEqual(["R0", "R1", "R2", "R3"].map((rack) => `Confirm the state of the 10 devices in rack ${rack}`));
    expect(grouped.steps[0]!.details).toContain("server-with-a-long-name-0, server-with-a-long-name-4");
    const huge = impactRunbook(many(500, 200, 900), "now");
    expect(huge.steps).toHaveLength(100);
    expect(huge.steps[49]).toMatchObject({ phase: "Pre-check", task: "Confirm the state of 152 more items" });
    expect(huge.fields.riskAnalysis.length).toBeLessThanOrEqual(16_100);
    expect(huge.fields.riskAnalysis).toMatch(/Lose a connection:\n[^]*- \d+ more, not listed here/);
    expect(huge.fields.configurationItems).toMatch(/, and \d+ more$/);
    const listed = huge.fields.configurationItems.split(", ").length - 2;
    expect(huge.fields.configurationItems).toMatch(new RegExp(`and ${900 - listed} more$`));
    expect(normalizeRunbook(huge)).toEqual(huge);
  });

  it("makes a file name from a name with a slash", () => {
    const report = impact("device", "sw1");
    expect(impactRunbook({ ...report, subjects: [{ ...report.subject, name: "10.0.0.0/24: core" }] }, "now").name).toBe("Change to 10.0.0.0-24- core");
  });
});

describe("impact routes", () => {
  let cleanup: () => Promise<void> = async () => undefined;
  afterEach(() => cleanup());

  it("serves the report and the search, and names what is wrong with a request", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    for (const source of library()) if (source.kind !== "diagram") await fs.writeFile(path.join(temp.dir, source.path), JSON.stringify(source.document));
    const api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
    const get = (url: string, query: Record<string, string>) => request(api).get(url).query(query).set("Host", "127.0.0.1:8787");
    const report = await get("/api/impact", { kind: "cable", path: HOME.cable, id: "C-2" });
    expect(report.status).toBe(200);
    expect(report.body.totals).toEqual({ power: 0, powerDown: 0, devices: 3, circuits: 1, cabling: 3, addresses: 0, documents: 0 });
    const several = await request(api).get(`/api/impact?${new URLSearchParams([["kind", "cable"], ["path", HOME.cable], ["id", "C-1"], ["kind", "device"], ["path", HOME.device], ["id", "sw2"], ["kind", "cable"], ["path", HOME.cable], ["id", "c-1"]])}`).set("Host", "127.0.0.1:8787");
    expect(several.body.subjects.map((item: { name: string }) => item.name)).toEqual(["C-1", "sw2"]);
    const uneven = await request(api).get(`/api/impact?kind=cable&path=${HOME.cable}&id=C-1&kind=device`).set("Host", "127.0.0.1:8787");
    expect(uneven).toMatchObject({ status: 400, body: { error: "Send kind, path, and id once for each item." } });
    const tooMany = Array.from({ length: 21 }, () => `kind=cable&path=${HOME.cable}&id=C-1`).join("&");
    expect((await request(api).get(`/api/impact?${tooMany}`).set("Host", "127.0.0.1:8787")).body.error).toBe("Send at most 20 items.");
    expect((await get("/api/impact/subjects", { q: "exa" })).body.subjects).toMatchObject([{ kind: "circuit", id: "exa-1" }]);
    expect((await get("/api/impact", { kind: "cable", path: HOME.cable, id: "nope" })).status).toBe(404);
    expect((await get("/api/impact", { kind: "device", path: HOME.cable, id: "sw1" })).status).toBe(400);
    expect((await get("/api/impact", { kind: "rack", path: HOME.device, id: "R1" })).status).toBe(400);
    expect((await get("/api/impact", { kind: "device", path: "../Hall.racks.json", id: "sw1" })).status).toBe(404);
  });
});
