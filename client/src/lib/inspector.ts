/**
 * The editor inspector: which node or link a preview click lands on, and the
 * small text edits its tag chips make. These helpers make no requests.
 */
import { parseElementTags } from "../../../server/src/diagramLayers.ts";
import type { PathDocument } from "../../../server/src/diagramInspect.ts";
import { addTagTokens, refKey, type TagTarget } from "./ipPlanLink";
import type { LinkedDocState } from "./linkedDocs";
import { clearPreviewClass, previewEdge, previewEdgeLabel, previewNode } from "./previewMarks";

const TAG_LINE = /^(\s*)%%[ \t]+nerdgram:tag[ \t]+(\S+)((?:[ \t]+\S+)*)[ \t]*$/;
const LINK_REF = /^(.+)>(.+)#(\d+)$/;

/** The class that outlines the inspected element in the preview. */
export const INSPECTED_CLASS = "is-inspected";

function linkParts(ref: string): { from: string; to: string; n: number } | null {
  const match = LINK_REF.exec(refKey(ref));
  if (!match) return null;
  return { from: match[1] ?? "", to: match[2] ?? "", n: Number(match[3]) };
}

/** The preview elements that draw one node or link. A link has its path and, when it has one, its label. */
export function previewElements(root: ParentNode, target: Pick<TagTarget, "ref" | "kind">): Element[] {
  if (target.kind === "node") {
    const node = previewNode(root, target.ref);
    return node ? [node] : [];
  }
  const parts = linkParts(target.ref);
  if (!parts) return [];
  return [previewEdge(root, parts.from, parts.to, parts.n), previewEdgeLabel(root, parts.from, parts.to, parts.n)].filter(
    (element): element is Element => element != null,
  );
}

/** The node or link a click landed on, or null for the empty canvas. Nodes win over links. */
export function hitTarget(root: ParentNode, clicked: EventTarget | null, targets: readonly TagTarget[]): TagTarget | null {
  if (!clicked || typeof (clicked as Node).nodeType !== "number") return null;
  const node = clicked as Node;
  for (const kind of ["node", "link"] as const) {
    for (const target of targets) {
      if (target.kind !== kind) continue;
      if (previewElements(root, target).some((element) => element === node || element.contains(node))) return target;
    }
  }
  return null;
}

/** Outline one element in the preview, or clear the outline with null. */
export function markInspected(root: ParentNode, target: Pick<TagTarget, "ref" | "kind"> | null): void {
  clearPreviewClass(root, INSPECTED_CLASS);
  if (!target) return;
  for (const element of previewElements(root, target)) element.classList.add(INSPECTED_CLASS);
}

/** The tags one node or link carries, in file order. */
export function elementTags(source: string, target: Pick<TagTarget, "ref" | "kind">): string[] {
  const tags = parseElementTags(source);
  return (target.kind === "node" ? tags.nodes.get(target.ref) : tags.links.get(refKey(target.ref))) ?? [];
}

/** Every tag in the diagram that this element does not carry yet, plus `l1`, `l2`, and `l3`, sorted. */
export function tagSuggestionsFor(source: string, current: readonly string[]): string[] {
  const all = parseElementTags(source);
  const found = new Set<string>(["l1", "l2", "l3"]);
  for (const list of [...all.nodes.values(), ...all.links.values()]) for (const tag of list) found.add(tag);
  for (const tag of current) found.delete(tag);
  return [...found].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Tag tokens typed in a box: split at white space, without empties or repeats. */
export function parseTagInput(value: string): string[] {
  return [...new Set(value.split(/\s+/).filter(Boolean))];
}

/** Add tags to one element. A tag it already carries is skipped. */
export function addElementTags(source: string, ref: string, tags: readonly string[]): { source: string; added: number } {
  if (tags.length === 0) return { source, added: 0 };
  return addTagTokens(source, [ref], (current) => {
    const tokens = tags.filter((tag) => !current.includes(tag));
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

/** Character range of the element's first tag line, for Show in code. Null when it has none. */
export function tagLineRange(source: string, ref: string): { from: number; to: number } | null {
  const key = refKey(ref);
  let offset = 0;
  for (const line of source.split(/(?<=\n)/)) {
    const text = line.replace(/\r?\n$/, "");
    const match = TAG_LINE.exec(text);
    if (match?.[2] && refKey(match[2]) === key) {
      const start = offset + (match[1] ?? "").length;
      return { from: start, to: offset + text.length };
    }
    offset += line.length;
  }
  return null;
}

/** A heading for the element: a node's label, or a link's two end labels. */
export function inspectorHeading(target: TagTarget, targets: readonly TagTarget[]): string {
  if (target.kind === "node") return nodeName(target.ref, targets);
  const parts = linkParts(target.ref);
  if (!parts) return target.label;
  const extra = parts.n > 0 ? ` (link ${parts.n + 1})` : "";
  return `${nodeName(parts.from, targets)} → ${nodeName(parts.to, targets)}${extra}`;
}

function nodeName(id: string, targets: readonly TagTarget[]): string {
  const node = targets.find((target) => target.kind === "node" && target.ref === id);
  if (!node) return id;
  const suffix = ` (${id})`;
  return node.label.endsWith(suffix) ? node.label.slice(0, -suffix.length) : node.label;
}

/** Linked documents that have loaded, with their paths, for the inspector. */
export function readyPathDocuments<T>(docs: readonly LinkedDocState<T>[]): PathDocument<T>[] {
  return docs.flatMap((doc) => (doc.status === "ready" ? [{ path: doc.path, document: doc.document }] : []));
}
