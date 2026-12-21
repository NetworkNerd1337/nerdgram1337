import fs from "node:fs/promises";
import path from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { emptyCableMap, normalizeDocument } from "../src/cableMap/model.js";
import { circuitEnds, circuitEndWarnings, endDeviceNames, endDevicePorts, NO_CIRCUIT_ENDS } from "../src/circuits/ends.js";
import { blankCircuit, emptyCircuitInventory, type Circuit } from "../src/circuits/model.js";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../src/racks/model.js";
import { addDevicePorts } from "../src/racks/ports.js";
import { checkToolDocument } from "../src/toolDocuments.js";
import { makeTempDataDir } from "./helpers.js";

function hall(site = "Branch 1", names = ["rtr1", "PP-01", "PP-02"]): RackElevationDocument {
  const empty = emptyRackElevation("Hall");
  const doc = normalizeRackElevation({
    ...empty,
    fields: { ...empty.fields, site },
    racks: [{ id: "k1", name: "R1" }],
    devices: names.map((name, index) => ({ ...blankRow("devices", `d${index}`), rack: "R1", name, position: String(index + 1) })),
  })!;
  return addDevicePorts(doc, { rack: "R1", device: "rtr1" }, ["Gi0/0", "Gi0/1"]).document;
}

type End = [panel: string, port: string];
const run = (label: string, [a, aPort]: End, [z, zPort]: End, extra: Record<string, unknown> = {}) => ({
  id: label,
  label,
  circuit: "EXA-1",
  source: { rack: "R1", panel: a, port: aPort },
  destination: { rack: "R1", panel: z, port: zPort },
  ...extra,
});
const campus = (runs: unknown[], extra: Record<string, unknown> = {}) => normalizeDocument({ ...emptyCableMap("Campus"), runs, ...extra })!;
const ends = (runs: unknown[] = [], halls = [hall()], extra: Record<string, unknown> = {}) =>
  circuitEnds(
    halls.map((document, index) => ({ path: `H${index}.racks.json`, name: `Hall ${index}`, document })),
    [{ path: "Campus.cablemap.json", name: "Campus", document: campus(runs, extra) }],
  );
const circuit = (fields: Partial<Circuit>, id = "c1"): Circuit => ({ ...blankCircuit(id), circuitId: "EXA-1", ...fields });
const messages = (fields: Partial<Circuit>, known = ends()) => circuitEndWarnings({ circuits: [circuit(fields)] }, known).map((item) => item.message);

describe("circuit devices", () => {
  it("warns once for a device in no rack elevation", () => {
    const circuits = [circuit({ aDevice: "rtr9" }), circuit({ circuitId: "EXA-2", zDevice: "RTR9" }, "c2"), circuit({ aDevice: "Rtr1" }, "c3")];
    expect(circuitEndWarnings({ circuits }, ends())).toEqual([{ circuitId: "c1", message: "rtr9 is in no rack elevation. Used by EXA-1, EXA-2." }]);
  });

  it("leaves out sites no rack elevation covers, disconnected circuits, and an empty library", () => {
    expect(messages({ zDevice: "far1", zSite: "Example Customer" })).toEqual([]);
    expect(messages({ zDevice: "far1", zSite: "branch 1" })).toHaveLength(1);
    expect(messages({ aDevice: "rtr9", status: "Disconnected" })).toEqual([]);
    expect(messages({ aDevice: "rtr9" }, NO_CIRCUIT_ENDS)).toEqual([]);
  });

  it("suggests devices once, and the row device's ports", () => {
    const two = ends([], [hall("Branch 1"), hall("Branch 2")]);
    expect(endDeviceNames(two)).toEqual(["PP-01", "PP-02", "rtr1"]);
    expect(endDevicePorts(two, circuit({ aDevice: "rtr1" }), "a")).toEqual([]);
    expect(endDevicePorts(two, circuit({ aDevice: "RTR1", aSite: "Branch 2" }), "a")).toEqual(["Gi0/0", "Gi0/1"]);
  });
});

