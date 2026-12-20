import * as cheerio from "cheerio";
import fs from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import TurndownService from "turndown";
import { getMetaPath, REPO_ROOT } from "./paths.js";

export type ReferencePageMeta = {
  id: string;
  title: string;
  sourceUrl: string;
  filename: string;
  /** Sidebar section on mermaid.js.org, such as "Diagram syntax". Older mirrors have none. */
  group?: string;
};

export type ReferenceSource = { id: string; sourceUrl: string; title: string; group?: string };

export type ReferenceManifest = {
  lastSyncedAt: string | null;
  /**
   * The Mermaid version installed when the pages were synced. Copies synced
   * on Mermaid 12 have none.
   */
  mermaidVersion?: string;
  attribution: string;
  license: string;
  sources: string[];
  pages: ReferencePageMeta[];
};

export type ReferencePagePayload = {
  id: string;
  title: string;
  sourceUrl: string;
  content: string;
  override: string;
};

const ATTRIBUTION =
  "Content mirrored from the Mermaid documentation (MIT License). Source: https://mermaid.js.org/";

const BASE = "https://mermaid.js.org";

/**
 * Retired docs URLs that still appear in older Mermaid pages. A sync copies
 * them through as absolute links, so rewrite them on the way in and on read.
 * The hash, when present, is left in place.
 */
const RETIRED_DOC_LINKS: ReadonlyArray<readonly [string, string]> = [
  [`${BASE}/getting-started.html`, `${BASE}/intro/getting-started.html`],
  [`${BASE}/flowchart.html`, `${BASE}/syntax/flowchart.html`],
  [`${BASE}/sequenceDiagram.html`, `${BASE}/syntax/sequenceDiagram.html`],
  [`${BASE}/stateDiagram.html`, `${BASE}/syntax/stateDiagram.html`],
  [`${BASE}/pie.html`, `${BASE}/syntax/pie.html`],
  [`${BASE}/sankey.html`, `${BASE}/syntax/sankey.html`],
];

export function rewriteReferenceLinks(markdown: string): string {
  let next = markdown;
  for (const [from, to] of RETIRED_DOC_LINKS) {
    next = next.split(from).join(to);
  }
  return next;
}

/** The syntax reference page. Its sidebar lists every page the sync copies. */
export const REFERENCE_INDEX_URL = `${BASE}/intro/syntax-reference.html`;

/**
 * Sidebar sections on mermaid.js.org that make up the syntax reference.
 * Install, integrations, contributing, releases, and the Agentflow tutorials
 * are not syntax and are left out.
 */
export const REFERENCE_GROUPS = ["Getting started", "Diagram syntax", "Customization"] as const;

/**
 * Used when the live sidebar cannot be read, such as after a site redesign.
 * Mirrors the Mermaid 13 sidebar for those sections.
 */
