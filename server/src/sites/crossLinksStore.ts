/**
 * Links the documents of a site package to each other, on disk. This is the
 * one place where a package changes a document, and only the links a person or
 * a caller chose. Each write keeps a revision.
 */
import { tryWrite } from "../libraryWrites.js";
import { linkedDataDiagnostics, linkedUse, loadLinkedDocs } from "../linkedDataLint.js";
import { readLinkedDoc } from "../linkedDocLoader.js";
import { httpFail } from "../storage.js";
import { checkToolDocument } from "../toolDocuments.js";
import type { FindSource } from "../valueFind.js";
import { crossLinked, siteCrossLinks, withCrossLinks, type LinkPair, type SiteLinkResult } from "./crossLinks.js";
import { MAX_SITE_LINKS, isSitePath, linkName, normalizeSite, sameSitePath, siteLinkKind, type SiteDocument } from "./model.js";
import { loadSiteLinks } from "./overview.js";
import type { LoadedLink, SiteContent } from "./page.js";
import { readSite } from "./store.js";

function readPairs(value: unknown): LinkPair[] {
  if (!Array.isArray(value) || value.length === 0) throw httpFail(400, "links must be a list of from and to paths", "invalid");
  if (value.length > MAX_SITE_LINKS) throw httpFail(400, `Link ${MAX_SITE_LINKS} pairs or fewer at a time.`, "invalid");
  return value.map((item) => {
    const { from, to } = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    if (typeof from !== "string" || typeof to !== "string" || !from || !to) throw httpFail(400, "Each link needs from and to paths.", "invalid");
    return { from, to };
  });
}

/** What a link can be saved in, and what it can lead to. */
function canLink(from: string, to: string): boolean {
  const source = siteLinkKind(from);
  const target = siteLinkKind(to);
  if (source === "ipplans" || source === "cablemaps") return target === "racks";
  return source === "diagrams" && (target === "ipplans" || target === "cablemaps" || target === "circuits" || target === "racks");
}

function sourceOf(path: string, content: SiteContent): FindSource | null {
  switch (content.kind) {
    case "diagrams":
      return { kind: "diagram", path, name: path, source: content.source };
    case "cablemaps":
      return { kind: "cablemap", path, name: path, document: content.document };
    case "ipplans":
      return { kind: "ipplan", path, name: path, document: content.document };
    default:
      return null;
  }
}

async function problemCount(path: string, source: string | null): Promise<number> {
  if (source === null) return (await checkToolDocument(path)).warnings.length;
  const use = linkedUse(source);
  return linkedDataDiagnostics(use, await loadLinkedDocs(use, readLinkedDoc)).length;
}

async function linkDocuments(document: SiteDocument, value: unknown): Promise<SiteLinkResult> {
  const pairs = readPairs(value);
  const entries = await loadSiteLinks(document);
  const find = (path: string): LoadedLink => {
    const entry = entries.find((item) => sameSitePath(item.link.path, path));
    if (!entry) throw httpFail(400, `${path.slice(0, 200)} is not in this site package.`, "invalid");
    return entry;
  };
  const wanted = new Map<LoadedLink, LoadedLink[]>();
  for (const pair of pairs) {
    if (!canLink(pair.from, pair.to)) throw httpFail(400, `${pair.from.slice(0, 200)} cannot link ${pair.to.slice(0, 200)}.`, "invalid");
    const from = find(pair.from);
    const targets = wanted.get(from) ?? [];
    const to = find(pair.to);
    if (!targets.includes(to)) targets.push(to);
    wanted.set(from, targets);
  }

  const result: SiteLinkResult = { linked: [], skipped: [], problems: [] };
  const skip = (path: string, reason: string) => result.skipped.push({ path, reason });
  const check = new Map<string, { entry: LoadedLink; source: string | null }>();
  for (const [from, targets] of wanted) {
    const { path } = from.link;
    if (from.status !== "ok" || !from.content || !from.hash) {
      skip(path, from.message ?? "This file could not be read.");
      continue;
    }
    const content = from.content;
    const usable: string[] = [];
    for (const to of targets) {
      if (to.status !== "ok") skip(to.link.path, to.message ?? "This file could not be read.");
      else if (!crossLinked(content, to.link.path)) usable.push(to.link.path);
    }
    if (usable.length === 0) continue;
    const next = withCrossLinks(content, usable);
    const source = "content" in next ? sourceOf(path, next.content) : null;
    if ("problem" in next || !source) {
      skip(path, "problem" in next ? next.problem : "This type of document holds no links to others.");
      continue;
    }
    const outcome = await tryWrite(source, from.hash);
    if (outcome.status === "locked") skip(path, "Someone is editing it.");
    else if (outcome.status === "changed") skip(path, "It changed while this ran.");
    else if (outcome.status === "invalid") skip(path, `It could not be saved. ${outcome.message}`.trim());
    else {
      for (const to of usable) result.linked.push({ from: path, to });
      check.set(path, { entry: from, source: source.kind === "diagram" ? source.source : null });
      // A plan's link shows its problems on the rack elevation too.
      if (source.kind === "ipplan") for (const to of targets) if (usable.includes(to.link.path)) check.set(to.link.path, { entry: to, source: null });
    }
  }
  for (const [path, { entry, source }] of check) {
    const count = await problemCount(path, source);
    const name = entry.content && entry.content.kind !== "diagrams" ? entry.content.document.name : entry.content?.kind === "diagrams" ? entry.content.title : "";
    if (count > 0) result.problems.push({ path, name: name.trim() || linkName(path), count });
  }
  return result;
}

/** Link documents of the package in the editor, which can hold edits that are not saved yet. */
export async function linkPackageDocuments(value: unknown, links: unknown): Promise<SiteLinkResult> {
  const document = normalizeSite(value);
  if (!document) throw httpFail(400, "That site package is not valid.", "invalid");
  return linkDocuments(document, links);
}

/** Link documents of a saved package: the pairs in `links`, or every suggested link when `suggested` is true. */
export async function linkSiteDocuments(input: { path?: unknown; links?: unknown; suggested?: unknown }): Promise<SiteLinkResult> {
  const { path } = input;
  if (typeof path !== "string" || !path.trim()) throw httpFail(400, "path is required", "invalid");
  if (!isSitePath(path)) throw httpFail(400, "A site package path ends in .site.json.", "invalid");
  if (input.suggested === true && input.links != null) throw httpFail(400, "Send links or suggested, not both.", "invalid");
  const { document } = await readSite(path);
  if (input.suggested !== true) return linkDocuments(document, input.links);
  const links = siteCrossLinks(await loadSiteLinks(document)).filter((link) => link.suggested);
  return links.length > 0 ? linkDocuments(document, links.slice(0, MAX_SITE_LINKS)) : { linked: [], skipped: [], problems: [] };
}
