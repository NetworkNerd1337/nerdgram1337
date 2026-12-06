import { describe, expect, it } from "vitest";
import { buildConfigRefs, refsToTree } from "../src/lib/configRefs";
import { detectConfig, type ConfigNode } from "../src/lib/configTree";

const IOS = `hostname edge-rtr
username admin password 7 SECRETVALUE
interface GigabitEthernet0/0
 ip access-group EDGE-IN in
 service-policy output QOS-OUT
 ip policy route-map PBR
 crypto map VPN
line vty 0 4
 access-class MGMT in
ip access-list extended EDGE-IN
 permit ip any any
ip access-list extended VOICE-ACL
 permit ip any any
ip access-list extended VPN-ACL
 permit ip any any
ip access-list extended MGMT
 permit ip any any
class-map match-all VOICE
 match access-group name VOICE-ACL
policy-map QOS-OUT
 class VOICE
 class class-default
route-map BGP-OUT permit 10
 match ip address prefix-list LOCAL
 match community COMM
 match as-path 10
ip prefix-list LOCAL seq 5 permit 10.0.0.0/8
ip community-list standard COMM permit 65000:100
ip as-path access-list 10 permit _65000$
ip community-list standard UNUSED permit 65000:200
route-map PBR permit 10
 match ip address prefix-list MISSING-PFX
router bgp 65000
 neighbor LEAF peer-group
 neighbor LEAF route-map BGP-OUT out
 neighbor 192.0.2.2 peer-group LEAF
 address-family ipv4
  redistribute ospf 1 route-map REDIST
  distribute-list prefix LOCAL out
router ospf 1
 distribute-list prefix LOCAL in
crypto map VPN 10 ipsec-isakmp
 match address VPN-ACL
ip nat pool NAT-POOL 192.0.2.10 192.0.2.20 netmask 255.255.255.0
ip nat inside source list MGMT pool NAT-POOL overload
ip nat pool ORPHAN-POOL 192.0.2.30 192.0.2.40 netmask 255.255.255.0
vrf definition CUSTOMER
 route-target export 65000:1
 route-target import 65000:2
`;

const NXOS = `hostname dist-sw
feature bgp
interface Ethernet1/1
 ip access-group EDGE-IN in
ip access-list EDGE-IN
 10 permit ip any any
`;

const JUNOS_SET = `set policy-options policy-statement BGP-OUT term 1 from prefix-list LOCAL
set policy-options prefix-list LOCAL 10.0.0.0/8
set policy-options prefix-list UNUSED 10.1.0.0/16
set firewall family inet filter EDGE term 1 then accept
set interfaces ge-0/0/0 unit 0 family inet filter input EDGE
set protocols bgp group EXTERNAL export BGP-OUT
set protocols bgp group EXTERNAL import MISSING-POL
`;

const JUNOS = `policy-options {
    policy-statement BGP-OUT {
        term 1 {
            from {
                prefix-list LOCAL;
            }
        }
    }
    prefix-list LOCAL {
        10.0.0.0/8;
    }
}
firewall {
    family inet {
        filter EDGE {
            term 1 {
                then accept;
            }
        }
    }
}
interfaces {
    ge-0/0/0 {
        unit 0 {
            family inet {
                filter {
                    input EDGE;
                }
            }
        }
    }
}
protocols {
    bgp {
        group EXTERNAL {
            export BGP-OUT;
        }
    }
}
`;

function findLabel(node: ConfigNode, text: string): ConfigNode | null {
  if (node.label.includes(text)) return node;
  for (const child of node.children) {
    const found = findLabel(child, text);
    if (found) return found;
  }
  return null;
}

function descendantLabels(node: ConfigNode): string[] {
  return node.children.flatMap((child) => [child.label, ...descendantLabels(child)]);
}