export const REFERENCE_SOURCES: ReferenceSource[] = [
  { id: "intro", sourceUrl: `${BASE}/intro/`, title: "Quickstart", group: REFERENCE_GROUPS[0] },
  { id: "syntax-reference", sourceUrl: `${BASE}/intro/syntax-reference.html`, title: "Syntax Basics", group: REFERENCE_GROUPS[0] },
  { id: "common-label-handling", sourceUrl: `${BASE}/intro/common-label-handling.html`, title: "Common Label Handling", group: REFERENCE_GROUPS[0] },
  { id: "embedded-diagrams", sourceUrl: `${BASE}/syntax/embedded-diagrams.html`, title: "Embedded Diagrams", group: REFERENCE_GROUPS[0] },
  { id: "all-examples", sourceUrl: `${BASE}/syntax/all-examples.html`, title: "Examples Gallery", group: REFERENCE_GROUPS[0] },
  { id: "flowchart", sourceUrl: `${BASE}/syntax/flowchart.html`, title: "Flowchart", group: REFERENCE_GROUPS[1] },
  { id: "sequenceDiagram", sourceUrl: `${BASE}/syntax/sequenceDiagram.html`, title: "Sequence Diagram", group: REFERENCE_GROUPS[1] },
  { id: "classDiagram", sourceUrl: `${BASE}/syntax/classDiagram.html`, title: "Class Diagram", group: REFERENCE_GROUPS[1] },
  { id: "stateDiagram", sourceUrl: `${BASE}/syntax/stateDiagram.html`, title: "State Diagram", group: REFERENCE_GROUPS[1] },
  { id: "entityRelationshipDiagram", sourceUrl: `${BASE}/syntax/entityRelationshipDiagram.html`, title: "Entity Relationship Diagram", group: REFERENCE_GROUPS[1] },
  { id: "agentflow", sourceUrl: `${BASE}/syntax/agentflow.html`, title: "Agentflow", group: REFERENCE_GROUPS[1] },
  { id: "architecture", sourceUrl: `${BASE}/syntax/architecture.html`, title: "Architecture", group: REFERENCE_GROUPS[1] },
  { id: "block", sourceUrl: `${BASE}/syntax/block.html`, title: "Block Diagram", group: REFERENCE_GROUPS[1] },
  { id: "c4", sourceUrl: `${BASE}/syntax/c4.html`, title: "C4 Diagram", group: REFERENCE_GROUPS[1] },
  { id: "cynefin", sourceUrl: `${BASE}/syntax/cynefin.html`, title: "Cynefin", group: REFERENCE_GROUPS[1] },
  { id: "eventmodeling", sourceUrl: `${BASE}/syntax/eventmodeling.html`, title: "Event Modeling", group: REFERENCE_GROUPS[1] },
  { id: "gantt", sourceUrl: `${BASE}/syntax/gantt.html`, title: "Gantt", group: REFERENCE_GROUPS[1] },
  { id: "gitgraph", sourceUrl: `${BASE}/syntax/gitgraph.html`, title: "GitGraph (Git) Diagram", group: REFERENCE_GROUPS[1] },
  { id: "ishikawa", sourceUrl: `${BASE}/syntax/ishikawa.html`, title: "Ishikawa", group: REFERENCE_GROUPS[1] },
  { id: "json", sourceUrl: `${BASE}/syntax/json.html`, title: "JSON & YAML", group: REFERENCE_GROUPS[1] },
  { id: "kanban", sourceUrl: `${BASE}/syntax/kanban.html`, title: "Kanban", group: REFERENCE_GROUPS[1] },
  { id: "mindmap", sourceUrl: `${BASE}/syntax/mindmap.html`, title: "Mindmaps", group: REFERENCE_GROUPS[1] },
  { id: "packet", sourceUrl: `${BASE}/syntax/packet.html`, title: "Packet", group: REFERENCE_GROUPS[1] },
  { id: "pie", sourceUrl: `${BASE}/syntax/pie.html`, title: "Pie Chart", group: REFERENCE_GROUPS[1] },
  { id: "quadrantChart", sourceUrl: `${BASE}/syntax/quadrantChart.html`, title: "Quadrant Chart", group: REFERENCE_GROUPS[1] },
  { id: "radar", sourceUrl: `${BASE}/syntax/radar.html`, title: "Radar", group: REFERENCE_GROUPS[1] },
  { id: "railroad", sourceUrl: `${BASE}/syntax/railroad.html`, title: "Railroad", group: REFERENCE_GROUPS[1] },
  { id: "requirementDiagram", sourceUrl: `${BASE}/syntax/requirementDiagram.html`, title: "Requirement Diagram", group: REFERENCE_GROUPS[1] },
  { id: "sankey", sourceUrl: `${BASE}/syntax/sankey.html`, title: "Sankey", group: REFERENCE_GROUPS[1] },
  { id: "swimlanes", sourceUrl: `${BASE}/syntax/swimlanes.html`, title: "Swimlanes Diagram", group: REFERENCE_GROUPS[1] },
  { id: "timeline", sourceUrl: `${BASE}/syntax/timeline.html`, title: "Timeline", group: REFERENCE_GROUPS[1] },
  { id: "treemap", sourceUrl: `${BASE}/syntax/treemap.html`, title: "Treemap", group: REFERENCE_GROUPS[1] },
  { id: "treeView", sourceUrl: `${BASE}/syntax/treeView.html`, title: "TreeView", group: REFERENCE_GROUPS[1] },
  { id: "usecase", sourceUrl: `${BASE}/syntax/usecase.html`, title: "Use Case Diagram", group: REFERENCE_GROUPS[1] },
  { id: "userJourney", sourceUrl: `${BASE}/syntax/userJourney.html`, title: "User Journey", group: REFERENCE_GROUPS[1] },
  { id: "venn", sourceUrl: `${BASE}/syntax/venn.html`, title: "Venn", group: REFERENCE_GROUPS[1] },
  { id: "wardley", sourceUrl: `${BASE}/syntax/wardley.html`, title: "Wardley", group: REFERENCE_GROUPS[1] },
  { id: "xyChart", sourceUrl: `${BASE}/syntax/xyChart.html`, title: "XY Chart", group: REFERENCE_GROUPS[1] },
  { id: "zenuml", sourceUrl: `${BASE}/syntax/zenuml.html`, title: "ZenUML", group: REFERENCE_GROUPS[1] },
  { id: "config-plugins", sourceUrl: `${BASE}/config/plugins.html`, title: "Plugins & Layouts", group: REFERENCE_GROUPS[2] },
  { id: "grid-layout", sourceUrl: `${BASE}/syntax/grid-layout.html`, title: "Grid Layout", group: REFERENCE_GROUPS[2] },
  { id: "config-math", sourceUrl: `${BASE}/config/math.html`, title: "TeX Math", group: REFERENCE_GROUPS[2] },
  { id: "config-configuration", sourceUrl: `${BASE}/config/configuration.html`, title: "Configuration", group: REFERENCE_GROUPS[2] },
  { id: "config-schema-docs-config", sourceUrl: `${BASE}/config/schema-docs/config.html`, title: "Configuration Reference", group: REFERENCE_GROUPS[2] },
  { id: "config-theming", sourceUrl: `${BASE}/config/theming.html`, title: "Themes", group: REFERENCE_GROUPS[2] },
  { id: "config-fonts", sourceUrl: `${BASE}/config/fonts.html`, title: "Fonts", group: REFERENCE_GROUPS[2] },
];

