/**
 * Shipped circuit inventory templates. The gallery lists them under their
 * own category. Use template writes a new `.circuits.json` file from one.
 *
 * Every name, carrier, address, number, and address block here is synthetic.
 * Addresses use the documentation ranges (RFC 5737), phone numbers use 555,
 * and email uses example.com. Contract dates are left blank so a new
 * inventory does not open with contract warnings.
 */

import {
  blankCircuit,
  circuitRowId,
  emptyCircuitInventory,
  type Circuit,
  type CircuitField,
  type CircuitInventoryDocument,
} from "./model.js";

export const CIRCUIT_TEMPLATE_CATEGORY = "Circuit inventories";

export type CircuitTemplate = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** Short lines for the gallery card: count, service types, carriers. */
  summary: readonly string[];
  build: () => CircuitInventoryDocument;
};

type Row = Partial<Record<CircuitField, string>>;

/** An inventory from rows. Columns a row fills are shown even when a new inventory hides them. */
function inventory(name: string, rows: readonly Row[]): CircuitInventoryDocument {
  const doc = emptyCircuitInventory(name);
  const circuits: Circuit[] = rows.map((row, index) => ({ ...blankCircuit(circuitRowId(index)), ...row }));
  const used = new Set<string>();
  for (const circuit of circuits) {
    for (const [key, value] of Object.entries(circuit)) {
      if (key !== "id" && value.trim()) used.add(key);
    }
  }
  return { ...doc, circuits, hiddenColumns: doc.hiddenColumns.filter((id) => !used.has(id)) };
}

const NOC_A = { supportContact: "Example Telecom NOC", supportPhone: "+1 555-0100", supportEmail: "noc@example.com" };
const NOC_B = { supportContact: "Sample Fiber Co repair", supportPhone: "+1 555-0140", supportEmail: "repair@example.net" };
const NOC_C = { supportContact: "Demo Wireless support", supportPhone: "+1 555-0180", supportEmail: "support@example.org" };

/** A branch with a fiber primary, a cable backup, and LTE for out-of-band. */
export function templateBranchDualInternet(): CircuitInventoryDocument {
  return inventory("Branch office internet", [
    {
      circuitId: "EXT-DIA-10001",
      carrier: "Example Telecom",
      serviceType: "DIA",
      bandwidth: "500 Mbps",
      status: "planned",
      aSite: "Branch 01",
      aDemarc: "MPOE, wall field B",
      aDevice: "br01-edge-01",
      aPort: "Gi0/0/0",
      zSite: "Example Telecom POP",
      handoff: "1G SMF LC",
      ipAddressing: "192.0.2.0/29",
      term: "36 months",
      ...NOC_A,
      notes: "Primary internet.",
    },
    {
      circuitId: "SFC-BB-20001",
      carrier: "Sample Fiber Co",
      serviceType: "Broadband",
      bandwidth: "300/30 Mbps",
      status: "planned",
      aSite: "Branch 01",
      aDemarc: "Cable modem, IDF rack",
      aDevice: "br01-edge-01",
      aPort: "Gi0/0/1",
      handoff: "1G copper RJ45",
      ipAddressing: "DHCP",
      term: "12 months",
      ...NOC_B,
      notes: "Backup internet.",
    },
    {
      circuitId: "DW-LTE-30001",
      carrier: "Demo Wireless",
      serviceType: "LTE/5G",
      bandwidth: "Best effort",
      status: "planned",
      aSite: "Branch 01",
      aDemarc: "Console server, IDF rack",
      aDevice: "br01-oob-01",
      aPort: "Cellular0",
      handoff: "Internal modem",
      term: "Month to month",
      ...NOC_C,
      notes: "Out-of-band access.",
    },
  ]);
}

