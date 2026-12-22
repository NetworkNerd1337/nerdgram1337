/**
 * Reading device configuration text: which format it is, and VLAN lists.
 * Shared by the Config explorer in the browser and the check against an IP
 * plan on the server. Nothing here saves or logs the text.
 */

export const CONFIG_FORMATS = ["ios", "nxos", "eos", "junos", "junos-set"] as const;

export type ConfigFormat = (typeof CONFIG_FORMATS)[number];

export function isConfigFormat(value: string): value is ConfigFormat {
  return (CONFIG_FORMATS as readonly string[]).includes(value);
}

/** A longer comment is not a device header, and matching it could be slow. */
const MAX_HEADER_LENGTH = 1000;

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
      if (!seenCommand && trimmed.length <= MAX_HEADER_LENGTH && /!\s*device:\s+\S.*\([^)\n]*EOS-\d/i.test(trimmed)) deviceHeader = true;
      if (/!\s*Command:\s*show running-config\b/i.test(trimmed)) showRunning = true;
      continue;
    }
    seenCommand = true;
    lines.push(trimmed);
  }
  return { lines, deviceHeader, showRunning };
}

export type VlanList = { mode: "set" | "add" | "remove" | "except" | "all" | "none"; explicit: string[]; intervals: Array<[number, number]> };

export function parseVlanList(raw: string): VlanList {
  let text = raw.trim();
  let mode: VlanList["mode"] = "set";
  const keyword = /^(add|remove|except|all|none)\b\s*/i.exec(text);
  if (keyword?.[1]) {
    mode = keyword[1].toLowerCase() as VlanList["mode"];
    text = text.slice(keyword[0].length).trim();
  }
  const explicit: string[] = [];
  const intervals: Array<[number, number]> = [];
  if (mode !== "all" && mode !== "none") {
    for (const part of text.split(",")) {
      const piece = part.trim();
      const range = /^(\d+)\s*-\s*(\d+)$/.exec(piece);
      if (range?.[1] && range[2]) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        intervals.push(start <= end ? [start, end] : [end, start]);
        continue;
      }
      if (/^\d+$/.test(piece)) explicit.push(String(Number(piece)));
    }
  }
  return { mode, explicit, intervals };
}

export function expandVlanIds(explicit: string[], intervals: Array<[number, number]>): string[] {
  const ids = new Set(explicit);
  for (const [start, end] of intervals) {
    if (end - start > 4094) continue;
    for (let value = start; value <= end; value += 1) ids.add(String(value));
  }
  return [...ids];
}