const PAGE_PATH = /^\/(?:intro|syntax|config)\/(?:[A-Za-z0-9-]+\/)*(?:[A-Za-z0-9-]+\.html)?$/;

/**
 * Page id from a docs path. A diagram page keeps its file name, such as
 * `flowchart`, so notes saved under an older mirror still match. A config page
 * is prefixed with `config-`, and the Quickstart at `/intro/` is `intro`.
 */
export function referencePageId(pathname: string): string | null {
  if (!PAGE_PATH.test(pathname)) return null;
  const parts = pathname.replace(/\.html$/, "").split("/").filter(Boolean);
  const [section, ...rest] = parts;
  if (rest.length === 0) return section === "intro" ? "intro" : null;
  const name = rest.join("-");
  return section === "config" ? `config-${name}` : name;
}

/**
 * Read the syntax reference sections of the mermaid.js.org sidebar, in the
 * site's order. Only pages on mermaid.js.org under /intro/, /syntax/, or
 * /config/ are kept. Returns null when the sidebar does not look like the
 * docs site, so the caller can use REFERENCE_SOURCES.
 */
export function discoverReferenceSources(html: string): ReferenceSource[] | null {
  const $ = cheerio.load(html);
  const sources: ReferenceSource[] = [];
  const seen = new Set<string>();
  const wanted = new Set<string>(REFERENCE_GROUPS);
  $(".VPSidebar section.VPSidebarItem.level-0").each((_, section) => {
    const heading = $(section).children(".item").find("h2.text, p.text").first().text().replace(/\s+/g, " ").trim();
    if (!wanted.has(heading)) return;
    $(section)
      .find("a[href]")
      .each((__, link) => {
        let url: URL;
        try {
          url = new URL($(link).attr("href") ?? "", BASE);
        } catch {
          return;
        }
        if (url.origin !== BASE) return;
        const id = referencePageId(url.pathname);
        if (!id || seen.has(id)) return;
        const label = $(link).find(".text").first().clone();
        label.find(".VPBadge").remove();
        const title = (label.text() || $(link).text()).replace(/\s+/g, " ").trim();
        if (!title) return;
        seen.add(id);
        sources.push({ id, sourceUrl: `${BASE}${url.pathname}`, title, group: heading });
      });
  });
  const ids = new Set(sources.map((source) => source.id));
  if (!ids.has("syntax-reference") || !ids.has("flowchart") || sources.length < 10) return null;
  return sources;
}

