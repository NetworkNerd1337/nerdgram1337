/**
 * Shipped rack elevation templates. The gallery lists them under their own
 * category. Use template writes a new `.racks.json` file from one.
 *
 * Every name, address, and asset here is synthetic. Management addresses use
 * the documentation range 192.0.2.0/24 (RFC 5737). Models are generic, not
 * vendor products.
 */

import {
  blankRow,
  emptyRackElevation,
  tableRowId,
  type DeviceField,
  type PduField,
  type PortField,
  type Rack,
  type RackDevice,
  type RackElevationDocument,
  type RackField,
  type RackPdu,
  type SiteField,
} from "./model.js";
import { rackTotals } from "./layout.js";
import { addDevicePorts, expandPortNames } from "./ports.js";

export const RACKS_TEMPLATE_CATEGORY = "Rack elevations";

export type RacksTemplate = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** Short lines for the gallery card: racks, devices, and power. */
  summary: readonly string[];
  build: () => RackElevationDocument;
};

type RackSpec = Partial<Record<RackField, string>>;
type DeviceSpec = Partial<Record<DeviceField, string>>;
type PduSpec = Partial<Record<PduField, string>>;

/** A document from site fields, racks, devices, and PDUs. Columns the template fills are shown. */
function elevation(
  name: string,
  fields: Partial<Record<SiteField, string>>,
  racks: readonly RackSpec[],
  devices: readonly DeviceSpec[],
  pdus: readonly PduSpec[],
): RackElevationDocument {
  const doc = emptyRackElevation(name);
  const rackRows = racks.map(
    (spec, index) =>
      ({ ...blankRow("racks", tableRowId("racks", index)), heightU: "42", numbering: "Bottom to top", status: "Active", ...spec }) as Rack,
  );
  const deviceRows = devices.map(
    (spec, index) =>
      ({ ...blankRow("devices", tableRowId("devices", index)), heightU: "1", face: "Front", fullDepth: "No", status: "Active", ...spec }) as RackDevice,
  );
  const pduRows = pdus.map(
    (spec, index) => ({ ...blankRow("pdus", tableRowId("pdus", index)), phase: "Single phase", ...spec }) as RackPdu,
  );
  const hidden = { ...doc.hiddenColumns };
  for (const [table, rows] of [
    ["racks", rackRows],
    ["devices", deviceRows],
    ["pdus", pduRows],
  ] as const) {
    const used = new Set<string>();
    for (const row of rows) for (const [key, value] of Object.entries(row)) if (key !== "id" && value.trim()) used.add(key);
    hidden[table] = hidden[table].filter((id) => !used.has(id));
  }
  return {
    ...doc,
    fields: { ...doc.fields, ...fields },
    hiddenColumns: hidden,
    racks: rackRows,
    devices: deviceRows,
    pdus: pduRows,
  };
}

/** Two 0U PDUs on A and B feeds for a rack. */
function pduPair(rack: string, amps = "30", outlets = "24", voltage = "208"): PduSpec[] {
  return [
    { rack, name: `${rack}-PDU-A`, feed: "A", mounting: "0U left", voltage, amps, outlets, outletType: "C13 and C19", sourcePanel: "PP-A1" },
    { rack, name: `${rack}-PDU-B`, feed: "B", mounting: "0U right", voltage, amps, outlets, outletType: "C13 and C19", sourcePanel: "PP-B1" },
  ];
}

/** A device fed from both PDUs of its rack, on the same outlet number. */
function dual(rack: string, outlet: number, spec: DeviceSpec): DeviceSpec {
  return {
    rack,
    psuCount: "2",
    psu1Pdu: `${rack}-PDU-A`,
    psu1Outlet: String(outlet),
    psu2Pdu: `${rack}-PDU-B`,
    psu2Outlet: String(outlet),
    ...spec,
  };
}

/** Ports on one device, from a pattern such as `Gi1/0/1-48`. */
function withPorts(
  doc: RackElevationDocument,
  rack: string,
  device: string,
  pattern: string,
  values: Partial<Record<PortField, string>>,
): RackElevationDocument {
  return addDevicePorts(doc, { rack, device }, expandPortNames(pattern).names, { status: "Active", ...values }).document;
}