describe("circuit ports", () => {
  it("warns about a port the device does not list", () => {
    expect(messages({ aDevice: "rtr1", aPort: "GigabitEthernet0/1" })).toEqual([]);
    expect(messages({ aDevice: "rtr1", aPort: "Gi0/9" })).toEqual(["A port Gi0/9 for EXA-1 is not a port on rtr1."]);
    expect(messages({ aDevice: "PP-01", aPort: "9" })).toEqual([]);
  });

  it("does not guess between two devices with one name", () => {
    const two = ends([], [hall("Branch 1"), hall("Branch 2")]);
    expect(messages({ aDevice: "rtr1", aPort: "Gi0/9" }, two)).toEqual([]);
    expect(messages({ aDevice: "rtr1", aPort: "Gi0/9", aSite: "Branch 2" }, two)).toHaveLength(1);
  });

  it("warns when the cabling lands on another port", () => {
    const known = ends([run("C-1", ["rtr1", "Gi0/0"], ["PP-01", "1"])]);
    const found = circuitEndWarnings({ circuits: [circuit({ zDevice: "rtr1", zPort: "Gi0/1" })] }, known);
    expect(found).toEqual([
      {
        circuitId: "c1",
        message: "Z port for EXA-1 is Gi0/1, but its cabling lands on rtr1 Gi0/0.",
        link: { label: "Open Cable C-1", path: "Campus.cablemap.json", target: { cable: "C-1" } },
      },
    ]);
    expect(messages({ zDevice: "rtr1", zPort: "gigabitethernet0/0" }, known)).toEqual([]);
    expect(messages({ zDevice: "rtr1", zPort: "Gi0/1", aDevice: "rtr1", aPort: "Gi0/0" }, known)).toEqual([]);
    expect(messages({ zDevice: "rtr1", zPort: "Gi0/1" }, ends([run("C-1", ["rtr1", "Gi0/0"], ["PP-01", "1"], { status: "abandoned" })]))).toEqual([]);
  });
});

describe("circuit demarcs", () => {
  const cabled = [run("C-1", ["rtr1", "Gi0/0"], ["PP-02", "1"])];

  it("warns when the cabling never reaches the panel the demarc names", () => {
    expect(messages({ aDemarc: "Telco closet, pp-01 port 3" }, ends(cabled))).toEqual([
      "A demarc for EXA-1 names PP-01, but its cabling only reaches rtr1, PP-02.",
    ]);
    expect(messages({ aDemarc: "PP-02 port 1" }, ends(cabled))).toEqual([]);
    expect(messages({ aDemarc: "Suite 200 closet" }, ends(cabled))).toEqual([]);
    expect(messages({ aDemarc: "PP-01" }, ends())).toEqual([]);
  });

  it("matches whole names only", () => {
    const known = ends(cabled, [hall("Branch 1", ["rtr1", "PP-02", "PP-1"])]);
    expect(messages({ aDemarc: "PP-10 shelf" }, known)).toEqual([]);
  });

  it("says nothing when the cabling is drawn at the other site only", () => {
    const known = ends(cabled, [hall(), hall("Branch 2", ["PP-90"])], { rackElevations: ["H0.racks.json"] });
    expect(messages({ zSite: "Branch 2", zDemarc: "PP-90" }, known)).toEqual([]);
  });

  it("follows a fiber strand that carries the circuit", () => {
    const fiber = {
      trunks: [{ id: "t1", label: "F-1", media: "", connector: "", strands: 12, sourcePanel: "PP-01", destinationPanel: "PP-02" }],
      strands: [{ trunkId: "t1", strand: 1, circuit: "exa-1" }],
    };
    expect(messages({ aDemarc: "PP-01" }, ends([], [hall()], fiber))).toEqual([]);
    expect(messages({ aDemarc: "rtr1" }, ends([], [hall()], fiber))).toHaveLength(1);
  });
});

describe("circuit ends in the library", () => {
  let cleanup: () => Promise<void> = async () => undefined;
  afterEach(() => cleanup());

  it("serves the ends and adds the warnings to the document check", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const put = (file: string, doc: unknown) => fs.writeFile(path.join(temp.dir, file), JSON.stringify(doc));
    await put("Hall.racks.json", hall());
    await put("Campus.cablemap.json", campus([run("C-1", ["rtr1", "Gi0/0"], ["PP-01", "1"])]));
    await put("Wan.circuits.json", { ...emptyCircuitInventory("Wan"), circuits: [circuit({ aDevice: "rtr1", aPort: "Gi0/1", zDevice: "rtr9" })] });
    const api = createApp({ mode: "production", port: 8787, bindHosts: ["127.0.0.1", "::1"], allowedHosts: [], allowedOrigins: [] });
    const response = await request(api).get("/api/circuits/ends").set("Host", "127.0.0.1:8787");
    expect(response.status).toBe(200);
    expect(response.body.devices).toHaveLength(3);
    expect(response.body.cabling["exa-1"]).toHaveLength(2);
    const checked = JSON.stringify(await checkToolDocument("Wan.circuits.json"));
    expect(checked).toContain("rtr9 is in no rack elevation.");
    expect(checked).toContain("but its cabling lands on rtr1 Gi0/0.");
  });
});
