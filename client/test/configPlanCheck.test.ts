import { describe, expect, it } from "vitest";
import { blankRow, emptyIpPlan, type IpPlanDocument, type IpPlanSubnet, type IpPlanVlan } from "../../server/src/ipplans/model.ts";
import { checkConfigAgainstPlan, maskLength, planFindingSummary, readConfigFacts, type PlanFinding } from "../../server/src/ipplans/configCheck.ts";
import type { ConfigFormat } from "../src/lib/configTree";

function subnet(id: string, fields: Partial<IpPlanSubnet>): IpPlanSubnet {
  return { ...(blankRow("subnets", id) as IpPlanSubnet), ...fields };
}

function vlan(id: string, fields: Partial<IpPlanVlan>): IpPlanVlan {
  return { ...(blankRow("vlans", id) as IpPlanVlan), ...fields };
}

function plan(): IpPlanDocument {
  const doc = emptyIpPlan("Lab");
  doc.subnets = [
    subnet("s1", { prefix: "10.10.10.0/24", vlan: "10", gateway: "10.10.10.1" }),
    subnet("s2", { prefix: "10.20.0.0/24", vlan: "20", vrf: "RED", gateway: "10.20.0.1" }),
    subnet("s3", { prefix: "192.0.2.0/30" }),
  ];
  doc.vlans = [vlan("v10", { vlanId: "10", name: "USERS" }), vlan("v20", { vlanId: "20", name: "VOICE" })];
  return doc;
}

function lineOf(text: string, needle: string): number {
  const index = text.split("\n").findIndex((line) => line.includes(needle));
  if (index < 0) throw new Error(`missing ${needle}`);
  return index + 1;
}

function check(text: string, format: ConfigFormat): PlanFinding[] {
  return checkConfigAgainstPlan(readConfigFacts(text, format), plan());
}

function brief(findings: PlanFinding[]) {
  return findings.map((item) => ({ kind: item.kind, line: item.line, rowId: item.rowId }));
}

const IOS = `hostname lab-r1
enable secret 5 $1$synthetic$notreal
!
vlan 10
 name USERS
!
vlan 20
 name PHONES
!
vlan 30
!
interface Vlan10
 ip address 10.10.10.2 255.255.255.0
!
interface GigabitEthernet0/1
 ip address 192.0.2.1 255.255.255.0
 ip ospf message-digest-key 1 md5 synthetic-key
!
interface GigabitEthernet0/2
 ip vrf forwarding BLUE
 ip address 10.20.0.5 255.255.255.0
!
interface GigabitEthernet0/3
 switchport mode trunk
 switchport trunk allowed vlan 10,20,40-41
 switchport trunk allowed vlan add 1-4094
!
interface GigabitEthernet0/4
 ip address 172.16.0.1 255.255.255.0
 ip address 172.16.1.1 255.255.255.0 secondary
!
interface Loopback0
 ip address 192.0.2.1 255.255.255.255
!
snmp-server community synthetic-community RO
end
`;