/** A branch office network rack: patching, switching, routing, a firewall, and a UPS. */
export function templateBranchRack(): RackElevationDocument {
  const rack = "BR-R01";
  let doc = elevation(
    "Branch network rack",
    { site: "Branch 01", room: "Comms room", weightUnit: "kg", defaultVoltage: "208" },
    [{ name: rack, row: "Comms room", rowPosition: "1", heightU: "24", role: "Network", maxWeight: "450", powerBudget: "2000" }],
    [
      { rack, position: "24", name: "PP-01", role: "Patch panel", model: "24-port Cat6 panel", weight: "1.5" },
      { rack, position: "23", name: "CM-01", role: "Cable manager", weight: "1" },
      dual(rack, 1, { position: "22", name: "br01-sw1", role: "Switch", manufacturer: "Generic", model: "48-port access switch", weight: "6", powerTypical: "180", mgmtAddress: "192.0.2.11" }),
      dual(rack, 2, { position: "21", name: "br01-sw2", role: "Switch", manufacturer: "Generic", model: "48-port access switch", weight: "6", powerTypical: "180", mgmtAddress: "192.0.2.12" }),
      { rack, position: "20", name: "CM-02", role: "Cable manager", weight: "1" },
      dual(rack, 3, { position: "18", heightU: "2", name: "br01-rtr1", role: "Router", manufacturer: "Generic", model: "Branch router", weight: "9", powerTypical: "150", mgmtAddress: "192.0.2.1" }),
      dual(rack, 4, { position: "17", name: "br01-fw1", role: "Firewall", manufacturer: "Generic", model: "Branch firewall", weight: "4", powerTypical: "90", mgmtAddress: "192.0.2.2" }),
      { rack, position: "16", name: "Blank", role: "Blank panel" },
      { rack, position: "1", heightU: "3", name: "br01-ups1", role: "UPS", model: "3 kVA UPS", fullDepth: "Yes", weight: "38", status: "Active" },
    ],
    pduPair(rack, "20", "12"),
  );
  for (const device of ["br01-sw1", "br01-sw2"]) {
    doc = withPorts(doc, rack, device, "Gi1/0/1-24", { type: "RJ45", speed: "1G", mode: "Access", vlan: "10", description: "User access" });
    doc = withPorts(doc, rack, device, "Gi1/0/25-48", { type: "RJ45", speed: "1G", status: "Free" });
    doc = withPorts(doc, rack, device, "Te1/1/1-2", { type: "SFP+", speed: "10G", mode: "Trunk", taggedVlans: "10,20,30", description: "Uplink", portChannel: "Po1" });
  }
  return doc;
}

/** A core network pair: two racks side by side with redundant core switches, edge routers, and firewalls. */
export function templateCorePair(): RackElevationDocument {
  const racks: RackSpec[] = [
    { name: "NET-R01", row: "Row N", rowPosition: "1", role: "Network", maxWeight: "1000", powerBudget: "5000" },
    { name: "NET-R02", row: "Row N", rowPosition: "2", role: "Network", maxWeight: "1000", powerBudget: "5000" },
  ];
  const devices: DeviceSpec[] = [];
  const pdus: PduSpec[] = [];
  ["NET-R01", "NET-R02"].forEach((rack, index) => {
    const side = index + 1;
    devices.push(
      { rack, position: "42", name: `${rack}-PP1`, role: "Patch panel", model: "48-port fiber panel", heightU: "1" },
      { rack, position: "41", name: `${rack}-PP2`, role: "Patch panel", model: "24-port Cat6 panel" },
      { rack, position: "40", name: `${rack}-CM1`, role: "Cable manager" },
      dual(rack, 1, { position: "38", heightU: "2", name: `edge-rtr${side}`, role: "Router", manufacturer: "Generic", model: "Edge router", weight: "22", powerTypical: "650", powerMax: "900", mgmtAddress: `192.0.2.${20 + side}` }),
      dual(rack, 2, { position: "35", heightU: "2", name: `fw${side}`, role: "Firewall", manufacturer: "Generic", model: "Data center firewall", weight: "18", powerTypical: "450", mgmtAddress: `192.0.2.${30 + side}` }),
      { rack, position: "34", name: `${rack}-CM2`, role: "Cable manager" },
      dual(rack, 3, { position: "30", heightU: "4", name: `core-sw${side}`, role: "Switch", manufacturer: "Generic", model: "Modular core switch", fullDepth: "Yes", weight: "65", powerTypical: "1400", powerMax: "2200", mgmtAddress: `192.0.2.${10 + side}` }),
      dual(rack, 4, { position: "28", name: `oob-sw${side}`, role: "Switch", model: "Management switch", weight: "4", powerTypical: "60" }),
      { rack, position: "27", name: `console${side}`, role: "KVM or console", model: "32-port console server", weight: "3", powerTypical: "25", psu1Pdu: `${rack}-PDU-A`, psu1Outlet: "5" },
      { rack, position: "2", heightU: "2", name: `${rack}-shelf`, role: "Shelf", model: "Fixed shelf", status: "Active" },
    );
    pdus.push(...pduPair(rack, "30", "24"));
  });
  return elevation(
    "Core network pair",
    { site: "DC1", building: "Building 1", room: "Hall A", cage: "Network row", weightUnit: "kg", defaultVoltage: "208" },
    racks,
    devices,
    pdus,
  );
}

