/**
 * Shipped IP and VLAN plan templates. The gallery lists them under their own
 * category. Use template writes a new `.ipplan.json` file from one.
 *
 * Every name and address here is synthetic. IPv4 uses private ranges
 * (RFC 1918) and IPv6 uses the documentation prefix 2001:db8::/32 (RFC 3849).
 */

import { ipPlanSummary } from "./grid.js";
import {
  blankRow,
  emptyIpPlan,
  tableRowId,
  type IpPlanDocument,
  type IpPlanSubnet,
  type IpPlanVlan,
  type PlanField,
  type SubnetField,
  type VlanField,
} from "./model.js";

export const IPPLAN_TEMPLATE_CATEGORY = "IP and VLAN plans";

export type IpPlanTemplate = {
  id: string;
  title: string;
  description: string;
  tags: readonly string[];
  /** Short lines for the gallery card: subnets, VLANs, and address families. */
  summary: readonly string[];
  build: () => IpPlanDocument;
};

type VlanSpec = Partial<Record<VlanField, string>>;
type SubnetSpec = Partial<Record<SubnetField, string>>;

/** A document from plan fields, VLANs, and subnets. Columns the template fills are shown. */
function plan(
  name: string,
  fields: Partial<Record<PlanField, string>>,
  vlans: readonly VlanSpec[],
  subnets: readonly SubnetSpec[],
): IpPlanDocument {
  const doc = emptyIpPlan(name);
  const vlanRows = vlans.map((spec, index) => ({ ...blankRow("vlans", tableRowId("vlans", index)), status: "Planned", ...spec }) as IpPlanVlan);
  const subnetRows = subnets.map(
    (spec, index) => ({ ...blankRow("subnets", tableRowId("subnets", index)), status: "Planned", ...spec }) as IpPlanSubnet,
  );
  const hidden = { ...doc.hiddenColumns };
  for (const [table, rows] of [
    ["vlans", vlanRows],
    ["subnets", subnetRows],
  ] as const) {
    const used = new Set<string>();
    for (const row of rows) for (const [key, value] of Object.entries(row)) if (key !== "id" && value.trim()) used.add(key);
    hidden[table] = hidden[table].filter((id) => !used.has(id));
  }
  return { ...doc, fields: { ...doc.fields, ...fields }, hiddenColumns: hidden, vlans: vlanRows, subnets: subnetRows };
}

/** A /24 access subnet: gateway on .1, .2 to .20 reserved, DHCP from .50 to .250. */
function access(base: string, spec: SubnetSpec): SubnetSpec {
  return {
    prefix: `${base}.0/24`,
    gateway: `${base}.1`,
    reserved: `${base}.2-${base}.20`,
    dhcpStart: `${base}.50`,
    dhcpEnd: `${base}.250`,
    ...spec,
  };
}

/** A small office on one /22: data, voice, wireless, guest, and management. */
export function templateSmallOffice(): IpPlanDocument {
  return plan(
    "Small office",
    {
      site: "Small office",
      ipv4Allocation: "10.10.0.0/22",
      domain: "office.example.net",
      dnsServers: "10.10.3.53",
      dhcpServers: "Firewall",
      notes: "One firewall routes every VLAN. DHCP runs on the firewall.",
    },
    [
      { vlanId: "10", name: "DATA", purpose: "Data" },
      { vlanId: "20", name: "VOICE", purpose: "Voice" },
      { vlanId: "30", name: "WIFI", purpose: "Wireless" },
      { vlanId: "40", name: "GUEST", purpose: "Guest" },
      { vlanId: "99", name: "MGMT", purpose: "Management" },
    ],
    [
      { prefix: "10.10.0.0/25", name: "Users", vlan: "10", gateway: "10.10.0.1", dhcpStart: "10.10.0.20", dhcpEnd: "10.10.0.120", purpose: "Users" },
      { prefix: "10.10.0.128/26", name: "Phones", vlan: "20", gateway: "10.10.0.129", dhcpStart: "10.10.0.140", dhcpEnd: "10.10.0.180", purpose: "Voice" },
      { prefix: "10.10.1.0/24", name: "Wireless", vlan: "30", gateway: "10.10.1.1", dhcpStart: "10.10.1.20", dhcpEnd: "10.10.1.240", purpose: "Wireless" },
      { prefix: "10.10.2.0/24", name: "Guest", vlan: "40", gateway: "10.10.2.1", dhcpStart: "10.10.2.20", dhcpEnd: "10.10.2.240", purpose: "Guest" },
      { prefix: "10.10.3.0/26", name: "Management", vlan: "99", gateway: "10.10.3.1", reserved: "10.10.3.2-10.10.3.62", purpose: "Management" },
    ],
  );
}

