/**
 * Element tags for layered diagram views.
 *
 * A tag is a Mermaid comment, so it renders as nothing until the editor
 * opts in with `nerdgram.layers: true`. This module only reads and edits
 * those lines. It does not render, and it has no dependencies.
 */

export type ElementTags = {
  nodes: Map<string, string[]>;
  /** Key is `source>target#n`, with `n` 0-based among that directed pair. */
  links: Map<string, string[]>;
};

export type LayerChoice =
  | { kind: "all" }
  | { kind: "layer"; id: "l1" | "l2" | "l3" }
  | { kind: "vlan"; id: number }
  | { kind: "vrf"; name: string }
  | { kind: "site"; name: string }
  | { kind: "subnet"; prefix: string }
  /** Links tagged `circuit:`, and their end nodes: the WAN lens. */
  | { kind: "circuit" };

export type LayerCatalog = {
  /** At least one well-formed tag line. */
  tagLines: boolean;
  l1: boolean;
  l2: boolean;
  l3: boolean;
  vlans: number[];
  vrfs: string[];
  sites: string[];
  /** Subnet prefixes from `subnet:<prefix>` tags, in source order. */
  subnets: string[];
  free: boolean;
  /** At least one `circuit:` tag. Circuit tags never keep Layers on. */
  circuits: boolean;
};

export type ShownLayer = {
  nodes: string[];
  edges: { from: string; to: string; n: number }[];
};

/**
 * What a tag removal takes out. A tag kind, `ip` for the VLAN and subnet tags
 * an IP plan adds, `all` for every tag that keeps layers on (everything but
 * `l1`, `cable:`, `circuit:`, and `device:`), or `every` for every tag.
 */
export type ClearKind = "l1" | "l2" | "l3" | "vlan" | "vrf" | "site" | "subnet" | "free" | "cable" | "circuit" | "device" | "ip" | "all" | "every";

type TagKind = "l1" | "l2" | "l3" | "vlan" | "vrf" | "site" | "subnet" | "cable" | "circuit" | "device" | "free";

const ID = /^[A-Za-z_][\w-]*$/;
const TAG_LINE = /^(\s*)%%[ \t]+nerdgram:tag[ \t]+(\S+)((?:[ \t]+\S+)*)[ \t]*$/;

export function linkKey(from: string, to: string, n: number): string {
  return `${from}>${to}#${n}`;
}

/**
 * Mermaid's parallel-edge counter. The first link between a pair is `0`.
 * Each later link uses one more than the number already stored, so the
 * second link is `2`, then `3`, and so on. Tag `#n` stays the 0-based
 * source order. This is the number at the end of `L_<source>_<target>_<id>`.
 */
export function mermaidEdgeIndex(order: number): number {
  if (!Number.isInteger(order) || order <= 0) return 0;
  return order + 1;
}

export function parseElementTags(source: string): ElementTags {
  const nodes = new Map<string, string[]>();
  const links = new Map<string, string[]>();
  for (const line of source.split(/\r?\n/)) {
    const parsed = parseTagLine(line);
    if (!parsed) continue;
    const bucket = parsed.ref.kind === "node" ? nodes : links;
    const key = parsed.ref.kind === "node" ? parsed.ref.id : linkKey(parsed.ref.from, parsed.ref.to, parsed.ref.n);
    const list = bucket.get(key) ?? [];
    for (const tag of parsed.tags) {
      if (!list.includes(tag)) list.push(tag);
    }
    bucket.set(key, list);
  }
  return { nodes, links };
}

