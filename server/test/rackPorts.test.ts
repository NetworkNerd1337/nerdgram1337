import { describe, expect, it } from "vitest";
import { renameInElevation } from "../src/deviceUsage.js";
import { importRackTable, rackElevationCsvRows } from "../src/racks/csv.js";
import { toCsv } from "../src/cableMap/csv.js";
import { diffRackElevationText } from "../src/racks/diff.js";
import { rackElevationSvg } from "../src/racks/elevation.js";
import { addRow, bulkEditRows, duplicateRow, pasteVisibleRows, updateRow, validateRackElevation } from "../src/racks/grid.js";
import { blankRow, emptyRackElevation, normalizeRackElevation, type RackElevationDocument } from "../src/racks/model.js";
import { addDevicePorts, expandPortNames, nextPortName, readVlanList } from "../src/racks/ports.js";
import { RACKS_TEMPLATES } from "../src/racks/templates.js";
import { findInDocument, parseFindQuery } from "../src/valueFind.js";

function sample(): RackElevationDocument {
  const doc = emptyRackElevation("Lab");
  doc.racks = ["R01", "R02"].map((name, index) => ({ ...blankRow("racks", `r${index + 1}`), name, heightU: "42" })) as never;
  doc.devices = [
    { ...blankRow("devices", "d1"), rack: "R01", name: "sw1", position: "10", role: "Switch" },
    { ...blankRow("devices", "d2"), rack: "R01", name: "sw2", position: "11", role: "Switch" },
  ] as never;
  const first = addDevicePorts(doc, { rack: "R01", device: "sw1" }, expandPortNames("Gi1/0/1-2").names, { speed: "1G", vlan: "10" });
  return addDevicePorts(first.document, { rack: "R01", device: "sw2" }, ["Gi1/0/1"]).document;
}

const places = (doc: RackElevationDocument) => doc.ports.map((port) => `${port.rack}/${port.device}/${port.name}`);
const portWarnings = (doc: RackElevationDocument) => validateRackElevation(doc).filter((item) => item.table === "ports").map((item) => item.message);

/** One device of the front picture, up to the next one. */
function drawn(doc: RackElevationDocument, id: string): string {
  return rackElevationSvg(doc).split(`data-device-id="${id}"`)[1]!.split("data-device-id=")[0]!.split("data-rack-id=")[0]!;
}

describe("port name patterns", () => {
  it.each([
    ["Gi1/0/1-3, Te1/1/1", ["Gi1/0/1", "Gi1/0/2", "Gi1/0/3", "Te1/1/1"]],
    ["ge-0/0/0-2", ["ge-0/0/0", "ge-0/0/1", "ge-0/0/2"]],
    ["ge-0/0/5", ["ge-0/0/5"]],
    ["Gi[1-2]/0/[1,3]", ["Gi1/0/1", "Gi1/0/3", "Gi2/0/1", "Gi2/0/3"]],
    ["Gi[1-2]/0/1-2", ["Gi1/0/1", "Gi1/0/2", "Gi2/0/1", "Gi2/0/2"]],
    ["08-10", ["08", "09", "10"]],
    ["mgmt0\nMGMT0", ["mgmt0"]],
    ["", []],
  ])("reads %s", (pattern, names) => {
    expect(expandPortNames(pattern)).toEqual({ names, error: "" });
  });

  it.each(["Gi1/0/48-1", "Gi1/0/1-999999999", "Gi[1-2/0/1", "Gi1]/0", "Gi[1-100]/0/[1-100]"])("refuses %s", (pattern) => {
    const result = expandPortNames(pattern);
    expect(result.names).toEqual([]);
    expect(result.error).toContain("is not a port range");
  });

  it("names the next port", () => {
    expect(nextPortName("Gi1/0/9", () => false)).toBe("Gi1/0/10");
    expect(nextPortName("Gi1/0/1", (name) => name === "Gi1/0/2")).toBe("Gi1/0/3");
    expect(nextPortName("mgmt", () => false)).toBe("");
  });

  it("reads VLAN lists", () => {
    expect(readVlanList("10, 20 - 30")).toEqual([{ from: 10, to: 10 }, { from: 20, to: 30 }]);
    expect(readVlanList("all")).toEqual([]);
    for (const bad of ["30-20", "5000", "voice", "1-2-3"]) expect(readVlanList(bad)).toBeNull();
  });
});