/** A compute row: four server racks with top-of-rack switches and a mix of servers and storage. */
export function templateComputeRow(): RackElevationDocument {
  const racks: RackSpec[] = [];
  const devices: DeviceSpec[] = [];
  const pdus: PduSpec[] = [];
  for (let index = 1; index <= 4; index += 1) {
    const rack = `C${String(index).padStart(2, "0")}`;
    racks.push({ name: rack, row: "Row C", rowPosition: String(index), role: index === 4 ? "Storage" : "Compute", maxWeight: "1200", powerBudget: "8000" });
    devices.push(
      dual(rack, 1, { position: "42", name: `${rack.toLowerCase()}-tor1`, role: "Switch", model: "48x25G top-of-rack switch", weight: "9", powerTypical: "350" }),
      dual(rack, 2, { position: "41", name: `${rack.toLowerCase()}-tor2`, role: "Switch", model: "48x25G top-of-rack switch", weight: "9", powerTypical: "350" }),
      { rack, position: "40", name: `${rack}-CM`, role: "Cable manager" },
    );
    if (index === 4) {
      devices.push(
        dual(rack, 3, { position: "34", heightU: "4", name: "array1-ctrl", role: "Storage", model: "Storage controller", fullDepth: "Yes", weight: "40", powerTypical: "900" }),
        dual(rack, 4, { position: "30", heightU: "2", name: "array1-shelf1", role: "Storage", model: "24-drive shelf", fullDepth: "Yes", weight: "30", powerTypical: "450" }),
        dual(rack, 5, { position: "28", heightU: "2", name: "array1-shelf2", role: "Storage", model: "24-drive shelf", fullDepth: "Yes", weight: "30", powerTypical: "450" }),
        dual(rack, 6, { position: "26", heightU: "2", name: "array1-shelf3", role: "Storage", model: "24-drive shelf", fullDepth: "Yes", weight: "30", powerTypical: "450", status: "Planned" }),
      );
    } else {
      for (let server = 0; server < 8; server += 1) {
        const position = 38 - server * 2;
        devices.push(
          dual(rack, 3 + server, {
            position: String(position),
            heightU: "2",
            name: `${rack.toLowerCase()}-host${String(server + 1).padStart(2, "0")}`,
            role: "Server",
            model: "2U compute server",
            fullDepth: "Yes",
            weight: "28",
            powerTypical: "520",
            powerMax: "800",
            status: index === 3 && server >= 6 ? "Planned" : "Active",
          }),
        );
      }
    }
    devices.push({ rack, position: "1", name: `${rack}-blank`, role: "Blank panel" });
    pdus.push(...pduPair(rack, "30", "42"));
  }
  return elevation(
    "Compute row",
    { site: "DC1", building: "Building 1", room: "Hall B", weightUnit: "kg", defaultVoltage: "208" },
    racks,
    devices,
    pdus,
  );
}

