import { describe, expect, it } from "vitest";
import { buildConfigRefs } from "../src/lib/configRefs";
import { detectConfig, maskLine, parseConfig } from "../src/lib/configTree";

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
    expect(detectConfig("hostname leaf1\ndaemon TerminAttr\ninterface Ethernet1\n")).toBe("ios");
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
});