/** A branch office: /24 access subnets, a management subnet, and a WAN point-to-point. */
export function templateBranch(): IpPlanDocument {
  return plan(
    "Branch office",
    {
      site: "Branch 12",
      ipv4Allocation: "10.20.0.0/16",
      domain: "br12.example.net",
      dnsServers: "10.0.0.53, 10.0.1.53",
      ntpServers: "10.0.0.123",
      dhcpServers: "10.0.0.67 (relay from the branch router)",
    },
    [
      { vlanId: "10", name: "DATA", purpose: "Data" },
      { vlanId: "20", name: "VOICE", purpose: "Voice" },
      { vlanId: "30", name: "WIFI-CORP", purpose: "Wireless" },
      { vlanId: "40", name: "WIFI-GUEST", purpose: "Guest" },
      { vlanId: "50", name: "PRINTERS", purpose: "IoT" },
      { vlanId: "99", name: "MGMT", purpose: "Management" },
    ],
    [
      access("10.20.10", { name: "Users", vlan: "10", purpose: "Users", dhcpServer: "10.0.0.67" }),
      access("10.20.20", { name: "Phones", vlan: "20", purpose: "Voice", dhcpServer: "10.0.0.67" }),
      access("10.20.30", { name: "Corporate wireless", vlan: "30", purpose: "Wireless", dhcpServer: "10.0.0.67" }),
      access("10.20.40", { name: "Guest wireless", vlan: "40", purpose: "Guest", dhcpServer: "10.0.0.67" }),
      { prefix: "10.20.50.0/26", name: "Printers", vlan: "50", gateway: "10.20.50.1", reserved: "10.20.50.2-10.20.50.62", purpose: "IoT" },
      { prefix: "10.20.99.0/26", name: "Switch and AP management", vlan: "99", gateway: "10.20.99.1", reserved: "10.20.99.2-10.20.99.40", purpose: "Management" },
      { prefix: "10.20.255.0/31", name: "WAN to provider edge", purpose: "Point-to-point", notes: "Branch router .0, provider .1" },
      { prefix: "10.20.254.1/32", name: "Router loopback", purpose: "Loopbacks" },
    ],
  );
}