/** A two-rack colocation cage with three-phase power, a carrier demarc, and hosting servers. */
export function templateColoCage(): RackElevationDocument {
  const racks: RackSpec[] = [
    { name: "CAGE-R1", row: "Cage 12", rowPosition: "1", heightU: "45", role: "Mixed", maxWeight: "1100", powerBudget: "6000", facilityId: "COLO-12-01" },
    { name: "CAGE-R2", row: "Cage 12", rowPosition: "2", heightU: "45", role: "Compute", maxWeight: "1100", powerBudget: "6000", facilityId: "COLO-12-02" },
  ];
  const devices: DeviceSpec[] = [
    { rack: "CAGE-R1", position: "45", name: "MMR-demarc", role: "Patch panel", model: "Carrier demarc panel", notes: "Cross-connects from the meet-me room" },
    { rack: "CAGE-R1", position: "44", name: "CM-1", role: "Cable manager" },
    dual("CAGE-R1", 1, { position: "42", heightU: "2", name: "colo-rtr1", role: "Router", model: "Edge router", weight: "18", powerTypical: "400" }),
    dual("CAGE-R1", 2, { position: "41", name: "colo-fw1", role: "Firewall", model: "Firewall", weight: "8", powerTypical: "200" }),
    dual("CAGE-R1", 3, { position: "40", name: "colo-sw1", role: "Switch", model: "48-port switch", weight: "7", powerTypical: "220" }),
    dual("CAGE-R1", 4, { position: "39", name: "colo-lb1", role: "Load balancer", model: "Load balancer", weight: "9", powerTypical: "250" }),
    { rack: "CAGE-R1", position: "38", name: "CM-2", role: "Cable manager" },
    dual("CAGE-R1", 5, { position: "34", heightU: "2", name: "backup1", role: "Storage", model: "Backup appliance", fullDepth: "Yes", weight: "30", powerTypical: "500" }),
    { rack: "CAGE-R1", position: "1", heightU: "2", name: "Shelf", role: "Shelf" },
    dual("CAGE-R2", 1, { position: "45", name: "colo-sw2", role: "Switch", model: "48-port switch", weight: "7", powerTypical: "220" }),
    { rack: "CAGE-R2", position: "44", name: "CM-3", role: "Cable manager" },
  ];
  for (let server = 0; server < 10; server += 1) {
    devices.push(
      dual("CAGE-R2", 2 + server, {
        position: String(42 - server),
        name: `web${String(server + 1).padStart(2, "0")}`,
        role: "Server",
        model: "1U web server",
        fullDepth: "Yes",
        weight: "16",
        powerTypical: "280",
      }),
    );
  }
  const pdus: PduSpec[] = [
    ...pduPair("CAGE-R1", "30", "36", "415").map((pdu) => ({ ...pdu, phase: "Three phase", sourcePanel: "Colo panel 12" })),
    ...pduPair("CAGE-R2", "30", "36", "415").map((pdu) => ({ ...pdu, phase: "Three phase", sourcePanel: "Colo panel 12" })),
  ];
  return elevation(
    "Colocation cage",
    { site: "Colocation DC", room: "Suite 3", cage: "Cage 12", tenant: "Example Corp", remoteHands: "Open a ticket with the provider's remote hands desk.", weightUnit: "lb", defaultVoltage: "415" },
    racks.map((rack) => ({ ...rack, maxWeight: "2400" })),
    devices.map((device) => (device.weight ? { ...device, weight: String(Math.round(Number(device.weight) * 2.2)) } : device)),
    pdus,
  );
}