const OVERRIDES_FILE = "syntax-overrides.json";

/** Bundled mirror checked into the repo and copied read-only into the image. */
export function bundledReferenceRoot(): string {
  return path.join(REPO_ROOT, "reference");
}

/** Repo-root reference tree. Reads go through `resolveLiveReferenceRoot`. */
export function getReferenceRoot(): string {
  return bundledReferenceRoot();
}

/**
 * Writable sync target. Set only when `NERDGRAM_DATA_DIR` is set, so a
 * non-root container can update the docs and the result stays on the volume.
 * Unset keeps sync on the repo-root `reference/` tree.
 */
export function dataReferenceRoot(): string | null {
  if (!process.env.NERDGRAM_DATA_DIR?.trim()) return null;
  return path.join(getMetaPath(), "reference");
}

export type ReferenceLayout = {
  live: string;
  staging: string;
  backup: string;
  inDataDir: boolean;
};

/** Staging and backup sit next to the live tree so the rename stays on one filesystem. */
export function referenceWriteLayout(): ReferenceLayout {
  const data = dataReferenceRoot();
  if (data) {
    const parent = path.dirname(data);
    return {
      live: data,
      staging: path.join(parent, "reference.staging"),
      backup: path.join(parent, "reference.bak"),
      inDataDir: true,
    };
  }
  return {
    live: bundledReferenceRoot(),
    staging: path.join(REPO_ROOT, "reference.staging"),
    backup: path.join(REPO_ROOT, "reference.bak"),
    inDataDir: false,
  };
}

function getPagesDir(root: string): string {
  return path.join(root, "pages");
}

function getManifestPath(root: string): string {
  return path.join(root, "manifest.json");
}

let installedVersion: string | null | undefined;

/** The Mermaid version this server bundles, from its package.json. Null when it cannot be read. */
export function installedMermaidVersion(): string | null {
  if (installedVersion !== undefined) return installedVersion;
  try {
    const pkg = createRequire(import.meta.url)("mermaid/package.json") as { version?: unknown };
    installedVersion = typeof pkg.version === "string" ? pkg.version : null;
  } catch {
    installedVersion = null;
  }
  return installedVersion;
}

/** Major version of a version string such as "13.0.0", or null. */
export function mermaidMajor(version: unknown): number | null {
  if (typeof version !== "string") return null;
  const match = /^(\d+)\./.exec(version.trim());
  return match ? Number(match[1]) : null;
}

type DataCopyState = { usable: boolean; mermaidVersion: string | null };

async function dataCopyState(root: string): Promise<DataCopyState | null> {
  let parsed: { pages?: unknown; mermaidVersion?: unknown };
  try {
    parsed = JSON.parse(await fs.readFile(getManifestPath(root), "utf8")) as typeof parsed;
  } catch {
    return null;
  }
  if (!Array.isArray(parsed.pages) || parsed.pages.length === 0) return null;
  const mermaidVersion = typeof parsed.mermaidVersion === "string" ? parsed.mermaidVersion : null;
  const installed = mermaidMajor(installedMermaidVersion());
  // A copy with no version was synced on Mermaid 12. When the installed
  // version cannot be read, keep the synced copy as before.
  const usable = installed == null || mermaidMajor(mermaidVersion) === installed;
  return { usable, mermaidVersion };
}

/**
 * Prefer a synced copy under the data directory when it has a manifest and
 * was synced for the installed Mermaid major. A copy synced for another
 * Mermaid major, such as Mermaid 12 docs after an upgrade, is left on disk
 * and the bundled tree at `REPO_ROOT/reference` is served instead.
 */
export async function resolveLiveReferenceRoot(): Promise<string> {
  const data = dataReferenceRoot();
  if (data && (await dataCopyState(data))?.usable) return data;
  return bundledReferenceRoot();
}

/**
 * A synced copy that is not served because it documents another Mermaid
 * major. `mermaidVersion` is null for a copy synced before versions were
 * recorded, which is Mermaid 12.
 */
export type SkippedReferenceSync = { mermaidVersion: string | null; installedVersion: string | null };

export async function skippedReferenceSync(): Promise<SkippedReferenceSync | null> {
  const data = dataReferenceRoot();
  if (!data) return null;
  const state = await dataCopyState(data);
  if (!state || state.usable) return null;
  return { mermaidVersion: state.mermaidVersion, installedVersion: installedMermaidVersion() };
}

