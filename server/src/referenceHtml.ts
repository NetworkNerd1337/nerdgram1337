import { is, selectAll, selectOne } from "css-select";
import { render } from "dom-serializer";
import { DomUtils, parseDocument } from "htmlparser2";
import TurndownService from "turndown";
import { parentPort, workerData } from "node:worker_threads";

/*
 * Reads pages from mermaid.js.org. A sync runs this file in a worker thread,
 * see referenceConverter.ts. Import packages only, no other file here: the
 * tests start the worker from the .ts source, where a ./name.js import does
 * not resolve.
 */

type HtmlDocument = ReturnType<typeof parseDocument>;
type HtmlNode = HtmlDocument | HtmlDocument["children"][number];
type HtmlElement = Extract<HtmlNode, { attribs: unknown }>;

const findAll = (selector: string, within: HtmlNode): HtmlElement[] => selectAll<HtmlNode, HtmlElement>(selector, within);
const findFirst = (selector: string, within: HtmlNode): HtmlElement | null =>
  selectOne<HtmlNode, HtmlElement>(selector, within);
const textOf = (node: HtmlNode | null): string => (node ? DomUtils.textContent(node) : "");
const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();
const innerHtml = (node: HtmlDocument | HtmlElement): string => render(node.children, { encodeEntities: "utf8" });
const removeAll = (selector: string, within: HtmlNode): void => {
  for (const element of findAll(selector, within)) DomUtils.removeElement(element);
};

export type ReferenceSource = { id: string; sourceUrl: string; title: string; group?: string };

export const BASE = "https://mermaid.js.org";

/**
 * Sidebar sections on mermaid.js.org that make up the syntax reference.
 * Install, integrations, contributing, releases, and the Agentflow tutorials
 * are not syntax and are left out.
 */
export const REFERENCE_GROUPS = ["Getting started", "Diagram syntax", "Customization"] as const;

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
  const document = parseDocument(html);
  const sources: ReferenceSource[] = [];
  const seen = new Set<string>();
  const wanted = new Set<string>(REFERENCE_GROUPS);
  for (const section of findAll(".VPSidebar section.VPSidebarItem.level-0", document)) {
    const item = section.children.find((child): child is HtmlElement => "attribs" in child && is<HtmlNode, HtmlElement>(child, ".item"));
    const heading = item ? oneLine(textOf(findFirst("h2.text, p.text", item))) : "";
    if (!wanted.has(heading)) continue;
    for (const link of findAll("a[href]", section)) {
      let url: URL;
      try {
        url = new URL(link.attribs.href ?? "", BASE);
      } catch {
        continue;
      }
      if (url.origin !== BASE) continue;
      const id = referencePageId(url.pathname);
      if (!id || seen.has(id)) continue;
      const wholeText = textOf(link);
      const label = findFirst(".text", link);
      if (label) removeAll(".VPBadge", label);
      const title = oneLine(textOf(label) || wholeText);
      if (!title) continue;
      seen.add(id);
      sources.push({ id, sourceUrl: `${BASE}${url.pathname}`, title, group: heading });
    }
  }
  const ids = new Set(sources.map((source) => source.id));
  if (!ids.has("syntax-reference") || !ids.has("flowchart") || sources.length < 10) return null;
  return sources;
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

export function extractMainHtml(html: string): { title: string; html: string } {
  const document = parseDocument(html);
  removeAll("script, style, noscript, nav, header, footer, .VPNav, .VPSidebar, .VPLocalNav", document);

  const h1 = textOf(findFirst("h1", document)).trim();
  const titleTag = textOf(findFirst("title", document)).trim();
  const title = h1 || titleTag.replace(/\s*\|\s*Mermaid.*$/i, "").trim() || "Untitled";

  // Absolute-ize relative links that point at mermaid docs
  for (const link of findAll("a[href]", document)) {
    const href = link.attribs.href;
    if (!href) continue;
    if (href.startsWith("http://") || href.startsWith("https://") || href.startsWith("#")) continue;
    try {
      link.attribs.href = new URL(href, BASE).toString();
    } catch {
      /* keep as-is */
    }
  }

  for (const selector of ["main .vp-doc", "main", "article", ".content", "body"]) {
    const element = findFirst(selector, document);
    const main = element ? innerHtml(element) : "";
    if (main) return { title, html: main };
  }
  // A page can leave out its body tag, so what is left after the head is the body.
  removeAll("head, title, meta, link", document);
  return { title, html: innerHtml(document) };
}

/** One docs page as Markdown, with its title. */
export function convertReferencePage(html: string): { title: string; markdown: string } {
  const main = extractMainHtml(html);
  return { title: main.title, markdown: createTurndown().turndown(main.html).trim() };
}

/** Set as `workerData`, so the file listens only in the worker made for it. */
export const REFERENCE_WORKER = "nerdgram-reference";

export type ReferenceRequest = { task: "discover" | "convert"; html: string };
export type ReferenceReply = { value: unknown } | { error: string };

if (parentPort && workerData === REFERENCE_WORKER) {
  const port = parentPort;
  port.on("message", ({ task, html }: ReferenceRequest) => {
    let reply: ReferenceReply;
    try {
      reply = { value: task === "discover" ? discoverReferenceSources(html) : convertReferencePage(html) };
    } catch (err) {
      reply = { error: err instanceof Error ? err.message : String(err) };
    }
    port.postMessage(reply);
  });
}
