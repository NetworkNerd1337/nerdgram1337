import * as cheerio from "cheerio";
import TurndownService from "turndown";
import { parentPort, workerData } from "node:worker_threads";

/*
 * Reads pages from mermaid.js.org. A sync runs this file in a worker thread,
 * see referenceConverter.ts. Import packages only, no other file here: the
 * tests start the worker from the .ts source, where a ./name.js import does
 * not resolve.
 */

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
