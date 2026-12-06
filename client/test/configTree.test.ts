import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Transformer } from "markmap-lib/no-plugins";
import { configToMarkdown, detectConfig, filterConfigTree, maskLine, parseConfig } from "../src/lib/configTree";

const IOS = `hostname edge-rtr
!
interface GigabitEthernet0/0
 description WAN
 ip address 192.0.2.1 255.255.255.252
 ip access-group EDGE-IN in
!
router ospf 1
 network 10.1.0.0 0.0.0.255 area 0
!
ip access-list extended EDGE-IN
 permit ip any any
!
route-map BGP-OUT permit 10
 match ip address prefix-list LOCAL
!
vlan 20
 name USERS
!
line vty 0 4
 password 7 0123456789ABCDEF
!
snmp-server community public RO
!
banner motd ^
Welcome
^
`;

const NXOS = `hostname dist-sw
feature bgp
vlan 10
  name SERVERS
interface Ethernet1/1
  switchport access vlan 10
`;

const JUNOS = `system {
    host-name core-rtr;
    login {
        user admin {
            authentication {
                encrypted-password "$1$secretvalue";
            }
        }
    }
}
interfaces {
    ge-0/0/0 {
        unit 0 {
            family inet {
                address 10.1.0.1/24;
            }
        }
    }
}
`;

const JUNOS_SET = `set system host-name core-rtr
set interfaces ge-0/0/0 unit 0 family inet address 10.1.0.1/24
set system login user admin authentication encrypted-password "$1$secretvalue"
`;

describe("config explorer parser", () => {
  it("groups an IOS configuration and masks secrets", () => {
    expect(detectConfig(IOS)).toBe("ios");
    const parsed = parseConfig(IOS);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const names = parsed.document.root.children.map((node) => node.label);
    expect(names).toEqual(expect.arrayContaining(["Interfaces", "Routing", "ACLs", "Route policy", "VLANs", "Management"]));
    const flat = parsed.document.root.lines.join("\n");
    expect(flat).toContain("GigabitEthernet0/0");
    expect(flat).toContain("••••");
    expect(flat).not.toContain("0123456789ABCDEF");
    expect(flat).not.toContain("community public");
    expect(flat).toContain("banner motd");
    expect(parsed.document.root.masked).toBe(true);
  });

  it("reads NX-OS feature and vlan lines as the same kind of tree", () => {
    expect(detectConfig(NXOS)).toBe("nxos");
    const parsed = parseConfig(NXOS);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.root.lines.join("\n")).toContain("Ethernet1/1");
    expect(parsed.document.root.children.some((node) => node.label === "VLANs")).toBe(true);
  });

  it("reads Junos braces and set commands", () => {
    const braces = parseConfig(JUNOS);
    expect(braces.ok).toBe(true);
    if (!braces.ok) return;
    expect(braces.document.format).toBe("junos");
    expect(braces.document.root.lines.join("\n")).toContain("ge-0/0/0");
    expect(braces.document.root.lines.join("\n")).toContain("••••");
    expect(braces.document.root.lines.join("\n")).not.toContain("$1$secretvalue");
    const sets = parseConfig(JUNOS_SET);
    expect(sets.ok).toBe(true);
    if (!sets.ok) return;
    expect(sets.document.format).toBe("junos-set");
    expect(sets.document.root.lines.join("\n")).toContain("10.1.0.1/24");
  });

  it("rejects a paste that is not a configuration and keeps a search ancestor", () => {
    expect(parseConfig("hello from a notebook\n").ok).toBe(false);
    expect(parseConfig("").ok).toBe(false);
    const parsed = parseConfig(IOS);
    if (!parsed.ok) throw new Error("expected a parse");
    const filtered = filterConfigTree(parsed.document.root, "EDGE-IN");
    expect(filtered?.children.some((node) => node.label === "ACLs")).toBe(true);
    expect(filtered?.children.some((node) => node.label === "VLANs")).toBe(false);
    expect(maskLine("username admin secret 5 abcdef").text).toContain("••••");
    expect(maskLine("key chain WAN").text).toBe("key chain WAN");
    expect(maskLine("key 1 cisco").text).toContain("••••");
    const banner = parseConfig("hostname edge-rtr\nbanner motd ^\nWelcome\n^\ncrypto pki certificate 1\n3082010A3082010A3082010A3082010A3082010A\n");
    expect(banner.ok).toBe(true);
    if (!banner.ok) return;
    const lines = banner.document.root.lines.join("\n");
    expect(lines).toContain("banner motd");
    expect(lines).toContain("certificate data hidden");
    expect(lines).not.toContain("3082010A");
  });

  it("builds the map locally and does not request a script", () => {
    const parsed = parseConfig(IOS);
    if (!parsed.ok) throw new Error("expected a parse");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const { root } = new Transformer([]).transform(configToMarkdown(parsed.document.root));
    expect(root.content.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    const page = readFileSync(new URL("../src/pages/ConfigExplorerPage.tsx", import.meta.url), "utf8");
    expect(page).toContain('import("markmap-lib/no-plugins")');
    expect(page).not.toMatch(/unpkg|jsdelivr|cdn\.jsdelivr/);
  });
});
