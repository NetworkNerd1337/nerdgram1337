/**
 * Element tags and linked documents on a diagram, as text edits.
 *
 * A node or link carries tags on `%% nerdgram:tag <ref> <tag>…` lines. A
 * diagram names the documents it links in front matter lists:
 * `nerdgram.ipPlans`, `nerdgram.cableMaps`, `nerdgram.circuitInventories`,
 * and `nerdgram.rackElevations`. The editor's inspector chips and Link
 * dialogs, `/api/v1`, MCP, and the CLI all make their edits through these
 * functions, so a script writes the same bytes the editor would.
 *
 * This module makes no requests and runs in the browser and on the server.
 */
import { parseElementTags, parseTagRef } from "./diagramLayers.js";
import { flowchartStatements } from "./diagramLint.js";
import { applyDiagramPatch, parseDiagram, type DiagramPatch } from "./frontMatter.js";
import { linkSites } from "./labelEdits.js";
import type { LinkedDocumentKey } from "./linkedDocuments.js";
import { toolKindOfPath, type ToolKind } from "./toolKinds.js";

const TAG_LINE = /^(\s*)%%[ \t]+nerdgram:tag[ \t]+(\S+)((?:[ \t]+\S+)*)[ \t]*$/;

/** Longest tag the API accepts, in characters. */
export const MAX_TAG_LENGTH = 200;

/** The link key a ref stands for: `from>to` gains `#0`. A node id stays as it is. */
export function refKey(ref: string): string {
  if (!ref.includes(">")) return ref;
  return /#\d+$/.test(ref) ? ref : `${ref}#0`;
}

/** True when `ref` is a node id or a link ref, `from>to` with an optional `#n`. */
export function isTagRef(ref: string): boolean {
  return parseTagRef(ref) != null;
}

/** True when `tag` can sit on a tag line: no white space or control character, at most {@link MAX_TAG_LENGTH} characters. */
export function isTagToken(tag: string): boolean {
  // eslint-disable-next-line no-control-regex
  return tag.length > 0 && tag.length <= MAX_TAG_LENGTH && !/[\s\u0000-\u001f\u007f]/.test(tag);
}

/** A library path as front matter stores it: forward slashes, no leading slash. */
export function linkedPath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\/+/, "");
}

/** The tags one node or link carries, in file order. */
export function tagsForRef(source: string, ref: string): string[] {
  const tags = parseElementTags(source);
  return (ref.includes(">") ? tags.links.get(refKey(ref)) : tags.nodes.get(ref)) ?? [];
}

/**
 * Add tag tokens to nodes and links. `tokensFor` gets the tags a target
 * already carries and returns the tokens to add and how many values they
 * count as. A target that already has a tag line gets them on its first
 * line. A target with no line gets a new line after the last tag line, or at
 * the end. Every other line stays byte-for-byte.
 */
export function addTagTokens(
  source: string,
  refs: readonly string[],
  tokensFor: (current: readonly string[]) => { tokens: string[]; added: number },
): { source: string; added: number } {
  if (refs.length === 0) return { source, added: 0 };
  const breakText = source.includes("\r\n") ? "\r\n" : "\n";
  const lines = source.split(/\r?\n/);
  const existing = parseElementTags(source);
  let added = 0;
  let lastTagLine = -1;
  let indent: string | null = null;
  lines.forEach((line, index) => {
    const match = TAG_LINE.exec(line);
    if (!match) return;
    lastTagLine = index;
    if (indent == null) indent = match[1] ?? "";
  });
  const fresh: string[] = [];
  for (const ref of refs) {
    const key = refKey(ref);
    const current = (ref.includes(">") ? existing.links.get(key) : existing.nodes.get(key)) ?? [];
    const next = tokensFor(current);
    if (next.tokens.length === 0) continue;
    added += next.added;
    const lineIndex = lines.findIndex((line) => {
      const match = TAG_LINE.exec(line);
      return match?.[2] != null && refKey(match[2]) === key && (match[3] ?? "").trim() !== "";
    });
    if (lineIndex >= 0) {
      const line = lines[lineIndex] ?? "";
      lines[lineIndex] = `${line.replace(/[ \t]+$/, "")} ${next.tokens.join(" ")}`;
    } else {
      fresh.push(`${ref} ${next.tokens.join(" ")}`);
    }
  }
  if (fresh.length > 0) {
    const lead: string = indent ?? guessIndent(lines);
    const block = fresh.map((text) => `${lead}%% nerdgram:tag ${text}`);
    if (lastTagLine >= 0) lines.splice(lastTagLine + 1, 0, ...block);
    else {
      let end = lines.length;
      while (end > 0 && (lines[end - 1] ?? "").trim() === "") end -= 1;
      lines.splice(end, 0, ...block);
    }
  }
  return { source: lines.join(breakText), added };
}

function guessIndent(lines: readonly string[]): string {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index] ?? "";
    if (line.trim() === "" || line.trim() === "---") continue;
    return /^\s+/.exec(line)?.[0] ?? "";
  }
  return "";
}

/** Add tags to one element. A tag it already carries is skipped. */
export function addElementTags(source: string, ref: string, tags: readonly string[]): { source: string; added: number } {
  if (tags.length === 0) return { source, added: 0 };
  return addTagTokens(source, [ref], (current) => {
    const tokens = [...new Set(tags)].filter((tag) => !current.includes(tag));
    return { tokens, added: tokens.length };
  });
}

/**
 * Take one tag off one element, from every tag line for it. A line left with
 * no tags is removed. Every other line stays byte-for-byte.
 */
