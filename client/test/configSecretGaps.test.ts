import { describe, expect, it } from "vitest";
import { offlineConfigHtml } from "../src/lib/configMapTheme";
import { configToMarkdown, filterConfigTree, maskLine, parseConfig, type ConfigFormat } from "../src/lib/configTree";

const MARK = "••••";

function hidden(line: string, ...secrets: string[]): void {
  const masked = maskLine(line).text;
  for (const secret of secrets) expect(masked, line).not.toContain(secret);
  expect(masked, line).toContain(MARK);
}

describe("config explorer secret gaps", () => {
  it("hides both SNMP user passwords, in either case", () => {
    hidden("snmp-server user NAME GROUP v3 auth sha zqAuth1 priv aes 128 zqPriv1", "zqAuth1", "zqPriv1");
    hidden("snmp-server user NAME GROUP v3 auth SHA zqAuth2 priv AES 128 zqPriv2", "zqAuth2", "zqPriv2");
    hidden("snmp-server user NAME network-admin auth md5 zqNxAuth priv zqNxPriv", "zqNxAuth", "zqNxPriv");
    hidden("snmp-server user NAME network-admin auth MD5 zqNxAuth2 priv zqNxPriv2", "zqNxAuth2", "zqNxPriv2");
    const kept = maskLine("snmp-server user NAME GROUP v3 auth sha zqAuth1 priv aes 128 zqPriv1").text;
    expect(kept).toContain("aes 128");
    expect(kept).toContain("GROUP");
  });

  it("hides the SNMP host community in every order", () => {
    const lines = [
      "snmp-server host 192.0.2.1 informs zqHostInf",
      "snmp-server host 192.0.2.1 traps zqHostTrap",
      "snmp-server host 192.0.2.1 version 2c zqHostV2",
      "snmp-server host 192.0.2.1 version 2c informs zqHostV2Inf",
      "snmp-server host 192.0.2.1 informs version 2c zqHostInfV2",
      "snmp-server host 192.0.2.1 zqHostPlain",
      "snmp-server host 192.0.2.1 vrf MGMT version 2c zqHostVrf",
      "SNMP-SERVER HOST 192.0.2.2 INFORMS zqHostCase",
    ];
    for (const line of lines) hidden(line, line.match(/zq\S+/)?.[0] ?? "zq");
    const ordered = maskLine("snmp-server host 192.0.2.22 vrf MGMT version 2c zqKeepPort udp-port 162").text;
    expect(ordered).toContain("udp-port 162");
    expect(ordered).toContain("vrf MGMT");
    expect(ordered).not.toContain("zqKeepPort");
  });

  it("hides NTP, RADIUS, WLAN, and HSRP secrets", () => {
    hidden("ntp authentication-key 5 md5 zqNtp 7", "zqNtp");
    expect(maskLine("ntp authentication-key 5 md5 zqNtp 7").text).toMatch(/\b7\b/);
    hidden("key 7 zqRad7", "zqRad7");
    hidden("key 0 zqRad0", "zqRad0");
    hidden("key zqRadPlain", "zqRadPlain");
    hidden("KEY 7 zqRadCase", "zqRadCase");
    expect(maskLine("key 1").text).toBe("key 1");
    hidden("security wpa psk set-key ascii 0 zqWpa", "zqWpa");
    hidden("security wpa psk set-key hex 0 zqWpaHex", "zqWpaHex");
    hidden("security wpa psk set-key ASCII 0 zqWpaCase", "zqWpaCase");
    hidden("standby 1 authentication zqHsrp", "zqHsrp");
    hidden("standby authentication zqHsrpPlain", "zqHsrpPlain");
    hidden("standby 1 authentication md5 key-string 0 zqHsrpMd5", "zqHsrpMd5");
    hidden("standby authentication text zqHsrpText", "zqHsrpText");
    expect(maskLine("standby 1 authentication md5 key-string 0 zqHsrpMd5").text).toContain("key-string");
  });

  it("hides OSPFv3 IPsec on the interface and under the router", () => {
    hidden("ospfv3 authentication ipsec spi 301 sha1 zqOspfSha", "zqOspfSha");
    hidden("ospfv3 authentication ipsec spi 301 md5 zqOspfMd5", "zqOspfMd5");
    hidden("ospfv3 encryption ipsec spi 301 esp aes-128-cbc zqOspfEnc", "zqOspfEnc");
    hidden("authentication ipsec spi 500 sha1 zqOspfChild", "zqOspfChild");
    hidden("encryption ipsec spi 500 esp aes-128-cbc 7 zqOspfChildEnc", "zqOspfChildEnc");
    hidden("OSPFv3 authentication ipsec spi 9 SHA1 zqOspfCase", "zqOspfCase");
    const typed = maskLine("ospfv3 authentication ipsec spi 301 sha1 0 zqOspfType").text;
    expect(typed).toMatch(/\b0\b/);
    expect(typed).not.toContain("zqOspfType");
  });

  it("hides a Junos firewall-user password in set and braces", () => {
    hidden("set access profile P client C firewall-user password zqFw", "zqFw");
    hidden("set access profile P client C firewall-user password zqFwCase", "zqFwCase");
    hidden("firewall-user password zqFwBrace", "zqFwBrace");
    const set = parseConfig("set access profile P client C firewall-user password zqFwSet\n", "junos-set");
    expect(set.ok).toBe(true);
    if (!set.ok) return;
    expect(set.document.root.lines.join("\n")).not.toContain("zqFwSet");
    const braces = parseConfig("access { profile P { client C { firewall-user password zqFwBlock; } } }\n", "junos");
    expect(braces.ok).toBe(true);
    if (!braces.ok) return;
    expect(braces.document.root.lines.join("\n")).not.toContain("zqFwBlock");
  });

  it("masks a secret after description and leaves a real description visible", () => {
    const described = maskLine("interface GigabitEthernet0/1 description uplink password zqDescPw").text;
    expect(described).toContain("uplink");
    expect(described).not.toContain("zqDescPw");
    const split = maskLine("description x ; secret zqDescSec").text;
    expect(split).toContain("description x");
    expect(split).not.toContain("zqDescSec");
    const tabbed = maskLine("description uplink\tpassword zqDescTab").text;
    expect(tabbed).not.toContain("zqDescTab");
    expect(maskLine("interface GigabitEthernet0/1").text).toBe("interface GigabitEthernet0/1");
    expect(maskLine("interface GigabitEthernet0/1 description uplink to the lab").text).toBe(
      "interface GigabitEthernet0/1 description uplink to the lab",
    );
  });

  it("leaves SSH public keys visible", () => {
    const material = "AAAAB3NzaC1yc2EAAAADAQABAAABAQCpublic";
    const hash = "ABCpublickeyhash";
    expect(maskLine(`key-string ssh-rsa ${material}`).text).toContain(material);
    expect(maskLine(`key-hash ssh-rsa ${hash}`).text).toContain(hash);
    expect(maskLine(`ip ssh pubkey-chain`).text).toContain("pubkey-chain");
  });

  it("covers the same families on IOS, NX-OS, EOS, and both Junos forms", () => {
    const lines = [
      "tacacs-server host 192.0.2.8 key 7 zqTacKey",
      "tacacs-server host 192.0.2.8 key zqTacPlain",
      "radius-server host 192.0.2.9 key 0 zqRadHost",
      "neighbor 192.0.2.10 password 7 zqBgpPw",
      "neighbor 192.0.2.10 password zqBgpPlain",
      "crypto isakmp key zqIsakmp address 192.0.2.11",
      "wpa-psk ascii 0 zqWpaPsk",
      "enable password zqEnable",
      "enable secret 5 zqEnableSec",
      "snmp-server community zqComm RO",
      "snmp community zqCommNx",
      "ip ospf message-digest-key 1 md5 7 zqOspfMsg",
      "isis authentication key-string zqIsis",
      "pre-shared-key ascii-text zqPsk",
      "set protocols bgp group EDGE neighbor 192.0.2.12 authentication-key zqJunosBgp",
      "set security ike policy VPN pre-shared-key ascii-text zqJunosIke",
    ];
    for (const line of lines) hidden(line, line.match(/zq\S+/)?.[0] ?? "zq");
    expect(maskLine("isis authentication key-chain zqIsisChain").text).toContain("zqIsisChain");
    expect(maskLine("crypto isakmp key zqIsakmp address 192.0.2.11").text).toContain("192.0.2.11");
  });

  it("hides the secrets in the tree, the search, the copy, and the export", () => {
    const ios = `hostname edge
interface GigabitEthernet0/1
 description uplink password zqTreeDesc
snmp-server user ops GROUP v3 auth sha zqTreeAuth priv aes 128 zqTreePriv
snmp-server host 192.0.2.1 informs zqTreeHost
ntp authentication-key 3 md5 zqTreeNtp 7
radius server LAB
 key 7 zqTreeRad
wlan LAB 1
 security wpa psk set-key ascii 0 zqTreeWpa
interface Vlan10
 standby 1 authentication zqTreeHsrp
`;
    for (const format of ["ios", "nxos", "eos"] as const satisfies readonly ConfigFormat[]) {
      const parsed = parseConfig(ios, format);
      expect(parsed.ok, format).toBe(true);
      if (!parsed.ok) continue;
      const copied = parsed.document.root.lines.join("\n");
      expect(copied, format).not.toMatch(/zqTree/);
      expect(filterConfigTree(parsed.document.root, "zqTreeAuth"), format).toBeNull();
      expect(filterConfigTree(parsed.document.root, "GigabitEthernet0/1"), format).not.toBeNull();
      const html = offlineConfigHtml(configToMarkdown(parsed.document.root), "edge");
      expect(html, format).not.toMatch(/zqTree/);
    }
    const junos = parseConfig(
      "set snmp community zqTreeComm authorization read-only\nset access profile P client C firewall-user password zqTreeFw\n",
      "junos-set",
    );
    expect(junos.ok).toBe(true);
    if (!junos.ok) return;
    const copied = junos.document.root.lines.join("\n");
    expect(copied).not.toContain("zqTreeComm");
    expect(copied).not.toContain("zqTreeFw");
    expect(filterConfigTree(junos.document.root, "zqTreeFw")).toBeNull();
    expect(offlineConfigHtml(configToMarkdown(junos.document.root), "edge")).not.toMatch(/zqTree/);
  });
});
