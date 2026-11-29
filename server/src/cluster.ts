/**
 * Suggest flowchart groups, then write ordinary subgraphs only for the ones
 * the person accepts.
 *
 * Each ungrouped node is offered once. Site is tried first, then tier
 * (core, distribution, access), then zone or VLAN, then a shared name prefix.
 * A signal needs two nodes before it becomes a proposal. A node that is
 * already inside a subgraph stays there. A proposal whose title matches a
 * top-level subgraph adds the new nodes to that subgraph instead of creating
 * a second one.
 */

import { parseElementTags, vlanIds } from "./diagramLayers.js";
import { readFlowchart } from "./diagramDiff.js";

export type ClusterSignal = "site" | "tier" | "zone" | "name";

export type ClusterProposal = {
  id: string;
  signal: ClusterSignal;
  title: string;
  nodeIds: string[];
  labels: string[];
  reason: string;
};

export type ClusterSuggestion = {
  flowchart: boolean;
  proposals: ClusterProposal[];
  alreadyGrouped: number;
  note: string;
};

export type ClusterSkip = {
  id: string;
  reason: string;
};

export type ClusterApplyResult = {
  source: string;
  accepted: string[];
  skipped: ClusterSkip[];
};

const NESTED_TITLE_REASON =
  "A nested subgraph already uses that title, so those nodes were left where they are.";

type Member = {
  id: string;
  label: string;
};

const TIER_WORDS = new Set(["core", "dist", "distribution", "access", "site", "zone", "vlan"]);

function tierOf(text: string): string | null {
  const value = text.toLowerCase();
  if (/\bcore\b/.test(value)) return "Core";
  if (/\b(?:distribution|dist)\b/.test(value)) return "Distribution";
  if (/\baccess\b/.test(value)) return "Access";
  return null;
}

function labelToken(label: string, word: "site" | "zone" | "vlan"): string | null {
  const match = new RegExp(`\\b${word}[:\\s-]+([A-Za-z0-9][\\w-]*)`, "i").exec(label);
  return match?.[1] ?? null;
}

function siteOf(member: Member, tags: string[]): string | null {
  for (const tag of tags) {
    if (tag.startsWith("site:") && tag.length > "site:".length) return tag.slice("site:".length);
  }
  return labelToken(member.label, "site");
}

function zoneOf(member: Member, tags: string[]): string | null {
  for (const tag of tags) {
    if (tag.startsWith("zone:") && tag.length > "zone:".length && !/\s/.test(tag)) return tag.slice("zone:".length);
  }
  const fromLabel = labelToken(member.label, "zone");
  if (fromLabel) return fromLabel;
  for (const tag of tags) {
    const ids = vlanIds(tag);
    if (ids && ids.length > 0) return `VLAN ${ids[0]}`;
  }
  const vlan = /\bvlan[:\s-]*(\d+)\b/i.exec(member.label);
  if (vlan?.[1]) return `VLAN ${vlan[1]}`;
  return null;
}

function namePrefix(id: string): string | null {
  const match = /^([A-Za-z][\w]*?)[-_]/.exec(id);
  const prefix = match?.[1] ?? "";
  if (prefix.length < 2) return null;
  if (TIER_WORDS.has(prefix.toLowerCase())) return null;
  return prefix;
}

function proposalId(signal: ClusterSignal, title: string): string {
  return `${signal}:${title}`;
}

const REASONS: Record<ClusterSignal, string> = {
  site: "Same site.",
  tier: "Same tier: core, distribution, or access.",
  zone: "Same zone or VLAN.",
  name: "Same name prefix.",
};

