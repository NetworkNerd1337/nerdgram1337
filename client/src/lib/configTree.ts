/**
 * Local config-to-tree parser for the Config explorer.
 * The paste stays in the browser. It is not saved and it is not sent anywhere.
 */

export type ConfigFormat = "ios" | "nxos" | "eos" | "junos" | "junos-set";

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

const UNSUPPORTED = "This paste is not a Cisco IOS, IOS-XE, NX-OS, Arista EOS, or Junos configuration.";
const MASK = "••••";
const GROUPS = ["Interfaces", "Routing", "ACLs", "Route policy", "QoS", "VLANs", "Management", "Other"] as const;

export function parseConfig(text: string, override?: ConfigFormat): ConfigParse {
  const format = override ?? detectConfig(text);
  if (!format) return { ok: false, error: UNSUPPORTED };
  const root = format === "junos" ? finish(parseJunosBraces(text), format) : format === "junos-set" ? finish(parseJunosSet(text), format) : finish(parseIos(text), format);
  if (root.children.length === 0) return { ok: false, error: UNSUPPORTED };
  return { ok: true, document: { format, root } };
}

export function detectConfig(text: string): ConfigFormat | null {
  const scored = scoreForDetection(text);
  const lines = scored.lines;
  if (lines.length === 0 && !scored.deviceHeader) return null;
  const setLines = lines.filter((line) => /^set\s+\S/i.test(line)).length;
  if (setLines >= 2 && setLines * 2 >= lines.length) return "junos-set";
  if (scored.deviceHeader || hasStrongEosCue(lines) || (scored.showRunning && hasEosStyle(lines))) return "eos";
  const joined = lines.join("\n");
  const braces = (joined.match(/[{}]/g) ?? []).length;
  if (braces >= 2 && (/;\s*$/m.test(joined) || /;\s*\}/.test(joined)) && setLines < 2) return "junos";
  if (!lines.some((line) => /^(?:hostname |interface |version |feature |router |ip access-list |ipv6 |vlan )/i.test(line))) return null;
  if (lines.some((line) => /^feature /i.test(line) || /^vlan configuration /i.test(line))) return "nxos";
  return "ios";
}

/** One of these commands is enough. Descriptions and remarks are not commands. */
function hasStrongEosCue(lines: string[]): boolean {
  const commands = lines.filter((line) => !/^(?:description|name|remark)\b/i.test(line));
  if (commands.some((line) => /^management api http-commands\b/i.test(line))) return true;
  if (commands.some((line) => /^daemon TerminAttr\b/i.test(line))) return true;
  if (commands.some((line) => /^service routing protocols model\b/i.test(line))) return true;
  if (commands.some((line) => /^transceiver qsfp default-mode\b/i.test(line))) return true;
  if (commands.some((line) => /^vrf instance\b/i.test(line))) return true;
  if (commands.some((line) => /^ip routing vrf\b/i.test(line))) return true;
  if (commands.some((line) => /\bpeer group\b/i.test(line))) return true;
  const bareEthernet = commands.some((line) => /^interface\s+Ethernet\d+\s*$/i.test(line));
  const switchport = commands.some((line) => /^(?:no\s+)?switchport\b/i.test(line));
  return bareEthernet && switchport;
}

/** `show running-config` output that uses EOS interface names. */
function hasEosStyle(lines: string[]): boolean {
  return lines.some((line) => /^interface\s+Ethernet\d+\s*$/i.test(line)) || hasStrongEosCue(lines);
}

function scoreForDetection(text: string): { lines: string[]; deviceHeader: boolean; showRunning: boolean } {
  const raw = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const lines: string[] = [];
  let deviceHeader = false;
  let showRunning = false;
  let seenCommand = false;
  for (let index = 0; index < raw.length; index += 1) {
    const trimmed = (raw[index] ?? "").trim();
    if (!trimmed) continue;
    const banner = /^banner\s+\S+\s+(\S)/i.exec(trimmed);
    if (banner?.[1]) {
      const delimiter = banner[1];
      for (index += 1; index < raw.length; index += 1) {
        if ((raw[index] ?? "").includes(delimiter)) break;
      }
      continue;
    }
    if (trimmed.startsWith("!") || trimmed.startsWith("#")) {
      if (!seenCommand && /!\s*device:\s+\S.*\([^)\n]*EOS-\d/i.test(trimmed)) deviceHeader = true;
      if (/!\s*Command:\s*show running-config\b/i.test(trimmed)) showRunning = true;
      continue;
    }
    seenCommand = true;
    lines.push(trimmed);
  }
  return { lines, deviceHeader, showRunning };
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
  const label = escapeConfigText((node.label.split("\n")[0] ?? node.label).slice(0, 180));
  const line = `${heading} <span data-config-id="${node.id}"${hit}>${label}${secret}</span>`;
  return [line, ...node.children.map((child) => configToMarkdown(child, depth + 1))].join("\n");
}

export function countConfigNodes(node: ConfigNode): number {
  return 1 + node.children.reduce((sum, child) => sum + countConfigNodes(child), 0);
}

