import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { emptyCircuitInventory, normalizeCircuitInventory } from "../src/circuits/model.js";
import { findFreePorts, freePortNotes } from "../src/racks/freePorts.js";
import { findRackSpace, gapLabel, gapRoomText } from "../src/racks/freeSpace.js";
import { rackElevationSvg } from "../src/racks/elevation.js";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../src/racks/model.js";
import { portUsage } from "../src/racks/portLinks.js";
import type { FindSource } from "../src/valueFind.js";
import { makeTempDataDir } from "./helpers.js";

const HALL = "Sites/Hall.racks.json";
type Row = Record<string, string>;

function elevation(tables: { racks?: Row[]; devices?: Row[]; ports?: Row[]; pdus?: Row[] }): RackElevationDocument {
  const rows = (table: "racks" | "devices" | "ports" | "pdus") => (tables[table] ?? []).map((row, index) => ({ ...blankRow(table, `${table}-${index}`), ...row }));
  return normalizeRackElevation({ ...emptyRackElevation("Hall"), racks: rows("racks"), devices: rows("devices"), ports: rows("ports"), pdus: rows("pdus") })!;
}

const PORTS: Row[] = [
  { name: "Gi1/0/1", status: "Free" },
  { name: "Gi1/0/2", status: "" },
  { name: "Gi1/0/3", status: "Reserved" },
  { name: "Gi1/0/4", status: "Free" },
  { name: "Gi1/0/5", status: "" },
  { name: "Gi1/0/6", status: "Free", poe: "PoE++", speed: "10 Gbps", type: "SFP+" },
  { name: "Gi1/0/10", status: "Free", poe: "PoE", speed: "1G", type: "RJ45" },
  { name: "Gi1/0/11", status: "Disabled" },
  { name: "Gi1/0/12", status: "Active" },
].map((port) => ({ rack: "R1", device: "sw1", ...port }));

const hall = (ports = PORTS) => elevation({ racks: [{ name: "R1" }], devices: [{ rack: "R1", name: "sw1", position: "10", role: "Switch" }], ports });

const cable = (label: string, port: string, extra: Row = {}) => ({
  id: label,
  label,
  source: { rack: "R1", panel: "sw1", port },
  destination: { rack: "R9", panel: "PP-9", port: "1" },
  ...extra,
});
const map = (runs: unknown[]) => normalizeDocument({ ...emptyCableMap("Campus"), runs, rackElevations: [HALL] })!;
const carriers = (circuits: Row[]) => normalizeCircuitInventory({ ...emptyCircuitInventory("Carriers"), circuits })!;
const SOURCES = [
  { kind: "cablemap", path: "Campus.cablemap.json", name: "Campus", document: map([cable("C-1", "GigabitEthernet1/0/1"), cable("C-4", "Gi1/0/4", { status: "Abandoned" })]) },
  { kind: "circuits", path: "Carriers.circuits.json", name: "Carriers", document: carriers([{ id: "c1", circuitId: "EXA-1", aDevice: "sw1", aPort: "Gi1/0/5", status: "Active" }]) },
] as unknown as FindSource[];

const names = (found: { ports: { name: string }[] }) => found.ports.map((port) => port.name);

describe("find a free port", () => {
  it("offers ports marked Free or blank with nothing on them, in port order", () => {
    const doc = hall();
    const found = findFreePorts(doc, portUsage(HALL, doc, SOURCES));
    expect(names(found)).toEqual(["Gi1/0/2", "Gi1/0/4", "Gi1/0/6", "Gi1/0/10"]);
    // Marked Free, with a cable under another spelling of its name.
    expect(found.checks).toMatchObject([{ name: "Gi1/0/1", link: { where: "Cable C-1" } }]);
    expect(found.inUse).toBe(1);
    expect(found.leftOut).toEqual(expect.arrayContaining([{ status: "Reserved", count: 1 }, { status: "Disabled", count: 1 }, { status: "Active", count: 1 }]));
    expect(freePortNotes(found).join(" ")).toContain("1 port has a cable or an active circuit.");
  });

  it("warns on the Ports tab about a port marked Free that is in use", () => {
    const doc = hall();
    expect(portUsage(HALL, doc, SOURCES).warnings.map((item) => item.message)).toEqual(["sw1 Gi1/0/1 is marked Free, but Cable C-1 in Campus is on it."]);
  });

  it("filters by type, speed, and PoE level", () => {
    const doc = hall();
    const usage = portUsage(HALL, doc, SOURCES);
    expect(names(findFreePorts(doc, usage, { speed: "10g" }))).toEqual(["Gi1/0/6"]);
    expect(names(findFreePorts(doc, usage, { type: "rj45" }))).toEqual(["Gi1/0/10"]);
    expect(names(findFreePorts(doc, usage, { poe: "PoE" }))).toEqual(["Gi1/0/6", "Gi1/0/10"]);
    expect(names(findFreePorts(doc, usage, { poe: "PoE+" }))).toEqual(["Gi1/0/6"]);
    expect(names(findFreePorts(doc, usage, { poe: "Off" }))).toEqual(["Gi1/0/2", "Gi1/0/4"]);
    expect(names(findFreePorts(doc, usage, { device: "SW1", rack: "r2" }))).toEqual([]);
  });

  it("does not offer a port whose cables are not known, or one another row marks as taken", () => {
    const saved = hall();
    const usage = portUsage(HALL, saved, SOURCES);
    const edited = hall([...PORTS, { rack: "R1", device: "sw1", name: "Gi1/0/20", status: "Free" }, { rack: "R1", device: "sw1", name: "GigabitEthernet1/0/2", status: "Reserved" }]);
    const found = findFreePorts(edited, usage);
    expect(names(found)).toEqual(["Gi1/0/4", "Gi1/0/6", "Gi1/0/10"]);
    expect(found.unchecked).toBe(1);
  });
});