export function layerChoices(tags: ElementTags): LayerCatalog {
  const catalog: LayerCatalog = {
    tagLines: tags.nodes.size + tags.links.size > 0,
    l1: false,
    l2: false,
    l3: false,
    vlans: [],
    vrfs: [],
    sites: [],
    subnets: [],
    free: false,
    circuits: false,
  };
  const vlans = new Set<number>();
  const vrfs: string[] = [];
  const sites: string[] = [];
  const subnets: string[] = [];
  for (const list of [...tags.nodes.values(), ...tags.links.values()]) {
    for (const tag of list) {
      const kind = tagKind(tag);
      if (kind === "l1") catalog.l1 = true;
      else if (kind === "l2") catalog.l2 = true;
      else if (kind === "l3") catalog.l3 = true;
      else if (kind === "vlan") {
        for (const id of vlanIds(tag) ?? []) vlans.add(id);
      } else if (kind === "vrf") {
        const name = tag.slice("vrf:".length);
        if (!vrfs.includes(name)) vrfs.push(name);
      } else if (kind === "site") {
        const name = tag.slice("site:".length);
        if (!sites.includes(name)) sites.push(name);
      } else if (kind === "subnet") {
        const prefix = subnetTagPrefix(tag);
        if (prefix && !subnets.includes(prefix)) subnets.push(prefix);
      } else if (kind === "free") catalog.free = true;
      else if (kind === "circuit") catalog.circuits = true;
    }
  }
  catalog.vlans = [...vlans].sort((a, b) => a - b);
  catalog.vrfs = vrfs;
  catalog.sites = sites;
  catalog.subnets = subnets;
  return catalog;
}

/** Views that still have tags. `l1` is the base diagram and is never listed. */
export function blockingViewNames(tags: ElementTags): string[] {
  const catalog = layerChoices(tags);
  const names: string[] = [];
  if (catalog.l2) names.push("L2");
  if (catalog.l3) names.push("L3");
  if (catalog.vlans.length > 0) names.push("VLAN");
  if (catalog.vrfs.length > 0) names.push("VRF");
  if (catalog.sites.length > 0) names.push("site");
  if (catalog.subnets.length > 0) names.push("subnet");
  if (catalog.free) names.push("free tags");
  return names;
}

export function layersLockMessage(source: string): string | null {
  const names = blockingViewNames(parseElementTags(source));
  if (names.length === 0) return null;
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const verb = names.length === 1 ? "has" : "have";
  return `Layers can't be turned off while ${list} ${verb} content. Remove those tags first with Remove tags.`;
}

export function applyLayer(
  tags: ElementTags,
  nodes: readonly { id: string }[],
  edges: readonly { from: string; to: string }[],
  choice: LayerChoice,
): ShownLayer {
  const numbered = numberEdges(edges);
  if (choice.kind === "all") {
    return { nodes: nodes.map((node) => node.id), edges: numbered };
  }
  const kind = choiceKind(choice);
  const own = new Set<string>();
  for (const node of nodes) {
    if ((tags.nodes.get(node.id) ?? []).some((tag) => tagMatches(tag, choice))) own.add(node.id);
  }
  const shownEdges = numbered.filter((edge) => {
    const list = tags.links.get(linkKey(edge.from, edge.to, edge.n)) ?? [];
    if (list.some((tag) => tagMatches(tag, choice))) return true;
    // l1, l2, and l3 are one kind. A link that names a layer is in a layer
    // view only when it carries that view. A link with no layer tag stays
    // when both ends are shown.
    if (choice.kind === "layer" && list.some((tag) => isLayerKind(tagKind(tag)))) return false;
    return !list.some((tag) => tagKind(tag) === kind) && own.has(edge.from) && own.has(edge.to);
  });
  const shownNodes = new Set(own);
  for (const edge of shownEdges) {
    shownNodes.add(edge.from);
    shownNodes.add(edge.to);
  }
  return { nodes: [...shownNodes], edges: shownEdges };
}

/**
 * Remove the tags `kind` names (see `ClearKind`).
 * A line that keeps no tags is dropped. Every other line stays byte-for-byte.
 */
export function clearLayerTags(source: string, kind: ClearKind): { source: string; removed: number } {
  let removed = 0;
  let out = "";
  let index = 0;
  while (index < source.length) {
    let end = index;
    while (end < source.length && source[end] !== "\n" && source[end] !== "\r") end += 1;
    const line = source.slice(index, end);
    let breakText = "";
    if (source.startsWith("\r\n", end)) breakText = "\r\n";
    else if (source[end] === "\n" || source[end] === "\r") breakText = source[end] ?? "";
    const next = rewriteTagLine(line, kind);
    if (next.removed === 0) out += line + breakText;
    else {
      removed += next.removed;
      if (next.line !== null) out += next.line + breakText;
    }
    index = end + breakText.length;
  }
  return { source: out, removed };
}