export function removeElementTag(source: string, ref: string, tag: string): { source: string; removed: number } {
  const key = refKey(ref);
  const breakText = source.includes("\r\n") ? "\r\n" : "\n";
  const out: string[] = [];
  let removed = 0;
  for (const line of source.split(/\r?\n/)) {
    const match = TAG_LINE.exec(line);
    if (!match?.[2] || refKey(match[2]) !== key) {
      out.push(line);
      continue;
    }
    const tokens = (match[3] ?? "").trim().split(/[ \t]+/).filter(Boolean);
    const kept = tokens.filter((token) => token !== tag);
    if (kept.length === tokens.length) {
      out.push(line);
      continue;
    }
    removed += tokens.length - kept.length;
    if (kept.length > 0) out.push(`${match[1] ?? ""}%% nerdgram:tag ${match[2]} ${kept.join(" ")}`);
  }
  return { source: removed > 0 ? out.join(breakText) : source, removed };
}

/** A node or link of the diagram and its tags. `found` is false for a tagged ref the diagram text does not draw. */
export type TagElement = {
  ref: string;
  kind: "node" | "link";
  /** A node's label text, or null when it has none. Always null for a link. */
  label: string | null;
  tags: string[];
  found: boolean;
};

/**
 * Every node, then every link, of a flowchart in diagram order, with its
 * tags. Links use `from>to#n`, numbered per directed pair as tag lines are.
 * A tagged ref the text does not draw comes last with `found: false`. A
 * diagram that is not a flowchart lists only its tagged refs.
 */
export function diagramTagElements(source: string): TagElement[] {
  const tags = parseElementTags(source);
  const statements = flowchartStatements(source) ?? [];
  const elements: TagElement[] = [];
  const nodes = new Map<string, TagElement>();
  for (const node of statements.flatMap((statement) => statement.groups.flat())) {
    const label = nodeLabel(source, node.shape);
    const known = nodes.get(node.id);
    if (known) {
      if (known.label == null && label != null) known.label = label;
      continue;
    }
    const element: TagElement = { ref: node.id, kind: "node", label, tags: tags.nodes.get(node.id) ?? [], found: true };
    nodes.set(node.id, element);
    elements.push(element);
  }
  const links = new Set<string>();
  for (const site of linkSites(statements)) {
    links.add(site.ref);
    elements.push({ ref: site.ref, kind: "link", label: null, tags: tags.links.get(site.ref) ?? [], found: true });
  }
  for (const [id, list] of tags.nodes) {
    if (!nodes.has(id)) elements.push({ ref: id, kind: "node", label: null, tags: list, found: false });
  }
  for (const [ref, list] of tags.links) {
    if (!links.has(ref)) elements.push({ ref, kind: "link", label: null, tags: list, found: false });
  }
  return elements;
}

function nodeLabel(source: string, shape: { labelFrom: number | null; labelTo: number | null } | null): string | null {
  if (!shape || shape.labelFrom == null || shape.labelTo == null) return null;
  let text = source.slice(shape.labelFrom, shape.labelTo).trim();
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) text = text.slice(1, -1);
  if (text.length >= 2 && text.startsWith("`") && text.endsWith("`")) text = text.slice(1, -1);
  text = text.replace(/<br\s*\/?>/gi, " ").replace(/\s+/g, " ").trim();
  return text || null;
}

/** The label setting each linked list turns off when its last document is unlinked. Rack elevations add no labels. */
export const LINKED_LABEL_KEYS: Readonly<Record<LinkedDocumentKey, "ipLabels" | "cableLabels" | "circuitLabels" | null>> = {
  ipPlans: "ipLabels",
  cableMaps: "cableLabels",
  circuitInventories: "circuitLabels",
  rackElevations: null,
};

const KEY_OF_KIND: Partial<Record<ToolKind, LinkedDocumentKey>> = {
  ipplans: "ipPlans",
  cablemaps: "cableMaps",
  circuits: "circuitInventories",
  racks: "rackElevations",
};

/** The front matter list a document goes in, by its extension. Null for a change runbook, a diagram, or any other file. */
export function linkedKeyOfPath(path: string): LinkedDocumentKey | null {
  const kind = toolKindOfPath(path);
  return kind ? KEY_OF_KIND[kind] ?? null : null;
}

/** The documents a diagram links, by list, as front matter stores them. */
export function linkedDocumentLists(source: string): Record<LinkedDocumentKey, string[]> {
  const parsed = parseDiagram(source);
  return {
    ipPlans: parsed.ipPlans.map(linkedPath),
    cableMaps: parsed.cableMaps.map(linkedPath),
    circuitInventories: parsed.circuitInventories.map(linkedPath),
    rackElevations: parsed.rackElevations.map(linkedPath),
  };
}

/** Link a document and turn layers on, in one front matter write. A document already linked only turns layers on. */
export function linkDocumentInSource(source: string, key: LinkedDocumentKey, path: string): string {
  const parsed = parseDiagram(source);
  const wanted = linkedPath(path);
  const linked = parsed[key].map(linkedPath);
  const patch: DiagramPatch = {};
  if (!linked.includes(wanted)) patch[key] = [...linked, wanted];
  if (parsed.layers !== true) patch.layers = true;
  if (Object.keys(patch).length === 0) return source;
  const next = applyDiagramPatch(source, patch);
  return next.ok ? next.source : source;
}

/** Drop one document from its front matter list. The tags stay. The last document of a list also turns its labels off. */
export function unlinkDocumentInSource(source: string, key: LinkedDocumentKey, path: string): string {
  const wanted = linkedPath(path);
  const linked = parseDiagram(source)[key].map(linkedPath).filter((item) => item !== wanted);
  const labels = LINKED_LABEL_KEYS[key];
  const patch: DiagramPatch = linked.length > 0 ? { [key]: linked } : labels ? { [key]: null, [labels]: null } : { [key]: null };
  const next = applyDiagramPatch(source, patch);
  return next.ok ? next.source : source;
}
