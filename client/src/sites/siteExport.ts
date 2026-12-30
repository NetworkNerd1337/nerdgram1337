/**
 * Makes the archive of a site package in the browser: reads the saved
 * documents, draws the copies, writes `index.html` and `manifest.json`, and
 * packs them. Nothing in the library is changed. The server uses the same
 * code, in its own browser, for the API, the CLI, and MCP.
 */
import { archiveNames, archiveStem, buildArchive, type ArchiveFile, type ArchiveFormat } from "../../../server/src/sites/archive.ts";
import { parseSiteContent, siteContentText } from "../../../server/src/sites/content.ts";
import { linkName, SITE_LINK_INFO, siteLinkKind, type SiteDocument, type SiteLinkKind } from "../../../server/src/sites/model.ts";
import {
  includedContent,
  linkedRackPaths,
  linksOutside,
  sitePage,
  type LoadedLink,
  type SiteContent,
  type SiteItem,
} from "../../../server/src/sites/page.ts";
import { parseDiagram } from "../lib/frontMatter";
import { inspectMermaid } from "../lib/mermaidRender";
import { siteCopies, type LabelLookup } from "./copies";
import { siteIndexHtml, type IndexDocument, type IndexFile } from "./siteIndex";

export type SavedFile = { bytes: Uint8Array<ArrayBuffer>; mtimeMs: number };

/** Where the saved files come from: this server's routes, or the test's memory. */
export type SiteFiles = {
  /** The saved bytes, or null when nothing is at the path. */
  original: (path: string, signal?: AbortSignal) => Promise<SavedFile | null>;
  /** The data files a generated diagram was made from. */
  companions: (path: string, signal?: AbortSignal) => Promise<string[]>;
  companion: (diagram: string, path: string, signal?: AbortSignal) => Promise<SavedFile | null>;
};

export type PreparedLink = LoadedLink & { bytes?: Uint8Array<ArrayBuffer>; drawError?: string; companions: string[] };

export type PreparedSite = {
  document: SiteDocument;
  entries: PreparedLink[];
  /** The page's entry for each document, in the same order. */
  items: SiteItem[];
  outside: ReturnType<typeof linksOutside>;
};

/** Name a step. `share` is how much of all the work is done, from 0 to 1. */
export type ExportStep = (label: string, share: number) => void;

export type SiteExportOptions = {
  format: ArchiveFormat;
  /** Put the NerdGram files beside the copies. */
  originals: boolean;
  /** Include the data files of generated diagrams. */
  companions: boolean;
  /** This release, for the manifest. */
  release: string;
};

export type SiteExportResult = {
  fileName: string;
  parts: Uint8Array<ArrayBuffer>[];
  /** Entry names in the archive, for tests and the API. */
  files: string[];
  problems: { path: string; message: string }[];
};

function drawMessage(error: unknown): string {
  // The first line says what is wrong. The lines after it quote the source.
  const text = (error instanceof Error ? error.message : String(error)).trim().split("\n")[0]!.replace(/\s+/g, " ").trim();
  return text.length > 200 ? `${text.slice(0, 199)}…` : text || "This diagram could not be drawn.";
}

async function prepareLink(document: SiteDocument, index: number, files: SiteFiles, signal?: AbortSignal): Promise<PreparedLink> {
  const link = document.links[index]!;
  const kind = siteLinkKind(link.path)!;
  let saved: SavedFile | null;
  try {
    saved = await files.original(link.path, signal);
  } catch (error) {
    signal?.throwIfAborted();
    return { link, kind, status: "invalid", message: drawMessage(error), companions: [] };
  }
  if (!saved) return { link, kind, status: "missing", message: "This document is not in the library.", companions: [] };
  const content = parseSiteContent(kind, new TextDecoder().decode(saved.bytes));
  if (!content) return { link, kind, status: "invalid", message: `This file is not a valid ${SITE_LINK_INFO[kind].one}.`, companions: [] };
  const entry: PreparedLink = { link, kind, status: "ok", content, bytes: saved.bytes, mtimeMs: saved.mtimeMs, companions: [] };
  if (content.kind === "diagrams") {
    entry.companions = await files.companions(link.path, signal);
    const inspected = await inspectMermaid(content.source);
    if (!inspected.ok) entry.drawError = drawMessage(inspected.error);
  }
  return entry;
}