/** A campus building: per-floor data and voice, wireless, building management, uplinks, and loopbacks. */
export function templateCampus(): IpPlanDocument {
  const floors = [1, 2, 3];
  const vlans: VlanSpec[] = [];
  const subnets: SubnetSpec[] = [];
  for (const floor of floors) {
    vlans.push({ vlanId: String(100 + floor * 10), name: `F${floor}-DATA`, purpose: "Data" });
    vlans.push({ vlanId: String(101 + floor * 10), name: `F${floor}-VOICE`, purpose: "Voice" });
    subnets.push(access(`10.40.${floor * 10}`, { name: `Floor ${floor} users`, vlan: String(100 + floor * 10), purpose: "Users", location: `Floor ${floor}` }));
    subnets.push(access(`10.40.${floor * 10 + 1}`, { name: `Floor ${floor} phones`, vlan: String(101 + floor * 10), purpose: "Voice", location: `Floor ${floor}` }));
  }
  vlans.push(
    { vlanId: "200", name: "WIFI-CORP", purpose: "Wireless" },
    { vlanId: "210", name: "WIFI-GUEST", purpose: "Guest" },
    { vlanId: "300", name: "BMS", purpose: "IoT", notes: "Building management: HVAC, lighting, badge readers" },
    { vlanId: "999", name: "MGMT", purpose: "Management" },
  );
  subnets.push(
    { prefix: "10.40.64.0/22", name: "Corporate wireless", vlan: "200", gateway: "10.40.64.1", dhcpStart: "10.40.64.50", dhcpEnd: "10.40.67.250", purpose: "Wireless" },
    { prefix: "10.40.68.0/22", name: "Guest wireless", vlan: "210", gateway: "10.40.68.1", dhcpStart: "10.40.68.50", dhcpEnd: "10.40.71.250", purpose: "Guest" },
    { prefix: "10.40.80.0/24", name: "Building systems", vlan: "300", gateway: "10.40.80.1", reserved: "10.40.80.2-10.40.80.254", purpose: "IoT" },
    { prefix: "10.40.99.0/24", name: "Network management", vlan: "999", gateway: "10.40.99.1", reserved: "10.40.99.2-10.40.99.100", purpose: "Management" },
    { prefix: "10.40.250.0/31", name: "Core 1 to distribution 1", purpose: "Point-to-point" },
    { prefix: "10.40.250.2/31", name: "Core 2 to distribution 1", purpose: "Point-to-point" },
    { prefix: "10.40.255.0/27", name: "Router and switch loopbacks", purpose: "Loopbacks" },
  );
  return plan(
    "Campus building",
    {
      site: "Campus building A",
      location: "Building A, floors 1 to 3",
      ipv4Allocation: "10.40.0.0/16",
      domain: "bldga.example.net",
      dnsServers: "10.0.0.53, 10.0.1.53",
      ntpServers: "10.0.0.123",
      dhcpServers: "10.0.0.67",
    },
    vlans,
    subnets.map((spec) => (spec.dhcpStart ? { dhcpServer: "10.0.0.67", ...spec } : spec)),
  );
}

/** A data center pod with production, development, and out-of-band VRFs, dual stack. */
export function templateDataCenterPod(): IpPlanDocument {
  return plan(
    "Data center pod",
    {
      site: "DC1 pod 2",
      ipv4Allocation: "10.60.0.0/16, 172.16.60.0/22",
      ipv6Allocation: "2001:db8:60::/48",
      domain: "dc1.example.net",
      dnsServers: "10.60.0.53",
      notes: "PROD and DEV reuse the same server addressing in separate VRFs. That is not an overlap.",
    },
    [
      { vlanId: "1100", name: "PROD-WEB", purpose: "Servers", vrf: "PROD" },
      { vlanId: "1110", name: "PROD-APP", purpose: "Servers", vrf: "PROD" },
      { vlanId: "1120", name: "PROD-DB", purpose: "Servers", vrf: "PROD" },
      { vlanId: "2100", name: "DEV-WEB", purpose: "Servers", vrf: "DEV" },
      { vlanId: "2110", name: "DEV-APP", purpose: "Servers", vrf: "DEV" },
      { vlanId: "3000", name: "STORAGE", purpose: "Storage", vrf: "PROD" },
      { vlanId: "3900", name: "OOB", purpose: "Management", vrf: "OOB" },
    ],
    [
      { prefix: "10.60.10.0/24", name: "Production web", vlan: "1100", vrf: "PROD", gateway: "10.60.10.1", reserved: "10.60.10.2-10.60.10.9", purpose: "Servers" },
      { prefix: "2001:db8:60:10::/64", name: "Production web v6", vlan: "1100", vrf: "PROD", gateway: "2001:db8:60:10::1", purpose: "Servers" },
      { prefix: "10.60.11.0/24", name: "Production app", vlan: "1110", vrf: "PROD", gateway: "10.60.11.1", reserved: "10.60.11.2-10.60.11.9", purpose: "Servers" },
      { prefix: "2001:db8:60:11::/64", name: "Production app v6", vlan: "1110", vrf: "PROD", gateway: "2001:db8:60:11::1", purpose: "Servers" },
      { prefix: "10.60.12.0/24", name: "Production database", vlan: "1120", vrf: "PROD", gateway: "10.60.12.1", reserved: "10.60.12.2-10.60.12.9", purpose: "Servers" },
      { prefix: "10.60.10.0/24", name: "Development web", vlan: "2100", vrf: "DEV", gateway: "10.60.10.1", purpose: "Servers" },
      { prefix: "10.60.11.0/24", name: "Development app", vlan: "2110", vrf: "DEV", gateway: "10.60.11.1", purpose: "Servers" },
      { prefix: "10.60.30.0/24", name: "Storage", vlan: "3000", vrf: "PROD", purpose: "Storage", notes: "Not routed" },
      { prefix: "172.16.60.0/24", name: "Out-of-band management", vlan: "3900", vrf: "OOB", gateway: "172.16.60.1", reserved: "172.16.60.2-172.16.60.254", purpose: "Management" },
      { prefix: "10.60.255.0/28", name: "Leaf and spine loopbacks", vrf: "PROD", purpose: "Loopbacks" },
      { prefix: "10.60.254.0/26", name: "Leaf to spine links", vrf: "PROD", purpose: "Point-to-point", notes: "/31 per link" },
    ],
  );
}