/** Two carriers into one data center, each with internet and a wave to the second site. */
export function templateDualCarrierDataCenter(): CircuitInventoryDocument {
  const dc = { aSite: "DC East", aDemarc: "Meet-me room, panel MMR-02" };
  return inventory("Data center dual carrier", [
    {
      circuitId: "EXT-DIA-40001",
      carrier: "Example Telecom",
      serviceType: "DIA",
      bandwidth: "10 Gbps",
      status: "planned",
      ...dc,
      aDevice: "dce-border-01",
      aPort: "Et1/1",
      zSite: "Example Telecom POP",
      handoff: "10G LR SMF LC",
      ipAddressing: "198.51.100.0/30",
      term: "36 months",
      ...NOC_A,
      notes: "BGP with the carrier. Announces the data center block.",
    },
    {
      circuitId: "SFC-DIA-40002",
      carrier: "Sample Fiber Co",
      serviceType: "DIA",
      bandwidth: "10 Gbps",
      status: "planned",
      ...dc,
      aDevice: "dce-border-02",
      aPort: "Et1/1",
      zSite: "Sample Fiber Co POP",
      handoff: "10G LR SMF LC",
      ipAddressing: "198.51.100.4/30",
      term: "36 months",
      ...NOC_B,
      notes: "Second carrier for internet diversity.",
    },
    {
      circuitId: "EXT-WAVE-40003",
      carrier: "Example Telecom",
      serviceType: "Wavelength",
      bandwidth: "100 Gbps",
      status: "planned",
      ...dc,
      aDevice: "dce-dci-01",
      aPort: "Et2/1",
      zSite: "DC West",
      zDemarc: "Meet-me room, panel MMR-01",
      zDevice: "dcw-dci-01",
      zPort: "Et2/1",
      handoff: "100G LR4 SMF LC",
      term: "60 months",
      ...NOC_A,
      notes: "Data center interconnect, path A.",
    },
    {
      circuitId: "SFC-WAVE-40004",
      carrier: "Sample Fiber Co",
      serviceType: "Wavelength",
      bandwidth: "100 Gbps",
      status: "planned",
      ...dc,
      aDevice: "dce-dci-02",
      aPort: "Et2/1",
      zSite: "DC West",
      zDemarc: "Meet-me room, panel MMR-03",
      zDevice: "dcw-dci-02",
      zPort: "Et2/1",
      handoff: "100G LR4 SMF LC",
      term: "60 months",
      ...NOC_B,
      notes: "Data center interconnect, path B. Ask the carrier for a diverse route.",
    },
  ]);
}

/** One MPLS hub and four spokes on the same carrier VPN. */
export function templateMplsHubSpoke(): CircuitInventoryDocument {
  const spoke = (index: number, bandwidth: string): Row => ({
    circuitId: `EXT-MPLS-5000${index + 1}`,
    carrier: "Example Telecom",
    serviceType: "MPLS",
    bandwidth,
    status: "planned",
    aSite: `Branch 0${index}`,
    aDemarc: "MPOE",
    aDevice: `br0${index}-wan-01`,
    aPort: "Gi0/0/0",
    zSite: "Carrier VPN",
    handoff: "1G copper RJ45",
    vlan: String(100 + index),
    ipAddressing: `203.0.113.${index * 4}/30`,
    term: "36 months",
    ...NOC_A,
  });
  return inventory("MPLS hub and spokes", [
    {
      circuitId: "EXT-MPLS-50001",
      carrier: "Example Telecom",
      serviceType: "MPLS",
      bandwidth: "1 Gbps",
      status: "planned",
      aSite: "Headquarters",
      aDemarc: "MPOE, room 101",
      aDevice: "hq-wan-01",
      aPort: "Te0/0/0",
      zSite: "Carrier VPN",
      handoff: "10G LR SMF LC",
      vlan: "100",
      ipAddressing: "203.0.113.0/30",
      term: "36 months",
      ...NOC_A,
      notes: "Hub. All spokes route through it.",
    },
    spoke(1, "100 Mbps"),
    spoke(2, "100 Mbps"),
    spoke(3, "50 Mbps"),
    spoke(4, "50 Mbps"),
  ]);
}

/** Three sites, each with two internet underlays for an SD-WAN overlay. */
export function templateSdwanUnderlay(): CircuitInventoryDocument {
  const rows: Row[] = [];
  const sites = ["Store 101", "Store 102", "Store 103"];
  sites.forEach((site, index) => {
    const tag = site.replace(/\D/g, "");
    rows.push({
      circuitId: `SFC-BB-6${tag}1`,
      carrier: "Sample Fiber Co",
      serviceType: "SD-WAN underlay",
      bandwidth: "500/50 Mbps",
      status: "planned",
      aSite: site,
      aDemarc: "Back office",
      aDevice: `s${tag}-sdwan-01`,
      aPort: "ge0/0",
      handoff: "1G copper RJ45",
      ipAddressing: "DHCP",
      term: "24 months",
      ...NOC_B,
      notes: "Underlay 1.",
    });
    rows.push({
      circuitId: `DW-LTE-6${tag}2`,
      carrier: "Demo Wireless",
      serviceType: "LTE/5G",
      bandwidth: "Best effort",
      status: "planned",
      aSite: site,
      aDemarc: "Back office",
      aDevice: `s${tag}-sdwan-01`,
      aPort: "lte0",
      handoff: "Internal modem",
      term: "Month to month",
      ...NOC_C,
      notes: index === 0 ? "Underlay 2. Metered: keep it for failover traffic." : "Underlay 2.",
    });
  });
  return inventory("SD-WAN underlay", rows);
}