function finish(children: ConfigNode[], format: ConfigFormat): ConfigNode {
  const hostname = children.find((node) => /^hostname\s+/i.test(node.label) || /^host-name\s+/i.test(node.label));
  const title = hostname?.label.replace(/^(hostname|host-name)\s+/i, "") || "Configuration";
  const grouped = format === "junos" || format === "junos-set" ? groupJunos(children) : groupStanzas(children);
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
  let carrySecret = false;
  let carryCommunity = false;
  for (const raw of expandJunosLines(text)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line === "}" || line === "};") {
      stack.pop();
      carrySecret = false;
      carryCommunity = false;
      continue;
    }
    if (carryCommunity) {
      carryCommunity = false;
      const braceAt = unquotedIndex(line, "{");
      if (braceAt > 0) {
        const nameLine = line.slice(0, braceAt).trim();
        const peeledName = peelLeadingComments(nameLine);
        const token = /^\S+/.exec(peeledName.rest);
        if (token && token[0] !== "{") {
          const shown = `${peeledName.prefix ? `${peeledName.prefix} ` : ""}${MASK}${peeledName.rest.slice(token[0].length)}`;
          const item = node(shown.trim(), [shown.trim()]);
          item.masked = true;
          const parent = stack[stack.length - 1];
          if (parent) parent.children.push(item);
          else roots.push(item);
          stack.push(item);
          continue;
        }
      } else if (singleCommunityName(line)) {
        const shown = maskLeadingSecret(line.replace(/;\s*$/, "").trim());
        const item = node(shown, [shown]);
        item.masked = true;
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(item);
        else roots.push(item);
        continue;
      }
    }
    if (carrySecret && lineOpensBlock(line)) carrySecret = false;
    if (carrySecret) {
      const without = stripBlockComments(line).replace(/;\s*$/, "").trim();
      if (!without) {
        const comment = node(line, [line]);
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(comment);
        else roots.push(comment);
        continue;
      }
      const head = /^\S+/.exec(without)?.[0] ?? "";
      if (!/^(?:type|authentication-key|algorithm)$/i.test(head)) {
        carrySecret = false;
        const shown = maskLeadingSecret(line.replace(/;\s*$/, "").trim());
        const item = node(shown, [shown]);
        item.masked = true;
        const parent = stack[stack.length - 1];
        if (parent) parent.children.push(item);
        else roots.push(item);
        continue;
      }
      carrySecret = false;
    }
    const closed = statementClosed(line);
    const braceAt = unquotedIndex(line, "{");
    const opens = braceAt >= 0;
    const body = (opens ? line.slice(0, braceAt) : line).replace(/;\s*$/, "").trim();
    if (!body) continue;
    const peeled = peelLeadingComments(body);
    if (!peeled.rest) continue;
    const insideSnmp = stack.some((item) => item.label === "snmp" || item.label.startsWith("snmp "));
    const keepOpenNtpValue = !closed && !opens && (ntpValueContinues(peeled.rest) || secretStatementContinues(peeled.rest));
    const communityName = !closed && !opens && insideSnmp && /^\s*community\s*$/i.test(peeled.rest);
    const masked = insideSnmp ? maskSnmpBlockCommunity(peeled.rest) : maskLine(peeled.rest, keepOpenNtpValue);
    const text = peeled.prefix ? `${peeled.prefix} ${masked.text}` : masked.text;
    const item = node(text, [text]);
    item.masked = masked.masked;
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(item);
    else roots.push(item);
    if (opens) stack.push(item);
    carrySecret = !communityName && !closed && !opens && (keepOpenNtpValue || secretStatementContinues(peeled.rest));
    carryCommunity = communityName;
  }
  for (const root of roots) collectLines(root);
  return roots;
}

/** Index just after the last character that is not a trailing block comment. */
function endBeforeTrailingComments(line: string): number {
  let end = line.length;
  for (;;) {
    let cursor = end;
    while (cursor > 0 && /\s/.test(line[cursor - 1] ?? "")) cursor -= 1;
    if (cursor < 2 || line[cursor - 1] !== "/" || line[cursor - 2] !== "*") return cursor;
    const open = line.lastIndexOf("/*", cursor - 2);
    if (open < 0) return cursor;
    end = open;
  }
}

/** A `;` ends the statement, including one with a trailing block comment. */
function statementClosed(line: string): boolean {
  const end = endBeforeTrailingComments(line);
  return end > 0 && line[end - 1] === ";";
}

/** `community` then a lone name, not a subcommand such as `authorization`. */
function singleCommunityName(line: string): boolean {
  const bare = stripBlockComments(line).replace(/;\s*$/, "").trim();
  const peeled = peelLeadingComments(bare);
  const token = /^\S+/.exec(peeled.rest);
  if (!token) return false;
  if (peeled.rest.slice(token[0].length).trim().length > 0) return false;
  return !/^(?:authorization|clients|view|routing-instance|logical-system)$/i.test(token[0]);
}

/** The first token is `{`, after any leading block comments. */
function lineOpensBlock(line: string): boolean {
  let at = 0;
  while (at < line.length) {
    const ch = line[at] ?? "";
    if (/\s/.test(ch)) {
      at += 1;
      continue;
    }
    if (!line.startsWith("/*", at)) return ch === "{";
    const close = line.indexOf("*/", at + 2);
    if (close < 0) return false;
    at = close + 2;
  }
  return false;
}

/** Comments before the first token. The secret mask still sees that token. */
function peelLeadingComments(line: string): { prefix: string; rest: string } {
  let at = 0;
  while (at < line.length) {
    const space = /^\s+/.exec(line.slice(at));
    if (space) {
      at += space[0].length;
      continue;
    }
    if (!line.startsWith("/*", at)) break;
    const end = line.indexOf("*/", at + 2);
    if (end < 0) return { prefix: line.trim(), rest: "" };
    at = end + 2;
  }
  return { prefix: line.slice(0, at).trim(), rest: line.slice(at).trim() };
}

/** Replace each finished block comment with a space. An unclosed comment stays as written. */
function stripBlockComments(line: string): string {
  let out = "";
  let at = 0;
  while (at < line.length) {
    const open = line.indexOf("/*", at);
    if (open < 0) return out + line.slice(at);
    out += line.slice(at, open);
    const close = line.indexOf("*/", open + 2);
    if (close < 0) return out + line.slice(open);
    out += " ";
    at = close + 2;
  }
  return out;
}