const IPPLAN_TEMPLATE_DEFS: readonly Omit<IpPlanTemplate, "summary">[] = [
  {
    id: "ipplan-small-office",
    title: "Small office",
    description: "One /22 with data, voice, wireless, guest, and management VLANs, all routed by the firewall.",
    tags: ["office", "small", "firewall"],
    build: templateSmallOffice,
  },
  {
    id: "ipplan-branch",
    title: "Branch office",
    description: "A branch with /24 access subnets, DHCP relay, a management subnet, a WAN /31, and a loopback.",
    tags: ["branch", "dhcp", "wan"],
    build: templateBranch,
  },
  {
    id: "ipplan-campus",
    title: "Campus building",
    description: "Per-floor data and voice VLANs, wireless, building systems, management, uplinks, and loopbacks in a /16.",
    tags: ["campus", "floors", "wireless"],
    build: templateCampus,
  },
  {
    id: "ipplan-datacenter",
    title: "Data center pod",
    description: "Production, development, and out-of-band VRFs, dual stack, with the same server subnets reused across VRFs.",
    tags: ["datacenter", "vrf", "ipv6"],
    build: templateDataCenterPod,
  },
];

/** Card lines taken from the document so the preview cannot drift from it: subnets, VLANs, and families. */
export function ipPlanTemplateSummary(doc: IpPlanDocument): readonly string[] {
  const summary = ipPlanSummary(doc);
  const families = [summary.ipv4 > 0 ? "IPv4" : "", summary.ipv6 > 0 ? "IPv6" : ""].filter(Boolean).join(" and ") || "No addresses";
  const vrfs = summary.vrfs.length > 0 ? ` · ${summary.vrfs.length} ${summary.vrfs.length === 1 ? "VRF" : "VRFs"}` : "";
  return [
    `${summary.subnets} ${summary.subnets === 1 ? "subnet" : "subnets"}`,
    `${summary.vlans} ${summary.vlans === 1 ? "VLAN" : "VLANs"}`,
    `${families}${vrfs}`,
  ];
}

export const IPPLAN_TEMPLATES: readonly IpPlanTemplate[] = IPPLAN_TEMPLATE_DEFS.map((item) => ({
  ...item,
  summary: ipPlanTemplateSummary(item.build()),
}));

export function isIpPlanTemplateId(id: string): boolean {
  return IPPLAN_TEMPLATES.some((item) => item.id === id);
}

export function ipPlanTemplateById(id: string): IpPlanDocument | null {
  const found = IPPLAN_TEMPLATES.find((item) => item.id === id);
  return found ? found.build() : null;
}