/**
 * Rewrite tags one at a time. `map` returns the new tag, the same tag to keep
 * it, or null to drop it. A line that keeps no tags is dropped. Every line
 * that does not change stays byte-for-byte.
 */
export function mapLayerTags(source: string, map: (tag: string) => string | null): { source: string; changed: number } {
  let changed = 0;
  let out = "";
  let index = 0;
  while (index < source.length) {
    let end = index;
    while (end < source.length && source[end] !== "\n" && source[end] !== "\r") end += 1;
    const line = source.slice(index, end);
    let breakText = "";
    if (source.startsWith("\r\n", end)) breakText = "\r\n";
    else if (source[end] === "\n" || source[end] === "\r") breakText = source[end] ?? "";
    const match = TAG_LINE.exec(line);
    const tags = match?.[2] && parseRef(match[2]) ? (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean) : [];
    if (!match?.[2] || tags.length === 0) {
      out += line + breakText;
    } else {
      const next: string[] = [];
      let lineChanged = 0;
      for (const tag of tags) {
        const mapped = map(tag);
        if (mapped !== tag) lineChanged += 1;
        if (mapped && !/\s/.test(mapped) && !next.includes(mapped)) next.push(mapped);
      }
      if (lineChanged === 0) out += line + breakText;
      else {
        changed += lineChanged;
        if (next.length > 0) out += `${match[1] ?? ""}%% nerdgram:tag ${match[2]} ${next.join(" ")}${breakText}`;
      }
    }
    index = end + breakText.length;
  }
  return { source: out, changed };
}

export function choiceId(choice: LayerChoice): string {
  if (choice.kind === "all") return "all";
  if (choice.kind === "layer") return choice.id;
  if (choice.kind === "vlan") return `vlan:${choice.id}`;
  if (choice.kind === "vrf") return `vrf:${choice.name}`;
  if (choice.kind === "subnet") return `subnet:${choice.prefix}`;
  if (choice.kind === "circuit") return "circuits";
  return `site:${choice.name}`;
}

export function parseChoiceId(value: string): LayerChoice {
  if (value === "l1" || value === "l2" || value === "l3") return { kind: "layer", id: value };
  if (value === "circuits") return { kind: "circuit" };
  const vlan = /^vlan:(\d+)$/.exec(value);
  if (vlan?.[1]) {
    const id = Number(vlan[1]);
    if (id >= 1 && id <= 4094) return { kind: "vlan", id };
  }
  if (value.startsWith("vrf:") && value.length > "vrf:".length) return { kind: "vrf", name: value.slice(4) };
  if (value.startsWith("site:") && value.length > "site:".length) return { kind: "site", name: value.slice(5) };
  const prefix = subnetTagPrefix(value);
  if (prefix) return { kind: "subnet", prefix };
  return { kind: "all" };
}

function parseTagLine(line: string): { ref: { kind: "node"; id: string } | { kind: "link"; from: string; to: string; n: number }; tags: string[] } | null {
  const match = TAG_LINE.exec(line);
  if (!match?.[2]) return null;
  const tags = (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean);
  if (tags.length === 0) return null;
  const ref = parseRef(match[2]);
  if (!ref) return null;
  return { ref, tags };
}

/** One tag token on a `%% nerdgram:tag` line, with where it sits in the source. */
export type TagTokenSpan = {
  kind: "node" | "link";
  tag: string;
  from: number;
  to: number;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
};

/**
 * Every tag token in source order, from the same lines {@link parseElementTags}
 * reads. Checks use it to point at the line that carries a value.
 */