/** Read and check every linked document. Export shows the result before it starts. */
export async function prepareSite(document: SiteDocument, files: SiteFiles, options: { signal?: AbortSignal; onStep?: ExportStep } = {}): Promise<PreparedSite> {
  const entries: PreparedLink[] = [];
  for (let index = 0; index < document.links.length; index += 1) {
    options.signal?.throwIfAborted();
    options.onStep?.(`Reading ${linkName(document.links[index]!.path)}`, index / document.links.length);
    entries.push(await prepareLink(document, index, files, options.signal));
  }
  return { document, entries, items: sitePage(document, entries, { cap: 0 }).items, outside: linksOutside(entries) };
}

/** The documents a diagram's labels read. One in the package is used as the package includes it. */
async function labelLookup(
  content: SiteContent,
  included: ReadonlyMap<string, SiteContent>,
  read: (path: string) => Promise<SiteContent | null>,
): Promise<LabelLookup> {
  const found: LabelLookup = { ipPlans: [], cableMaps: [], circuitInventories: [] };
  if (content.kind !== "diagrams") return found;
  const parsed = parseDiagram(content.source);
  const each = async (paths: readonly string[], keep: (value: SiteContent) => void) => {
    for (const path of paths) {
      const value = included.get(path.toLowerCase()) ?? (await read(path));
      if (value) keep(value);
    }
  };
  if (parsed.ipLabels) await each(parsed.ipPlans, (value) => value.kind === "ipplans" && found.ipPlans.push(value.document));
  if (parsed.cableLabels) await each(parsed.cableMaps, (value) => value.kind === "cablemaps" && found.cableMaps.push(value.document));
  if (parsed.circuitLabels) await each(parsed.circuitInventories, (value) => value.kind === "circuits" && found.circuitInventories.push(value.document));
  return found;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

/** Draw every copy and pack the archive. Aborting leaves nothing behind. */
export async function buildSiteExport(
  document: SiteDocument,
  sitePath: string,
  files: SiteFiles,
  options: SiteExportOptions,
  control: { signal?: AbortSignal; onStep?: ExportStep; now?: Date } = {},
): Promise<SiteExportResult> {
  const { signal, onStep } = control;
  const now = control.now ?? new Date();
  const stamp = now.getTime();
  const { entries } = await prepareSite(document, files, { signal, onStep: (label, share) => onStep?.(label, share * 0.15) });
  const usable = entries.filter((entry) => entry.status === "ok");
  const racks = linkedRackPaths(document);
  const included = new Map<string, SiteContent>();
  for (const entry of usable) included.set(entry.link.path.toLowerCase(), includedContent(entry, racks)!);
  const siteTitle = document.fields.siteName.trim() || document.name.trim();
  const top = archiveStem(siteTitle);
  const names = archiveNames();
  names.take("index.html", ".html");
  names.take("manifest.json", ".json");

  // Originals take their names first, so links between them still work and no copy can move one.
  const originalNames = new Map<string, string>();
  const dataNames = new Map<string, string>();
  for (const entry of usable) originalNames.set(entry.link.path, names.take(`documents/${entry.link.path}`, SITE_LINK_INFO[entry.kind].ext));
  if (options.companions) {
    for (const entry of usable) {
      for (const path of entry.companions) {
        if (!dataNames.has(path)) dataNames.set(path, names.take(`documents/${path}`, /\.[^./]+$/.exec(path)?.[0] ?? ""));
      }
    }
  }

  const out: ArchiveFile[] = [];
  const problems: SiteExportResult["problems"] = entries
    .filter((entry) => entry.status !== "ok")
    .map((entry) => ({ path: entry.link.path, message: entry.message ?? "This document could not be read." }));
  const documents: IndexDocument[] = [];
  const manifest: Record<string, unknown>[] = [];
  const otherReads = new Map<string, Promise<SiteContent | null>>();
  const readOther = (path: string) => {
    const kind = siteLinkKind(path);
    const key = path.toLowerCase();
    const read =
      otherReads.get(key) ??
      (kind
        ? files.original(path, signal).then(
            (saved) => saved && parseSiteContent(kind, new TextDecoder().decode(saved.bytes)),
            () => null,
          )
        : Promise.resolve(null));
    otherReads.set(key, read);
    return read;
  };
  const items = new Map(sitePage(document, entries, { now }).items.map((item) => [item.path, item]));

  for (const [index, entry] of usable.entries()) {
    signal?.throwIfAborted();
    const content = included.get(entry.link.path.toLowerCase())!;
    const item = items.get(entry.link.path)!;
    onStep?.(`Making copies of ${item.name}`, 0.15 + (0.75 * index) / usable.length);
    // Give the page a moment to draw the step and take a Cancel.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const original = originalNames.get(entry.link.path)!;
    const stem = original.slice(0, -SITE_LINK_INFO[entry.kind].ext.length);
    const listed: IndexFile[] = [];
    let problem = "";
    try {
      const copies = await siteCopies(content, item.name, await labelLookup(content, included, readOther));
      signal?.throwIfAborted();
      for (const copy of copies) {
        const path = names.take(`${stem}${copy.suffix}`, copy.suffix);
        out.push({ path, bytes: copy.bytes, mtimeMs: stamp });
        listed.push({ path, label: copy.label, role: "copy", format: copy.format });
      }
    } catch (error) {
      signal?.throwIfAborted();
      problem = entry.drawError ?? drawMessage(error);
      problems.push({ path: entry.link.path, message: problem });
    }
    if (options.originals) {
      const bytes = entry.link.rows ? new TextEncoder().encode(siteContentText(content)) : entry.bytes!;
      out.push({ path: original, bytes, mtimeMs: entry.mtimeMs ?? stamp });
      listed.push({ path: original, label: "NerdGram file", role: "original", format: SITE_LINK_INFO[entry.kind].ext });
    }
    if (options.companions) {
      for (const path of entry.companions) {
        const name = dataNames.get(path)!;
        const saved = await files.companion(entry.link.path, path, signal).catch(() => null);
        if (!saved) continue;
        const held = out.find((file) => file.path === name);
        if (!held) out.push({ path: name, bytes: saved.bytes, mtimeMs: saved.mtimeMs });
        if (!held || sameBytes(held.bytes, saved.bytes)) listed.push({ path: name, label: path.split("/").pop() ?? path, role: "data", format: "Data" });
      }
    }
    const partial = entry.link.rows ? { circuits: "circuits", ipplans: "subnets" }[entry.kind as "circuits" | "ipplans"] : undefined;
    documents.push({ kind: entry.kind, item, files: listed, ...(problem ? { problem } : {}) });
    manifest.push({
      type: SITE_LINK_INFO[entry.kind].one,
      name: item.name,
      libraryPath: entry.link.path,
      included: entry.link.rows ? "partial" : "whole",
      // How many rows the shared document has in all is about other sites, so it is not sent.
      ...(partial && item.rows ? { rows: { [partial]: item.rows.chosen } } : {}),
      savedAt: entry.mtimeMs ? new Date(entry.mtimeMs).toISOString() : null,
      files: listed.map((file) => ({ path: file.path, role: file.role, format: file.format })),
      ...(problem ? { problem: `No copy could be made: ${problem}` } : {}),
    });
  }

  signal?.throwIfAborted();
  onStep?.("Writing the archive", 0.92);
  const page = sitePage(document, usable, { now });
  const leftOut = entries.filter((entry) => entry.status !== "ok").map((entry) => ({ kind: entry.kind as SiteLinkKind, path: entry.link.path, message: entry.message ?? "" }));
  const html = siteIndexHtml({ document, page, documents, leftOut, exportedAt: now });
  const details = Object.fromEntries(Object.entries(document.fields).filter(([, value]) => value.trim()));
  const manifestText = `${JSON.stringify(
    {
      kind: "nerdgram.site-export",
      version: 1,
      name: document.name,
      libraryPath: sitePath,
      site: details,
      exportedAt: now.toISOString(),
      nerdgram: options.release,
      originals: options.originals,
      dataFiles: options.companions,
      documents: manifest,
      leftOut: leftOut.map((entry) => ({ type: SITE_LINK_INFO[entry.kind].one, libraryPath: entry.path, reason: entry.message })),
    },
    null,
    2,
  )}\n`;
  const encoder = new TextEncoder();
  const all: ArchiveFile[] = [
    { path: "index.html", bytes: encoder.encode(html), mtimeMs: stamp },
    ...out.sort((a, b) => (a.path < b.path ? -1 : 1)),
    { path: "manifest.json", bytes: encoder.encode(manifestText), mtimeMs: stamp },
  ].map((file) => ({ ...file, path: `${top}/${file.path}` }));
  const parts = await buildArchive(all, options.format);
  signal?.throwIfAborted();
  onStep?.("Writing the archive", 1);
  return { fileName: `${top}.${options.format}`, parts, files: all.map((file) => file.path), problems };
}
