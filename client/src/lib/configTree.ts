/**
 * Local config-to-tree parser for the Config explorer.
 * The paste stays in the browser. It is not saved and it is not sent anywhere.
 */

export type ConfigFormat = "ios" | "nxos" | "junos" | "junos-set";

export type ConfigNode = {
  id: string;
  label: string;
  /** Masked lines that belong to this node, including its children. */
  lines: string[];
  masked: boolean;
  /** Set when a search matched this node itself. */
  hit?: boolean;
  children: ConfigNode[];
};

export type ConfigDocument = {
  format: ConfigFormat;
  root: ConfigNode;
};

export type ConfigParse = { ok: true; document: ConfigDocument } | { ok: false; error: string };

const UNSUPPORTED = "This paste is not a Cisco IOS, IOS-XE, NX-OS, or Junos configuration.";
const MASK = "••••";
const GROUPS = ["Interfaces", "Routing", "ACLs", "Route policy", "QoS", "VLANs", "Management", "Other"] as const;

export function parseConfig(text: string): ConfigParse {
  const format = detectConfig(text);
  if (!format) return { ok: false, error: UNSUPPORTED };
  const root = format === "junos" ? finish(parseJunosBraces(text), format) : format === "junos-set" ? finish(parseJunosSet(text), format) : finish(parseIos(text), format);
  if (root.children.length === 0) return { ok: false, error: UNSUPPORTED };
  return { ok: true, document: { format, root } };
}

export function detectConfig(text: string): ConfigFormat | null {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  const setLines = lines.filter((line) => /^set\s+\S/i.test(line)).length;
  if (setLines >= 2 && setLines * 2 >= lines.length) return "junos-set";
  const braces = (text.match(/[{}]/g) ?? []).length;
  if (braces >= 2 && /;\s*$/m.test(text) && setLines < 2) return "junos";
  if (!/^(?:hostname |interface |version |feature |router |ip access-list |ipv6 |vlan |!)/m.test(text)) return null;
  if (/^feature /m.test(text) || /^vlan configuration /m.test(text)) return "nxos";
  return "ios";
}

/** Keep a node when it, its text, or a descendant matches. Ancestors of a match stay. */
export function filterConfigTree(node: ConfigNode, query: string): ConfigNode | null {
  const needle = query.trim().toLowerCase();
  if (!needle) return node;
  const children = node.children.flatMap((child) => {
    const next = filterConfigTree(child, needle);
    return next ? [next] : [];
  });
  const self = `${node.label}\n${node.lines.join("\n")}`.toLowerCase().includes(needle);
  if (!self && children.length === 0) return null;
  return { ...node, hit: self, children };
}

export function findConfigNode(node: ConfigNode, id: string): ConfigNode | null {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findConfigNode(child, id);
    if (found) return found;
  }
  return null;
}

export function configToMarkdown(node: ConfigNode, depth = 1): string {
  const heading = "#".repeat(Math.min(Math.max(depth, 1), 6));
  const secret = node.masked ? " (secret hidden)" : "";
  const hit = node.hit ? ' class="config-hit"' : "";
  const label = escapeHtml((node.label.split("\n")[0] ?? node.label).slice(0, 180));
  const line = `${heading} <span data-config-id="${node.id}"${hit}>${label}${secret}</span>`;
  return [line, ...node.children.map((child) => configToMarkdown(child, depth + 1))].join("\n");
}

export function countConfigNodes(node: ConfigNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countConfigNodes(child), 0);
}

function finish(children: ConfigNode[], format: ConfigFormat): ConfigNode {
  const hostname = children.find((node) => /^hostname\s+/i.test(node.label) || /^host-name\s+/i.test(node.label));
  const title = hostname?.label.replace(/^(hostname|host-name)\s+/i, "") || "Configuration";
  const grouped = format === "ios" || format === "nxos" ? groupStanzas(children) : groupJunos(children);
  const root = node(title, grouped.flatMap((child) => child.lines));
  root.children = grouped;
  root.masked = grouped.some((child) => child.masked);
  return root;
}

function parseIos(text: string): ConfigNode[] {
  const source = absorbBanners(text.replace(/^\uFEFF/, "").split(/\r?\n/));
  const roots: ConfigNode[] = [];
  const stack: { indent: number; item: ConfigNode }[] = [];
  for (const raw of source) {
    if (!raw.trim() || raw.trim() === "!" || raw.trim() === "end") continue;
    if (/^[0-9A-Fa-f]{32,}$/.test(raw.trim())) {
      const previous = stack[stack.length - 1]?.item;
      if (previous) previous.lines.push(`${MASK} (certificate data hidden)`);
      continue;
    }
    const indent = raw.match(/^\s*/)?.[0].replace(/\t/g, "    ").length ?? 0;
    const masked = maskLine(raw.trim());
    const first = masked.text.split("\n")[0] ?? masked.text;
    const item = node(first, masked.text.split("\n"));
    item.masked = masked.masked;
    while (stack.length > 0 && (stack[stack.length - 1]?.indent ?? 0) >= indent) stack.pop();
    const parent = stack[stack.length - 1]?.item;
    if (parent) parent.children.push(item);
    else roots.push(item);
    stack.push({ indent, item });
  }
  for (const root of roots) collectLines(root);
  return roots;
}

