/** Two synthetic sites that share one circuit inventory and one IP and VLAN plan. */
import { blankCircuit, emptyCircuitInventory, type CircuitInventoryDocument } from "../src/circuits/model.js";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanHost, type IpPlanSubnet, type IpPlanVlan } from "../src/ipplans/model.js";

/** Text that only the other site's rows hold. A partial copy must have none of it. */
export const otherSite = /lab[ -]?b|10\.20\.|CKT-B|\b20\b.*Lab B|172\.16\.|company-dns/i;

export function sharedInventory(): CircuitInventoryDocument {
  const doc = emptyCircuitInventory("Carriers");
  doc.circuits = [
    { ...blankCircuit("c1"), circuitId: "CKT-A1", carrier: "Example Telecom", aSite: "Lab A", status: "Active" },
    { ...blankCircuit("c2"), circuitId: "CKT-B1", carrier: "Sample Fiber", aSite: "Lab B", notes: "Lab B account" },
    { ...blankCircuit("c3"), circuitId: "CKT-A2", carrier: "Example Telecom", zSite: "lab a " },
  ];
  return doc;
}

export function sharedPlan(): IpPlanDocument {
  const doc = emptyIpPlan("Company plan");
  const subnet = (id: string, part: Partial<IpPlanSubnet>) => ({ ...(blankRow("subnets", id) as IpPlanSubnet), ...part });
  const vlan = (id: string, part: Partial<IpPlanVlan>) => ({ ...(blankRow("vlans", id) as IpPlanVlan), ...part });
  const host = (id: string, part: Partial<IpPlanHost>) => ({ ...(blankRow("hosts", id) as IpPlanHost), ...part });
  Object.assign(doc.fields, {
    site: "Lab B",
    location: "Lab B",
    ipv4Allocation: "10.10.0.0/15, 10.20.0.0/16, 172.16.0.0/12",
    dnsServers: "10.20.0.53 company-dns",
    notes: "Lab B owns this plan.",
  });
  doc.subnets = [
    subnet("s1", { prefix: "10.10.0.0/16", name: "Site block", location: "Lab A" }),
    subnet("s2", { prefix: "10.10.10.0/24", name: "Users", vlan: "10", location: "lab a" }),
    subnet("s3", { prefix: "10.20.0.0/16", name: "Lab B block", location: "Lab B" }),
    subnet("s4", { prefix: "10.20.20.0/24", name: "Lab B users", vlan: "20", location: "Lab B" }),
  ];
  doc.vlans = [vlan("v1", { vlanId: "10", name: "Users" }), vlan("v2", { vlanId: "20", name: "Lab B users" }), vlan("v3", { vlanId: "30", name: "Spare" })];
  doc.hosts = [host("h1", { hostname: "lab-a-host", address: "10.10.10.5" }), host("h2", { hostname: "lab-b-host", address: "10.20.20.5" })];
  doc.overlapApprovals = [
    { vrf: "", prefixes: ["10.10.0.0/16", "10.10.10.0/24"], approvedAt: "2030-01-02T00:00:00.000Z", note: "Users are inside the site block." },
    { vrf: "", prefixes: ["10.20.0.0/16", "10.20.20.0/24"], approvedAt: "2030-01-02T00:00:00.000Z", note: "Lab B users." },
  ];
  doc.rackElevations = ["Lab A.racks.json", "Lab B.racks.json"];
  return doc;
}