/** A campus MDF with two IDF closets: patching, distribution, and access switching. */
export function templateMdfIdf(): RackElevationDocument {
  const racks: RackSpec[] = [
    { name: "MDF-R1", row: "MDF", rowPosition: "1", role: "Network", maxWeight: "900", powerBudget: "4000" },
    { name: "IDF1-R1", row: "IDF closets", rowPosition: "1", heightU: "24", role: "Patching", maxWeight: "400", powerBudget: "2500" },
    { name: "IDF2-R1", row: "IDF closets", rowPosition: "2", heightU: "24", role: "Patching", maxWeight: "400", powerBudget: "2500" },
  ];
  const devices: DeviceSpec[] = [
    { rack: "MDF-R1", position: "42", name: "FP-01", role: "Patch panel", model: "48-port fiber panel" },
    { rack: "MDF-R1", position: "41", name: "FP-02", role: "Patch panel", model: "48-port fiber panel" },
    { rack: "MDF-R1", position: "40", name: "CM-1", role: "Cable manager" },
    dual("MDF-R1", 1, { position: "38", heightU: "2", name: "dist-sw1", role: "Switch", model: "Distribution switch", weight: "14", powerTypical: "500" }),
    dual("MDF-R1", 2, { position: "36", heightU: "2", name: "dist-sw2", role: "Switch", model: "Distribution switch", weight: "14", powerTypical: "500" }),
    dual("MDF-R1", 3, { position: "35", name: "wan-rtr1", role: "Router", model: "WAN router", weight: "8", powerTypical: "200" }),
    dual("MDF-R1", 4, { position: "33", heightU: "2", name: "wlc1", role: "Server", model: "Wireless controller", weight: "12", powerTypical: "250" }),
    { rack: "MDF-R1", position: "1", heightU: "4", name: "mdf-ups1", role: "UPS", model: "6 kVA UPS", fullDepth: "Yes", weight: "70" },
  ];
  const pdus: PduSpec[] = [...pduPair("MDF-R1", "30", "24")];
  for (const idf of ["IDF1-R1", "IDF2-R1"]) {
    const short = idf.split("-")[0]!.toLowerCase();
    devices.push(
      { rack: idf, position: "24", name: `${idf}-FP`, role: "Patch panel", model: "12-port fiber panel" },
      { rack: idf, position: "23", name: `${idf}-PP1`, role: "Patch panel", model: "48-port Cat6 panel", heightU: "1" },
      { rack: idf, position: "22", name: `${idf}-CM1`, role: "Cable manager" },
      dual(idf, 1, { position: "21", name: `${short}-sw1`, role: "Switch", model: "48-port PoE access switch", weight: "7", powerTypical: "740", powerMax: "1100" }),
      { rack: idf, position: "20", name: `${idf}-PP2`, role: "Patch panel", model: "48-port Cat6 panel" },
      { rack: idf, position: "19", name: `${idf}-CM2`, role: "Cable manager" },
      dual(idf, 2, { position: "18", name: `${short}-sw2`, role: "Switch", model: "48-port PoE access switch", weight: "7", powerTypical: "740", powerMax: "1100" }),
      { rack: idf, position: "1", heightU: "2", name: `${idf}-ups`, role: "UPS", model: "1.5 kVA UPS", weight: "20" },
    );
    pdus.push(...pduPair(idf, "20", "12"));
  }
  return elevation(
    "MDF and IDF closets",
    { site: "Campus HQ", building: "Building A", weightUnit: "kg", defaultVoltage: "208" },
    racks,
    devices,
    pdus,
  );
}

const RACKS_TEMPLATE_DEFS: Omit<RacksTemplate, "summary">[] = [
  {
    id: "racks-branch",
    title: "Branch network rack",
    description: "A 24U branch rack with patching, two access switches, a router, a firewall, and a UPS on A and B PDUs.",
    tags: ["branch", "network", "ups"],
    build: templateBranchRack,
  },
  {
    id: "racks-core-pair",
    title: "Core network pair",
    description: "Two network racks side by side with redundant edge routers, firewalls, and modular core switches.",
    tags: ["core", "network", "redundant"],
    build: templateCorePair,
  },
  {
    id: "racks-compute-row",
    title: "Compute row",
    description: "Four racks in a row with top-of-rack switches, 2U servers, and a storage array.",
    tags: ["compute", "servers", "storage"],
    build: templateComputeRow,
  },
  {
    id: "racks-colo-cage",
    title: "Colocation cage",
    description: "A two-rack cage with three-phase PDUs, a carrier demarc panel, and hosting servers, in pounds.",
    tags: ["colocation", "three-phase", "tenant"],
    build: templateColoCage,
  },
  {
    id: "racks-mdf-idf",
    title: "MDF and IDF closets",
    description: "A campus MDF rack and two IDF closet racks with fiber, patching, and PoE access switches.",
    tags: ["campus", "mdf", "idf"],
    build: templateMdfIdf,
  },
];

/** Card lines taken from the document so the preview cannot drift from it: racks, devices, and power. */
export function racksTemplateSummary(doc: RackElevationDocument): readonly string[] {
  const racks = doc.racks.length;
  const devices = doc.devices.length;
  const power = doc.racks.reduce((sum, rack) => sum + rackTotals(doc, rack).power, 0);
  const kw = power >= 1000 ? `${(power / 1000).toFixed(1)} kW` : `${Math.round(power)} W`;
  return [`${racks} ${racks === 1 ? "rack" : "racks"}`, `${devices} ${devices === 1 ? "device" : "devices"}`, `${kw} typical load`];
}

export const RACKS_TEMPLATES: readonly RacksTemplate[] = RACKS_TEMPLATE_DEFS.map((item) => ({
  ...item,
  summary: racksTemplateSummary(item.build()),
}));

export function isRacksTemplateId(id: string): boolean {
  return RACKS_TEMPLATES.some((item) => item.id === id);
}

export function racksTemplateById(id: string): RackElevationDocument | null {
  const found = RACKS_TEMPLATES.find((item) => item.id === id);
  return found ? found.build() : null;
}