function parseJunosBraces(text: string): ConfigNode[] {
  const roots: ConfigNode[] = [];
  const stack: ConfigNode[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("/*")) continue;
    if (line === "}" || line === "};") {
      stack.pop();
      continue;
    }
    const opens = line.includes("{");
    const body = line.replace(/\{[\s\S]*$/, "").replace(/;\s*$/, "").trim();
    if (!body) continue;
    const masked = maskLine(body);
    const item = node(masked.text, [masked.text]);
    item.masked = masked.masked;
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(item);
    else roots.push(item);
    if (opens) stack.push(item);
  }
  for (const root of roots) collectLines(root);
  return roots;
}

function parseJunosSet(text: string): ConfigNode[] {
  const root = node("Configuration", []);
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!/^set\s+/i.test(line)) continue;
    const masked = maskLine(line);
    const parts = masked.text.replace(/^set\s+/i, "").split(/\s+/).filter(Boolean);
    let cursor = root;
    for (const part of parts) {
      let child = cursor.children.find((item) => item.label === part);
      if (!child) {
        child = node(part, []);
        cursor.children.push(child);
      }
      cursor = child;
    }
    cursor.lines.push(masked.text);
    if (masked.masked) cursor.masked = true;
  }
  for (const child of root.children) collectLines(child);
  return root.children;
}

function groupStanzas(stanzas: ConfigNode[]): ConfigNode[] {
  const buckets = new Map<string, ConfigNode[]>();
  for (const stanza of stanzas) {
    const name = iosGroup(stanza.label);
    const list = buckets.get(name) ?? [];
    list.push(stanza);
    buckets.set(name, list);
  }
  return GROUPS.flatMap((name) => {
    const items = buckets.get(name);
    if (!items || items.length === 0) return [];
    const group = node(name, items.flatMap((item) => item.lines));
    group.children = items;
    group.masked = items.some((item) => item.masked);
    return [group];
  });
}

function groupJunos(stanzas: ConfigNode[]): ConfigNode[] {
  const buckets = new Map<string, ConfigNode[]>();
  for (const stanza of stanzas) {
    const name = junosGroup(stanza.label);
    const list = buckets.get(name) ?? [];
    list.push(stanza);
    buckets.set(name, list);
  }
  return GROUPS.flatMap((name) => {
    const items = buckets.get(name);
    if (!items || items.length === 0) return [];
    const group = node(name, items.flatMap((item) => item.lines));
    group.children = items;
    group.masked = items.some((item) => item.masked);
    return [group];
  });
}

function iosGroup(label: string): (typeof GROUPS)[number] {
  const text = label.trim().toLowerCase();
  if (text.startsWith("interface ")) return "Interfaces";
  if (/^(router |ip route |ipv6 route |vrf |vrf context )/.test(text)) return "Routing";
  if (text.includes("access-list") || text.startsWith("access-list ")) return "ACLs";
  if (/^(route-map |ip prefix-list |ip community-list |ip as-path |ip extcommunity)/.test(text)) return "Route policy";
  if (/^(policy-map |class-map )/.test(text)) return "QoS";
  if (text.startsWith("vlan")) return "VLANs";
  if (/^(line |snmp-server |ntp |username |aaa |enable |hostname |banner |logging |spanning-tree |vtp |feature |ip domain |ip name-server )/.test(text)) return "Management";
  return "Other";
}

function junosGroup(label: string): (typeof GROUPS)[number] {
  const text = label.trim().toLowerCase();
  if (text === "interfaces" || text.startsWith("interfaces ")) return "Interfaces";
  if (text === "protocols" || text === "routing-options" || text.startsWith("protocols ")) return "Routing";
  if (text === "firewall" || text.startsWith("firewall ")) return "ACLs";
  if (text === "policy-options" || text.startsWith("policy-options ")) return "Route policy";
  if (text === "class-of-service") return "QoS";
  if (text === "vlans" || text === "bridge-domains") return "VLANs";
  if (text === "system" || text === "snmp") return "Management";
  return "Other";
}

function absorbBanners(lines: string[]): string[] {
  const out: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const banner = line.match(/^banner\s+\S+\s+(\S)/i);
    if (!banner?.[1]) {
      out.push(line);
      continue;
    }
    const delimiter = banner[1];
    const block = [line];
    for (index += 1; index < lines.length; index += 1) {
      const next = lines[index] ?? "";
      block.push(next);
      if (next.includes(delimiter)) break;
    }
    out.push(block.join("\n"));
  }
  return out;
}

function collectLines(item: ConfigNode): string[] {
  const lines = [...item.lines];
  for (const child of item.children) lines.push(...collectLines(child));
  item.lines = lines;
  item.masked = item.masked || item.children.some((child) => child.masked);
  return lines;
}

let nextId = 0;

function node(label: string, lines: string[]): ConfigNode {
  nextId += 1;
  return { id: `c${nextId}`, label, lines, masked: false, children: [] };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function maskLine(line: string): { text: string; masked: boolean } {
  let masked = false;
  const hide = (_all: string, prefix: string) => {
    masked = true;
    return `${prefix}${MASK}`;
  };
  let text = line.replace(/(\b(?:password|secret|key-string|authentication-key|pre-shared-key|encrypted-password|plain-text-password)\s+(?:\d+\s+)?)(\S+)/gi, hide);
  text = text.replace(/(\bsnmp-server\s+community\s+)(\S+)/gi, hide);
  text = text.replace(/(\bsnmp\s+community\s+)(\S+)/gi, hide);
  if (!/^\s*key(?:-|\s+)chain\b/i.test(text)) {
    text = text.replace(/(\bkey\s+(?:\d+\s+)?)(\S+)/gi, (all, prefix: string, value: string) => {
      if (/^(chain|config-key)$/i.test(value)) return all;
      masked = true;
      return `${prefix}${MASK}`;
    });
  }
  return { text, masked };
}
