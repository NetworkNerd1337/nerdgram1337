import { describe, expect, it } from "vitest";
import { detectConfig, maskLine } from "../src/lib/configTree";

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

  it("keeps the ospfv3 key word and type digit and masks the value", () => {
    const line = maskLine("ospfv3 encryption ipsec spi 256 esp aes-128-cbc key 7 SECVALUE");
    expect(line.text).toContain("key");
    expect(line.text).toMatch(/\b7\b/);
    expect(line.text).toContain("aes-128-cbc");
    expect(line.text).not.toContain("SECVALUE");
  });
});
