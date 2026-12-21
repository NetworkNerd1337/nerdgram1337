import { describe, expect, it } from "vitest";
import { offlineConfigHtml } from "../src/lib/configMapTheme";
import { configToMapTree, detectConfig, maskLine, parseConfig, type ConfigFormat } from "../src/lib/configTree";

/** Every label the map would draw, as one string. */
const mapText = (node: Parameters<typeof configToMapTree>[0]) => JSON.stringify(configToMapTree(node));

describe("config explorer edge cases", () => {
  it("treats an EOS device header and other single EOS commands as EOS", () => {
    expect(detectConfig(`! device: leaf1 (DCS-7050SX3, EOS-4.32.1F)
hostname leaf1
interface Ethernet1
`)).toBe("eos");
    expect(detectConfig(`! Command: show running-config
hostname leaf1
interface Ethernet1
   no switchport
`)).toBe("eos");
    expect(detectConfig("hostname leaf1\nmanagement api http-commands\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\ndaemon TerminAttr\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\nservice routing protocols model ribd\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\ntransceiver qsfp default-mode 4x10G\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\nvrf instance MGMT\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\nrouter bgp 65000\n neighbor EVPN peer group\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\nip routing vrf MGMT\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\ninterface Ethernet1\n switchport mode trunk\n")).toBe("eos");
  });

  it("keeps IOS and NX-OS when EOS is only mentioned in a banner, description, or later comment", () => {
    expect(detectConfig(`hostname edge-rtr
banner motd ^
EOS-4.32.1F
management api http-commands
^
interface GigabitEthernet0/0
`)).toBe("ios");
    expect(detectConfig(`hostname edge-rtr
interface GigabitEthernet0/1
 description link mentions EOS-4.32 and management api http-commands
 switchport mode access
`)).toBe("ios");
    expect(detectConfig("hostname leaf1\n! device: leaf1 (DCS-7050SX3, EOS-4.32.1F)\ninterface Ethernet1\n")).toBe("ios");
    expect(detectConfig(`! Command: show running-config
hostname edge-rtr
interface GigabitEthernet0/0
`)).toBe("ios");
    expect(detectConfig(`hostname dist-sw
feature bgp
interface Ethernet1/1
 description EOS-4.32 peer group
 switchport
`)).toBe("nxos");
  });

  it("does not mask descriptions, names, public keys, or key-chain ids", () => {
    const intact = [
      "description link to secret-lab",
      "description key server uplink",
      "name KEYSTONE",
      "ip ssh pubkey-chain",
      "key-string ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQexample",
      "username admin ssh-key ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQexample",
      "crypto key generate rsa",
      "key chain WAN",
      "key 1",
      "key 1 cisco",
    ];
    for (const line of intact) expect(maskLine(line).text, line).toBe(line);
    const secret = maskLine("key-string 7 CHAINSECRET");
    expect(secret.text).toContain("key-string");
    expect(secret.text).toMatch(/\b7\b/);
    expect(secret.text).not.toContain("CHAINSECRET");
  });

  it("masks the password when the username is secret, key, or password", () => {
    const cisco = maskLine("username SECRET secret 0 PASSWORD");
    expect(cisco.text).toContain("username SECRET");
    expect(cisco.text).toContain("secret");
    expect(cisco.text).toMatch(/\b0\b/);
    expect(cisco.text).not.toContain("PASSWORD");
    expect(maskLine("username key password 7 NXSECRET").text).not.toContain("NXSECRET");
    expect(maskLine("username password secret sha512 EOSHASH").text).not.toContain("EOSHASH");
    const junos = maskLine('set system login user secret class super-user authentication plain-text-password "JUNOSPASS"');
    expect(junos.text).toContain("user secret");
    expect(junos.text).toContain("plain-text-password");
    expect(junos.text).not.toContain("JUNOSPASS");
  });

  it("masks an encryption PSK and an MSDP peer password without hiding the other words", () => {
    const vlan = maskLine("encryption vlan 10 key 1 size 128bit SEC_vlanpsk");
    expect(vlan.text).toContain("size 128bit");
    expect(vlan.text).toContain("key 1");
    expect(vlan.text).not.toContain("SEC_vlanpsk");
    const vlan7 = maskLine("encryption vlan 20 key 2 size 256bit 7 SEC_vlan7");
    expect(vlan7.text).toContain("size 256bit");
    expect(vlan7.text).toMatch(/\b7\b/);
    expect(vlan7.text).not.toContain("SEC_vlan7");
    const transmit = maskLine("encryption vlan 10 transmit-key 1 size 128bit SEC_txkey");
    expect(transmit.text).toContain("transmit-key");
    expect(transmit.text).toContain("size 128bit");
    expect(transmit.text).not.toContain("SEC_txkey");
    const keyFirst = maskLine("encryption vlan 10 key 1 transmit-key size 128bit SEC_keyfirst");
    expect(keyFirst.text).toContain("key 1");
    expect(keyFirst.text).toContain("transmit-key");
    expect(keyFirst.text).toContain("size 128bit");
    expect(keyFirst.text).not.toContain("SEC_keyfirst");
    const sizeFirst = maskLine("encryption vlan 10 transmit-key size 128bit key 1 SEC_sizefirst");
    expect(sizeFirst.text).toContain("transmit-key");
    expect(sizeFirst.text).toContain("key 1");
    expect(sizeFirst.text).toContain("size 128bit");
    expect(sizeFirst.text).not.toContain("SEC_sizefirst");
    const receive = maskLine("encryption vlan 10 receive-key size 256bit key 2 SEC_rxkey");
    expect(receive.text).toContain("receive-key");
    expect(receive.text).toContain("key 2");
    expect(receive.text).not.toContain("SEC_rxkey");
    const describedIface = maskLine("interface GigabitEthernet0/1 description uplink to secret-lab");
    expect(describedIface.text).toBe("interface GigabitEthernet0/1 description uplink to secret-lab");
    const routeMap = maskLine("route-map EDGE permit 10 description uplink to secret-lab");
    expect(routeMap.text).toBe("route-map EDGE permit 10 description uplink to secret-lab");
    const vty = maskLine("line vty 0 4 description console access key");
    expect(vty.text).toBe("line vty 0 4 description console access key");
    const bgp = maskLine("router bgp 65000 description edge key uplink");
    expect(bgp.text).toContain("description edge key");
    expect(bgp.text).not.toContain("uplink");
    const junosSet = maskLine('set interfaces ge-0/0/0 description "uplink to secret-lab"');
    expect(junosSet.text).toBe('set interfaces ge-0/0/0 description "uplink to secret-lab"');
    const classMap = maskLine("class-map type inspect WEB description user web class");
    expect(classMap.text).toBe("class-map type inspect WEB description user web class");
    const named = [
      'set system login user description authentication plain-text-password "SEC_USERPW"',
      'set security ike policy description pre-shared-key ascii-text "SEC_IKE"',
      'set protocols bgp group description authentication-key "SEC_BGP"',
      "username description secret 0 SEC_IOSUSER",
      "interface GigabitEthernet0/1 description pre-shared-key ascii-text SEC_IFPSK",
      "route-map EDGE permit 10 description password 7 SEC_RMPW",
    ];
    for (const line of named) {
      const masked = maskLine(line).text;
      expect(masked, line).not.toMatch(/SEC_/);
      expect(masked, line).toContain("description");
    }
    const describedVlan = maskLine("vlan 10 description user access secret-lab");
    expect(describedVlan.text).toBe("vlan 10 description user access secret-lab");
    const msdp = maskLine("ip msdp password peer 192.0.2.5 0 SEC_msdp");
    expect(msdp.text).toContain("peer 192.0.2.5");
    expect(msdp.text).toMatch(/\b0\b/);
    expect(msdp.text).not.toContain("SEC_msdp");
    const msdp7 = maskLine("ip msdp password peer 192.0.2.6 7 SEC_msdp7");
    expect(msdp7.text).toContain("peer 192.0.2.6");
    expect(msdp7.text).toMatch(/\b7\b/);
    expect(msdp7.text).not.toContain("SEC_msdp7");
    const vrf = maskLine("ip msdp vrf MGMT password peer 192.0.2.8 0 SEC_msdpvrf");
    expect(vrf.text).toContain("vrf MGMT");
    expect(vrf.text).toContain("peer 192.0.2.8");
    expect(vrf.text).not.toContain("SEC_msdpvrf");
    const v6 = maskLine("ip msdp password peer 2001:db8::5 0 SEC_msdpv6");
    expect(v6.text).toContain("peer 2001:db8::5");
    expect(v6.text).not.toContain("SEC_msdpv6");
    const nxos = maskLine("ip msdp password 192.0.2.9 3 SEC_nxosmsdp");
    expect(nxos.text).toContain("192.0.2.9");
    expect(nxos.text).toMatch(/\b3\b/);
    expect(nxos.text).not.toContain("SEC_nxosmsdp");
    const localKey = maskLine("pre-shared-key local SEC_localpsk");
    expect(localKey.text).toContain("local");
    expect(localKey.text).not.toContain("SEC_localpsk");
    const remoteKey = maskLine("pre-shared-key remote 0 SEC_remotepsk");
    expect(remoteKey.text).toContain("remote");
    expect(remoteKey.text).toMatch(/\b0\b/);
    expect(remoteKey.text).not.toContain("SEC_remotepsk");
    const described = maskLine("neighbor 192.0.2.3 description my secret life");
    expect(described.text).toContain("description my secret");
    expect(described.text).not.toContain("life");
    const addressed = maskLine("pre-shared-key address 192.0.2.9 key SEC_addrkey");
    expect(addressed.text).toContain("address 192.0.2.9");
    expect(addressed.text).toContain("key");
    expect(addressed.text).not.toContain("SEC_addrkey");
  });

  it("does not treat a name that contains description as description text", () => {
    const lines = [
      "username description secret 0 SEC_DESCUSER",
      "username user-description secret 0 SEC_HYPHUSER",
      "neighbor description password 7 SEC_PGPW",
      "neighbor description-lab password 7 SEC_PGLAB",
      "tacacs-server host 192.0.2.7 vrf description key SEC_TACVRF",
      "neighbor 10.0.0.1 route-map description in password SEC_RMPW",
      'set protocols bgp group description-test neighbor 192.0.2.1 authentication-key "$9$SEC_BGPKEY"',
      "username admin description Primary secret 0 SEC_AFTERDESC",
    ];
    for (const line of lines) {
      const masked = maskLine(line).text;
      expect(masked, line).not.toMatch(/SEC_/);
      expect(masked, line).toContain("description");
    }
    expect(maskLine("neighbor description password 7 SEC_PGPW").text).toMatch(/\b7\b/);
    expect(maskLine("username admin description Primary secret 0 SEC_AFTERDESC").text).toContain("Primary");
    const leaks = [
      "username description privilege 15 password zqleakone",
      "username description privilege 15 secret zqleaktwo",
      "username description password zqleakplain",
      "username Description privilege 15 Password ZqLeakMixed",
      "username description secret 5 zqleaktype",
      "tacacs-server host 192.0.2.7 vrf description key zqleaktac",
      "neighbor description password zqleakbgp",
      "line vty 0 4 description password zqleakvty",
      "interface GigabitEthernet0/1 description message-digest-key 1 md5 zqleakospf",
      "username description password 5 zqleaknxos",
      "snmp-server user description auth md5 zqleaknxmd5 priv aes-128 zqleaknxpriv",
      "radius-server host 192.0.2.11 description key zqleakradius",
      "username description privilege 15 role network-admin secret sha512 zqleakeos",
      "username description secret 0 zqleakeos0",
      "snmp-server host 192.0.2.12 version 3 description auth md5 zqleakeosmd5",
      "set system tacplus-server description secret zqleakthree",
      "set system tacplus-server description Secret ZqLeakThree",
      'set system login user description authentication plain-text-password "zqleakjunos"',
      "set system login user description class operators authentication encrypted-password zqleakenc",
      "set security ike policy description pre-shared-key ascii-text zqleakike",
      "set protocols bgp group description authentication-key zqleakbgpkey",
      "set system radius-server description secret zqleakrad",
      "set snmp v3 usm local-engine user description authentication-key zqleakusm",
      "set system ntp description authentication-key zqleakntp",
    ];
    for (const line of leaks) {
      const masked = maskLine(line).text;
      expect(masked, line).not.toMatch(/zqleak/i);
      expect(masked, line).toMatch(/description/i);
    }
  });

  it("keeps the ospfv3 key word and type digit and masks the value", () => {
    const line = maskLine("ospfv3 encryption ipsec spi 256 esp aes-128-cbc key 7 SECVALUE");
    expect(line.text).toContain("key");
    expect(line.text).toMatch(/\b7\b/);
    expect(line.text).toContain("aes-128-cbc");
    expect(line.text).not.toContain("SECVALUE");
  });

  it("masks every planted secret on the line, in the tree, and in exported HTML", () => {
    const samples = [
      "username admin privilege 15 secret 5 $1$SEC_user$hash",
      "username u1 privilege 15 role network-admin secret sha512 $6$SEC_sha",
      "username u6 shell /bin/bash secret sha512 $6$SEC_shell",
      "no username old secret 0 SEC_old",
      "aaa root secret sha512 $6$SEC_root",
      "aaa root secret 5 $1$SEC_root5",
      "tacacs-server host 192.0.2.32 vrf MGMT key SEC_tacacs timeout 5",
      "radius-server host 192.0.2.42 vrf MGMT key SEC_radius",
      "shared-key 7 SEC_shared7",
      "shared-key 0 SEC_shared0",
      "shared-key SEC_shared",
      "vrrp 11 authentication ietf-md5 key-string 7 SEC_vrrp",
      "isis authentication key-id 1 algorithm sha-256 key 7 SEC_isis",
      "bfd authentication keyed-sha1 key-id 1 key 7 SEC_bfd",
      "crypto isakmp key SEC_isakmp address 192.0.2.1",
      "wpa-psk ascii 0 SEC_wpa",
      "enable secret 5 SEC_enable",
      "snmp-server community SEC_community RO",
      "ntp authentication-key 1 md5 SEC_ntp",
      "ip ospf message-digest-key 1 md5 7 SEC_ospf",
    ];
    for (const line of samples) {
      const masked = maskLine(line).text;
      expect(masked, line).not.toContain("SEC_");
    }
    const isis = maskLine("isis authentication key-id 1 algorithm sha-256 key 7 SEC_isis").text;
    expect(isis).toContain("sha-256");
    expect(isis).toContain("key-id 1");
    expect(isis).toMatch(/\bkey 7\b/);
    const vrrp = maskLine("vrrp 11 authentication ietf-md5 key-string 7 SEC_vrrp").text;
    expect(vrrp).toContain("key-string");
    expect(vrrp).toMatch(/\b7\b/);
    const pasted = ["hostname leaf1", ...samples].join("\n");
    for (const format of ["ios", "nxos", "eos"] as const satisfies readonly ConfigFormat[]) {
      const parsed = parseConfig(pasted, format);
      expect(parsed.ok, format).toBe(true);
      if (!parsed.ok) continue;
      const shown = parsed.document.root.lines.join("\n");
      expect(shown, format).not.toContain("SEC_");
      const html = offlineConfigHtml(mapText(parsed.document.root), "leaf1");
      expect(html, format).not.toContain("SEC_");
    }
    const junos = parseConfig(`system {
    login {
        user secret {
            authentication {
                plain-text-password "SEC_JUNOS";
            }
        }
    }
}
snmp {
    community SEC_SNMP {
        authorization read-only;
    }
}
`, "junos");
    expect(junos.ok).toBe(true);
    if (!junos.ok) return;
    const junosText = junos.document.root.lines.join("\n");
    expect(junosText).not.toContain("SEC_");
    expect(offlineConfigHtml(mapText(junos.document.root), "leaf1")).not.toContain("SEC_");
  });
});