describe("policy reference tree", () => {
  it("follows IOS chains in both directions and flags missing and orphaned objects", () => {
    expect(detectConfig(IOS)).toBe("ios");
    const report = buildConfigRefs(IOS, "ios");
    const names = (items: { name: string }[]) => items.map((item) => item.name).sort();
    expect(names(report.missing)).toEqual(["MISSING-PFX", "REDIST"]);
    expect(names(report.orphans)).toEqual(["ORPHAN-POOL", "UNUSED"]);
    expect(report.missing.some((item) => item.name === "class-default")).toBe(false);
    expect(report.orphans.some((item) => item.name === "class-default")).toBe(false);
    expect(report.missing.some((item) => item.kind === "route-target")).toBe(false);
    expect(report.orphans.some((item) => item.kind === "route-target")).toBe(false);

    const uses = refsToTree(report, "uses");
    const iface = findLabel(uses, "interface GigabitEthernet0/0");
    expect(iface).not.toBeNull();
    expect(descendantLabels(iface ?? uses)).toEqual(expect.arrayContaining([
      "ACL EDGE-IN",
      "policy-map QOS-OUT",
      "class-map VOICE",
      "ACL VOICE-ACL",
      "class-map class-default",
      "route-map PBR",
      "prefix-list MISSING-PFX (missing)",
      "crypto map VPN",
      "ACL VPN-ACL",
    ]));
    const neighbor = findLabel(uses, "neighbor 192.0.2.2");
    expect(descendantLabels(neighbor ?? uses)).toEqual(expect.arrayContaining(["peer-group LEAF", "route-map BGP-OUT", "prefix-list LOCAL"]));
    const router = findLabel(uses, "router bgp 65000");
    expect(router?.children.map((child) => child.label)).toContain("neighbor 192.0.2.2");
    expect(uses.children.map((child) => child.label)).not.toContain("neighbor 192.0.2.2");
    expect(findLabel(uses, "Orphaned")?.children.map((child) => child.label)).toEqual(expect.arrayContaining([
      "community-list UNUSED (orphaned)",
      "NAT pool ORPHAN-POOL (orphaned)",
    ]));
    expect(JSON.stringify(uses)).not.toContain("SECRETVALUE");

    const usedBy = refsToTree(report, "usedBy");
    expect(descendantLabels(findLabel(usedBy, "prefix-list LOCAL") ?? usedBy)).toEqual(expect.arrayContaining([
      "route-map BGP-OUT",
      "router bgp 65000",
      "router ospf 1",
    ]));
    expect(descendantLabels(findLabel(usedBy, "ACL EDGE-IN") ?? usedBy)).toContain("interface GigabitEthernet0/0");
    expect(findLabel(usedBy, "route-map REDIST (missing)")?.children.map((child) => child.label)).toContain("router bgp 65000");
    expect(JSON.stringify(usedBy)).not.toContain("SECRETVALUE");
  });

  it("reads an NX-OS access-group and Junos policy, prefix-list, and filter links", () => {
    const nx = buildConfigRefs(NXOS, "nxos");
    expect(nx.missing).toEqual([]);
    expect(nx.orphans).toEqual([]);
    expect(descendantLabels(refsToTree(nx, "uses"))).toEqual(expect.arrayContaining(["interface Ethernet1/1", "ACL EDGE-IN"]));
    expect(descendantLabels(refsToTree(nx, "usedBy"))).toContain("interface Ethernet1/1");

    const sets = buildConfigRefs(JUNOS_SET, "junos-set");
    expect(sets.missing.map((item) => item.name)).toEqual(["MISSING-POL"]);
    expect(sets.orphans.map((item) => item.name)).toEqual(["UNUSED"]);
    const setUses = descendantLabels(refsToTree(sets, "uses"));
    expect(setUses).toEqual(expect.arrayContaining([
      "interface ge-0/0/0",
      "firewall filter EDGE",
      "BGP group EXTERNAL",
      "policy-statement BGP-OUT",
      "prefix-list LOCAL",
      "policy-statement MISSING-POL (missing)",
      "prefix-list UNUSED (orphaned)",
    ]));
    expect(descendantLabels(refsToTree(sets, "usedBy"))).toEqual(expect.arrayContaining([
      "policy-statement BGP-OUT",
      "BGP group EXTERNAL",
    ]));

    const braces = buildConfigRefs(JUNOS, "junos");
    expect(braces.missing).toEqual([]);
    expect(braces.orphans).toEqual([]);
    expect(descendantLabels(refsToTree(braces, "uses"))).toEqual(expect.arrayContaining([
      "interface ge-0/0/0",
      "firewall filter EDGE",
      "BGP group EXTERNAL",
      "policy-statement BGP-OUT",
      "prefix-list LOCAL",
    ]));
    expect(descendantLabels(refsToTree(braces, "usedBy"))).toContain("interface ge-0/0/0");
  });

  it("links ordinary NX-OS, IOS, and Junos policy syntax without false orphans", () => {
    const nx = buildConfigRefs(`hostname dist-sw
feature bgp
interface Ethernet1/1
 service-policy type qos input PM1
policy-map type qos PM1
 class class-default
router bgp 65000
 neighbor 192.0.2.2
  address-family ipv4 unicast
   route-map RM1 in
   prefix-list PL1 out
   filter-list 10 in
route-map RM1 permit 10
ip prefix-list PL1 seq 5 permit 10.0.0.0/8
ip as-path access-list 10 permit _65000$
ip access-list SNMP-ACL
 10 permit ip any any
snmp-server community public use-acl SNMP-ACL
`, "nxos");
    expect(nx.orphans.map((item) => item.name)).toEqual([]);
    expect(nx.missing.map((item) => item.name)).toEqual([]);
    const nxUses = refsToTree(nx, "uses");
    const nxRouter = findLabel(nxUses, "router bgp 65000");
    expect(nxRouter?.children.map((child) => child.label)).toContain("neighbor 192.0.2.2");
    expect(descendantLabels(findLabel(nxUses, "neighbor 192.0.2.2") ?? nxUses)).toEqual(expect.arrayContaining([
      "route-map RM1",
      "prefix-list PL1",
      "as-path 10",
    ]));
    expect(descendantLabels(nxUses)).toEqual(expect.arrayContaining(["interface Ethernet1/1", "policy-map PM1", "SNMP community", "ACL SNMP-ACL"]));
    const nxUsed = descendantLabels(refsToTree(nx, "usedBy"));
    expect(nxUsed).toEqual(expect.arrayContaining(["neighbor 192.0.2.2", "interface Ethernet1/1", "SNMP community"]));

    const ios = buildConfigRefs(`hostname edge-rtr
router bgp 65000
 neighbor 192.0.2.2 prefix-list PL1 in
 neighbor 192.0.2.2 filter-list 10 out
interface GigabitEthernet0/0
 ip policy route-map PBR
route-map PBR permit 10
 match ip next-hop prefix-list NH
 match ip route-source prefix-list SRC
ip prefix-list PL1 seq 5 permit 10.0.0.0/8
ip prefix-list NH seq 5 permit 10.0.0.0/8
ip prefix-list SRC seq 5 permit 10.0.0.0/8
ip as-path access-list 10 permit .*
ip access-list standard NAT-ACL
 permit 10.0.0.0 0.0.0.255
ip nat inside source list NAT-ACL interface GigabitEthernet0/0 overload
route-map NAT-RM permit 10
ip nat inside source route-map NAT-RM interface GigabitEthernet0/1 overload
ip access-list standard SNMP-ACL
 permit 10.0.0.0 0.0.0.255
snmp-server community public RO SNMP-ACL
`, "ios");
    expect(ios.orphans.map((item) => item.name)).toEqual([]);
    expect(ios.missing.map((item) => item.name)).toEqual([]);
    const iosUses = refsToTree(ios, "uses");
    expect(findLabel(iosUses, "router bgp 65000")?.children.map((child) => child.label)).toContain("neighbor 192.0.2.2");
    expect(descendantLabels(findLabel(iosUses, "neighbor 192.0.2.2") ?? iosUses)).toEqual(expect.arrayContaining(["prefix-list PL1", "as-path 10"]));
    expect(descendantLabels(findLabel(iosUses, "route-map PBR") ?? iosUses)).toEqual(expect.arrayContaining(["prefix-list NH", "prefix-list SRC"]));
    expect(descendantLabels(iosUses)).toEqual(expect.arrayContaining(["ACL NAT-ACL", "route-map NAT-RM", "ACL SNMP-ACL"]));
    expect(descendantLabels(refsToTree(ios, "usedBy"))).toEqual(expect.arrayContaining(["neighbor 192.0.2.2", "route-map PBR", "SNMP community"]));

    const sets = buildConfigRefs(`set policy-options policy-statement OSPF-OUT term 1 then accept
set protocols ospf export OSPF-OUT
set protocols ospf3 import OSPF-OUT
set protocols isis export OSPF-OUT
`, "junos-set");
    expect(sets.orphans.map((item) => item.name)).toEqual([]);
    expect(sets.missing.map((item) => item.name)).toEqual([]);
    expect(descendantLabels(refsToTree(sets, "uses"))).toEqual(expect.arrayContaining(["OSPF", "OSPFv3", "IS-IS", "policy-statement OSPF-OUT"]));
    expect(descendantLabels(refsToTree(sets, "usedBy"))).toEqual(expect.arrayContaining(["OSPF", "OSPFv3", "IS-IS"]));

    const braces = buildConfigRefs(`policy-options {
    policy-statement OSPF-OUT {
        then accept;
    }
}
protocols {
    ospf {
        export OSPF-OUT;
    }
    isis {
        export OSPF-OUT;
    }
}
`, "junos");
    expect(braces.orphans.map((item) => item.name)).toEqual([]);
    expect(descendantLabels(refsToTree(braces, "uses"))).toEqual(expect.arrayContaining(["OSPF", "IS-IS", "policy-statement OSPF-OUT"]));
    expect(descendantLabels(refsToTree(braces, "usedBy"))).toContain("OSPF");
  });

  it("ignores a configuration with no policy objects", () => {
    const report = buildConfigRefs("hostname edge-rtr\ninterface GigabitEthernet0/0\n ip address 192.0.2.1 255.255.255.252\n", "ios");
    expect(report.missing).toEqual([]);
    expect(report.orphans).toEqual([]);
    expect(report.sites).toEqual([]);
    expect(refsToTree(report, "uses").children).toEqual([]);
  });
});