/** Voice trunks with a legacy PRI and a wireless backup. */
export function templateVoiceTrunks(): CircuitInventoryDocument {
  return inventory("Voice trunks", [
    {
      circuitId: "EXT-SIP-70001",
      carrier: "Example Telecom",
      serviceType: "SIP trunk",
      bandwidth: "46 sessions",
      status: "planned",
      aSite: "Headquarters",
      aDemarc: "MPOE, room 101",
      aDevice: "hq-sbc-01",
      aPort: "ge0/1",
      zSite: "Example Telecom voice core",
      handoff: "Shared DIA",
      term: "36 months",
      ...NOC_A,
      notes: "Main number range +1 555-0100 to 555-0199.",
    },
    {
      circuitId: "SFC-PRI-70002",
      carrier: "Sample Fiber Co",
      serviceType: "PRI",
      bandwidth: "23B+D",
      status: "pending disconnect",
      aSite: "Headquarters",
      aDemarc: "Smartjack, room 101",
      aDevice: "hq-gw-01",
      aPort: "T1 0/1/0",
      handoff: "T1 RJ48C",
      term: "Month to month",
      ...NOC_B,
      notes: "Legacy. Disconnect after the SIP cutover.",
    },
    {
      circuitId: "DW-LTE-70003",
      carrier: "Demo Wireless",
      serviceType: "LTE/5G",
      bandwidth: "Best effort",
      status: "planned",
      aSite: "Headquarters",
      aDemarc: "Telecom room",
      aDevice: "hq-sbc-01",
      aPort: "lte0",
      handoff: "External router",
      term: "12 months",
      ...NOC_C,
      notes: "Voice failover if the main trunk is down.",
    },
  ]);
}

const CIRCUIT_TEMPLATE_DEFS: readonly Omit<CircuitTemplate, "summary">[] = [
  {
    id: "circuit-branch-internet",
    title: "Branch office internet",
    description: "A fiber primary, a broadband backup, and LTE for out-of-band access at one branch.",
    tags: ["branch", "internet", "backup"],
    build: templateBranchDualInternet,
  },
  {
    id: "circuit-dual-carrier-dc",
    title: "Data center dual carrier",
    description: "Internet from two carriers and two diverse wavelengths to a second data center.",
    tags: ["data center", "dci", "diversity"],
    build: templateDualCarrierDataCenter,
  },
  {
    id: "circuit-mpls-hub-spoke",
    title: "MPLS hub and spokes",
    description: "A headquarters hub and four branch spokes on one carrier VPN, with VLANs and /30s.",
    tags: ["mpls", "wan", "branch"],
    build: templateMplsHubSpoke,
  },
  {
    id: "circuit-sdwan-underlay",
    title: "SD-WAN underlay",
    description: "Three stores, each with a broadband and an LTE underlay for an SD-WAN overlay.",
    tags: ["sd-wan", "retail", "lte"],
    build: templateSdwanUnderlay,
  },
  {
    id: "circuit-voice-trunks",
    title: "Voice trunks",
    description: "A SIP trunk, a legacy PRI pending disconnect, and an LTE voice backup.",
    tags: ["voice", "sip", "pri"],
    build: templateVoiceTrunks,
  },
];

/**
 * Card lines taken from the inventory so the preview cannot drift from the rows:
 * the circuit count, the service types, and the carrier (or how many carriers).
 */
export function circuitTemplateSummary(doc: CircuitInventoryDocument): readonly string[] {
  const unique = (values: string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  const count = doc.circuits.length;
  const services = unique(doc.circuits.map((circuit) => circuit.serviceType));
  const carriers = unique(doc.circuits.map((circuit) => circuit.carrier));
  return [
    `${count} ${count === 1 ? "circuit" : "circuits"}`,
    services.length > 0 ? services.join(", ") : "Circuits",
    carriers.length === 0 ? "No carrier" : carriers.length === 1 ? carriers[0] : `${carriers.length} carriers`,
  ];
}

export const CIRCUIT_TEMPLATES: readonly CircuitTemplate[] = CIRCUIT_TEMPLATE_DEFS.map((item) => ({
  ...item,
  summary: circuitTemplateSummary(item.build()),
}));

export function isCircuitTemplateId(id: string): boolean {
  return CIRCUIT_TEMPLATES.some((item) => item.id === id);
}

export function circuitTemplateById(id: string): CircuitInventoryDocument | null {
  const found = CIRCUIT_TEMPLATES.find((item) => item.id === id);
  return found ? found.build() : null;
}