/** `type <algo> value` with the key still to come. Any other trailing `value` is the key. */
function ntpValueContinues(body: string): boolean {
  const stripped = stripBlockComments(body).trim();
  const match = /\btype\s+(\S+)\s+value$/i.exec(stripped);
  return !!match?.[1] && /\bauthentication-key\b/i.test(stripped) && NTP_ALGO.test(match[1]);
}

/** A secret keyword with no value yet. The next line holds that value. */
function secretStatementContinues(body: string): boolean {
  const stripped = stripBlockComments(body).trim();
  if (!stripped || ntpValueContinues(body)) return false;
  if (/\bpre-shared-key\s+(?:ascii-text|hexadecimal|hex|ascii)$/i.test(stripped)) return true;
  if (/\bpre-shared-key\s+cak(?:\s+(?:hex|hexadecimal|ascii-text|ascii))?$/i.test(stripped)) return true;
  if (/\bmessage-digest-key(?:\s+\d+)?(?:\s+(?:md5|sha1|sha-1|sha256|sha-256))?$/i.test(stripped)) return true;
  if (/^cak(?:\s+(?:hex|hexadecimal|ascii-text|ascii))?$/i.test(stripped)) return true;
  return /\b(?:encrypted-password|plain-text-password-value|plain-text-password|password-hash|password|secret|authentication-key|pre-shared-key|key-string|key)$/i.test(
    stripped,
  );
}

/** Hide the first token of a continued Junos secret, including one after a block comment. */
function maskLeadingSecret(line: string): string {
  const start = skipGap(line, 0);
  if (start >= line.length) return line;
  const quoted = readQuoted(line, start);
  if (quoted && (line[start] === '"' || line[start] === "'")) {
    const quote = line[start] === "'" ? "'" : '"';
    return `${line.slice(0, start)}${quote}${MASK}${quote}${line.slice(quoted.end)}`;
  }
  const bare = /^\S+/.exec(line.slice(start));
  if (!bare) return line;
  return `${line.slice(0, start)}${MASK}${line.slice(start + bare[0].length)}`;
}

/** A one-line `system { host-name x; }` becomes the same open, statement, and close lines as a multi-line block. */
function expandJunosLines(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith("/*")) {
      out.push(line);
      continue;
    }
    const open = unquotedIndex(line, "{");
    if (open >= 0 && line.slice(open + 1).trim()) out.push(...splitJunosLine(line));
    else out.push(line);
  }
  return out;
}

function unquotedIndex(line: string, target: "{" | ";" | "}"): number {
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const ch = line[index] ?? "";
    if (quote) {
      if (ch === quote && line[index - 1] !== "\\") quote = "";
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === target) return index;
  }
  return -1;
}