const labels = (doc: RackElevationDocument, query: Parameters<typeof findRackSpace>[1]) => findRackSpace(doc, query).gaps.map((gap) => `${gap.rack} ${gapLabel(gap)}`);

describe("find rack space", () => {
  const racks = [{ name: "R1", row: "A", heightU: "10" }];
  const devices = [
    { rack: "R1", name: "a", position: "3", heightU: "2" },
    { rack: "R1", name: "b", position: "8", heightU: "1", face: "Rear" },
  ];

  it("lists each gap that fits, the smallest first", () => {
    const doc = elevation({ racks, devices });
    expect(labels(doc, { height: 2 })).toEqual(["R1 U1 to U2", "R1 U5 to U10"]);
    expect(labels(doc, { height: 3 })).toEqual(["R1 U5 to U10"]);
    expect(labels(doc, { height: 1, face: "rear" })).toEqual(["R1 U9 to U10", "R1 U1 to U7"]);
    expect(labels(doc, { height: 1, fullDepth: true })).toEqual(["R1 U1 to U2", "R1 U9 to U10", "R1 U5 to U7"]);
    expect(labels(doc, { height: 7 })).toEqual([]);
  });

  it("uses the rack's own numbering, and the position it gives lands in the gap", () => {
    const doc = elevation({ racks: [{ ...racks[0]!, numbering: "Top to bottom" }], devices });
    const [small, large] = findRackSpace(doc, { height: 2 }).gaps;
    expect([gapLabel(small!), gapLabel(large!)]).toEqual(["U1 to U2", "U5 to U10"]);
    expect(small).toMatchObject({ position: 1, bottomSlot: 9, topSlot: 10 });
    const filled = elevation({ racks: [{ ...racks[0]!, numbering: "Top to bottom" }], devices: [...devices, { rack: "R1", name: "new", position: String(small!.position), heightU: "2" }] });
    expect(labels(filled, { height: 1 })).toEqual(["R1 U5 to U10"]);
  });

  it("counts a full-depth device on both faces, and a rack-mounted PDU", () => {
    const doc = elevation({
      racks,
      devices: [{ rack: "R1", name: "deep", position: "1", heightU: "4", fullDepth: "Yes" }],
      pdus: [
        { rack: "R1", name: "PDU-A", mounting: "Rack mounted", position: "9", heightU: "2" },
        { rack: "R1", name: "PDU-B", mounting: "0U left" },
      ],
    });
    expect(labels(doc, { height: 1, face: "rear" })).toEqual(["R1 U5 to U8"]);
  });

  it("puts racks over a limit last, and says what is not recorded", () => {
    const doc = elevation({
      racks: [
        { name: "R1", heightU: "4", powerBudget: "1000", maxWeight: "100" },
        { name: "R2", heightU: "8" },
        { name: "R3", heightU: "8", status: "Planned" },
        { name: "R4", heightU: "8", status: "Retired" },
      ],
      devices: [
        { rack: "R1", name: "a", position: "4", powerTypical: "800", weight: "90" },
        { rack: "R2", name: "lost" },
      ],
    });
    const found = findRackSpace(doc, { height: 1, power: 300, weight: 20 });
    expect(found.gaps.map((gap) => gap.rack)).toEqual(["R2", "R3", "R1"]);
    expect(found.gaps.map((gap) => gap.mark)).toEqual(["", "Planned", ""]);
    expect(found.gaps[0]!.unplaced).toEqual(["lost"]);
    expect(found.leftOut).toEqual(["R4"]);
    expect(gapRoomText(found.gaps[0]!, found.weightUnit)).toEqual(["Power budget: Not recorded", "PDU feeds: Not recorded", "Weight: Not recorded", "Outlets: Not recorded"]);
    expect(found.gaps[2]!.power).toEqual({ left: -100, over: true });
    expect(found.gaps[2]!.over).toHaveLength(2);
  });

  it("checks feeds with the other one lost, and the outlets left", () => {
    const pdu = (name: string, feed: string, extra: Row = {}) => ({ rack: "R1", name, feed, voltage: "200", amps: "10", outlets: "2", ...extra });
    const device = { rack: "R1", name: "a", position: "1", powerTypical: "1000", psuCount: "2", psu1Pdu: "PDU-A", psu2Pdu: "PDU-B" };
    const doc = elevation({ racks, devices: [device], pdus: [pdu("PDU-A", "A"), pdu("PDU-B", "B")] });
    const [gap] = findRackSpace(doc, { height: 1, power: 500, psus: 2 }).gaps;
    // 80% of 2 kW is 1.6 kW, and either feed carries the whole kilowatt alone.
    expect(gap).toMatchObject({ feeds: { left: 100, over: false }, outlets: { left: 0, over: false }, over: [] });
    expect(findRackSpace(doc, { height: 1, power: 700, psus: 3 }).gaps[0]!.over).toHaveLength(2);
    const unrated = elevation({ racks, devices: [device], pdus: [pdu("PDU-A", "A", { amps: "" }), pdu("PDU-B", "B", { outlets: "" })] });
    expect(findRackSpace(unrated, { height: 1, power: 500, psus: 2 }).gaps[0]).toMatchObject({ feeds: { left: null, over: false }, over: [] });
  });

  it("draws the gap a person chose", () => {
    const doc = elevation({ racks, devices });
    const [gap] = findRackSpace(doc, { height: 3 }).gaps;
    const highlight = { rackId: gap!.rackId, bottomSlot: gap!.bottomSlot, topSlot: gap!.topSlot };
    expect(rackElevationSvg(doc, { highlight })).toContain("data-gap");
    expect(rackElevationSvg(doc)).not.toContain("data-gap");
  });
});