function groupBy(
  members: Member[],
  signal: ClusterSignal,
  titleOf: (member: Member) => string | null,
): { proposals: ClusterProposal[]; rest: Member[] } {
  const buckets = new Map<string, Member[]>();
  for (const member of members) {
    const title = titleOf(member);
    if (!title) continue;
    const list = buckets.get(title) ?? [];
    list.push(member);
    buckets.set(title, list);
  }
  const taken = new Set<string>();
  const proposals: ClusterProposal[] = [];
  for (const [title, group] of [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (group.length < 2) continue;
    for (const member of group) taken.add(member.id);
    proposals.push({
      id: proposalId(signal, title),
      signal,
      title,
      nodeIds: group.map((member) => member.id),
      labels: group.map((member) => member.label),
      reason: REASONS[signal],
    });
  }
  return { proposals, rest: members.filter((member) => !taken.has(member.id)) };
}

export function suggestClusters(source: string): ClusterSuggestion {
  const outline = readFlowchart(source);
  if (!outline) {
    return {
      flowchart: false,
      proposals: [],
      alreadyGrouped: 0,
      note: "Suggest groups works on a flowchart. This diagram is a different type, so nothing was changed.",
    };
  }
  const tags = parseElementTags(source);
  const already = outline.members.filter((member) => member.subgraphIds.length > 0);
  let rest: Member[] = outline.members
    .filter((member) => member.subgraphIds.length === 0)
    .map((member) => ({ id: member.id, label: member.label }));
  const proposals: ClusterProposal[] = [];
  const site = groupBy(rest, "site", (member) => siteOf(member, tags.nodes.get(member.id) ?? []));
  proposals.push(...site.proposals);
  rest = site.rest;
  const tier = groupBy(rest, "tier", (member) => tierOf(`${member.label} ${member.id}`));
  proposals.push(...tier.proposals);
  rest = tier.rest;
  const zone = groupBy(rest, "zone", (member) => zoneOf(member, tags.nodes.get(member.id) ?? []));
  proposals.push(...zone.proposals);
  rest = zone.rest;
  const name = groupBy(rest, "name", (member) => namePrefix(member.id));
  proposals.push(...name.proposals);
  const groupedNote =
    already.length === 0
      ? ""
      : ` ${already.length} ${already.length === 1 ? "node is" : "nodes are"} already in a subgraph and ${already.length === 1 ? "was" : "were"} left there.`;
  const note =
    proposals.length === 0
      ? `No groups to suggest.${groupedNote} Nothing was written.`
      : `Each node is suggested once. Site comes before tier, then zone or VLAN, then a shared name prefix. Nothing is written until you accept.${groupedNote}`;
  return { flowchart: true, proposals, alreadyGrouped: already.length, note };
}

function mermaidLabel(value: string): string {
  return value
    .replaceAll("#", "#35;")
    .replaceAll("\\", "#92;")
    .replaceAll('"', "#quot;")
    .replaceAll("[", "#91;")
    .replaceAll("]", "#93;")
    .replaceAll("<", "#lt;")
    .replaceAll(">", "#gt;")
    .replaceAll("&", "#amp;");
}

function subgraphTitle(header: string): string {
  const rest = header.trim().replace(/;$/, "").trim();
  const quoted = /^"([^"]*)"\s*$/.exec(rest);
  if (quoted) return (quoted[1] ?? "").trim() || "group";
  const id = /^([A-Za-z_][\w-]*)\s*(.*)$/.exec(rest);
  if (!id?.[1]) return rest || "group";
  const tail = (id[2] ?? "").trim();
  if (!tail) return id[1];
  const bracket = /^(?:\["([^"]*)"\]|\[([^\]]*)\]|\("([^"]*)"\)|\(([^)]*)\))$/.exec(tail);
  const inner = bracket?.[1] ?? bracket?.[2] ?? bracket?.[3] ?? bracket?.[4];
  return (inner ?? id[1]).trim() || id[1];
}

type Span = { start: number; end: number; title: string; lines: string[] };

function topLevelSpans(lines: string[], from: number): Span[] {
  const spans: Span[] = [];
  let depth = 0;
  let start = -1;
  let title = "";
  for (let index = from; index < lines.length; index += 1) {
    const trimmed = lines[index]?.trim() ?? "";
    if (/^subgraph\b/i.test(trimmed)) {
      if (depth === 0) {
        start = index;
        title = subgraphTitle(trimmed.replace(/^subgraph\b/i, ""));
      }
      depth += 1;
      continue;
    }
    if (/^end\s*$/i.test(trimmed) && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        spans.push({ start, end: index, title, lines: lines.slice(start, index + 1) });
        start = -1;
      }
    }
  }
  return spans;
}

function bodyStart(lines: string[]): number {
  if ((lines[0] ?? "").replace(/^\uFEFF/, "") !== "---") return 0;
  for (let index = 1; index < lines.length; index += 1) {
    if ((lines[index] ?? "").trim() === "---") return index + 1;
  }
  return 0;
}

function directionIndex(lines: string[], from: number): number {
  for (let index = from; index < lines.length; index += 1) {
    if (/^\s*(?:flowchart(?:-elk)?|graph)\b/i.test(lines[index] ?? "")) return index;
  }
  return from;
}

