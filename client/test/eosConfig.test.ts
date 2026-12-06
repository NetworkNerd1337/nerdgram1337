import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { Transformer } from "markmap-lib/no-plugins";
import { buildConfigRefs, refsToTree } from "../src/lib/configRefs";
import { offlineConfigHtml } from "../src/lib/configMapTheme";
import { configToMarkdown, detectConfig, maskLine, parseConfig, type ConfigNode } from "../src/lib/configTree";

const EOS = readFileSync(new URL("../../docs/samples/configs/eos-spine-leaf.cfg", import.meta.url), "utf8");

function findLabel(node: ConfigNode, text: string): ConfigNode | null {
  if (node.label.includes(text)) return node;
  for (const child of node.children) {
    const found = findLabel(child, text);
    if (found) return found;
  }
  return null;
}

describe("Arista EOS config explorer", () => {
  it("detects EOS without taking IOS or NX-OS", () => {
    expect(detectConfig(EOS)).toBe("eos");
    expect(detectConfig("hostname edge-rtr\ninterface GigabitEthernet0/0\n ip address 192.0.2.1 255.255.255.252\n")).toBe("ios");
    expect(detectConfig("hostname dist-sw\nfeature bgp\ninterface Ethernet1/1\n")).toBe("nxos");
    expect(detectConfig("hostname leaf1\ndaemon TerminAttr\nmanagement api http-commands\ninterface Ethernet1\n")).toBe("eos");
    expect(detectConfig("hostname leaf1\n! device: leaf1 (DCS-7050SX3, EOS-4.32.1F)\ninterface Ethernet1\n")).toBe("ios");
    expect(detectConfig("hostname leaf1\n! device: leaf1 (Nexus, NX-OS)\ninterface Ethernet1\n")).toBe("ios");
  });

  it("nests EOS blocks and masks every secret form", () => {
    const parsed = parseConfig(EOS);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.format).toBe("eos");
    const root = parsed.document.root;
    expect(findLabel(root, "interface Vxlan1")).toBeTruthy();
    expect(findLabel(root, "router bgp 65000")?.children.some((child) => child.label.startsWith("vrf "))).toBe(true);
    expect(findLabel(root, "daemon TerminAttr")).toBeTruthy();
    expect(findLabel(root, "mlag configuration")).toBeTruthy();
    expect(findLabel(root, "management api http-commands")).toBeTruthy();
    const flat = root.lines.join("\n");
    for (const secret of ["SYNTHHASH", "OPSSECRET", "ENABLESECRET", "AUTHSECRET", "PRIVSECRET", "HOSTCOMM", "TACSECRET", "HOSTKEY", "RADSECRET", "NTPSECRET", "BGPSECRET", "OSPFSECRET", "OSPFKEY", "ISISKEY", "OSPFINT", "VRRPSECRET", "SYNTHETICKEY"]) {
      expect(flat, secret).not.toContain(secret);
    }
    expect(flat).toContain("••••");
    expect(maskLine("username admin secret sha512 $6$SYNTHHASH").text).not.toContain("SYNTHHASH");
    expect(maskLine("username ops secret 0 OPSSECRET").text).not.toContain("OPSSECRET");
    expect(maskLine("username ops secret 7 OPSSECRET").text).not.toContain("OPSSECRET");
    expect(maskLine("enable password ENABLESECRET").text).not.toContain("ENABLESECRET");
    expect(maskLine("radius-server host 192.0.2.12 key RADHOST").text).not.toContain("RADHOST");
    expect(maskLine('ipsec keyring VPN pre-shared-key ascii-text "IKESECRET"').text).not.toContain("IKESECRET");
    const markdown = configToMarkdown(root);
    expect(markdown).not.toContain("![");
    expect(markdown).not.toContain("](https://evil.example");
    expect(markdown).not.toContain("<img");
    expect(markdown).not.toContain("<a ");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    const rendered = JSON.stringify(new Transformer([]).transform(markdown).root);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(rendered).not.toMatch(/<img\b/i);
    expect(rendered).not.toMatch(/<a[\s>]/i);
    expect(rendered).not.toMatch(/\s(?:src|href)=["']https?:/i);
    const html = offlineConfigHtml(rendered, "spine1");
    expect(html).not.toMatch(/<img\b/i);
    expect(html).not.toMatch(/<a[\s>]/i);
    expect(html).not.toMatch(/\s(?:src|href)=["']https?:/i);
  });

  it("links EOS policy objects in both directions without false orphans", () => {
    const report = buildConfigRefs(EOS, "eos");
    expect(report.orphans.map((item) => `${item.kind} ${item.name}`)).toEqual([]);
    expect(report.missing.map((item) => `${item.kind} ${item.name}`)).toEqual([]);
    expect(report.missing.some((item) => item.name === "class-default")).toBe(false);
    const uses = refsToTree(report, "uses");
    const text = JSON.stringify(uses);
    expect(text).toContain("peer-group EVPN");
    expect(text).toContain("peer-group LEAF");
    expect(text).toContain("policy-map PBR-IN");
    expect(text).toContain("route-map EVPN-OUT");
    expect(text).toContain("prefix-list LOOPBACKS");
    expect(text).toContain("prefix-list V6-LOOP");
    expect(text).toContain("ACL EDGE");
    expect(text).toContain("ACL SNMP-ACL");
    expect(text).toContain("ACL MAC-EDGE");
    expect(text).toContain("policy-map QOS-OUT");
    expect(text).toContain("VRF MGMT");
    expect(text).toContain("VLAN 10");
    expect(text).toContain("VLAN 20");
    expect(text).toContain("control-plane");
    const used = JSON.stringify(refsToTree(report, "usedBy"));
    expect(used).toContain("interface Ethernet1");
    expect(used).toContain("interface Vlan10");
    expect(used).toContain("neighbor 192.0.2.3");
    expect(used).not.toContain("SYNTHETICKEY");
  });
});