describe("finder routes", () => {
  let dir = "";
  let cleanup = async () => {};
  let api: ReturnType<typeof createApp>;
  let token = "";

  beforeEach(async () => {
    const temp = await makeTempDataDir();
    dir = temp.dir;
    cleanup = temp.cleanup;
    api = createApp();
    token = (await request(api).post("/api/tokens").send({ name: "t", scope: "read" })).body.token;
    await fs.mkdir(path.join(dir, "Sites"));
    await fs.writeFile(path.join(dir, HALL), JSON.stringify(hall()));
    await fs.writeFile(path.join(dir, "Campus.cablemap.json"), JSON.stringify(map([cable("C-1", "GigabitEthernet1/0/1")])));
  });
  afterEach(() => cleanup());

  const get = (route: string, query: Record<string, string>) =>
    request(api).get(`/api/v1/racks/${route}`).query({ path: HALL, ...query }).set("Authorization", `Bearer ${token}`);

  it("answers from the saved files and changes nothing", async () => {
    const before = await fs.readFile(path.join(dir, HALL), "utf8");
    const ports = await get("free-ports", { device: "sw1", poe: "PoE++" });
    expect(ports.body).toMatchObject({ path: HALL, total: 1, ports: [{ name: "Gi1/0/6" }] });
    expect((await get("free-ports", {})).body.checks).toHaveLength(1);
    const space = await get("space", { height: "2U", face: "rear", fullDepth: "true" });
    expect(space.body.gaps.map(gapLabel)).toEqual(["U1 to U9", "U11 to U42"]);
    expect(await fs.readFile(path.join(dir, HALL), "utf8")).toBe(before);
  });

  it.each([
    ["free-ports", { device: "nope" }, 404],
    ["free-ports", { rack: "R9" }, 404],
    ["space", {}, 400],
    ["space", { height: "0" }, 400],
    ["space", { height: "61" }, 400],
    ["space", { height: `1${" ".repeat(5000)}x` }, 400],
    ["space", { height: "1", face: "side" }, 400],
    ["space", { height: "1", power: "-4" }, 400],
    ["space", { height: "1", supplies: "1.5" }, 400],
    ["space", { height: "1", row: "Z" }, 404],
  ])("refuses %s %o", async (route, query, status) => {
    expect((await get(route, query as Record<string, string>)).status).toBe(status);
  });
});