export function tagTokenSpans(source: string): TagTokenSpan[] {
  const spans: TagTokenSpan[] = [];
  const pattern = /([^\r\n]*)(\r\n|\n|\r)?/g;
  let offset = 0;
  let lineNumber = 0;
  for (const match of source.matchAll(pattern)) {
    const text = match[1] ?? "";
    const ending = match[2] ?? "";
    if (text.length === 0 && ending.length === 0) break;
    lineNumber += 1;
    const parsed = parseTagLine(text);
    const lineMatch = parsed ? TAG_LINE.exec(text) : null;
    if (parsed && lineMatch) {
      const tokens = lineMatch[3] ?? "";
      const trailing = /[ \t]*$/.exec(text)?.[0].length ?? 0;
      const tokensStart = text.length - trailing - tokens.length;
      const tokenPattern = /\S+/g;
      for (const token of tokens.matchAll(tokenPattern)) {
        const start = tokensStart + (token.index ?? 0);
        spans.push({
          kind: parsed.ref.kind,
          tag: token[0],
          from: offset + start,
          to: offset + start + token[0].length,
          line: lineNumber,
          column: start + 1,
        });
      }
    }
    offset += text.length + ending.length;
  }
  return spans;
}

/** A tag line's element ref: a node id, or `from>to` with an optional `#n`. Null when the token is neither. */
export function parseTagRef(token: string): { kind: "node"; id: string } | { kind: "link"; from: string; to: string; n: number } | null {
  return parseRef(token);
}

function parseRef(token: string): { kind: "node"; id: string } | { kind: "link"; from: string; to: string; n: number } | null {
  if (token.includes(">")) {
    const match = /^([A-Za-z_][\w-]*)>([A-Za-z_][\w-]*)(?:#(\d+))?$/.exec(token);
    if (!match?.[1] || !match[2]) return null;
    return { kind: "link", from: match[1], to: match[2], n: match[3] ? Number(match[3]) : 0 };
  }
  if (!ID.test(token)) return null;
  return { kind: "node", id: token };
}

function rewriteTagLine(line: string, kind: ClearKind): { line: string | null; removed: number } {
  const match = TAG_LINE.exec(line);
  if (!match?.[2]) return { line, removed: 0 };
  const tags = (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean);
  if (tags.length === 0 || !parseRef(match[2])) return { line, removed: 0 };
  const kept = tags.filter((tag) => !tagCleared(tag, kind));
  const removed = tags.length - kept.length;
  if (removed === 0) return { line, removed: 0 };
  if (kept.length === 0) return { line: null, removed };
  return { line: `${match[1] ?? ""}%% nerdgram:tag ${match[2]} ${kept.join(" ")}`, removed };
}

function tagCleared(tag: string, kind: ClearKind): boolean {
  const found = tagKind(tag);
  if (kind === "every") return true;
  if (kind === "ip") return found === "vlan" || found === "subnet";
  // Cable, circuit, and device tags name a document row, not a view, so they never keep layers on.
  if (kind === "all") return found !== "l1" && found !== "cable" && found !== "circuit" && found !== "device";
  return found === kind;
}

function isLayerKind(kind: TagKind): boolean {
  return kind === "l1" || kind === "l2" || kind === "l3";
}

function tagKind(tag: string): TagKind {
  if (tag === "l1" || tag === "l2" || tag === "l3") return tag;
  if (vlanIds(tag)) return "vlan";
  if (namedTag(tag, "vrf")) return "vrf";
  if (namedTag(tag, "site")) return "site";
  if (subnetTagPrefix(tag)) return "subnet";
  if (cableTagId(tag) != null) return "cable";
  if (circuitTagId(tag) != null) return "circuit";
  if (deviceTagId(tag) != null) return "device";
  return "free";
}

function tagMatches(tag: string, choice: LayerChoice): boolean {
  if (choice.kind === "layer") return tag === choice.id;
  if (choice.kind === "vlan") return (vlanIds(tag) ?? []).includes(choice.id);
  if (choice.kind === "vrf") return tag === `vrf:${choice.name}`;
  if (choice.kind === "site") return tag === `site:${choice.name}`;
  if (choice.kind === "subnet") return subnetTagPrefix(tag)?.toLowerCase() === choice.prefix.toLowerCase();
  if (choice.kind === "circuit") return circuitTagId(tag) != null;
  return false;
}

function choiceKind(choice: Exclude<LayerChoice, { kind: "all" }>): Exclude<TagKind, "free"> {
  if (choice.kind === "layer") return choice.id;
  return choice.kind;
}

function namedTag(tag: string, prefix: "vrf" | "site"): boolean {
  return tag.startsWith(`${prefix}:`) && tag.length > prefix.length + 1 && !/\s/.test(tag);
}

/**
 * The prefix in a `subnet:<prefix>` tag, such as `subnet:10.20.10.0/24` or
 * `subnet:2001:db8:10::/64`. Null when the token is not a subnet tag. This is
 * a shape check only. The IP plan decides whether the prefix is valid.
 */
export function subnetTagPrefix(tag: string): string | null {
  const match = /^subnet:([0-9A-Fa-f.:]+\/\d{1,3})$/.exec(tag);
  if (!match?.[1]) return null;
  const prefix = match[1];
  if (!prefix.includes(".") && !prefix.includes(":")) return null;
  return prefix;
}

/** VLAN ids and ranges such as `10,20,30-40`. Null when the token is not a VLAN tag. */
export function vlanIds(tag: string): number[] | null {
  if (!tag.startsWith("vlan:")) return null;
  const body = tag.slice("vlan:".length);
  if (!body) return null;
  const ids: number[] = [];
  for (const part of body.split(",")) {
    const range = /^(\d+)-(\d+)$/.exec(part);
    const single = /^(\d+)$/.exec(part);
    if (range?.[1] && range[2]) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      if (!vlanNumber(start) || !vlanNumber(end) || start > end) return null;
      for (let id = start; id <= end; id += 1) ids.push(id);
    } else if (single?.[1]) {
      const id = Number(single[1]);
      if (!vlanNumber(id)) return null;
      ids.push(id);
    } else return null;
  }
  return ids.length > 0 ? ids : null;
}