describe("Config explorer check against IP plan", () => {
  it("reads a dotted mask", () => {
    expect([maskLength("255.255.255.0"), maskLength("255.255.255.252"), maskLength("255.255.255.255"), maskLength("0.0.0.255")]).toEqual([
      24,
      30,
      32,
      null,
    ]);
  });

  it("lists every kind of difference in a Cisco IOS configuration", () => {
    const findings = check(IOS, "ios");
    expect(brief(findings)).toEqual([
      { kind: "vlan-name", line: lineOf(IOS, "name PHONES"), rowId: "v20" },
      { kind: "vlan-missing", line: lineOf(IOS, "vlan 30"), rowId: null },
      { kind: "gateway", line: lineOf(IOS, "10.10.10.2"), rowId: "s1" },
      { kind: "prefix-length", line: lineOf(IOS, "192.0.2.1 255.255.255.0"), rowId: "s3" },
      { kind: "vrf", line: lineOf(IOS, "10.20.0.5"), rowId: "s2" },
      { kind: "vlan-missing", line: lineOf(IOS, "40-41"), rowId: null },
      { kind: "vlan-missing", line: lineOf(IOS, "40-41"), rowId: null },
      { kind: "no-subnet", line: lineOf(IOS, "172.16.0.1"), rowId: null },
      { kind: "duplicate", line: lineOf(IOS, "192.0.2.1 255.255.255.255"), rowId: null },
      { kind: "prefix-length", line: lineOf(IOS, "192.0.2.1 255.255.255.255"), rowId: "s3" },
    ]);
    expect(findings.map((item) => item.message)).toEqual([
      "VLAN 20 is named PHONES in the configuration and VOICE in the plan.",
      "VLAN 30 is defined in the configuration but not in the plan.",
      "Vlan10: 10.10.10.2 is not the gateway of 10.10.10.0/24. The plan's gateway is 10.10.10.1.",
      "GigabitEthernet0/1: 192.0.2.1/24 is a /24, but the plan subnet 192.0.2.0/30 is a /30.",
      "GigabitEthernet0/2: 10.20.0.5/24 is in VRF BLUE, but the plan puts 10.20.0.0/24 in VRF RED.",
      "VLAN 40 is allowed on trunk GigabitEthernet0/3 but is not in the plan.",
      "VLAN 41 is allowed on trunk GigabitEthernet0/3 but is not in the plan.",
      "GigabitEthernet0/4: 172.16.0.1/24 is in no subnet of the plan.",
      "192.0.2.1 is on both GigabitEthernet0/1 (line 16) and Loopback0.",
      "Loopback0: 192.0.2.1/32 is a /32, but the plan subnet 192.0.2.0/30 is a /30.",
    ]);
  });

  it("never copies other configuration text, such as secrets, into a finding", () => {
    const text = JSON.stringify(check(IOS, "ios"));
    for (const secret of ["synthetic$notreal", "synthetic-key", "synthetic-community", "secondary", "172.16.1.1"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("reads NX-OS VRF members and access VLANs", () => {
    const nxos = `vlan 10
  name USERS
interface Vlan10
  vrf member RED
  ip address 10.10.10.1/24
interface Ethernet1/1
  switchport access vlan 50
`;
    expect(check(nxos, "nxos").map((item) => item.message)).toEqual([
      "Vlan10: 10.10.10.1/24 is in VRF RED, but the plan puts 10.10.10.0/24 in the global table.",
      "VLAN 50 is the access VLAN of Ethernet1/1 but is not in the plan.",
    ]);
  });

  it("reads Arista EOS VRFs and native VLANs, and passes a matching SVI", () => {
    const eos = `vlan 20
   name VOICE
interface Vlan20
   vrf RED
   ip address 10.20.0.1/24
interface Ethernet2
   switchport trunk native vlan 60
`;
    const findings = check(eos, "eos");
    expect(findings.map((item) => item.message)).toEqual(["VLAN 60 is the native VLAN of Ethernet2 but is not in the plan."]);
    expect(findings[0]?.line).toBe(lineOf(eos, "native vlan 60"));
  });

  it("reads Junos unit addresses, IRB VLANs, member names, and routing instances", () => {
    const junos = `interfaces {
    ge-0/0/0 {
        unit 0 {
            family inet {
                address 192.0.2.2/30;
            }
        }
    }
    ge-0/0/1 {
        unit 0 {
            family ethernet-switching {
                interface-mode trunk;
                vlan {
                    members [ USERS GUEST ];
                }
            }
        }
    }
    irb {
        unit 10 {
            family inet {
                address 10.10.10.3/24;
            }
        }
    }
}
routing-instances {
    BLUE {
        instance-type vrf;
        interface ge-0/0/0.0;
    }
}
vlans {
    GUEST {
        vlan-id 70;
    }
    USERS {
        vlan-id 10;
        l3-interface irb.10;
    }
}
`;
    expect(check(junos, "junos").map((item) => [item.kind, item.line, item.message])).toEqual([
      ["vrf", lineOf(junos, "192.0.2.2/30"), "ge-0/0/0.0: 192.0.2.2/30 is in VRF BLUE, but the plan puts 192.0.2.0/30 in the global table."],
      ["vlan-missing", lineOf(junos, "members [ USERS GUEST ]"), "VLAN 70 is allowed on trunk ge-0/0/1.0 but is not in the plan."],
      ["gateway", lineOf(junos, "10.10.10.3/24"), "irb.10: 10.10.10.3 is not the gateway of 10.10.10.0/24. The plan's gateway is 10.10.10.1."],
    ]);
  });

  it("reads Junos set commands", () => {
    const set = `set interfaces ge-0/0/2 unit 0 family inet address 10.99.0.1/24
set interfaces ge-0/0/3 unit 0 family ethernet-switching vlan members 80-81
set vlans VOICE-NEW vlan-id 20
set vlans VOICE-NEW l3-interface irb.20
set interfaces irb unit 20 family inet address 10.20.0.1/24
set routing-instances RED interface irb.20
`;
    expect(check(set, "junos-set").map((item) => [item.kind, item.line, item.message])).toEqual([
      ["no-subnet", 1, "ge-0/0/2.0: 10.99.0.1/24 is in no subnet of the plan."],
      ["vlan-missing", 2, "VLAN 80 is allowed on trunk ge-0/0/3.0 but is not in the plan."],
      ["vlan-missing", 2, "VLAN 81 is allowed on trunk ge-0/0/3.0 but is not in the plan."],
      ["vlan-name", 3, "VLAN 20 is named VOICE-NEW in the configuration and VOICE in the plan."],
    ]);
  });

  it("does not list VLAN 1 or a trunk that allows every VLAN", () => {
    const text = `vlan 1
interface GigabitEthernet0/9
 switchport trunk allowed vlan 1-4094
`;
    expect(check(text, "ios")).toEqual([]);
  });

  it("sums up what it read", () => {
    const facts = readConfigFacts(IOS, "ios");
    expect(planFindingSummary(check(IOS, "ios"), facts)).toBe("Read 5 interface addresses and 5 VLANs. 10 differences from the plan.");
    expect(planFindingSummary([], { addresses: [], vlans: [], names: [] })).toBe("Read 0 interface addresses and 0 VLANs. Everything matches the plan.");
  });
});