function pageFile(root: string, filename: string): string {
  const base = path.basename(filename);
  if (!base || base !== filename || !base.endsWith(".md") || base.includes("\0")) {
    throw Object.assign(new Error("Invalid reference page"), { status: 400 });
  }
  const pages = getPagesDir(root);
  const absolute = path.resolve(pages, base);
  const relative = path.relative(pages, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw Object.assign(new Error("Invalid reference page"), { status: 400 });
  }
  return absolute;
}

function getOverridesPath(): string {
  return path.join(getMetaPath(), OVERRIDES_FILE);
}

function emptyManifest(): ReferenceManifest {
  return {
    lastSyncedAt: null,
    attribution: ATTRIBUTION,
    license: "MIT",
    sources: REFERENCE_SOURCES.map((s) => s.sourceUrl),
    pages: [],
  };
}

export async function ensureReferenceDirs(): Promise<void> {
  await fs.mkdir(getPagesDir(await resolveLiveReferenceRoot()), { recursive: true });
}

async function readManifestFrom(root: string): Promise<ReferenceManifest> {
  try {
    const raw = await fs.readFile(getManifestPath(root), "utf8");
    const parsed = JSON.parse(raw) as ReferenceManifest;
    return {
      ...emptyManifest(),
      ...parsed,
      pages: Array.isArray(parsed.pages) ? parsed.pages : [],
    };
  } catch {
    return emptyManifest();
  }
}

export async function readManifest(): Promise<ReferenceManifest> {
  return readManifestFrom(await resolveLiveReferenceRoot());
}

async function readOverrides(): Promise<Record<string, string>> {
  try {
    const raw = await fs.readFile(getOverridesPath(), "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeOverrides(map: Record<string, string>): Promise<void> {
  await fs.mkdir(getMetaPath(), { recursive: true });
  await fs.writeFile(getOverridesPath(), JSON.stringify(map, null, 2), "utf8");
}

export async function listReference(): Promise<{
  manifest: ReferenceManifest;
  pages: ReferencePageMeta[];
  skippedSync: SkippedReferenceSync | null;
}> {
  const manifest = await readManifest();
  return { manifest, pages: manifest.pages, skippedSync: await skippedReferenceSync() };
}

function assertSafePageId(id: string): string {
  const cleaned = id.trim();
  if (!cleaned || cleaned.includes("..") || cleaned.includes("/") || cleaned.includes("\\")) {
    throw Object.assign(new Error("Invalid page id"), { status: 400 });
  }
  return cleaned;
}

export async function getReferencePage(id: string): Promise<ReferencePagePayload> {
  const pageId = assertSafePageId(id);
  const root = await resolveLiveReferenceRoot();
  const manifest = await readManifestFrom(root);
  const meta = manifest.pages.find((p) => p.id === pageId);
  if (!meta) {
    throw Object.assign(new Error("Reference page not found"), { status: 404 });
  }
  const filename = meta.filename || `${pageId}.md`;
  const raw = rewriteReferenceLinks(await fs.readFile(pageFile(root, filename), "utf8"));
  const overrides = await readOverrides();
  return {
    id: meta.id,
    title: meta.title,
    sourceUrl: meta.sourceUrl,
    content: presentReferenceContent(raw, meta.title),
    override: overrides[pageId] || "",
  };
}

const REFERENCE_COMMENT = /^<!--\s*(?:Source|License):\s*.*-->$/;

/**
 * Drop the leading Source and License comments and a first heading that
 * repeats the page title. The upstream link blockquote stays. The files on
 * disk keep the comments.
 */
export function presentReferenceContent(content: string, title: string): string {
  const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
  let index = 0;
  const skipBlanks = () => {
    while (index < lines.length && lines[index].trim() === "") index += 1;
  };
  skipBlanks();
  while (index < lines.length && REFERENCE_COMMENT.test(lines[index].trim())) {
    index += 1;
    skipBlanks();
  }
  const heading = index < lines.length ? /^#\s+(.+?)\s*$/.exec(lines[index]) : null;
  if (heading && heading[1].trim() === title.trim()) {
    index += 1;
    skipBlanks();
  }
  const body = lines.slice(index).join("\n").replace(/\s+$/, "");
  return body ? `${body}\n` : "";
}

export async function setOverride(id: string, text: string): Promise<{ override: string }> {
  const pageId = assertSafePageId(id);
  const manifest = await readManifest();
  if (!manifest.pages.some((p) => p.id === pageId)) {
    throw Object.assign(new Error("Reference page not found"), { status: 404 });
  }
  const overrides = await readOverrides();
  const trimmed = text.trim();
  if (!trimmed) {
    delete overrides[pageId];
  } else {
    overrides[pageId] = text;
  }
  await writeOverrides(overrides);
  return { override: overrides[pageId] || "" };
}

function createTurndown(): TurndownService {
  const turndown = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
    bulletListMarker: "-",
  });
  turndown.addRule("preCode", {
    filter: (node) =>
      node.nodeName === "PRE" &&
      Boolean(node.firstChild && (node.firstChild as Element).nodeName === "CODE"),
    replacement: (_content, node) => {
      const code = (node as HTMLElement).querySelector("code");
      const text = code?.textContent || node.textContent || "";
      const className = code?.getAttribute("class") || "";
      const langMatch = className.match(/language-([a-z0-9+-]+)/i);
      const lang = langMatch?.[1] || "";
      return `\n\n\`\`\`${lang}\n${text.replace(/\n$/, "")}\n\`\`\`\n\n`;
    },
  });
  return turndown;
}