function vlanNumber(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= 4094;
}

function numberEdges(edges: readonly { from: string; to: string }[]): { from: string; to: string; n: number }[] {
  const seen = new Map<string, number>();
  return edges.map((edge) => {
    const pair = `${edge.from}>${edge.to}`;
    const n = seen.get(pair) ?? 0;
    seen.set(pair, n + 1);
    return { from: edge.from, to: edge.to, n };
  });
}

/**
 * Encode a document ID for a tag token. Tag tokens end at white space, so
 * white space and `%` are written as `%XX`. Every other character stays.
 */
export function encodeTagValue(value: string): string {
  return value.trim().replace(/[%\s]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
}

/** Undo {@link encodeTagValue}. A `%` that does not start two hex digits stays as it is. */
export function decodeTagValue(value: string): string {
  return value.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/** `cable:<Cable ID>` for a cable map run or trunk. */
export function cableTag(id: string): string {
  return `cable:${encodeTagValue(id)}`;
}

/** `circuit:<Circuit ID>` for a circuit inventory row. */
export function circuitTag(id: string): string {
  return `circuit:${encodeTagValue(id)}`;
}

/** `device:<name>` for a rack elevation device. */
export function deviceTag(name: string): string {
  return `device:${encodeTagValue(name)}`;
}

/** The Cable ID in a `cable:` tag, decoded. Null when the token is not a cable tag. */
export function cableTagId(tag: string): string | null {
  return prefixedTagValue(tag, "cable:");
}

/** The circuit ID in a `circuit:` tag, decoded. Null when the token is not a circuit tag. */
export function circuitTagId(tag: string): string | null {
  return prefixedTagValue(tag, "circuit:");
}

/** The device name in a `device:` tag, decoded. Null when the token is not a device tag. */
export function deviceTagId(tag: string): string | null {
  return prefixedTagValue(tag, "device:");
}

function prefixedTagValue(tag: string, prefix: string): string | null {
  if (!tag.startsWith(prefix) || /\s/.test(tag)) return null;
  const value = decodeTagValue(tag.slice(prefix.length)).trim();
  return value ? value : null;
}