describe("rack elevation ports", () => {
  it("opens a file saved before ports", () => {
    const old = { ...sample() } as Record<string, unknown>;
    delete old.ports;
    old.hiddenColumns = { racks: [], devices: [], pdus: [] };
    const doc = normalizeRackElevation(old)!;
    expect(doc.ports).toEqual([]);
    expect(doc.hiddenColumns.ports).toEqual(["poe", "ipAddress"]);
    expect(rackElevationCsvRows(doc).flat()).not.toContain("Ports");
  });

  it("skips ports the device has and keeps each device's ports together", () => {
    const doc = sample();
    const result = addDevicePorts(doc, { rack: "r01", device: "SW1" }, ["gi1/0/2", "Gi1/0/3"]);
    expect(result.skipped).toBe(1);
    expect(result.document.ports.map((port) => port.name)).toEqual(["Gi1/0/1", "Gi1/0/2", "Gi1/0/3", "Gi1/0/1"]);
    expect(new Set(result.document.ports.map((port) => port.id)).size).toBe(4);
  });

  it("adds and copies a port with the next name on the same device", () => {
    const doc = sample();
    expect(places(addRow(doc, "ports", { rack: "R01", name: "sw1" })).at(-1)).toBe("R01/sw1/Gi1/0/3");
    expect(places(duplicateRow(doc, "ports", "i1"))[1]).toBe("R01/sw1/Gi1/0/3");
  });

  it("keeps ports with a device that is renamed, moved, or in a renamed rack", () => {
    const doc = sample();
    expect(places(updateRow(doc, "devices", "d1", "name", "core1"))).toEqual(["R01/core1/Gi1/0/1", "R01/core1/Gi1/0/2", "R01/sw2/Gi1/0/1"]);
    expect(places(bulkEditRows(doc, "devices", ["d2"], { rack: "R02" })).at(-1)).toBe("R02/sw2/Gi1/0/1");
    expect(places(updateRow(doc, "racks", "r1", "name", "R09"))[0]).toBe("R09/sw1/Gi1/0/1");
    expect(places(renameInElevation("a.racks.json", doc, [{ from: "sw1", to: "core1", scope: { name: "sw1", rack: "R01", shared: false } }])!)[0]).toBe(
      "R01/core1/Gi1/0/1",
    );
  });

  it("keeps ports with their device when two devices swap names", () => {
    const next = pasteVisibleRows(sample(), "devices", ["name"], ["d1", "d2"], "d1", 0, "sw2\nsw1");
    expect(places(next)).toEqual(["R01/sw2/Gi1/0/1", "R01/sw2/Gi1/0/2", "R01/sw1/Gi1/0/1"]);
  });

  it("leaves ports on the row that still has the name after a copy is renamed", () => {
    const copied = duplicateRow(sample(), "devices", "d1");
    const copy = copied.devices[1]!;
    expect(places(updateRow(copied, "devices", copy.id, "name", "sw9"))[0]).toBe("R01/sw1/Gi1/0/1");
  });

  it("fills the rack from the device, and pasted rows from the shown device", () => {
    const doc = addRow({ ...sample(), ports: [] }, "ports");
    expect(updateRow(doc, "ports", "i1", "device", "sw2").ports[0]!.rack).toBe("R01");
    const pasted = pasteVisibleRows(doc, "ports", ["name"], ["i1"], "i1", 0, "A1\nA2", { rack: "R01", device: "sw1" });
    expect(places(pasted)[1]).toBe("R01/sw1/A2");
  });

  it("warns about port problems and groups an unknown device", () => {
    const doc = sample();
    expect(portWarnings(doc)).toEqual([]);
    doc.ports[1]!.name = "gi1/0/1";
    doc.ports[0]!.vlan = "5000";
    doc.ports[0]!.taggedVlans = "voice";
    const gone = addDevicePorts(doc, { rack: "R01", device: "ghost" }, ["1", "2"]).document;
    const messages = portWarnings(gone);
    expect(messages).toHaveLength(4);
    expect(messages).toContain("sw1 gi1/0/1 is listed more than once.");
    expect(messages).toContain('sw1 Gi1/0/1: VLAN "5000" is not a number from 1 to 4094.');
    expect(messages).toContain("2 ports name ghost in R01. No device in the Devices grid matches.");
  });

  it("round-trips through CSV and shows in history compare", () => {
    const doc = sample();
    const back = importRackTable(toCsv(rackElevationCsvRows(doc)), "Lab");
    expect(back.ignored).toEqual([]);
    expect(back.document.ports.map(({ id: _id, ...port }) => port)).toEqual(doc.ports.map(({ id: _id, ...port }) => port));
    const diff = diffRackElevationText(JSON.stringify(doc), JSON.stringify(updateRow(doc, "ports", "i1", "vlan", "20")));
    expect(diff.summary).toEqual(["ports: 0 added, 0 removed, 1 changed"]);
  });

  it("finds a tagged VLAN range and names the port count on the picture", () => {
    const doc = updateRow(sample(), "ports", "i1", "taggedVlans", "100-110");
    const found = findInDocument(parseFindQuery("vlan 105")!, { kind: "racks", path: "a.racks.json", name: "Lab", document: doc });
    expect(found?.matches[0]).toMatchObject({ where: "Port sw1 Gi1/0/1", field: "Tagged VLANs", target: { view: "ports", row: "i1" } });
    expect(rackElevationSvg(doc)).toContain("2 ports");
  });

  it("draws one mark for each recorded port, on any role, by status", () => {
    let doc = sample();
    doc.devices.push({ ...blankRow("devices", "d3"), rack: "R01", name: "fw1", position: "12", role: "Firewall" } as never);
    for (const [name, status] of [["e1", "Active"], ["e2", "free"], ["e3", "Reserved"], ["e4", "Planned"], ["e5", "Failed"], ["e6", "Disabled"], ["e<7>", ""]] as const) {
      doc = addDevicePorts(doc, { rack: "R01", device: "fw1" }, [name], { status }).document;
    }
    const fw = drawn(doc, "d3");
    expect([...fw.matchAll(/data-port="(\w+)"/g)].map((match) => match[1])).toEqual(["active", "free", "reserved", "reserved", "failed", "other", "other"]);
    expect(fw).toContain("<title>e4, Planned</title>");
    expect(fw).toContain("<title>e&lt;7&gt;, no status</title>");
    expect(fw).toContain("7 ports");
    const key = rackElevationSvg(doc);
    for (const label of ["Active", "Free", "Reserved or planned", "Failed", "Other or no status"]) expect(key).toContain(`>${label}</text>`);
    expect(key).not.toContain(">None recorded</text>");
  });

  it("draws a faint pattern when no ports are recorded, and says so in the key", () => {
    const doc = { ...sample(), ports: [] };
    expect(drawn(doc, "d1")).toContain('data-ports="generic"');
    expect(rackElevationSvg(doc)).not.toContain("data-port=");
    expect(rackElevationSvg(doc)).toContain(">None recorded</text>");
    doc.devices[0]!.role = "Firewall";
    expect(drawn(doc, "d1")).not.toContain("data-port");
    // The dashboard card is too small for ports.
    expect(rackElevationSvg(sample(), { compact: true })).not.toContain("data-port");
  });

  it.each([1, 5, 24, 48, 50, 200])("keeps %i ports on a 1U device clear of its unit label", (count) => {
    for (const role of ["Switch", "Patch panel"]) {
      const doc = addDevicePorts({ ...sample(), ports: [] }, { rack: "R01", device: "sw1" }, expandPortNames(`1-${count}`).names, { status: "Active" }).document;
      doc.devices[0]!.role = role;
      const device = drawn(doc, "d1");
      const label = /<text x="([\d.]+)"[^>]*text-anchor="end">U10</.exec(device);
      const labelLeft = Number(label![1]) - 3 * 9 * 0.56;
      const marks = [...device.matchAll(/data-port="active"><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
      if (count === 200) {
        expect(marks).toHaveLength(0);
        expect(device).toContain(">200 ports</text>");
        continue;
      }
      expect(marks).toHaveLength(count);
      for (const [, x, , width] of marks) expect(Number(x) + Number(width)).toBeLessThan(labelLeft);
      expect(new Set(marks.map(([, x, y]) => `${x},${y}`)).size).toBe(count);
      const tops = marks.map((match) => Number(match[2]));
      expect(Math.max(...tops) + Number(marks[0]![4]) - Math.min(...tops)).toBeLessThan(19);
    }
  });

  it("ships templates without port warnings", () => {
    for (const template of RACKS_TEMPLATES) expect(portWarnings(template.build())).toEqual([]);
    expect(RACKS_TEMPLATES.some((template) => template.build().ports.length > 0)).toBe(true);
  });
});