function extractMainHtml(html: string): { title: string; html: string } {
  const $ = cheerio.load(html);
  $("script, style, noscript, nav, header, footer, .VPNav, .VPSidebar, .VPLocalNav").remove();

  let main =
    $("main .vp-doc").first().html() ||
    $("main").first().html() ||
    $("article").first().html() ||
    $(".content").first().html() ||
    $("body").html() ||
    "";

  const h1 = $("h1").first().text().trim();
  const titleTag = $("title").first().text().trim();
  const title = h1 || titleTag.replace(/\s*\|\s*Mermaid.*$/i, "").trim() || "Untitled";

  // Absolute-ize relative links that point at mermaid docs
  const $main = cheerio.load(`<div id="root">${main}</div>`);
  $main("a[href]").each((_, el) => {
    const href = $main(el).attr("href");
    if (!href) return;
    if (href.startsWith("http://") || href.startsWith("https://") || href.startsWith("#")) return;
    try {
      const abs = new URL(href, BASE).toString();
      $main(el).attr("href", abs);
    } catch {
      /* keep as-is */
    }
  });
  main = $main("#root").html() || main;

  return { title, html: main };
}

const FETCH_ATTEMPTS = 3;
const FETCH_RETRY_MS = 400;

function retryable(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Fetch one docs page. A dropped connection or a 5xx is tried again, so a
 * passing network blip does not leave a page out of the mirror. A 404 is not
 * retried.
 */
async function fetchPage(sourceUrl: string): Promise<string> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= FETCH_ATTEMPTS; attempt += 1) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, FETCH_RETRY_MS * (attempt - 1)));
    let res: Response;
    try {
      res = await fetch(sourceUrl, {
        headers: {
          "User-Agent": "NerdGram1337-syntax-sync/1.0 (+https://github.com/NetworkNerd1337/NerdGram1337)",
          Accept: "text/html",
        },
      });
    } catch (err) {
      lastError = new Error(`Failed to fetch ${sourceUrl} (${err instanceof Error ? err.message : String(err)})`);
      continue;
    }
    if (res.ok) {
      try {
        return await res.text();
      } catch (err) {
        lastError = new Error(`Failed to read ${sourceUrl} (${err instanceof Error ? err.message : String(err)})`);
        continue;
      }
    }
    lastError = new Error(`Failed to fetch ${sourceUrl} (${res.status})`);
    if (!retryable(res.status)) break;
  }
  throw lastError ?? new Error(`Failed to fetch ${sourceUrl}`);
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function rmrf(p: string): Promise<void> {
  await fs.rm(p, { recursive: true, force: true });
}

/**
 * Sync from mermaid.js.org into a staging directory, then atomically replace
 * the live reference. On any failure, the existing reference is left untouched.
 */