function freshId(title: string, used: Set<string>): string {
  const stem = title.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "group";
  let id = `g_${stem}`;
  if (/^[0-9]/.test(id.slice(2))) id = `g_${stem}`;
  let next = id;
  let n = 2;
  while (used.has(next.toLowerCase())) {
    next = `${id}_${n}`;
    n += 1;
  }
  used.add(next.toLowerCase());
  return next;
}

function nodeLines(proposal: ClusterProposal, indent: string): string[] {
  return proposal.nodeIds.map((id, index) => {
    const label = proposal.labels[index] || id;
    return `${indent}${id}["${mermaidLabel(label)}"]`;
  });
}

function withMembers(span: Span, proposal: ClusterProposal): string[] {
  const header = span.lines[0] ?? "";
  const indent = `${/^\s*/.exec(header)?.[0] ?? ""}  `;
  const present = new Set(
    span.lines
      .map((line) => /^\s*([A-Za-z_][\w-]*)\b/.exec(line.trim())?.[1] ?? "")
      .filter(Boolean),
  );
  const added = nodeLines(proposal, indent).filter((line) => {
    const id = /^\s*([A-Za-z_][\w-]*)/.exec(line)?.[1] ?? "";
    return id && !present.has(id);
  });
  const end = span.lines[span.lines.length - 1] ?? "end";
  return [...span.lines.slice(0, -1), ...added, end];
}

function newBlock(proposal: ClusterProposal, used: Set<string>): string[] {
  const id = freshId(proposal.title, used);
  return [`  subgraph ${id}["${mermaidLabel(proposal.title)}"]`, ...nodeLines(proposal, "    "), "  end"];
}

export function applyClusters(source: string, acceptIds: readonly string[]): ClusterApplyResult {
  if (acceptIds.length === 0) return { source, accepted: [], skipped: [] };
  const suggestion = suggestClusters(source);
  if (!suggestion.flowchart) {
    return {
      source,
      accepted: [],
      skipped: acceptIds.map((id) => ({ id, reason: suggestion.note })),
    };
  }
  const wanted = new Set(acceptIds);
  const chosen = suggestion.proposals.filter((proposal) => wanted.has(proposal.id));
  const unknown = acceptIds.filter((id) => !suggestion.proposals.some((proposal) => proposal.id === id));
  if (chosen.length === 0) {
    return {
      source,
      accepted: [],
      skipped: unknown.map((id) => ({ id, reason: "That group is not in the preview." })),
    };
  }
  const ended = /\n$/.test(source);
  const lines = source.split(/\r?\n/);
  const start = bodyStart(lines);
  const spans = topLevelSpans(lines, start);
  const used = new Set<string>();
  for (const line of lines) {
    const id = /^\s*(?:subgraph\s+)?([A-Za-z_][\w-]*)\b/.exec(line)?.[1];
    if (id) used.add(id.toLowerCase());
  }
  const outline = readFlowchart(source);
  const moved = new Set<number>();
  const blocks: string[][] = [];
  const fresh: ClusterProposal[] = [];
  const skipped: ClusterSkip[] = unknown.map((id) => ({ id, reason: "That group is not in the preview." }));
  const accepted: string[] = [];
  for (const proposal of chosen) {
    const span = spans.find((item) => item.title.toLowerCase() === proposal.title.toLowerCase() && !moved.has(item.start));
    if (span) {
      moved.add(span.start);
      blocks.push(withMembers(span, proposal));
      accepted.push(proposal.id);
      continue;
    }
    const nested = outline?.subgraphs.some(
      (item) => !item.topLevel && item.title.toLowerCase() === proposal.title.toLowerCase(),
    );
    if (nested) {
      skipped.push({ id: proposal.id, reason: NESTED_TITLE_REASON });
      continue;
    }
    fresh.push(proposal);
    accepted.push(proposal.id);
  }
  const kept: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const span = spans.find((item) => item.start === index && moved.has(item.start));
    if (span) {
      index = span.end;
      continue;
    }
    kept.push(lines[index] ?? "");
  }
  for (const proposal of fresh) blocks.push(newBlock(proposal, used));
  if (blocks.length === 0) return { source, accepted: [], skipped };
  const at = directionIndex(kept, bodyStart(kept));
  const inserted = blocks.flatMap((block) => ["", ...block]);
  kept.splice(at + 1, 0, ...inserted);
  let next = kept.join("\n");
  if (ended && !next.endsWith("\n")) next += "\n";
  return { source: next, accepted, skipped };
}
