import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap, normalizeDocument, type CableMapDocument } from "../src/cableMap/model.js";
import { emptyCircuitInventory, normalizeCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { rackPlanVlanWarnings, type PlanForRack } from "../src/ipplans/rackAddresses.js";
import { emptyIpPlan } from "../src/ipplans/model.js";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../src/racks/model.js";
import { portKey, portUsage } from "../src/racks/portLinks.js";
import { addDevicePorts } from "../src/racks/ports.js";
import type { FindSource } from "../src/valueFind.js";
import { makeTempDataDir } from "./helpers.js";

const HALL = "Sites/Hall.racks.json";

function hall(): RackElevationDocument {
  const doc = normalizeRackElevation({
    ...emptyRackElevation("Hall"),
    racks: [{ id: "k1", name: "R1" }, { id: "k2", name: "R2" }],
    devices: [
      { ...blankRow("devices", "d1"), rack: "R1", name: "sw1", position: "10", role: "Switch" },
      { ...blankRow("devices", "d2"), rack: "R1", name: "PP-01", position: "12", role: "Patch panel" },
      { ...blankRow("devices", "d3"), rack: "R2", name: "PP-01", position: "12", role: "Patch panel" },
      { ...blankRow("devices", "d4"), rack: "R2", name: "sw2", position: "10", role: "Switch" },
    ],
  })!;
  const one = addDevicePorts(doc, { rack: "R1", device: "sw1" }, ["Gi1/0/1", "Gi1/0/2"], { vlan: "10", taggedVlans: "20,100-200" }).document;
  return addDevicePorts(one, { rack: "R1", device: "PP-01" }, ["1", "2"]).document;
}

type End = [panel: string, port: string, extra?: Record<string, string>];
const end = ([panel, port, extra]: End) => ({ rack: "R1", panel, port, ...extra });
const run = (label: string, source: End, destination: End, extra: Record<string, string> = {}) => ({
  id: `id-${label}`,
  label,
  source: end(source),
  destination: end(destination),
  ...extra,
});

function campus(runs: unknown[]): CableMapDocument {
  return normalizeDocument({ ...emptyCableMap("Campus"), runs, rackElevations: [HALL] })!;
}

function carriers(circuits: Record<string, string>[]): CircuitInventoryDocument {
  return normalizeCircuitInventory({ ...emptyCircuitInventory("Carriers"), circuits })!;
}

const mapSource = (runs: unknown[], file = "Campus.cablemap.json"): FindSource =>
  ({ kind: "cablemap", path: file, name: "Campus", document: campus(runs) }) as FindSource;
const circuitSource = (circuits: Record<string, string>[]): FindSource =>
  ({ kind: "circuits", path: "Carriers.circuits.json", name: "Carriers", document: carriers(circuits) }) as FindSource;

const linksOn = (usage: ReturnType<typeof portUsage>, device: string, name: string) =>
  usage.ports.find((port) => port.device === device && port.name === name)!.links;
const messages = (sources: FindSource[], doc = hall()) => portUsage(HALL, doc, sources).warnings.map((item) => item.message);

describe("port connections", () => {
  it.each([
    ["GigabitEthernet1/0/1", "gi1/0/1"],
    ["Gi 1/0/1", "Gi1/0/1"],
    ["TenGigE0/0/0/1", "Te0/0/0/1"],
    ["Ethernet1/49", "Eth1/49"],
    ["Port 01", "1"],
    ["GE-0/0/1", "ge-0/0/1"],
  ])("matches %s with %s", (a, b) => {
    expect(portKey(a)).toBe(portKey(b));
  });

  it("keeps different ports apart", () => {
    expect(portKey("Gi1/0/1")).not.toBe(portKey("Te1/0/1"));
    expect(portKey("Gi1/0/1")).not.toBe(portKey("Gi1/0/11"));
  });

  it("shows the run and the circuit on a port, with the other end", () => {
    const usage = portUsage(HALL, hall(), [
      mapSource([run("C-1", ["SW1", "GigabitEthernet1/0/1"], ["PP-01", "01"])]),
      circuitSource([{ id: "c1", circuitId: "EXA-100", aDevice: "sw1", aPort: "Gi1/0/2", zSite: "Depot" }]),
    ]);
    expect(linksOn(usage, "sw1", "Gi1/0/1")).toEqual([
      { kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", where: "Cable C-1", far: "PP-01 01", target: { cable: "C-1" } },
    ]);
    expect(linksOn(usage, "PP-01", "1")[0]).toMatchObject({ where: "Cable C-1", far: "SW1 GigabitEthernet1/0/1" });
    expect(linksOn(usage, "PP-01", "2")).toEqual([]);
    expect(linksOn(usage, "sw1", "Gi1/0/2")[0]).toMatchObject({ kind: "circuits", far: "Depot", target: { row: "c1", field: "aPort" } });
    expect(usage.warnings).toEqual([]);
  });

  it("matches a panel by its rack", () => {
    const usage = portUsage(HALL, hall(), [mapSource([run("C-1", ["PP-01", "1", { rack: "R2" }], ["x", "1"])])]);
    expect(linksOn(usage, "PP-01", "1")).toEqual([]);
    expect(usage.warnings).toEqual([]);
  });

  it("groups ports the device does not list, and says nothing about a device with none", () => {
    const runs = [1, 2, 3, 4, 5, 6].map((n) => run(`C-${n}`, ["sw1", `Gi1/0/${n + 40}`], ["x", String(n)]));
    expect(messages([mapSource(runs)])).toEqual([
      "Campus uses 6 ports that sw1 does not list: Gi1/0/41, Gi1/0/42, Gi1/0/43, Gi1/0/44, Gi1/0/45, and 1 more.",
    ]);
    expect(messages([mapSource([run("C-1", ["sw2", "Gi1/0/9", { rack: "R2" }], ["x", "1"])])])).toEqual([]);
  });

  it("does not guess which rack a circuit means when the name is shared", () => {
    expect(messages([circuitSource([{ id: "c1", circuitId: "X", aDevice: "PP-01", aPort: "48" }])])).toEqual([]);
  });

  it("warns about two cables on a switch port", () => {
    const two = [run("C-1", ["sw1", "Gi1/0/1"], ["x", "1"]), run("C-2", ["sw1", "gigabitethernet1/0/1"], ["x", "2"])];
    expect(messages([mapSource(two)])).toEqual(["sw1 Gi1/0/1 has 2 cables: C-1, C-2."]);
    expect(messages([mapSource([two[0], { ...two[1]!, status: "abandoned" }])])).toEqual([]);
    expect(messages([mapSource([two[0]]), mapSource([two[0]], "Copy.cablemap.json")])).toEqual([]);
    const strands = two.map((item) => ({ ...item, trunkId: "t1" }));
    expect(messages([mapSource(strands)])).toEqual([]);
  });

  it("allows one cable on each side of a patch panel port", () => {
    const on = (label: string, side: string) => run(label, ["PP-01", "1", { side }], ["x", label]);
    expect(messages([mapSource([on("C-1", "front"), on("C-2", "rear")])])).toEqual([]);
    expect(messages([mapSource([on("C-1", ""), on("C-2", "")])])).toEqual([]);
    expect(messages([mapSource([on("C-1", "front"), on("C-2", "front")])])).toEqual(["PP-01 1 has 2 cables: C-1, C-2."]);
    expect(messages([mapSource([on("C-1", ""), on("C-2", ""), on("C-3", "")])])).toHaveLength(1);
  });

  it("keeps one device", () => {
    expect(portUsage(HALL, hall(), [], "SW1").ports.map((port) => port.name)).toEqual(["Gi1/0/1", "Gi1/0/2"]);
  });
});

describe("port VLANs and linked IP plans", () => {
  const plan = (vlans: string[], name = "Lab"): PlanForRack => ({
    path: `${name}.ipplan.json`,
    name,
    subnets: [],
    hosts: [],
    vlans: vlans.map((vlanId, index) => ({ id: `v${index}`, vlanId, name: "", purpose: "", vrf: "", status: "", notes: "" })),
  });

  it("warns once per device for VLANs in no linked plan", () => {
    const { ports } = hall();
    expect(rackPlanVlanWarnings(ports, [plan(["10", "20", "150"])])).toEqual([]);
    expect(rackPlanVlanWarnings(ports, [plan(["10"])])).toEqual([
      expect.objectContaining({ portId: ports[0]!.id, planPath: "Lab.ipplan.json", message: "sw1: VLANs 20, 100-200 are not in IP plan Lab. First on Gi1/0/1." }),
    ]);
    expect(rackPlanVlanWarnings(ports, [plan(["10", "20"]), plan(["150"], "Two")])).toEqual([]);
  });

  it("checks nothing without plan VLANs, and never VLAN 1", () => {
    const { ports } = hall();
    expect(rackPlanVlanWarnings(ports, [])).toEqual([]);
    expect(rackPlanVlanWarnings(ports, [plan([])])).toEqual([]);
    expect(rackPlanVlanWarnings([{ ...ports[0]!, vlan: "1", taggedVlans: "all" }], [plan(["10"])])).toEqual([]);
  });
});

describe("port usage route", () => {
  const HOST = "127.0.0.1:8787";
  let dir = "";
  let cleanup: () => Promise<void> = async () => undefined;
  let api: ReturnType<typeof createApp>;

  beforeEach(async () => {
    ({ dir, cleanup } = await makeTempDataDir());
    api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
    await fs.mkdir(path.join(dir, "Sites"));
    await fs.writeFile(path.join(dir, HALL), JSON.stringify(hall()));
    await fs.writeFile(path.join(dir, "Campus.cablemap.json"), JSON.stringify(campus([run("C-1", ["sw1", "Gi1/0/1"], ["PP-01", "9"])])));
    const plan = { ...emptyIpPlan("Lab"), rackElevations: [HALL], vlans: [{ id: "v1", vlanId: "10" }] };
    await fs.writeFile(path.join(dir, "Lab.ipplan.json"), JSON.stringify(plan));
  });
  afterEach(() => cleanup());

  const get = (url: string, query: Record<string, string>) => request(api).get(url).query(query).set("Host", HOST);

  it("reads the library, and changes nothing", async () => {
    const before = await fs.readFile(path.join(dir, HALL), "utf8");
    const all = await get("/api/racks/ports", { path: HALL });
    expect(all.status, JSON.stringify(all.body)).toBe(200);
    expect(all.body.ports).toHaveLength(4);
    expect(all.body.ports[0].links[0]).toMatchObject({ where: "Cable C-1", far: "PP-01 9" });
    expect(all.body.warnings[0]).toMatchObject({ device: "PP-01", rack: "R1", message: "Campus uses a port that PP-01 does not list: 9." });
    expect(await fs.readFile(path.join(dir, HALL), "utf8")).toBe(before);
    expect((await get("/api/racks/ports", { path: HALL, device: "sw1" })).body.ports).toHaveLength(2);
    expect((await get("/api/racks/ports", { path: HALL, device: "nope" })).status).toBe(404);
    expect((await get("/api/racks/ports", {})).status).toBe(400);
    const plans = await get("/api/racks/ipplans", { path: HALL });
    expect(plans.body.plans[0].vlans[0].vlanId).toBe("10");
  });
});