function splitJunosLine(line: string): string[] {
  const out: string[] = [];
  let buf = "";
  let quote = "";
  for (const ch of line) {
    if (quote) {
      buf += ch;
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === "\"" || ch === "'") {
      quote = ch;
      buf += ch;
      continue;
    }
    if (ch === "{") {
      const header = buf.trim();
      out.push(header ? `${header} {` : "{");
      buf = "";
      continue;
    }
    if (ch === "}") {
      const body = buf.trim().replace(/;\s*$/, "");
      if (body) out.push(body);
      out.push("}");
      buf = "";
      continue;
    }
    if (ch === ";") {
      const body = buf.trim();
      if (body) out.push(`${body};`);
      buf = "";
      continue;
    }
    buf += ch;
  }
  const rest = buf.trim().replace(/;\s*$/, "");
  if (rest) out.push(rest);
  return out;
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
  if (/^(router |ip route |ipv6 route |vrf |mlag )/.test(text)) return "Routing";
  if (text.includes("access-list") || text.startsWith("access-list ")) return "ACLs";
  if (/^(route-map |(?:ip|ipv6) prefix-list |ip community-list |ip as-path |ip extcommunity)/.test(text)) return "Route policy";
  if (/^(policy-map |class-map )/.test(text)) return "QoS";
  if (text.startsWith("vlan")) return "VLANs";
  if (/^(line |snmp-server |ntp |username |aaa |enable |hostname |banner |logging |spanning-tree |vtp |feature |ip domain |ip name-server |daemon |management |transceiver |control-plane)/.test(text)) return "Management";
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

/** Config text is shown as a label. Markdown and HTML in it must stay text. */
export function escapeConfigText(value: string): string {
  return value.replace(/[&<>"'*_`[\]()!#|~\\]/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function maskSnmpBlockCommunity(line: string): { text: string; masked: boolean } {
  const head = /^community\b/i.exec(line);
  if (!head) return maskLine(line);
  const at = skipGap(line, head[0].length);
  if (at >= line.length) return maskLine(line);
  const quoted = readQuoted(line, at);
  if (quoted && (line[at] === '"' || line[at] === "'")) {
    const quote = line[at] === "'" ? "'" : '"';
    return { text: `${line.slice(0, at)}${quote}${MASK}${quote}${line.slice(quoted.end)}`, masked: true };
  }
  const bare = /^\S+/.exec(line.slice(at));
  if (!bare) return maskLine(line);
  return { text: `${line.slice(0, at)}${MASK}${line.slice(at + bare[0].length)}`, masked: true };
}

const SECRET_WORD = /\b(encryption-key|key-string|authentication-key|pre-shared-key|shared-key|encrypted-password|plain-text-password-value|plain-text-password|message-digest-key|password-hash|cak|password|secret|key)\b/gi;
const SECRET_ALGO = /^(?:ascii-text|hexadecimal|md5|sha|sha1|sha-1|sha256|sha-256|sha512|sha-512|aes-128|aes-192|aes-256|des|keyed-sha1)$/i;
const ENCRYPTION_TYPE = /^(?:0|4|5|6|7|8|8a|9)$/i;
const PUBLIC_KEY = /^(?:ssh-rsa|ssh-dss|ssh-ed25519|ecdsa-sha2-\S+|ssh-ecdsa)$/i;

export function maskLine(line: string, keepOpenNtpValue = false): { text: string; masked: boolean } {
  if (line.includes("\n") && /^\s*banner\b/i.test(line)) {
    const [command, ...body] = line.split("\n");
    const head = maskLine(command ?? "");
    return { text: [head.text, ...body].join("\n"), masked: head.masked };
  }
  if (isNonSecretLine(line)) return { text: line, masked: false };
  let masked = false;
  const mark = () => {
    masked = true;
  };
  // Structured commands first, so a password that is itself a keyword is already hidden
  // before the generic secret-word scan treats that word as a command.
  let text = maskAuthPasswords(line);
  if (text !== line) mark();
  const privacy = maskPrivPasswords(text);
  if (privacy.masked) mark();
  text = privacy.text;
  const wpa = maskWpaPsk(text);
  if (wpa.masked) mark();
  text = wpa.text;
  text = text.replace(/\b((?:snmp-server|snmp)\s+community\s+)(\S+)/gi, (_all, prefix: string) => {
    mark();
    return `${prefix}${MASK}`;
  });
  const host = maskSnmpHost(text);
  if (host.masked) mark();
  text = host.text;
  text = maskIntroducedSecrets(text, mark, keepOpenNtpValue);
  text = maskAuthenticationText(text, mark);
  text = maskStandbySecret(text, mark);
  const daemon = maskDaemonArgs(text);
  if (daemon.masked) masked = true;
  text = daemon.text;
  const ospfv3 = maskOspfv3Ipsec(text);
  if (ospfv3.masked) masked = true;
  text = ospfv3.text;
  return { text, masked };
}

/** Lines whose words are names, not credentials. A missed line over-masks; a missed secret leaks. */
function isNonSecretLine(line: string): boolean {
  if (/^\s*[!#]/.test(line)) return true;
  const trimmed = line.trim();
  if (/^(?:name|remark|banner)\b/i.test(trimmed)) return true;
  if (/^description\b/i.test(trimmed)) {
    const rest = trimmed.slice("description".length);
    if (/\b(?:encryption-key|key-string|authentication-key|pre-shared-key|shared-key|encrypted-password|plain-text-password|message-digest-key|password|secret|community|md5)\b/i.test(rest)) {
      return false;
    }
    return true;
  }
  if (/^crypto\s+key\s+(?:generate|zeroize)\b/i.test(trimmed)) return true;
  if (/^key\s+chain\b/i.test(trimmed)) return true;
  if (/^key\s+\d+\s*$/i.test(trimmed)) return true;
  if (/^key\s+(?!(?:0|4|5|6|7|8a?|9)\b)\d+\s+\S+\s*$/i.test(trimmed)) return true;
  if (/^ip\s+ssh\s+pubkey-chain\b/i.test(trimmed)) return true;
  return false;
}

/** Skip one key id, one algorithm, and one encryption type. The next token is the secret. */
function maskTokensAfter(line: string, start: number): { text: string; masked: boolean } {
  let index = start;
  let skippedId = false;
  let skippedAlgo = false;
  for (let guard = 0; guard < 6; guard += 1) {
    const at = skipGap(line, index);
    if (at >= line.length || at === index) return { text: line, masked: false };
    const quoted = readQuoted(line, at);
    if (quoted && (line[at] === '"' || line[at] === "'")) {
      const quote = line[at] === "'" ? "'" : '"';
      return { text: `${line.slice(0, at)}${quote}${MASK}${quote}${line.slice(quoted.end)}`, masked: true };
    }
    const bare = /^\S+/.exec(line.slice(at));
    if (!bare) return { text: line, masked: false };
    const value = bare[0];
    if (!skippedId && !skippedAlgo && /^\d+$/.test(value) && hasRealTokenAfter(line, at + value.length)) {
      skippedId = true;
      index = at + value.length;
      continue;
    }
    if (!skippedAlgo && SECRET_ALGO.test(value)) {
      skippedAlgo = true;
      index = at + value.length;
      continue;
    }
    if (ENCRYPTION_TYPE.test(value) && hasRealTokenAfter(line, at + value.length)) {
      index = at + value.length;
      continue;
    }
    if (/^(?:key-string|text)$/i.test(value) && junkSecretFollows(line, at + value.length)) {
      index = at + value.length;
      continue;
    }
    return { text: `${line.slice(0, at)}${MASK}${line.slice(at + value.length)}`, masked: true };
  }
  return { text: line, masked: false };
}

/** A closing Junos quote, and a following semicolon, stay outside the mask. */
function secretTokenLength(token: string, before: string): number {
  const doubleOpen = (before.match(/"/g) ?? []).length % 2 === 1;
  const singleOpen = (before.match(/'/g) ?? []).length % 2 === 1;
  if (doubleOpen) {
    const peeled = /^(.*)"(;?)$/.exec(token);
    if (peeled?.[1]) return peeled[1].length;
  }
  if (singleOpen) {
    const peeled = /^(.*)'(;?)$/.exec(token);
    if (peeled?.[1]) return peeled[1].length;
  }
  return token.length;
}

const PRIV_CIPHER = /^(?:3des|3des-ede|des56|des-56|des|aes|aes128|aes192|aes256|aes-128|aes-192|aes-256|aes128bit|aes192bit|aes256bit|aes-128bit|aes-192bit|aes-256bit|aes-cbc|aes-128-cbc|aes-192-cbc|aes-256-cbc|aes-gcm|aes-128-gcm|aes-192-gcm|aes-256-gcm)$/i;
const PRIV_KEYWORD = /^(?:read|write|notify|access|context)$/i;

const AUTH_ALGO = /^(?:md5|sha512|sha-512|sha256|sha-256|sha1|sha-1|sha384|sha-384|sha2|sha)$/i;
const KEY_LENGTH = /^(?:128|192|256)(?:bit)?$/i;

/** A later token that is not a `#` or `!` comment. */
function hasRealTokenAfter(line: string, at: number): boolean {
  const nextAt = skipGap(line, at);
  if (nextAt >= line.length) return false;
  const token = /^\S+/.exec(line.slice(nextAt));
  if (!token) return false;
  return !token[0].startsWith("#") && !token[0].startsWith("!");
}

/** Whitespace and a same-line block comment are not tokens. */
function skipGap(line: string, index: number): number {
  let at = index;
  while (at < line.length) {
    const space = /^\s+/.exec(line.slice(at));
    if (space) {
      at += space[0].length;
      continue;
    }
    if (line.startsWith("/*", at)) {
      const end = line.indexOf("*/", at + 2);
      if (end < 0) return line.length;
      at = end + 2;
      continue;
    }
    break;
  }
  return at;
}

/** A quoted value, including a Junos `\"` inside the quotes. The end is past the closing quote. */
function readQuoted(line: string, at: number): { end: number } | null {
  const quote = line[at];
  if (quote !== '"' && quote !== "'") return null;
  let index = at + 1;
  while (index < line.length) {
    if (line[index] === "\\" && index + 1 < line.length) {
      index += 2;
      continue;
    }
    if (line[index] === quote) return { end: index + 1 };
    index += 1;
  }
  return { end: line.length };
}

/** A keyword sitting where the secret belongs, with the real secret in the next token. */
function junkSecretFollows(line: string, at: number): boolean {
  const next = /^\s+(\S+)/.exec(line.slice(at));
  return !!next?.[1] && !/^localized/i.test(next[1]);
}

function nextWord(line: string, at: number): { gap: string; word: string; at: number } | null {
  const gap = /^\s+/.exec(line.slice(at));
  if (!gap) return null;
  const wordAt = at + gap[0].length;
  const word = /^\S+/.exec(line.slice(wordAt));
  if (!word) return null;
  return { gap: gap[0], word: word[0], at: wordAt };
}

/**
 * The token in the secret slot, after cipher, size, `localized`, and type tokens.
 * A group keyword (`priv read|write|notify|access|context`) is not a password.
 * A password is masked even when its text is a keyword, a cipher, a length, or `localizedkey`.
 */
function maskPrivPasswords(line: string): { text: string; masked: boolean } {
  const re = /\bpriv\b/gi;
  let masked = false;
  let cursor = 0;
  let out = "";
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    const first = nextWord(line, match.index + match[0].length);
    if (!first || PRIV_KEYWORD.test(first.word)) continue;
    let at = first.at;
    let token = first.word;
    if (PRIV_CIPHER.test(token)) {
      const sized = nextWord(line, at + token.length);
      if (sized && KEY_LENGTH.test(sized.word) && nextWord(line, sized.at + sized.word.length)) {
        at = sized.at + sized.word.length;
        const pass = nextWord(line, at);
        if (!pass) continue;
        at = pass.at;
        token = pass.word;
      } else if (sized) {
        at = sized.at;
        token = sized.word;
      }
    }
    if (/^localized$/i.test(token)) {
      const pass = nextWord(line, at + token.length);
      if (pass) {
        at = pass.at;
        token = pass.word;
      }
    }
    if (ENCRYPTION_TYPE.test(token)) {
      const pass = nextWord(line, at + token.length);
      if (pass) {
        at = pass.at;
        token = pass.word;
      }
    }
    if (/^(?:key-string|text|set-key)$/i.test(token)) {
      const pass = nextWord(line, at + token.length);
      if (pass && !/^localized/i.test(pass.word)) {
        at = pass.at;
        token = pass.word;
        if (ENCRYPTION_TYPE.test(token)) {
          const afterType = nextWord(line, at + token.length);
          if (afterType) {
            at = afterType.at;
            token = afterType.word;
          }
        }
      }
    }
    const length = secretTokenLength(token, line.slice(0, at));
    masked = true;
    out += line.slice(cursor, at);
    out += MASK;
    cursor = at + length;
    re.lastIndex = cursor;
  }
  if (!masked) return { text: line, masked: false };
  out += line.slice(cursor);
  return { text: out, masked: true };
}

/** `auth <algorithm>` hides the password in that slot, including a type digit before it. */
function maskAuthPasswords(line: string): string {
  const re = /\bauth\s+/gi;
  let cursor = 0;
  let out = "";
  let masked = false;
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    const algoAt = match.index + match[0].length;
    const algoTok = /^\S+/.exec(line.slice(algoAt));
    if (!algoTok || !AUTH_ALGO.test(algoTok[0])) continue;
    let at = algoAt + algoTok[0].length;
    let secret: { at: number; word: string } | null = null;
    for (let hop = 0; hop < 4; hop += 1) {
      const tok = nextWord(line, at);
      if (!tok) break;
      const following = nextWord(line, tok.at + tok.word.length);
      if (/^priv$/i.test(tok.word)) break;
      if (/^localized$/i.test(tok.word) && following && /^priv$/i.test(following.word)) break;
      if (/^localized$/i.test(tok.word) && following) {
        at = tok.at + tok.word.length;
        continue;
      }
      if (ENCRYPTION_TYPE.test(tok.word) && following && !/^priv$/i.test(following.word)) {
        at = tok.at + tok.word.length;
        continue;
      }
      if (/^(?:key-string|text|set-key)$/i.test(tok.word) && following && !/^priv$/i.test(following.word) && !/^localized/i.test(following.word)) {
        at = tok.at + tok.word.length;
        continue;
      }
      secret = { at: tok.at, word: tok.word };
      break;
    }
    if (!secret) continue;
    const length = secretTokenLength(secret.word, line.slice(0, secret.at));
    masked = true;
    out += line.slice(cursor, secret.at);
    out += MASK;
    cursor = secret.at + length;
    re.lastIndex = cursor;
  }
  if (!masked) return line;
  out += line.slice(cursor);
  return out;
}

/** Any of these after `description` means the rest of the line is not free text. */
const AFTER_DESCRIPTION_SECRET = /\b(?:encryption-key|key-string|authentication-key|pre-shared-key|shared-key|encrypted-password|plain-text-password|message-digest-key|password|secret|key|community|md5)\b/i;

/**
 * Free text after `description` only when no secret keyword follows it.
 * A sentence such as "my secret life" still hides the next word: that shape is
 * also `secret VALUE`, and showing the word would reveal a real password.
 */
function isDescriptionFreeText(line: string, index: number): boolean {
  const found = /(?:^|\s)description(?=\s|"|$)/i.exec(line);
  if (!found) return false;
  const textAt = found.index + found[0].length;
  if (index < textAt) return false;
  if (AFTER_DESCRIPTION_SECRET.test(line.slice(textAt))) return false;
  return line.slice(textAt).trim().length > 0;
}

function isAddressToken(value: string): boolean {
  return /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]*:[0-9a-f:]+)$/i.test(value);
}

/** The account name is not a secret, even when that name is secret, key, or password. */
function secretScanStart(line: string): number {
  const named = /^(?:no\s+)?username\s+\S+/i.exec(line);
  if (named) return named.index + named[0].length;
  const junos = /(?:^|\s)user\s+(?:secret|key|password)\b/i.exec(line);
  if (junos) return junos.index + junos[0].length;
  return 0;
}

function maskIntroducedSecrets(line: string, mark: () => void, keepOpenNtpValue = false): string {
  const re = new RegExp(SECRET_WORD.source, "gi");
  re.lastIndex = secretScanStart(line);
  let cursor = 0;
  let out = "";
  let match: RegExpExecArray | null;
  while ((match = re.exec(line))) {
    let word = match[1] ?? "";
    const start = match.index;
    if (/^cak$/i.test(word)) {
      const before = line.slice(0, start).trim();
      if (before.length > 0 && !/\bpre-shared-key$/i.test(before)) continue;
    }
    if (/^key$/i.test(word) && /(?:ssh-|pubkey-)$/i.test(line.slice(Math.max(0, start - 8), start))) continue;
    if (isDescriptionFreeText(line, start)) continue;
    let index = start + word.length;
    const publicKey = /^\s+(\S+)/.exec(line.slice(index));
    if (/^key-string$/i.test(word) && publicKey?.[1] && PUBLIC_KEY.test(publicKey[1])) continue;
    let skippedChain = false;
    let skippedId = false;
    let skippedAlgo = false;
    let skippedValue = false;
    let sawJunosType = false;
    let sawPskType = false;
    let secretIsNext = false;
    let secret: { from: number; to: number; quoted: boolean } | null = null;
    for (let guard = 0; guard < 8; guard += 1) {
      const at = skipGap(line, index);
      if (at >= line.length || at === index) break;
      const quoted = readQuoted(line, at);
      if (quoted && (line[at] === '"' || line[at] === "'")) {
        secret = { from: at, to: quoted.end, quoted: true };
        break;
      }
      const bare = /^\S+/.exec(line.slice(at));
      if (!bare) break;
      const value = bare[0];
      if (secretIsNext) {
        const secretLength = secretTokenLength(value, line.slice(0, at));
        secret = { from: at, to: at + secretLength, quoted: false };
        break;
      }
      if (!skippedId && !skippedAlgo && /^key$/i.test(word) && /^(?:chain|config-key)$/i.test(value)) {
        skippedChain = true;
        break;
      }
      if (/^password$/i.test(word) && /^encryption-key$/i.test(value)) {
        word = "encryption-key";
        index = at + value.length;
        continue;
      }
      if (/^password$/i.test(word) && /^peer$/i.test(value)) {
        index = at + value.length;
        const peer = /^\s+\S+/.exec(line.slice(index));
        if (peer) index += peer[0].length;
        continue;
      }
      if (/^password$/i.test(word) && isAddressToken(value)) {
        index = at + value.length;
        continue;
      }
      if (/^pre-shared-key$/i.test(word) && /^ckn$/i.test(value)) {
        skippedChain = true;
        break;
      }
      if (/^pre-shared-key$/i.test(word) && /^cak$/i.test(value)) {
        const nextAt = skipGap(line, at + value.length);
        if (nextAt >= line.length) {
          skippedChain = true;
          break;
        }
        word = "cak";
        index = at + value.length;
        continue;
      }
      if ((/^pre-shared-key$/i.test(word) || /^cak$/i.test(word)) && /^(?:hex|hexadecimal|ascii-text|ascii)$/i.test(value)) {
        const nextAt = skipGap(line, at + value.length);
        if (nextAt < line.length) {
          sawPskType = true;
          index = at + value.length;
          continue;
        }
        if (keepOpenNtpValue) break;
      }
      if (/^pre-shared-key$/i.test(word) && /^(?:local|remote)$/i.test(value)) {
        index = at + value.length;
        continue;
      }
      if (/^pre-shared-key$/i.test(word) && /^address$/i.test(value)) {
        index = at + value.length;
        const family = /^\s+(ipv4|ipv6)\b/i.exec(line.slice(index));
        if (family) index += family[0].length;
        const addr = /^\s+\S+/.exec(line.slice(index));
        if (addr) index += addr[0].length;
        const keyWord = /^\s+key\b/i.exec(line.slice(index));
        if (keyWord) index += keyWord[0].length;
        word = "key";
        continue;
      }
      if (/^key$/i.test(word) && /^(?:transmit-key|receive-key)$/i.test(value)) {
        index = at + value.length;
        continue;
      }
      if (/^key$/i.test(word) && /^key$/i.test(value) && /^\s+\d+\s+\S/.test(line.slice(at + value.length))) {
        index = at + value.length;
        continue;
      }
      if (/^key$/i.test(word) && /^(?:ascii|hex)$/i.test(value)) {
        index = at + value.length;
        continue;
      }
      if (/^key$/i.test(word) && /^size$/i.test(value)) {
        index = at + value.length;
        const size = /^\s+\S+/.exec(line.slice(index));
        if (size) index += size[0].length;
        continue;
      }
      if (!skippedId && !skippedAlgo && /^encryption-key$/i.test(word) && /^(?:common|local)$/i.test(value)) {
        index = at + value.length;
        continue;
      }
      if (/^authentication-key$/i.test(word) && !skippedAlgo && /^type$/i.test(value)) {
        const nextAt = skipGap(line, at + value.length);
        const nextAlgo = /^\S+/.exec(line.slice(nextAt));
        if (nextAlgo?.[0] && NTP_ALGO.test(nextAlgo[0])) {
          sawJunosType = true;
          index = at + value.length;
          continue;
        }
        if (nextAlgo?.[0] && ENCRYPTION_TYPE.test(nextAlgo[0]) && !/\bntp\b/i.test(line)) {
          const afterDigit = skipGap(line, nextAt + nextAlgo[0].length);
          if (afterDigit < line.length) {
            secretIsNext = true;
            index = nextAt + nextAlgo[0].length;
            continue;
          }
        }
        if (nextAlgo?.[0] && !/\bntp\b/i.test(line)) {
          secretIsNext = true;
          index = at + value.length;
          continue;
        }
      }
      if (/^(?:value|type)$/i.test(value) && skippedAlgo && !sawJunosType && (/^\s*set\s+/i.test(line) || !/\bntp\b/i.test(line))) {
        const nextAt = skipGap(line, at + value.length);
        const following = /^\S+/.exec(line.slice(nextAt));
        if (following && !ENCRYPTION_TYPE.test(following[0]) && !following[0].startsWith("#") && !following[0].startsWith("!")) {
          secretIsNext = true;
          index = at + value.length;
          continue;
        }
      }
      if (/^authentication-key$/i.test(word) && !skippedValue && /^value$/i.test(value) && (!skippedAlgo || sawJunosType)) {
        const nextAt = skipGap(line, at + value.length);
        if (nextAt < line.length) {
          skippedValue = true;
          secretIsNext = true;
          index = at + value.length;
          continue;
        }
        if (keepOpenNtpValue && sawJunosType) break;
      }
      if (/^authentication-key$/i.test(word) && !skippedAlgo && NTP_ALGO.test(value)) {
        skippedAlgo = true;
        index = at + value.length;
        continue;
      }
      if (!skippedId && !skippedAlgo && /^\d+$/.test(value)) {
        const afterKeyType = sawPskType || /^cak$/i.test(word);
        if (!(afterKeyType && !hasRealTokenAfter(line, at + value.length))) {
          skippedId = true;
          index = at + value.length;
          continue;
        }
      }
      if (!skippedAlgo && SECRET_ALGO.test(value)) {
        const nextAt = skipGap(line, at + value.length);
        const pskTypeWord = /^(?:ascii-text|hex|hexadecimal|ascii|sha1|sha|md5)$/i.test(value);
        if (nextAt >= line.length && (sawPskType || (/^pre-shared-key$/i.test(word) && pskTypeWord))) {
          // The last type word on an IKE key line is the key.
        } else {
          if (/^pre-shared-key$/i.test(word) && /^(?:ascii-text|hex|hexadecimal|ascii)$/i.test(value)) sawPskType = true;
          skippedAlgo = true;
          index = at + value.length;
          continue;
        }
      }
      if (ENCRYPTION_TYPE.test(value) && hasRealTokenAfter(line, at + value.length)) {
        index = at + value.length;
        continue;
      }
      const secretLength = secretTokenLength(value, line.slice(0, at));
      secret = { from: at, to: at + secretLength, quoted: false };
      break;
    }
    if (skippedChain || !secret) continue;
    mark();
    out += line.slice(cursor, secret.from);
    const quote = line[secret.from] === "'" ? "'" : '"';
    out += secret.quoted ? `${quote}${MASK}${quote}` : MASK;
    cursor = secret.to;
    re.lastIndex = cursor;
  }
  out += line.slice(cursor);
  return out;
}

const TYPE_DIGIT = "(?:0|4|5|6|7|8a?|9)";

/** `authentication text` hides the value, including one after a type digit or a `key-string`. */
function maskAuthenticationText(line: string, mark: () => void): string {
  const re = new RegExp(`\\b(authentication\\s+text(?:\\s+${TYPE_DIGIT})?\\s+)(\\S+)`, "gi");
  return line.replace(re, (_all, prefix: string) => {
    mark();
    return `${prefix}${MASK}`;
  });
}

/**
 * HSRP and VRRP. A type digit other than 0 or 7 is still a type digit: the
 * key-string walker has already hidden the value after it, and this pass hides
 * that digit too, which is what a plain `authentication` match used to hide.
 * `key-chain` names stay visible.
 */
function maskStandbySecret(line: string, mark: () => void): string {
  const re = new RegExp(
    `\\b((?:standby|vrrp)(?:\\s+\\d+)?\\s+authentication(?:\\s+(?:ietf-md5|md5))?(?:\\s+(?:key-string|text))?(?:\\s+(?:0|7))?\\s+)(\\S+)`,
    "gi",
  );
  return line.replace(re, (all, prefix: string, secret: string) => {
    if (/^key-chain$/i.test(secret)) return all;
    mark();
    return `${prefix}${MASK}`;
  });
}

function maskWpaPsk(line: string): { text: string; masked: boolean } {
  const match = /\bwpa-psk\b|\bwpa(?:\s+wpa2)?\s+psk\b/i.exec(line);
  if (!match) return { text: line, masked: false };
  let index = match.index + match[0].length;
  const setKey = /^\s+set-key\b/i.exec(line.slice(index));
  if (setKey) index += setKey[0].length;
  const kind = /^\s+(?:ascii|hex)\b/i.exec(line.slice(index));
  if (kind) index += kind[0].length;
  return maskTokensAfter(line, index);
}

/** `-nameToken=value` and `-nameauth=value` on a daemon exec line. `key,` and `token,` stay visible. */
function maskDaemonArgs(line: string): { text: string; masked: boolean } {
  if (!/-[A-Za-z0-9]*(?:token|auth)=/i.test(line)) return { text: line, masked: false };
  let masked = false;
  let text = line.replace(/(-[A-Za-z0-9]*token=)(\S+)/gi, (_all, prefix: string) => {
    masked = true;
    return `${prefix}${MASK}`;
  });
  text = text.replace(/(-[A-Za-z0-9]*auth=)((?:key|token),)?(\S+)/gi, (_all, prefix: string, kind: string | undefined) => {
    masked = true;
    return `${prefix}${kind ?? ""}${MASK}`;
  });
  return { text, masked };
}

const NTP_ALGO = /^(?:md5|sha|sha1|sha2|sha256|sha384|sha512|sha-1|sha-256|sha-384|sha-512|hmac-sha1|hmac-sha2-256|hmac-sha2-384|hmac-sha2-512|aes-cmac|cmac-aes-128|cmac-aes-256|cmac)$/i;
const OSPF_ALGO = /^(?:aes-256-cbc|aes-192-cbc|aes-128-cbc|aes-cbc|aes-256|aes-192|aes-128|sha512|sha384|sha256|sha2|sha1|sha|md5|3des|des)$/i;
const OSPFV3_ALGO = new RegExp(`\\b(?:${OSPF_ALGO.source.slice(1, -1)})\\b`, "gi");

/** `ospfv3 authentication|encryption ipsec` hides the key after each algorithm, not the type digit. */
function maskOspfv3Ipsec(line: string): { text: string; masked: boolean } {
  if (!/\b(?:authentication|encryption)\s+ipsec\b/i.test(line)) return { text: line, masked: false };
  const algo = new RegExp(OSPFV3_ALGO.source, "gi");
  let masked = false;
  let cursor = 0;
  let out = "";
  let match: RegExpExecArray | null;
  while ((match = algo.exec(line))) {
    const afterAlgo = match.index + match[0].length;
    const gap = /^\s+/.exec(line.slice(afterAlgo));
    if (!gap) continue;
    let at = afterAlgo + gap[0].length;
    let token = /^\S+/.exec(line.slice(at));
    if (!token) continue;
    if (/^key$/i.test(token[0])) {
      const keyGap = /^\s+/.exec(line.slice(at + token[0].length));
      const keyNext = keyGap ? /^\S+/.exec(line.slice(at + token[0].length + keyGap[0].length)) : null;
      if (!keyGap || !keyNext) continue;
      at += token[0].length + keyGap[0].length;
      token = keyNext;
    }
    let word: string = token[0];
    let skippedSize = false;
    let dropped = false;
    for (let hop = 0; hop < 2; hop += 1) {
      const isSize = !skippedSize && /^(?:128|192|256)(?:bit)?$/i.test(word);
      const isType = ENCRYPTION_TYPE.test(word);
      if (!isSize && !isType) break;
      const nextGap = /^\s+/.exec(line.slice(at + word.length));
      const nextMatch: RegExpExecArray | null = nextGap
        ? /^\S+/.exec(line.slice(at + word.length + nextGap[0].length))
        : null;
      if (!nextGap || !nextMatch) {
        dropped = true;
        break;
      }
      if (isSize) skippedSize = true;
      at = at + word.length + nextGap[0].length;
      word = nextMatch[0];
    }
    if (dropped) continue;
    if (OSPF_ALGO.test(word) && /^\s+\S/.test(line.slice(at + word.length))) continue;
    masked = true;
    out += line.slice(cursor, at);
    out += MASK;
    cursor = at + word.length;
    algo.lastIndex = cursor;
  }
  out += line.slice(cursor);
  return { text: out, masked };
}

function maskSnmpHost(line: string): { text: string; masked: boolean } {
  const head = /^(.*?\bsnmp-server\s+host\s+)(\S+)/i.exec(line);
  if (!head?.[1] || !head[2]) return { text: line, masked: false };
  const restAt = head[0].length;
  const tokens = [...line.slice(restAt).matchAll(/\S+/g)].map((match) => ({
    raw: match[0],
    at: restAt + (match.index ?? 0),
  }));
  for (let index = 0; index < tokens.length; index += 1) {
    const word = tokens[index]?.raw ?? "";
    if (/^(?:vrf|use-vrf|udp-port|source-interface)$/i.test(word)) {
      index += 1;
      continue;
    }
    if (/^version$/i.test(word)) {
      const version = tokens[index + 1]?.raw ?? "";
      if (/^3$/i.test(version)) return { text: line, masked: false };
      index += 1;
      continue;
    }
    if (/^(?:traps|informs)$/i.test(word)) continue;
    const token = tokens[index];
    if (!token) break;
    return {
      text: `${line.slice(0, token.at)}${MASK}${line.slice(token.at + token.raw.length)}`,
      masked: true,
    };
  }
  return { text: line, masked: false };
}
