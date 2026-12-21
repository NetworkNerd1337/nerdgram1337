import { describe, expect, it } from "vitest";
import { offlineConfigHtml } from "../src/lib/configMapTheme";
import { configToMapTree, filterConfigTree, maskLine, parseConfig, type ConfigFormat } from "../src/lib/configTree";

/** Every label the map would draw, as one string. */
const mapText = (node: Parameters<typeof configToMapTree>[0]) => JSON.stringify(configToMapTree(node));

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
    hidden("snmp-server user u g v3 auth sha zqAuth3 priv 3des zqPriv3", "zqAuth3", "zqPriv3");
    hidden("snmp-server user u g v3 auth sha zqAuth4 priv des56 zqPriv4", "zqAuth4", "zqPriv4");
    hidden("snmp-server user u g v3 auth sha zqAuth5 priv aes 192 zqPriv5", "zqAuth5", "zqPriv5");
    hidden("snmp-server user u g v3 auth sha zqAuth6 priv aes 256 zqPriv6", "zqAuth6", "zqPriv6");
    hidden("snmp-server user u g v3 auth sha zqAuth7 priv AES 128 zqPriv7", "zqAuth7", "zqPriv7");
    hidden("snmp-server user u g v3 auth sha\tzqAuthTab priv\t3des\tzqPrivTab", "zqAuthTab", "zqPrivTab");
    const aesPriv = maskLine("snmp-server user u g v3 auth sha zqAuthKeep priv aes 128 aesPriv").text;
    expect(aesPriv).toContain("aes 128");
    expect(aesPriv).not.toContain("aesPriv");
    expect(aesPriv).not.toContain("zqAuthKeep");
    const desPriv = maskLine("snmp-server user u g v3 auth md5 zqAuthKeep2 priv des desPriv").text;
    expect(desPriv).toContain("priv des");
    expect(desPriv).not.toContain("desPriv");
    expect(desPriv).not.toContain("zqAuthKeep2");
    const group = maskLine("snmp-server group G v3 priv read VIEW").text;
    expect(group).toContain("read");
    expect(group).toContain("VIEW");
    for (const keyword of ["write", "notify", "access", "context"]) {
      const text = maskLine(`snmp-server group G v3 priv ${keyword} NAME`).text;
      expect(text, keyword).toContain(keyword);
      expect(text, keyword).toContain("NAME");
    }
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
    for (const algo of ["hmac-sha1", "hmac-sha2-256", "cmac-aes-128", "sha1", "sha2"]) {
      hidden(`ntp authentication-key 8 ${algo} zqNtpAlgo 7`, "zqNtpAlgo");
      const shown = maskLine(`ntp authentication-key 8 ${algo} zqNtpAlgo 7`).text;
      expect(shown, algo).toContain(algo);
      expect(shown, algo).toMatch(/\b7\b/);
      hidden(`ntp authentication-key 9\t${algo.toUpperCase()}\tzqNtpCase`, "zqNtpCase");
    }
    hidden("set system ntp authentication-key 4 type md5 value zqNtpSet", "zqNtpSet");
    hidden("set system ntp authentication-key 4 type sha1 value zqNtpSet2", "zqNtpSet2");
    const prefixKeys = [
      "ntp authentication-key 1 md5 shared-secret 0",
      "ntp authentication-key 2 md5 desertpass 7",
      "ntp authentication-key 3 sha1 hmacpass 7",
      "ntp authentication-key 4 md5 aesKey # c",
      "ntp authentication-key 5\tmd5\tshared-secret\t0",
    ];
    for (const line of prefixKeys) {
      const text = maskLine(line).text;
      expect(text, line).not.toMatch(/shared-secret|desertpass|hmacpass|aesKey/);
      expect(text, line).toMatch(/\b(?:md5|sha1)\b/);
      if (/\b0\b/.test(line)) expect(text, line).toMatch(/\b0\b/);
      if (/\b7\b/.test(line)) expect(text, line).toMatch(/\b7\b/);
      if (line.includes("#")) expect(text, line).toContain("# c");
    }
    for (const format of ["nxos", "eos"] as const) {
      const parsed = parseConfig("ntp authentication-key 2 md5 desertpass 7\n", format);
      expect(parsed.ok, format).toBe(true);
      if (parsed.ok) expect(parsed.document.root.lines.join("\n"), format).not.toContain("desertpass");
    }
    const ntpBrace = parseConfig("system { ntp { authentication-key 4 type md5 value zqNtpBrace; } }\n", "junos");
    expect(ntpBrace.ok).toBe(true);
    if (ntpBrace.ok) expect(ntpBrace.document.root.lines.join("\n")).not.toContain("zqNtpBrace");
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
    const typedSize = maskLine("ospfv3 encryption ipsec spi 20 esp aes-cbc 128 7 zqK1 sha1 zqK2").text;
    expect(typedSize).toContain("spi 20");
    expect(typedSize).toContain("aes-cbc 128");
    expect(typedSize).toMatch(/\b7\b/);
    expect(typedSize).not.toContain("zqK1");
    expect(typedSize).not.toContain("zqK2");
    const cipherPass = maskLine("ospfv3 encryption ipsec spi 23 esp aes-cbc 128 aesPriv sha1 desertpass").text;
    expect(cipherPass).toContain("spi 23");
    expect(cipherPass).not.toContain("aesPriv");
    expect(cipherPass).not.toContain("desertpass");
    const desPass = maskLine("ospfv3 encryption ipsec spi 24 esp des desPriv").text;
    expect(desPass).toContain("spi 24");
    expect(desPass).toContain("esp des");
    expect(desPass).not.toContain("desPriv");
    const both = maskLine("ospfv3 encryption ipsec spi 20 esp aes-cbc 128 zqK1 sha1 zqK2").text;
    expect(both).toContain("spi 20");
    expect(both).toContain("aes-cbc 128");
    expect(both).not.toContain("zqK1");
    expect(both).not.toContain("zqK2");
    const area = maskLine("area 0 encryption ipsec spi 21 esp aes-cbc 256 zqArea1 sha1 zqArea2").text;
    expect(area).toContain("spi 21");
    expect(area).not.toContain("zqArea1");
    expect(area).not.toContain("zqArea2");
    const mixed = maskLine("interface Ethernet1\tospfv3 encryption ipsec spi 22 esp aes-cbc 192 zqMix1 SHA1 zqMix2").text;
    expect(mixed).toContain("spi 22");
    expect(mixed).not.toContain("zqMix1");
    expect(mixed).not.toContain("zqMix2");
    const chain = maskLine("standby 1 authentication md5 key-chain KC").text;
    expect(chain).toContain("key-chain");
    expect(chain).toContain("KC");
  });

  it("hides a Junos firewall-user password in set and braces", () => {
    hidden("set access profile P client C firewall-user password zqFw", "zqFw");
    hidden("set access profile P client C firewall-user password zqFwCase", "zqFwCase");
    hidden("firewall-user password zqFwBrace", "zqFwBrace");
    hidden("set system login user u authentication plain-text-password-value zqPlain", "zqPlain");
    hidden("plain-text-password-value zqPlainBrace", "zqPlainBrace");
    const plainBrace = parseConfig("system { login { user u { authentication { plain-text-password-value zqPlainBlock; } } } }\n", "junos");
    expect(plainBrace.ok).toBe(true);
    if (plainBrace.ok) expect(plainBrace.document.root.lines.join("\n")).not.toContain("zqPlainBlock");
    const described = maskLine('set interfaces ge-0/0/0 description "uplink password zqDescQ";').text;
    expect(described).not.toContain("zqDescQ");
    expect(described).toContain('";');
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
      const html = offlineConfigHtml(mapText(parsed.document.root), "edge");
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
    expect(offlineConfigHtml(mapText(junos.document.root), "edge")).not.toMatch(/zqTree/);
  });

  it("hides a secret whose text is a keyword, cipher, length, or type word", () => {
    const privRead = maskLine("snmp-server user u g v3 auth sha zqKeep priv aes 128 read").text;
    expect(privRead).toContain("aes 128");
    expect(privRead).not.toContain("read");
    expect(privRead).not.toContain("zqKeep");
    const privLen = maskLine("priv aes 128 256").text;
    expect(privLen).toBe("priv aes 128 ••••");
    expect(maskLine("priv aes 256").text).toBe("priv aes ••••");
    expect(maskLine("priv aes 128").text).toBe("priv aes ••••");
    const group = maskLine("snmp-server group G v3 priv read VIEW").text;
    expect(group).toContain("priv read VIEW");
    for (const keyword of ["write", "notify", "access", "context"]) {
      expect(maskLine(`snmp-server group G v3 priv ${keyword} NAME`).text).toContain(`${keyword} NAME`);
    }

    const ntpType = maskLine("ntp authentication-key 1 md5 type 7").text;
    expect(ntpType).toContain("md5");
    expect(ntpType).not.toContain("type");
    expect(ntpType).toMatch(/\b7\b/);
    const ntpAfter = maskLine("ntp authentication-key 1 md5 7 type").text;
    expect(ntpAfter).toMatch(/\b7\b/);
    expect(ntpAfter).not.toContain("type");
    const junos = maskLine("set system ntp authentication-key 1 type md5 value type").text;
    expect(junos).toContain("type md5 value");
    expect(junos).not.toMatch(/value type$/);
    expect(junos.endsWith("value ••••")).toBe(true);

    const localized = maskLine("snmp-server user u g v3 auth sha localizedkey priv aes 128 localizedkey").text;
    expect(localized).not.toContain("localizedkey");
    const keyword = maskLine("snmp-server user u g v3 auth sha localized zqLoc priv aes 128 localized zqPriv").text;
    expect(keyword).toContain("localized");
    expect(keyword).not.toContain("zqLoc");
    expect(keyword).not.toContain("zqPriv");
    const trailing = maskLine("snmp-server user ops auth sha zqAuth priv aes-128 zqPriv localizedkey").text;
    expect(trailing).toContain("localizedkey");
    expect(trailing).not.toContain("zqAuth");
    expect(trailing).not.toContain("zqPriv");

    expect(maskLine("radius-server host 192.0.2.9 key key").text).not.toMatch(/\bkey\s*$/);
    expect(maskLine("crypto isakmp key key address 192.0.2.11").text).toContain("192.0.2.11");
    expect(maskLine("crypto isakmp key key address 192.0.2.11").text).not.toMatch(/key key/);
    expect(maskLine("key 1 cisco").text).toBe("key 1 cisco");
    expect(maskLine("standby 1 authentication md5 key-chain KC").text).toContain("key-chain KC");
    expect(maskLine("ospfv3 encryption ipsec spi 20 esp aes-cbc 128 zqK1 sha1 zqK2").text).toContain("spi 20");
    expect(maskLine("tacacs-server host 192.0.2.32 vrf MGMT key zqTac timeout 5").text).toContain("timeout 5");
    expect(maskLine("snmp-server host 192.0.2.22 vrf MGMT version 2c zqComm udp-port 162").text).toContain("udp-port 162");
  });

  it("hides the trailing value when a secret command is not in the usual order", () => {
    const standby = maskLine("standby 1 authentication text 7 KEY").text;
    expect(standby).toContain("text 7");
    expect(standby).not.toContain("KEY");
    expect(maskLine("standby 1 authentication text 7").text).not.toMatch(/\b7\b/);
    const wpa = maskLine("security wpa psk KEY").text;
    expect(wpa).not.toContain("KEY");
    const wpaTyped = maskLine("security wpa psk ascii 0 KEY").text;
    expect(wpaTyped).toContain("ascii 0");
    expect(wpaTyped).not.toContain("KEY");
    const auth = maskLine("auth sha 7 KEY").text;
    expect(auth).toMatch(/\b7\b/);
    expect(auth).not.toContain("KEY");
    const user = maskLine("snmp-server user u g v3 auth sha 7 KEY priv aes 128 7 PRIV").text;
    expect(user).toContain("auth sha 7");
    expect(user).toContain("aes 128 7");
    expect(user).not.toContain("KEY");
    expect(user).not.toContain("PRIV");
    expect(maskLine("username admin secret 5 KEY").text).not.toContain("KEY");
    expect(maskLine("radius-server host 192.0.2.9 key 7 KEY").text).toMatch(/\b7\b/);
    expect(maskLine("radius-server host 192.0.2.9 key 7 KEY").text).not.toContain("KEY");
  });

  it("hides a Junos NTP key when value comes first or type is absent", () => {
    const first = maskLine("set system ntp authentication-key 1 value SECn").text;
    expect(first).toContain("value");
    expect(first).not.toContain("SECn");
    const ordered = maskLine("set system ntp authentication-key 1 value SECn type md5").text;
    expect(ordered).toContain("value");
    expect(ordered).toContain("type md5");
    expect(ordered).not.toContain("SECn");
    const typed = maskLine("set system ntp authentication-key 1 type md5 value SECn").text;
    expect(typed).toContain("type md5 value");
    expect(typed).not.toContain("SECn");
    expect(maskLine("authentication-key 1 value SECn type md5;").text).not.toContain("SECn");
    const braced = parseConfig("system { ntp { authentication-key 1 value SECn type md5; } }\n", "junos");
    expect(braced.ok).toBe(true);
    if (braced.ok) {
      const lines = braced.document.root.lines.join("\n");
      expect(lines).toContain("value");
      expect(lines).toContain("type md5");
      expect(lines).not.toContain("SECn");
    }
  });

  it("masks an IOS-family NTP password that is the word value", () => {
    const typed = maskLine("ntp authentication-key 1 md5 value 7").text;
    expect(typed).not.toMatch(/\bvalue\b/);
    expect(typed).toMatch(/\b7\b/);
    expect(maskLine("ntp authentication-key 1 md5 value").text).not.toMatch(/\bvalue\b/);
    for (const format of ["ios", "nxos", "eos"] as const) {
      for (const line of ["ntp authentication-key 1 md5 value 7", "ntp authentication-key 1 md5 value"]) {
        const parsed = parseConfig(`hostname edge\n${line}\n`, format);
        expect(parsed.ok, `${format} ${line}`).toBe(true);
        if (!parsed.ok) continue;
        const shown = parsed.document.root.lines.join("\n");
        expect(shown, `${format} ${line}`).not.toMatch(/\bvalue\b/);
        if (line.endsWith(" 7")) expect(shown, format).toMatch(/\b7\b/);
      }
    }
    expect(maskLine("set system ntp authentication-key 1 value SECn").text).toContain("value");
    expect(maskLine("set system ntp authentication-key 1 type md5 value SECn").text).not.toContain("SECn");
  });

  it("hides the key after a junk keyword in the secret slot", () => {
    expect(maskLine("wpa-psk ascii key-string SECw").text).not.toContain("SECw");
    expect(maskLine("snmp-server user u g v3 auth md5 key-string SECs").text).not.toContain("SECs");
    expect(maskLine("priv des key-string SECs").text).not.toContain("SECs");
    expect(maskLine("priv des key-string localizedkey").text).toContain("localizedkey");
    expect(maskLine("set protocols bgp group EDGE authentication-key type SECb").text).not.toContain("SECb");
    expect(maskLine("set protocols ldp authentication-key type SECl").text).not.toContain("SECl");
    expect(maskLine("set protocols rsvp interface ge-0/0/0 authentication-key type SECr").text).not.toContain("SECr");
    expect(maskLine("set protocols bgp group EDGE neighbor 192.0.2.12 authentication-key zqJunosBgp").text).not.toContain("zqJunosBgp");
  });

  it("hides the key after an HSRP or VRRP type digit or a junk keyword", () => {
    for (const digit of ["4", "5", "6", "8", "9"]) {
      const text = maskLine(`standby 1 authentication md5 key-string ${digit} SECh`).text;
      expect(text, digit).toContain("key-string");
      expect(text, digit).not.toContain("SECh");
    }
    const kept = maskLine("standby 1 authentication md5 key-string 0 SECh").text;
    expect(kept).toContain("key-string 0");
    expect(kept).not.toContain("SECh");
    expect(maskLine("standby 1 authentication md5 key-string 7 SECh").text).toMatch(/\b7\b/);
    const junk = maskLine("vrrp 1 authentication text key-string SECv").text;
    expect(junk).not.toContain("SECv");
    expect(junk).not.toContain("key-string");
    const vrrp = maskLine("vrrp 1 authentication md5 key-string 5 SECh").text;
    expect(vrrp).not.toContain("SECh");
    expect(maskLine("vrrp 11 authentication ietf-md5 key-string 7 SEC_vrrp").text).toMatch(/\b7\b/);
    expect(maskLine("vrrp 11 authentication ietf-md5 key-string 7 SEC_vrrp").text).not.toContain("SEC_vrrp");
    expect(maskLine("standby 1 authentication md5 key-chain KC").text).toContain("key-chain KC");
  });

  it("does not reveal a secret these families already hide", () => {
    const hiddenSecrets: Array<[string, string]> = [
      ["set system ntp authentication-key 1 value SECn", "SECn"],
      ["set system ntp authentication-key 1 value SECn type md5", "SECn"],
      ["authentication-key 1 value SECn type md5;", "SECn"],
      ["set system ntp authentication-key 1 type md5 value SECn", "SECn"],
      ["ntp authentication-key 1 md5 value 7", "value"],
      ["ntp authentication-key 5 md5 zqNtp 7", "zqNtp"],
      ["ntp authentication-key 2 md5 7 HASHVALUE", "HASHVALUE"],
      ["standby 1 authentication md5 key-string 5 SECh", "SECh"],
      ["standby 1 authentication md5 key-string 0 zqHsrpMd5", "zqHsrpMd5"],
      ["standby 1 authentication text zqHsrpText", "zqHsrpText"],
      ["standby 1 authentication text 7 KEY", "KEY"],
      ["vrrp 1 authentication text key-string SECv", "SECv"],
      ["vrrp 11 authentication ietf-md5 key-string 7 SEC_vrrp", "SEC_vrrp"],
      ["security wpa psk KEY", "KEY"],
      ["auth sha 7 KEY", "KEY"],
    ];
    for (const [line, secret] of hiddenSecrets) {
      expect(maskLine(line).text, line).not.toContain(secret);
    }
    expect(maskLine("ntp authentication-key 1 md5 value 7").text).toMatch(/\b7\b/);
    expect(maskLine("ntp authentication-key 5 md5 zqNtp 7").text).toMatch(/\b7\b/);
    expect(maskLine("standby 1 authentication md5 key-string 0 zqHsrpMd5").text).toContain("key-string");
    expect(maskLine("standby 1 authentication md5 key-chain KC").text).toBe("standby 1 authentication md5 key-chain KC");
  });

  it("keeps masking the word after a secret word in a description", () => {
    const prose = maskLine("description this is the secret for the door").text;
    expect(prose).toContain("description this is the secret");
    expect(prose).not.toContain("for");
    const life = maskLine("neighbor 192.0.2.3 description my secret life").text;
    expect(life).toContain("my secret");
    expect(life).not.toContain("life");
    const edge = maskLine("router bgp 65000 description edge key uplink").text;
    expect(edge).not.toContain("uplink");
    expect(maskLine("interface GigabitEthernet0/1 description uplink to secret-lab").text).toContain("secret-lab");
    expect(maskLine("line vty 0 4 description console access key").text).toContain("access key");
    const named = maskLine("username description secret 0 zqDescUser").text;
    expect(named).not.toContain("zqDescUser");
    const junos = maskLine('set system login user description authentication plain-text-password "zqDescJunos"').text;
    expect(junos).not.toContain("zqDescJunos");
  });

  it("hides an NX-OS SNMP host community after use-vrf and source-interface", () => {
    const vrf = maskLine("snmp-server host 192.0.2.1 use-vrf management SECRET udp-port 162").text;
    expect(vrf).toBe("snmp-server host 192.0.2.1 use-vrf management •••• udp-port 162");
    const source = maskLine("snmp-server host 192.0.2.1 source-interface mgmt0 SECRET").text;
    expect(source).toBe("snmp-server host 192.0.2.1 source-interface mgmt0 ••••");
  });

  it("hides a Junos firewall-user password-hash", () => {
    const set = maskLine("set access profile P1 client bob firewall-user password-hash SECRET").text;
    expect(set).toContain("password-hash");
    expect(set).not.toContain("SECRET");
    expect(set).toContain(MARK);
  });

  it("hides NTP keys for aes-cmac, cmac, and a key that is the word sha1 or value", () => {
    const aes = maskLine("ntp authentication-key 1 aes-cmac SECRET").text;
    expect(aes).toContain("aes-cmac");
    expect(aes).not.toContain("SECRET");
    const sha = maskLine("ntp authentication-key 1 hmac-sha1 sha1 7").text;
    expect(sha).toBe("ntp authentication-key 1 hmac-sha1 •••• 7");
    const cmac = maskLine("set system ntp authentication-key 1 type cmac value SECRET").text;
    expect(cmac).toContain("type cmac value");
    expect(cmac).not.toContain("SECRET");
    const word = maskLine("set system ntp authentication-key 1 type md5 value value").text;
    expect(word).toBe("set system ntp authentication-key 1 type md5 value ••••");
  });

  it("hides a Junos NTP value that continues on the next line", () => {
    const same = maskLine("authentication-key 1 type md5 value /* c */ SECRET").text;
    expect(same).toContain("/* c */");
    expect(same).not.toContain("SECRET");
    const next = parseConfig("system {\n ntp {\n authentication-key 1 type md5 value\n SECRET;\n }\n}\n", "junos");
    expect(next.ok).toBe(true);
    if (next.ok) {
      const lines = next.document.root.lines.join("\n");
      expect(lines).toContain("authentication-key 1 type md5 value");
      expect(lines).toContain(MARK);
      expect(lines).not.toContain("SECRET");
    }
    const commented = parseConfig(
      "system {\n ntp {\n authentication-key 1 type md5 value\n /* c */\n SECRET;\n }\n}\n",
      "junos",
    );
    expect(commented.ok).toBe(true);
    if (commented.ok) {
      const lines = commented.document.root.lines.join("\n");
      expect(lines).toContain("/* c */");
      expect(lines).not.toContain("SECRET");
    }
    const before = parseConfig(
      "system {\n ntp {\n authentication-key 1 type md5 value\n /* c */ SECRET;\n }\n}\n",
      "junos",
    );
    expect(before.ok).toBe(true);
    if (before.ok) expect(before.document.root.lines.join("\n")).not.toContain("SECRET");
  });

  it("hides a Junos encrypted password that contains an escaped quote", () => {
    const set = maskLine('set system login user u authentication encrypted-password "SE\\"Cq"').text;
    expect(set).toBe('set system login user u authentication encrypted-password "••••"');
    const brace = parseConfig('system { login { user u { authentication { encrypted-password "SE\\"Cq"; } } } }\n', "junos");
    expect(brace.ok).toBe(true);
    if (brace.ok) {
      const lines = brace.document.root.lines.join("\n");
      expect(lines).toContain('encrypted-password "••••"');
      expect(lines).not.toContain("Cq");
    }
  });

  it("hides a secret that follows a Junos comment, and keeps a finished statement on its own line", () => {
    const community = parseConfig(
      "snmp {\n    /* c */ community zq513comm {\n        authorization read-only;\n    }\n}\n",
      "junos",
    );
    expect(community.ok).toBe(true);
    if (community.ok) {
      const lines = community.document.root.lines.join("\n");
      expect(lines).toContain("/* c */ community");
      expect(lines).toContain(MARK);
      expect(lines).not.toContain("zq513comm");
      expect(lines).toContain("authorization read-only");
    }
    const password = parseConfig(
      "system {\n login {\n user u {\n authentication {\n encrypted-password\n /* c */ zqEnc;\n }\n }\n }\n}\n",
      "junos",
    );
    expect(password.ok).toBe(true);
    if (password.ok) {
      const lines = password.document.root.lines.join("\n");
      expect(lines).toContain("/* c */");
      expect(lines).not.toContain("zqEnc");
    }
    const psk = parseConfig(
      "security {\n ike {\n policy P {\n pre-shared-key ascii-text\n /* c */ zqPsk;\n }\n }\n }\n",
      "junos",
    );
    expect(psk.ok).toBe(true);
    if (psk.ok) expect(psk.document.root.lines.join("\n")).not.toContain("zqPsk");
    const keyed = parseConfig("protocols {\n bgp {\n group G {\n md5 1 key\n /* c */ zqMd5;\n }\n }\n }\n", "junos");
    expect(keyed.ok).toBe(true);
    if (keyed.ok) expect(keyed.document.root.lines.join("\n")).not.toContain("zqMd5");

    for (const line of [
      "set protocols bgp group G authentication-key value",
      "set protocols isis interface ge-0/0/0.0 level 1 hello-authentication-key value",
      "set protocols ldp authentication-key value",
      "set protocols rsvp interface ge-0/0/0 authentication-key value",
      "set interfaces ge-0/0/0 unit 0 family inet address 192.0.2.1/30 vrrp-group 1 authentication-key value",
    ]) {
      const text = maskLine(line).text;
      expect(text, line).not.toMatch(/\bvalue\b/);
      expect(text, line).toContain(MARK);
    }

    const bgp = parseConfig(
      "protocols {\n bgp {\n group G {\n authentication-key value;\n peer-as 65001;\n }\n }\n }\n",
      "junos",
    );
    expect(bgp.ok).toBe(true);
    if (bgp.ok) {
      const lines = bgp.document.root.lines.join("\n");
      expect(lines).not.toMatch(/\bvalue\b/);
      expect(lines).toContain("peer-as 65001");
    }
    const ntp = parseConfig(
      "system {\n ntp {\n authentication-key 1 type md5 value;\n server 192.0.2.1;\n }\n }\n",
      "junos",
    );
    expect(ntp.ok).toBe(true);
    if (ntp.ok) {
      const lines = ntp.document.root.lines.join("\n");
      expect(lines).toContain("type md5");
      expect(lines).not.toMatch(/\bvalue\b/);
      expect(lines).toContain("server 192.0.2.1");
    }
    const continued = parseConfig(
      "system {\n ntp {\n authentication-key 1 type md5 value\n zqNtp;\n server 192.0.2.1;\n }\n }\n",
      "junos",
    );
    expect(continued.ok).toBe(true);
    if (continued.ok) {
      const lines = continued.document.root.lines.join("\n");
      expect(lines).toContain("authentication-key 1 type md5 value");
      expect(lines).not.toContain("zqNtp");
      expect(lines).toContain("server 192.0.2.1");
    }
  });

  it("hides a Junos secret continued on the next line when the statement has no semicolon", () => {
    const cases: Array<[string, string]> = [
      [
        "system {\n login {\n user u {\n authentication {\n encrypted-password\n zqEnc;\n }\n }\n }\n}\n",
        "zqEnc",
      ],
      ["security {\n ike {\n policy P {\n pre-shared-key ascii-text\n zqPsk;\n }\n }\n }\n", "zqPsk"],
      ["system {\n login {\n user u {\n authentication {\n secret\n zqSec;\n }\n }\n }\n}\n", "zqSec"],
      ["protocols {\n bgp {\n group G {\n md5 1 key\n zqMd5;\n }\n }\n }\n", "zqMd5"],
      ["protocols {\n bgp {\n group G {\n authentication-key\n zqAuth;\n peer-as 65001;\n }\n }\n }\n", "zqAuth"],
    ];
    for (const [src, secret] of cases) {
      const parsed = parseConfig(src, "junos");
      expect(parsed.ok, secret).toBe(true);
      if (!parsed.ok) continue;
      const lines = parsed.document.root.lines.join("\n");
      expect(lines, secret).not.toContain(secret);
      expect(lines, secret).toContain(MARK);
    }
    const closed = parseConfig(
      "protocols {\n bgp {\n group G {\n authentication-key zqClosed;\n peer-as 65001;\n }\n }\n }\n",
      "junos",
    );
    expect(closed.ok).toBe(true);
    if (closed.ok) {
      const lines = closed.document.root.lines.join("\n");
      expect(lines).not.toContain("zqClosed");
      expect(lines).toContain("peer-as 65001");
    }
  });

  it("does not carry a secret into a Junos block opened by the keyword", () => {
    const login = parseConfig(
      "system { login { password { format sha512; minimum-length 8; } } }\n",
      "junos",
    );
    expect(login.ok).toBe(true);
    if (login.ok) {
      const lines = login.document.root.lines.join("\n");
      expect(lines).toContain("format sha512");
      expect(lines).toContain("minimum-length 8");
      expect(lines).not.toContain(MARK);
    }
    const changes = parseConfig("system { login { password { minimum-changes 2; } } }\n", "junos");
    expect(changes.ok).toBe(true);
    if (changes.ok) expect(changes.document.root.lines.join("\n")).toContain("minimum-changes 2");
    const clients = parseConfig("snmp { community password { clients 10.0.0.0/8; } }\n", "junos");
    expect(clients.ok).toBe(true);
    if (clients.ok) expect(clients.document.root.lines.join("\n")).toContain("clients 10.0.0.0/8");
    const macsec = parseConfig(
      "security { macsec { connectivity-association CA1 { pre-shared-key { ckn hex zqName; cak hex zqCak; } } } }\n",
      "junos",
    );
    expect(macsec.ok).toBe(true);
    if (macsec.ok) {
      const lines = macsec.document.root.lines.join("\n");
      expect(lines).toContain("ckn hex zqName");
      expect(lines).toContain("cak");
      expect(lines).not.toContain("zqCak");
    }
  });

  it("hides a junk keyword in the secret slot when another token follows", () => {
    const snmp = maskLine("snmp-server user u g v3 auth sha set-key zqSnmp").text;
    expect(snmp).toContain("set-key");
    expect(snmp).not.toContain("zqSnmp");
    const both = maskLine("snmp-server user u g v3 auth md5 set-key zqSnmp priv aes 128 zqPriv").text;
    expect(both).not.toContain("zqSnmp");
    expect(both).not.toContain("zqPriv");
    expect(both).toContain("aes 128");
    const typed = maskLine("set protocols bgp group G authentication-key type 7 zqBgp").text;
    expect(typed).toContain("type 7");
    expect(typed).not.toContain("zqBgp");
    expect(maskLine("authentication-key type 7").text).toContain(MARK);
    const junosValue = maskLine("set system ntp authentication-key 1 md5 value zqNtp").text;
    expect(junosValue).toContain("value");
    expect(junosValue).not.toContain("zqNtp");
    const kept = maskLine("ntp authentication-key 1 md5 value 7").text;
    expect(kept).not.toMatch(/\bvalue\b/);
    expect(kept).toMatch(/\b7\b/);
    expect(maskLine("standby 1 authentication md5 key-chain KC").text).toContain("key-chain KC");
    expect(maskLine("priv des key-string localizedkey").text).toContain("localizedkey");
  });

  it("hides an IOS NTP key that is the word type or value, including before a comment", () => {
    for (const word of ["type", "value"]) {
      const text = maskLine(`ntp authentication-key 1 md5 ${word}  # c`).text;
      expect(text, word).toBe(`ntp authentication-key 1 md5 ${MARK}  # c`);
      expect(text, word).not.toMatch(new RegExp(`\\b${word}\\b`));
    }
    expect(maskLine("ntp authentication-key 1 md5 type").text).not.toMatch(/\btype\b/);
    expect(maskLine("ntp authentication-key 1 md5 value").text).not.toMatch(/\bvalue\b/);
  });

  it("hides an IKE key that is itself an algorithm word", () => {
    const bare = maskLine("set security ike policy P pre-shared-key ascii-text sha1").text;
    expect(bare).toContain("ascii-text");
    expect(bare).not.toContain("sha1");
    const extra = maskLine("set security ike policy P pre-shared-key ascii-text sha1 zqIke").text;
    expect(extra).toContain("sha1");
    expect(extra).not.toContain("zqIke");
  });

  it("treats cak as a MACsec key only in a pre-shared-key command", () => {
    expect(maskLine("snmp-server contact cak team").text).toBe("snmp-server contact cak team");
    expect(maskLine("connectivity-association cak security-mode static").text).toContain("security-mode static");
    const set = maskLine("set security macsec connectivity-association CA1 pre-shared-key cak zqCak").text;
    expect(set).toContain("cak");
    expect(set).not.toContain("zqCak");
    expect(maskLine("set security macsec connectivity-association CA1 pre-shared-key ckn zqName").text).toContain("ckn zqName");
  });

  it("hides a Junos message-digest key, MACsec cak, or community name continued on the next line", () => {
    const digest = parseConfig(
      "protocols {\n ospf {\n area 0 {\n interface ge-0/0/0 {\n message-digest-key 1 md5\n zqMd;\n }\n }\n }\n}\n",
      "junos",
    );
    expect(digest.ok).toBe(true);
    if (digest.ok) expect(digest.document.root.lines.join("\n")).not.toContain("zqMd");
    const cak = parseConfig(
      "security {\n macsec {\n connectivity-association CA1 {\n pre-shared-key {\n cak\n zqCak;\n }\n }\n }\n}\n",
      "junos",
    );
    expect(cak.ok).toBe(true);
    if (cak.ok) {
      const lines = cak.document.root.lines.join("\n");
      expect(lines).toContain("cak");
      expect(lines).not.toContain("zqCak");
    }
    const community = parseConfig("snmp {\n community\n zqComm {\n clients 10.0.0.0/8;\n }\n}\n", "junos");
    expect(community.ok).toBe(true);
    if (community.ok) {
      const lines = community.document.root.lines.join("\n");
      expect(lines).not.toContain("zqComm");
      expect(lines).toContain("clients 10.0.0.0/8");
    }
    const command = parseConfig("snmp {\n community\n authorization read-only;\n}\n", "junos");
    expect(command.ok).toBe(true);
    if (command.ok) expect(command.document.root.lines.join("\n")).toContain("authorization read-only");
  });

  it("hides an all-digit Junos IKE pre-shared key", () => {
    for (const key of ["12345678", "2026", "128", "5", "0", "7", "99999999"]) {
      const set = maskLine(`set security ike policy P pre-shared-key ascii-text ${key}`).text;
      expect(set, key).toContain("ascii-text");
      expect(set, key).not.toContain(key);
      const hex = maskLine(`pre-shared-key hexadecimal ${key}`).text;
      expect(hex, key).toContain("hexadecimal");
      expect(hex, key).not.toContain(key);
    }
    const brace = parseConfig(
      "security { ike { policy P { pre-shared-key ascii-text 12345678; } } }\n",
      "junos",
    );
    expect(brace.ok).toBe(true);
    if (brace.ok) {
      const lines = brace.document.root.lines.join("\n");
      expect(lines).toContain("ascii-text");
      expect(lines).not.toContain("12345678");
    }
    const hexBrace = parseConfig("security { ike { policy P { pre-shared-key hexadecimal 11112222; } } }\n", "junos");
    expect(hexBrace.ok).toBe(true);
    if (hexBrace.ok) expect(hexBrace.document.root.lines.join("\n")).not.toContain("11112222");
    expect(maskLine("ntp authentication-key 1 md5 12345678").text).not.toContain("12345678");
    expect(maskLine("ntp authentication-key 1 md5 7 KEY").text).toMatch(/\b7\b/);
    expect(maskLine("key 1").text).toBe("key 1");
  });

  it("keeps NTP and key-chain ids that are only a number", () => {
    const visible = [
      "ntp trusted-key 1",
      "ntp server 192.0.2.1 key 1",
      "ntp peer 192.0.2.2 key 2",
      "sntp server 192.0.2.3 key 3",
      "ntp broadcast 192.0.2.4 key 4",
      "ntp multicast 192.0.2.5 key 5",
      "ntp passive 192.0.2.6 key 6",
      "set system ntp trusted-key 1",
      "set system ntp server 192.0.2.1 key 1",
      "set security authentication-key-chains key-chain K key 1",
    ];
    for (const line of visible) expect(maskLine(line).text, line).toBe(line);
    const trusted = parseConfig("system { ntp { trusted-key 1; server 192.0.2.1 key 1; } }\n", "junos");
    expect(trusted.ok).toBe(true);
    if (trusted.ok) {
      const lines = trusted.document.root.lines.join("\n");
      expect(lines).toContain("trusted-key 1");
      expect(lines).toContain("server 192.0.2.1 key 1");
    }
    const block = parseConfig("protocols { bgp { group G { authentication-key 1 { algorithm md5; } } } }\n", "junos");
    expect(block.ok).toBe(true);
    if (block.ok) expect(block.document.root.lines.join("\n")).toContain("authentication-key 1");
  });

  it("keeps a continued IKE type word and hides the key on the next line", () => {
    const typed = parseConfig(
      "security {\n ike {\n policy P {\n pre-shared-key ascii-text\n zqIke;\n }\n }\n }\n",
      "junos",
    );
    expect(typed.ok).toBe(true);
    if (typed.ok) {
      const lines = typed.document.root.lines.join("\n");
      expect(lines).toContain("pre-shared-key ascii-text");
      expect(lines).not.toContain("zqIke");
    }
    const cak = parseConfig(
      "security {\n macsec {\n connectivity-association CA1 {\n pre-shared-key cak\n zqCak;\n }\n }\n }\n",
      "junos",
    );
    expect(cak.ok).toBe(true);
    if (cak.ok) {
      const lines = cak.document.root.lines.join("\n");
      expect(lines).toContain("pre-shared-key cak");
      expect(lines).not.toContain("zqCak");
    }
    const named = parseConfig("snmp {\n community\n zqComm;\n}\n", "junos");
    expect(named.ok).toBe(true);
    if (named.ok) expect(named.document.root.lines.join("\n")).not.toContain("zqComm");
  });

  it("leaves a description that is not a secret command as written", () => {
    expect(maskLine("description x md5 SECRET").text).toBe("description x md5 SECRET");
    const quoted = maskLine('description "a ; password SEC Q"').text;
    expect(quoted).toContain('description "a ; password');
    expect(quoted).toContain("Q");
    expect(quoted).not.toContain("SEC");
  });
});
