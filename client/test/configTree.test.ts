import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { mapItemIds, toMarkmapTree, type MapItem } from "../src/lib/markmapEngine";
import { configToMapTree, detectConfig, filterConfigTree, maskLine, parseConfig } from "../src/lib/configTree";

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

  it("detects a paste that is only a one-line Junos block", () => {
    expect(detectConfig("system { host-name edge-rtr; }")).toBe("junos");
  });

  it("keeps a quoted brace or semicolon inside a Junos statement", () => {
    const parsed = parseConfig('system { annotation "see {note}; please"; host-name edge-rtr; }', "junos");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const text = parsed.document.root.lines.join("\n");
    expect(text).toContain('annotation "see {note}; please"');
    expect(text).toContain("host-name edge-rtr");
  });

  it("reads a one-line Junos brace block into the tree", () => {
    const parsed = parseConfig("system { host-name edge-rtr; services { ssh; } }", "junos");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const lines = parsed.document.root.lines.join("\n");
    expect(lines).toContain("host-name edge-rtr");
    expect(lines).toContain("ssh");
    const labels = JSON.stringify(parsed.document.root);
    expect(labels).toContain("host-name edge-rtr");
    expect(labels).toContain("services");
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
    expect(maskLine("key 1").text).toBe("key 1");
    expect(maskLine("key-string 7 cisco").text).toContain("••••");
    expect(maskLine("key-string 7 cisco").text).not.toContain("cisco");
    const banner = parseConfig("hostname edge-rtr\nbanner motd ^\nWelcome\n^\ncrypto pki certificate 1\n3082010A3082010A3082010A3082010A3082010A\n");
    expect(banner.ok).toBe(true);
    if (!banner.ok) return;
    const lines = banner.document.root.lines.join("\n");
    expect(lines).toContain("banner motd");
    expect(lines).toContain("certificate data hidden");
    expect(lines).not.toContain("3082010A");
    expect(filterConfigTree(parsed.document.root, "zzz-nothing")).toBeNull();
  });

  it("masks the secret value on Junos, OSPF, NTP, and SNMP forms", () => {
    expect(maskLine('pre-shared-key ascii-text "s3cret"').text).toBe('pre-shared-key ascii-text "••••"');
    expect(maskLine("pre-shared-key hexadecimal aabbcc").text).toBe("pre-shared-key hexadecimal ••••");
    const ospf = maskLine("ip ospf message-digest-key 1 md5 OSPFSECRET");
    expect(ospf.text).toContain("md5");
    expect(ospf.text).not.toContain("OSPFSECRET");
    const ntp = maskLine("ntp authentication-key 1 md5 NTPSECRET");
    expect(ntp.text).toContain("md5");
    expect(ntp.text).not.toContain("NTPSECRET");
    expect(maskLine("snmp-server host 192.0.2.1 version 2c HOSTCOMM").text).not.toContain("HOSTCOMM");
    expect(maskLine("snmp-server host 192.0.2.1 version 1 V1COMM").text).not.toContain("V1COMM");
    expect(maskLine("snmp-server host 192.0.2.1 PLAINCOMM").text).not.toContain("PLAINCOMM");
    const user = maskLine("snmp-server user ops network-admin auth md5 AUTHSECRET priv aes-128 PRIVSECRET localizedkey");
    expect(user.text).not.toContain("AUTHSECRET");
    expect(user.text).not.toContain("PRIVSECRET");
    expect(user.text).toContain("localizedkey");
    const localized = maskLine("snmp-server user ops auth sha PRIV2 priv aes-128 AUTH2 localizedV2key");
    expect(localized.text).not.toContain("PRIV2");
    expect(localized.text).not.toContain("AUTH2");
    expect(localized.text).toContain("localizedV2key");

    const braces = parseConfig(`system {
    host-name edge;
}
snmp {
    community JUNOSCOMM {
        authorization read-only;
    }
}
security {
    ike {
        policy VPN {
            pre-shared-key ascii-text "bracekey";
        }
    }
}
`);
    expect(braces.ok).toBe(true);
    if (!braces.ok) return;
    const braceLines = braces.document.root.lines.join("\n");
    expect(braceLines).not.toContain("JUNOSCOMM");
    expect(braceLines).not.toContain("bracekey");
    expect(braceLines).toContain("••••");

    const sets = parseConfig(`set system host-name edge
set snmp community SETCOMM authorization read-only
set security ike policy VPN pre-shared-key ascii-text "setkey"
set security ike policy VPN pre-shared-key hexadecimal "aabbccdd"
`);
    expect(sets.ok).toBe(true);
    if (!sets.ok) return;
    const setLines = sets.document.root.lines.join("\n");
    expect(setLines).not.toContain("SETCOMM");
    expect(setLines).not.toContain("setkey");
    expect(setLines).not.toContain("aabbccdd");
  });

  it("keeps hostile config text from becoming images, links, or formatting", () => {
    const parsed = parseConfig(`hostname edge-rtr
interface GigabitEthernet0/0
 description ![x](https://evil.example/pixel.png) [click](https://evil.example/c) *bold* \`code\` <img src="https://evil.example/pixel.png"> <a href="https://evil.example/c">click</a>
`);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const tree = configToMapTree(parsed.document.root);
    const labels = (item: MapItem): string[] => [item.label, ...item.children.flatMap(labels)];
    // The line is kept as typed: Markmap draws it as text and never parses it.
    expect(labels(tree).join("\n")).toContain("![x](https://evil.example/pixel.png) [click](https://evil.example/c) *bold*");
    const kinds = new Set<string>();
    const walk = (node: ReturnType<typeof toMarkmapTree>) => {
      const visit = (inline: { type: string; children?: unknown[] }) => {
        kinds.add(inline.type);
        for (const child of (inline.children ?? []) as { type: string }[]) visit(child);
      };
      for (const inline of node.content) visit(inline as { type: string });
      for (const child of node.children) walk(child);
    };
    walk(toMarkmapTree(tree));
    expect([...kinds].every((kind) => kind === "text" || kind === "strong")).toBe(true);
    expect(new Set(mapItemIds(tree)).size).toBe(mapItemIds(tree).length);
  });

  it("marks search hits bold and notes a hidden secret", () => {
    const parsed = parseConfig(`hostname edge-rtr
snmp-server community SYNTHCOMM RO
interface GigabitEthernet0/0
 description uplink
`);
    if (!parsed.ok) throw new Error("expected a parse");
    const filtered = filterConfigTree(parsed.document.root, "GigabitEthernet");
    if (!filtered) throw new Error("expected a match");
    const tree = configToMapTree(filtered);
    const all = (item: MapItem): MapItem[] => [item, ...item.children.flatMap(all)];
    expect(all(tree).some((item) => item.strong && item.label.includes("GigabitEthernet0/0"))).toBe(true);
    const full = JSON.stringify(configToMapTree(parsed.document.root));
    expect(full).not.toContain("SYNTHCOMM");
    expect(full).toContain("(secret hidden)");
    for (const item of all(configToMapTree(parsed.document.root))) {
      expect(item.label).not.toContain("\n");
      expect(item.label.length).toBeLessThanOrEqual(180 + " (secret hidden)".length);
    }
  });

  it("builds the map locally and does not request a script", async () => {
    const parsed = parseConfig(IOS);
    if (!parsed.ok) throw new Error("expected a parse");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const root = toMarkmapTree(configToMapTree(parsed.document.root));
    expect(root.content.length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    const page = readFileSync(new URL("../src/pages/ConfigExplorerPage.tsx", import.meta.url), "utf8");
    const engine = readFileSync(new URL("../src/lib/markmapEngine.ts", import.meta.url), "utf8");
    expect(engine).toContain('import("@markmap/view")');
    for (const source of [page, engine]) expect(source).not.toMatch(/unpkg|jsdelivr|https?:\/\//);
    // Markmap 1.x has no remote asset loader to patch out.
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).filter((name) => name.startsWith("markmap"))).toEqual([]);
  });
});
