import { describe, expect, it } from "vitest";
import { buildConfigRefs } from "../src/lib/configRefs";
import { offlineConfigHtml } from "../src/lib/configMapTheme";
import { configToMapTree, detectConfig, maskLine, parseConfig } from "../src/lib/configTree";

/** Every label the map would draw, as one string. */
const mapText = (node: Parameters<typeof configToMapTree>[0]) => JSON.stringify(configToMapTree(node));

function names(items: { kind: string; name: string }[]): string[] {
  return items.map((item) => `${item.kind}:${item.name}`).sort();
}

describe("config explorer review regressions", () => {
  it("masks the secret after the encryption type on IOS, NX-OS, and EOS", () => {
    const cases = [
      "ntp authentication-key 2 md5 7 HASHVALUE",
      "ip ospf message-digest-key 1 md5 7 HASHVALUE",
      "ip ospf message-digest-key 1 md5 0 KEYVALUE",
      "snmp-server user u g v3 auth sha AUTHKEY priv aes PRIVKEY",
      "snmp-server user u g v3 auth sha256 AUTHKEY priv aes192 PRIVKEY",
      "snmp-server user u g v3 auth sha512 AUTHKEY priv aes256 PRIVKEY",
      "snmp-server host 192.0.2.22 vrf MGMT version 2c COMMVALUE udp-port 162",
      "password encryption-key common 7 KEYVALUE",
      "username u secret 8a $8a$HASHVALUE",
      "daemon TerminAttr\n   exec /usr/bin/TerminAttr -cvauth=key,KEYVALUE -ingestauth=key,INGESTVALUE -ingestauth=token,TOKENVALUE",
    ];
    for (const line of cases) {
      const masked = maskLine(line).text;
      expect(masked, line).not.toContain("HASHVALUE");
      expect(masked, line).not.toContain("KEYVALUE");
      expect(masked, line).not.toContain("AUTHKEY");
      expect(masked, line).not.toContain("PRIVKEY");
      expect(masked, line).not.toContain("COMMVALUE");
      expect(masked, line).not.toContain("INGESTVALUE");
      expect(masked, line).not.toContain("TOKENVALUE");
    }
    const ntp = maskLine("ntp authentication-key 2 md5 7 HASHVALUE").text;
    expect(ntp).toContain("md5");
    expect(ntp).toMatch(/\b7\b/);
    expect(ntp).not.toContain("HASHVALUE");
    const typed = maskLine("password encryption-key common 7 KEYVALUE").text;
    expect(typed).toContain("common");
    expect(typed).toMatch(/\b7\b/);
    expect(typed).not.toContain("KEYVALUE");
    const comment = maskLine("! password hunter2 and key chain note");
    expect(comment.text).toBe("! password hunter2 and key chain note");
    expect(comment.masked).toBe(false);
    const banner = parseConfig("hostname edge-rtr\nbanner motd ^\npassword hunter2\n^\ninterface GigabitEthernet0/0\n");
    expect(banner.ok).toBe(true);
    if (banner.ok) expect(banner.document.root.lines.join("\n")).toContain("hunter2");
  });

  it("does not treat an IOS banner or comment that mentions EOS as EOS", () => {
    const banner = `hostname edge-rtr
banner motd ^
EOS-4.32.1F
management api http-commands
daemon TerminAttr
^
interface GigabitEthernet0/0
 ip address 192.0.2.1 255.255.255.0
`;
    expect(detectConfig(banner)).toBe("ios");
    const comments = `hostname edge-rtr
! device: edge-rtr (EOS-4.32.1F)
! management api http-commands
! daemon TerminAttr
interface GigabitEthernet0/0
`;
    expect(detectConfig(comments)).toBe("ios");
    expect(detectConfig("hostname leaf1\ndaemon TerminAttr\ninterface Ethernet1\n")).toBe("eos");
    expect(detectConfig("hostname dist-sw\nfeature bgp\ninterface Ethernet1/1\n! EOS-4.32\n")).toBe("nxos");
  });

  it("follows EOS management, VLAN, route-map, VRF, and extcommunity references", () => {
    const eos = `hostname leaf1
ip access-list SSH-IN
   10 permit ip any any
ip access-list API-IN
   10 permit ip any any
management ssh
   ip access-group SSH-IN vrf MGMT in
management api http-commands
   ip access-group API-IN in
vlan 40
vlan 99
interface Ethernet1
   switchport trunk allowed vlan add 40
   switchport trunk native vlan 99
route-map ORIGIN permit 10
   match extcommunity USED
route-map AGG permit 10
route-map ADV permit 10
route-map SUP permit 10
route-map ISIS-OUT permit 10
router bgp 65000
   neighbor 192.0.2.3 default-originate route-map ORIGIN
   aggregate-address 192.0.2.0/24 attribute-map AGG advertise-map ADV suppress-map SUP
router isis CORE
   redistribute connected route-map ISIS-OUT
vrf instance MGMT
ip route vrf MGMT 0.0.0.0/0 192.0.2.1
vrf instance BLUE
ip routing vrf BLUE
ip extcommunity-list standard UNUSED permit 65000:1
ip extcommunity-list standard USED permit 65000:2
`;
    const report = buildConfigRefs(eos, "eos");
    expect(names(report.orphans)).toEqual(["extcommunity-list:UNUSED"]);
    expect(names(report.missing)).toEqual([]);
    expect(report.orphans.some((item) => item.name === "SSH-IN" || item.name === "API-IN")).toBe(false);
    expect(report.missing.some((item) => item.name === "member" || item.name === "forwarding")).toBe(false);
  });

  it("does not invent IOS or NX-OS VRF and VLAN objects", () => {
    const nx = buildConfigRefs(`hostname dist-sw
feature bgp
vrf context RED
vlan 11-20
vlan 200
interface Ethernet1/1
 vrf member RED
 switchport trunk allowed vlan 11-20
 switchport trunk allowed vlan add 200
`, "nxos");
    expect(names(nx.missing)).toEqual([]);
    expect(names(nx.orphans)).toEqual([]);

    const ios = buildConfigRefs(`hostname edge-rtr
vrf definition BLUE
vlan 30
vlan 40
vlan 50
vlan 70
vlan 100
interface GigabitEthernet1/0/1
 vrf forwarding BLUE
 switchport trunk allowed vlan 30,50
 switchport trunk allowed vlan add 40
 switchport trunk allowed vlan 70
 switchport trunk native vlan 100
interface GigabitEthernet1/0/2
 switchport trunk allowed vlan 1-4094
 switchport trunk allowed vlan 20-110
 switchport trunk allowed vlan except 100
 switchport trunk allowed vlan remove 70
 switchport trunk allowed vlan all
 switchport trunk allowed vlan none
`, "ios");
    expect(names(ios.missing)).toEqual([]);
    expect(names(ios.orphans)).toEqual([]);
    expect(ios.missing.some((item) => item.name === "1" || item.name === "4094")).toBe(false);
  });

  it("links a management access-group that has no direction", () => {
    const report = buildConfigRefs(`hostname leaf1
ip access-list ACL-HTTP
   10 permit ip any any
ip access-list ACL-SSH
   10 permit ip any any
ip access-list ACL-VRF
   10 permit ip any any
vrf instance MGMT
management api http-commands
   ip access-group ACL-HTTP
management ssh
   ip access-group ACL-SSH vrf MGMT
   ip access-group ACL-VRF vrf MGMT in
`, "eos");
    expect(names(report.orphans)).toEqual([]);
    expect(names(report.missing)).toEqual([]);
  });

  it("links EOS interface NAT lists and a bare IOS NAT list", () => {
    const report = buildConfigRefs(`hostname leaf1
ip access-list NATLIST
   10 permit ip any any
ip access-list NATDEST
   10 permit ip any any
ip access-list NATPOOL
   10 permit ip any any
ip access-list BARE
   10 permit ip any any
ip nat pool POOL1 192.0.2.10 192.0.2.20 netmask 255.255.255.0
interface Ethernet1
   ip nat source dynamic access-list NATLIST overload
interface Ethernet2
   ip nat destination dynamic access-list NATDEST
interface Ethernet3
   ip nat source dynamic access-list NATPOOL pool POOL1
ip nat inside source list BARE
`, "eos");
    expect(names(report.orphans)).toEqual([]);
    expect(names(report.missing)).toEqual([]);
    expect(names(report.objects.filter((item) => item.kind === "nat-pool"))).toContain("nat-pool:POOL1");
  });

  it("masks OSPFv3 IPsec keys and leaves the algorithm and type digit", () => {
    const auth = maskLine("ospfv3 authentication ipsec spi 256 sha1 7 OSPFKEY").text;
    expect(auth).toContain("sha1");
    expect(auth).toMatch(/\b7\b/);
    expect(auth).toContain("spi 256");
    expect(auth).not.toContain("OSPFKEY");
    const md5 = maskLine("ospfv3 authentication ipsec spi 256 md5 0 MD5KEY").text;
    expect(md5).toContain("md5");
    expect(md5).toMatch(/\b0\b/);
    expect(md5).not.toContain("MD5KEY");
    const plain = maskLine("ospfv3 authentication ipsec spi 300 sha1 PLAINKEY").text;
    expect(plain).toContain("sha1");
    expect(plain).not.toContain("PLAINKEY");
    const encryption = maskLine("ospfv3 encryption ipsec spi 256 esp aes-128-cbc 0 ENCKEY sha1 7 AUTHKEY").text;
    expect(encryption).toContain("aes-128-cbc");
    expect(encryption).toContain("sha1");
    expect(encryption).toMatch(/\b0\b/);
    expect(encryption).toMatch(/\b7\b/);
    expect(encryption).not.toContain("ENCKEY");
    expect(encryption).not.toContain("AUTHKEY");
  });

  it("masks daemon exec token and auth values", () => {
    const line = maskLine("exec /usr/bin/TerminAttr -enrollmentToken=ENROLLTOKEN -otherToken=OTHERTOKEN -customauth=RAWTOKEN -cvauth=key,CVAUTH -ingestauth=token,INGESTTOKEN").text;
    expect(line).toContain("-enrollmentToken=");
    expect(line).toContain("-cvauth=key,");
    expect(line).toContain("-ingestauth=token,");
    expect(line).not.toContain("ENROLLTOKEN");
    expect(line).not.toContain("OTHERTOKEN");
    expect(line).not.toContain("RAWTOKEN");
    expect(line).not.toContain("CVAUTH");
    expect(line).not.toContain("INGESTTOKEN");
  });

  it("masks encryption-key local and common keys, not the scope word", () => {
    const local = maskLine("password encryption-key local LOCALKEY").text;
    expect(local).toContain("local");
    expect(local).not.toContain("LOCALKEY");
    const typed = maskLine("password encryption-key local 7 TYPEDKEY").text;
    expect(typed).toContain("local");
    expect(typed).toMatch(/\b7\b/);
    expect(typed).not.toContain("TYPEDKEY");
    const common = maskLine("password encryption-key common COMMONKEY").text;
    expect(common).toContain("common");
    expect(common).not.toContain("COMMONKEY");
    const parsed = parseConfig(`hostname leaf1
interface Ethernet1
 ospfv3 authentication ipsec spi 256 sha1 7 OSPFKEY
daemon TerminAttr
 exec /usr/bin/TerminAttr -enrollmentToken=ENROLLTOKEN
`, "ios");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const shown = parsed.document.root.lines.join("\n");
    expect(shown).not.toContain("OSPFKEY");
    expect(shown).not.toContain("ENROLLTOKEN");
    const html = offlineConfigHtml(mapText(parsed.document.root), "leaf1");
    expect(html).not.toContain("OSPFKEY");
    expect(html).not.toContain("ENROLLTOKEN");
  });
});