export async function syncReference(): Promise<ReferenceManifest> {
  const layout = referenceWriteLayout();
  const liveRoot = layout.live;
  const stagingRoot = layout.staging;
  const backupRoot = layout.backup;

  await rmrf(stagingRoot);
  await fs.mkdir(path.join(stagingRoot, "pages"), { recursive: true });

  const turndown = createTurndown();
  const pages: ReferencePageMeta[] = [];
  const errors: string[] = [];

  // The syntax reference page comes first: its sidebar lists the pages to copy.
  let indexHtml: string | null = null;
  try {
    indexHtml = await fetchPage(REFERENCE_INDEX_URL);
  } catch (err) {
    errors.push(`syntax-reference: ${err instanceof Error ? err.message : String(err)}`);
  }
  const sources = (indexHtml ? discoverReferenceSources(indexHtml) : null) ?? REFERENCE_SOURCES;

  for (const source of sources) {
    if (source.sourceUrl === REFERENCE_INDEX_URL && !indexHtml) continue;
    try {
      const html = source.sourceUrl === REFERENCE_INDEX_URL && indexHtml ? indexHtml : await fetchPage(source.sourceUrl);
      const extracted = extractMainHtml(html);
      const markdownBody = turndown.turndown(extracted.html).trim();
      const title = source.title || extracted.title;
      const filename = `${source.id}.md`;
      const header = rewriteReferenceLinks(
        [
          `<!-- Source: ${source.sourceUrl} -->`,
          `<!-- License: MIT (Mermaid documentation) -->`,
          "",
          `# ${title}`,
          "",
          `> Offline mirror for NerdGram1337. Upstream: [${source.sourceUrl}](${source.sourceUrl})`,
          "",
          markdownBody,
          "",
        ].join("\n"),
      );

      await fs.writeFile(path.join(stagingRoot, "pages", filename), header, "utf8");
      pages.push({
        id: source.id,
        title,
        sourceUrl: source.sourceUrl,
        filename,
        ...(source.group ? { group: source.group } : {}),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // A page the site no longer has (404) is left out. Any other failure,
      // after the retries in fetchPage, stops the sync so the mirror is never
      // left with a page missing.
      if (message.includes("(404)") && source.id !== "syntax-reference" && source.id !== "flowchart") continue;
      errors.push(`${source.id}: ${message}`);
    }
  }

  if (pages.length === 0 || errors.some((e) => e.startsWith("syntax-reference:") || e.startsWith("flowchart:"))) {
    await rmrf(stagingRoot);
    throw Object.assign(
      new Error(
        errors.length
          ? `Sync failed; existing library left unchanged. ${errors.join("; ")}`
          : "Sync failed; no pages downloaded. Existing library left unchanged.",
      ),
      { status: 502 },
    );
  }

  if (errors.length > 0) {
    await rmrf(stagingRoot);
    throw Object.assign(
      new Error(`Sync failed; existing library left unchanged. Could not copy ${errors.join("; ")}`),
      { status: 502 },
    );
  }

  const mermaidVersion = installedMermaidVersion();
  const manifest: ReferenceManifest = {
    lastSyncedAt: new Date().toISOString(),
    ...(mermaidVersion ? { mermaidVersion } : {}),
    attribution: ATTRIBUTION,
    license: "MIT",
    sources: pages.map((p) => p.sourceUrl),
    pages,
  };

  await fs.writeFile(
    path.join(stagingRoot, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8",
  );

  // Atomic-ish swap: move live -> bak, staging -> live, then remove bak.
  // If rename of staging into live fails, restore bak.
  await rmrf(backupRoot);
  const hadLive = await pathExists(liveRoot);
  try {
    if (hadLive) {
      await fs.rename(liveRoot, backupRoot);
    }
    await fs.rename(stagingRoot, liveRoot);
    await rmrf(backupRoot);
  } catch (err) {
    // Attempt restore
    if (hadLive && (await pathExists(backupRoot)) && !(await pathExists(liveRoot))) {
      try {
        await fs.rename(backupRoot, liveRoot);
      } catch {
        /* ignore restore failure */
      }
    }
    await rmrf(stagingRoot);
    throw Object.assign(
      new Error(
        `Sync failed during replace; existing library left unchanged. ${
          err instanceof Error ? err.message : String(err)
        }`,
      ),
      { status: 500 },
    );
  }

  return manifest;
}
