import type { DiagramDiff, FieldChange, TextRow } from "../diagramDiff.js";
import { SITE_DETAIL_SPECS, SITE_LINK_INFO, linkName, normalizeSite, siteLinkKind, type RowChoice, type SiteDocument, type SiteLink } from "./model.js";

function documentOf(text: string): SiteDocument | null {
  try {
    return normalizeSite(JSON.parse(text));
  } catch {
    return null;
  }
}

function plural(count: number, one: string): string {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

function includeText(rows: RowChoice | undefined): string {
  if (!rows) return "whole document";
  const parts = [
    rows.match.length > 0 ? `matching ${rows.match.join(", ")}` : "",
    rows.add.length > 0 ? `adding ${rows.add.map((pick) => pick.label || pick.id).join(", ")}` : "",
    rows.omit.length > 0 ? `leaving out ${rows.omit.map((pick) => pick.label || pick.id).join(", ")}` : "",
    rows.vlans.length > 0 ? `VLANs ${rows.vlans.map((pick) => pick.label || pick.id).join(", ")}` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `only rows ${parts.join("; ")}` : "no rows chosen";
}

function label(path: string): string {
  const kind = siteLinkKind(path);
  return kind ? `${linkName(path)} (${SITE_LINK_INFO[kind].one})` : path;
}

/** The document by name, then its path and what is included. */
function lineOf(link: SiteLink): string {
  return `${label(link.path)} | ${link.path} | ${includeText(link.rows)}`;
}

function brief(value: string): string {
  const flat = value.trim().replace(/\s+/g, " ");
  if (!flat) return "none";
  return `\`${flat.length > 60 ? `${flat.slice(0, 59)}…` : flat}\``;
}

function fieldRow(name: string, before: string, after: string): TextRow {
  const line = (value: string) => (value.trim() ? `${name}: ${value.replace(/\n/g, " ⏎ ")}` : null);
  return { kind: !before.trim() ? "add" : !after.trim() ? "remove" : "change", left: line(before), right: line(after), leftLine: null, rightLine: null };
}

/** Linked documents that were added, removed, or included differently, by name, plus the site details that changed. */
export function diffSiteText(fromText: string, toText: string): DiagramDiff {
  const fromDoc = documentOf(fromText);
  const toDoc = documentOf(toText);
  const fromLinks = new Map((fromDoc?.links ?? []).map((link) => [link.path.toLowerCase(), link]));
  const toLinks = new Map((toDoc?.links ?? []).map((link) => [link.path.toLowerCase(), link]));
  const rows: TextRow[] = [];
  const extras: string[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  [...new Set([...fromLinks.keys(), ...toLinks.keys()])].forEach((key, index) => {
    const before = fromLinks.get(key);
    const after = toLinks.get(key);
    const left = before ? lineOf(before) : null;
    const right = after ? lineOf(after) : null;
    const kind = left == null ? "add" : right == null ? "remove" : left === right ? "same" : "change";
    if (kind === "add") {
      added += 1;
      extras.push(`Added ${label(after!.path)}.`);
    } else if (kind === "remove") {
      removed += 1;
      extras.push(`Removed ${label(before!.path)}.`);
    } else if (kind === "change") {
      changed += 1;
      extras.push(`Changed what is included from ${label(after!.path)}: ${includeText(before!.rows)} to ${includeText(after!.rows)}.`);
    }
    rows.push({ kind, left, right, leftLine: left == null ? null : index + 1, rightLine: right == null ? null : index + 1 });
  });
  const frontMatter: FieldChange[] = [];
  if (fromDoc && toDoc) {
    const order = (doc: SiteDocument, other: Map<string, SiteLink>) => doc.links.map((link) => link.path.toLowerCase()).filter((path) => other.has(path));
    if (order(fromDoc, toLinks).join("\n") !== order(toDoc, fromLinks).join("\n")) {
      extras.push("Changed the order of the documents.");
      changed += 1;
      rows.push({ kind: "change", left: "order of the documents", right: "order of the documents, changed", leftLine: null, rightLine: null });
    }
    if (fromDoc.name !== toDoc.name) {
      extras.push(`Changed name from ${brief(fromDoc.name)} to ${brief(toDoc.name)}.`);
      rows.push(fieldRow("name", fromDoc.name, toDoc.name));
    }
    for (const spec of SITE_DETAIL_SPECS) {
      const before = fromDoc.fields[spec.id];
      const after = toDoc.fields[spec.id];
      if (before === after) continue;
      extras.push(`Changed ${spec.label} from ${brief(before)} to ${brief(after)}.`);
      frontMatter.push({ field: spec.label, from: before, to: after });
      rows.push(fieldRow(spec.label, before, after));
    }
  }
  const fromTags = (fromDoc?.tags ?? []).join(", ");
  const toTags = (toDoc?.tags ?? []).join(", ");
  if (fromTags !== toTags) {
    extras.push(`Changed tags from ${brief(fromTags)} to ${brief(toTags)}.`);
    frontMatter.push({ field: "tags", from: fromTags, to: toTags });
    rows.push(fieldRow("tags", fromTags, toTags));
  }
  const counts = [`${plural(added, "document")} added`, `${removed} removed`, `${changed} changed`];
  const summary = added + removed + changed === 0 && extras.length > 0 ? extras : [...counts, ...extras];
  return {
    semantic: false,
    diagramType: "site package",
    note: "Linked documents and site details",
    text: { unified: summary.join(", "), rows },
    frontMatter,
    nodes: { added: [], removed: [], changed: [] },
    edges: { added: [], removed: [], changed: [] },
    clicks: { added: [], removed: [], changed: [] },
    subgraphs: { added: [], removed: [], changed: [] },
    summary,
    counts: {
      nodesAdded: added,
      nodesRemoved: removed,
      nodesChanged: changed,
      edgesAdded: 0,
      edgesRemoved: 0,
      edgesChanged: 0,
      clicksAdded: 0,
      clicksRemoved: 0,
      clicksChanged: 0,
      frontMatter: frontMatter.length,
    },
    markdown: summary.join("\n"),
    visualSource: null,
    fromSource: fromText,
    toSource: toText,
  };
}
