import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { REPO_ROOT } from "../src/paths.js";
import {
  getReferencePage,
  installedMermaidVersion,
  listReference,
  MAX_REFERENCE_PAGE_BYTES,
  mermaidMajor,
  discoverReferenceSources,
  presentReferenceContent,
  REFERENCE_GROUPS,
  REFERENCE_INDEX_URL,
  REFERENCE_SOURCES,
  referencePageId,
  referenceWriteLayout,
  rewriteReferenceLinks,
  syncReference,
} from "../src/syntaxReference.js";
import { createReferenceConverter, ReferenceConverterStopped } from "../src/referenceConverter.js";
import { convertReferencePage } from "../src/referenceHtml.js";
import { makeTempDataDir } from "./helpers.js";

const TOKEN = "SyncedTokenXY";

function pageHtml(): string {
  return `<!doctype html><html><head><title>Diagram | Mermaid</title></head><body><main class="vp-doc"><h1>Diagram</h1><p>${TOKEN}</p></main></body></html>`;
}

/** A cut-down copy of the mermaid.js.org sidebar, with sections that are and are not syntax. */
function sidebarHtml(): string {
  const link = (href: string, text: string) =>
    `<div class="VPSidebarItem level-1 is-link"><div class="item"><a class="VPLink link link" href="${href}"><p class="text">${text}</p></a></div></div>`;
  const section = (title: string, links: string) =>
    `<section class="VPSidebarItem level-0 collapsible"><div class="item" role="button"><h2 class="text"><span aria-hidden="true" class="mdi"></span>${title}</h2></div><div class="items">${links}</div></section>`;
  return `<!doctype html><html><head><title>Syntax | Mermaid</title></head><body>
<header><nav><a class="VPLink link VPNavBarMenuLink" href="/config/usage.html">Install &amp; API</a></nav></header>
<aside class="VPSidebar"><nav>
${section("Getting started", link("/intro/syntax-reference.html", "Syntax Basics") + link("/syntax/embedded-diagrams.html", 'Embedded Diagrams <span class="VPBadge tip">New</span>') + link("https://example.com/elsewhere.html", "Elsewhere"))}
${section("Diagram syntax", link("/syntax/flowchart.html", "Flowchart") + link("/syntax/json.html", 'JSON &amp; YAML <span class="VPBadge warning">Beta</span>') + link("/syntax/flowchart.html#shapes", "Flowchart again") + link("/syntax/pie.html", "Pie Chart") + link("/syntax/gantt.html", "Gantt") + link("/syntax/c4.html", "C4 Diagram") + link("/syntax/timeline.html", "Timeline"))}
${section("Install &amp; API", link("/config/usage.html", "Install &amp; API"))}
${section("Customization", link("/syntax/grid-layout.html", "Grid Layout") + link("/config/theming.html", "Themes") + link("/config/schema-docs/config.html", "Configuration Reference"))}
${section("Contributing", link("/community/security.html", "Security"))}
</nav></aside>
<main class="vp-doc"><h1>Syntax</h1><p>${TOKEN}</p></main></body></html>`;
}

async function bundledHash(): Promise<string> {
  const raw = await fs.readFile(path.join(REPO_ROOT, "reference", "manifest.json"));
  return createHash("sha256").update(raw).digest("hex");
}

describe("reference sync layout", () => {
  let cleanup = async () => {};
  const originalFetch = globalThis.fetch;

  afterEach(async () => {
    globalThis.fetch = originalFetch;
    await cleanup();
    cleanup = async () => {};
  });

  it("serves the bundled mirror when the data directory has no synced copy", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const listed = await listReference();
    expect(listed.pages.some((page) => page.id === "flowchart")).toBe(true);
    const page = await getReferencePage("flowchart");
    expect(page.content).not.toContain(TOKEN);
    await expect(fs.access(path.join(temp.dir, ".meta", "reference"))).rejects.toThrow();
  });

  it("writes a synced copy under the data directory and leaves the bundled tree alone", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const before = await bundledHash();
    globalThis.fetch = async () =>
      new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    const manifest = await syncReference();
    expect(manifest.pages.length).toBeGreaterThan(5);
    expect(manifest.pages.some((page) => page.id === "flowchart")).toBe(true);
    const synced = await fs.readFile(path.join(temp.dir, ".meta", "reference", "pages", "flowchart.md"), "utf8");
    expect(synced).toContain(TOKEN);
    const page = await getReferencePage("flowchart");
    expect(page.content).toContain(TOKEN);
    expect(await bundledHash()).toBe(before);
    await expect(fs.access(path.join(REPO_ROOT, "reference.staging"))).rejects.toThrow();
    await expect(fs.access(path.join(REPO_ROOT, "reference.bak"))).rejects.toThrow();
    await expect(fs.access(path.join(temp.dir, ".meta", "reference.staging"))).rejects.toThrow();
  });

  it("records the installed Mermaid version when it syncs", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    globalThis.fetch = async () =>
      new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    const manifest = await syncReference();
    expect(manifest.mermaidVersion).toBe(installedMermaidVersion());
    expect(mermaidMajor(manifest.mermaidVersion)).toBe(13);
    const listed = await listReference();
    expect(listed.skippedSync).toBeNull();
    expect((await getReferencePage("flowchart")).content).toContain(TOKEN);
  });

  it("serves the bundled mirror over a copy synced on Mermaid 12", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const root = path.join(temp.dir, ".meta", "reference");
    await fs.mkdir(path.join(root, "pages"), { recursive: true });
    await fs.writeFile(path.join(root, "pages", "flowchart.md"), `# Flowchart\n\n${TOKEN}\n`);
    const page = { id: "flowchart", title: "Flowchart", sourceUrl: "https://mermaid.js.org/syntax/flowchart.html", filename: "flowchart.md" };
    // 3.2.10 wrote no mermaidVersion, and its sync can be newer than the bundled copy.
    const old = { lastSyncedAt: "2099-01-01T00:00:00.000Z", attribution: "x", license: "MIT", sources: [page.sourceUrl], pages: [page] };
    await fs.writeFile(path.join(root, "manifest.json"), JSON.stringify(old));
    let listed = await listReference();
    expect(listed.pages.length).toBeGreaterThan(30);
    expect(listed.manifest.mermaidVersion).toBe("13.0.0");
    expect(listed.skippedSync).toEqual({ mermaidVersion: null, installedVersion: installedMermaidVersion() });
    expect((await getReferencePage("flowchart")).content).not.toContain(TOKEN);
    // The skipped copy is left on disk until the next sync replaces it.
    expect(await fs.readFile(path.join(root, "pages", "flowchart.md"), "utf8")).toContain(TOKEN);

    await fs.writeFile(path.join(root, "manifest.json"), JSON.stringify({ ...old, mermaidVersion: "12.4.1" }));
    listed = await listReference();
    expect(listed.skippedSync?.mermaidVersion).toBe("12.4.1");

    await fs.writeFile(path.join(root, "manifest.json"), JSON.stringify({ ...old, mermaidVersion: "13.2.0" }));
    listed = await listReference();
    expect(listed.skippedSync).toBeNull();
    expect(listed.pages).toHaveLength(1);
    expect((await getReferencePage("flowchart")).content).toContain(TOKEN);
  });

  it("keeps the bundled mirror when sync fails", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const before = await bundledHash();
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("syntax-reference")) return new Response("no", { status: 500 });
      return new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    };
    await expect(syncReference()).rejects.toThrow(/existing library left unchanged/);
    expect(await bundledHash()).toBe(before);
    await expect(fs.access(path.join(temp.dir, ".meta", "reference", "manifest.json"))).rejects.toThrow();
    const page = await getReferencePage("flowchart");
    expect(page.content).not.toContain(TOKEN);
  });

  it("tries a page again after a dropped connection or a 5xx, so the page stays in the mirror", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const calls = new Map<string, number>();
    globalThis.fetch = async (input) => {
      const url = String(input);
      const count = (calls.get(url) ?? 0) + 1;
      calls.set(url, count);
      if (url.endsWith("/syntax/gantt.html") && count === 1) throw new TypeError("terminated");
      if (url.endsWith("/syntax/pie.html") && count < 3) return new Response("busy", { status: 503 });
      if (url.endsWith("/syntax/venn.html")) return new Response("gone", { status: 404 });
      return new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    };
    const manifest = await syncReference();
    const ids = manifest.pages.map((page) => page.id);
    expect(ids).toContain("gantt");
    expect(ids).toContain("pie");
    expect(ids).not.toContain("venn");
    expect(calls.get("https://mermaid.js.org/syntax/gantt.html")).toBe(2);
    expect(calls.get("https://mermaid.js.org/syntax/pie.html")).toBe(3);
    // A 404 is not tried again.
    expect(calls.get("https://mermaid.js.org/syntax/venn.html")).toBe(1);
  });

  it("reads the syntax reference sections of the live sidebar and copies those pages", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const fetched: string[] = [];
    globalThis.fetch = async (input) => {
      const url = String(input);
      fetched.push(url);
      const body = url === REFERENCE_INDEX_URL ? sidebarHtml() : pageHtml();
      return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
    };
    const manifest = await syncReference();
    expect(manifest.pages.map((page) => [page.id, page.title, page.group])).toEqual([
      ["syntax-reference", "Syntax Basics", "Getting started"],
      ["embedded-diagrams", "Embedded Diagrams", "Getting started"],
      ["flowchart", "Flowchart", "Diagram syntax"],
      ["json", "JSON & YAML", "Diagram syntax"],
      ["pie", "Pie Chart", "Diagram syntax"],
      ["gantt", "Gantt", "Diagram syntax"],
      ["c4", "C4 Diagram", "Diagram syntax"],
      ["timeline", "Timeline", "Diagram syntax"],
      ["grid-layout", "Grid Layout", "Customization"],
      ["config-theming", "Themes", "Customization"],
      ["config-schema-docs-config", "Configuration Reference", "Customization"],
    ]);
    // The index page is fetched once, and nothing outside the three sections.
    expect(fetched.filter((url) => url === REFERENCE_INDEX_URL)).toHaveLength(1);
    // Every fetch is a page on mermaid.js.org, and none is outside those sections.
    const parsed = fetched.map((url) => new URL(url));
    expect(new Set(parsed.map((url) => url.origin))).toEqual(new Set(["https://mermaid.js.org"]));
    expect(parsed.filter((url) => url.pathname === "/config/usage.html" || url.pathname.startsWith("/community/"))).toEqual([]);
    const listed = await listReference();
    expect(listed.pages.find((page) => page.id === "config-theming")?.group).toBe("Customization");
  });

  it("maps docs paths to page ids and keeps the diagram page names", () => {
    expect(referencePageId("/syntax/flowchart.html")).toBe("flowchart");
    expect(referencePageId("/intro/syntax-reference.html")).toBe("syntax-reference");
    expect(referencePageId("/intro/")).toBe("intro");
    expect(referencePageId("/config/theming.html")).toBe("config-theming");
    expect(referencePageId("/config/schema-docs/config.html")).toBe("config-schema-docs-config");
    expect(referencePageId("/syntax/../secret.html")).toBeNull();
    expect(referencePageId("/community/security.html")).toBeNull();
    expect(referencePageId("/syntax/")).toBeNull();
  });

  it("uses the built-in page list when the sidebar cannot be read", async () => {
    expect(discoverReferenceSources(pageHtml())).toBeNull();
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    globalThis.fetch = async () => new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    const manifest = await syncReference();
    expect(manifest.pages.map((page) => page.id)).toEqual(REFERENCE_SOURCES.map((source) => source.id));
    expect(manifest.pages.every((page) => REFERENCE_GROUPS.includes(page.group as (typeof REFERENCE_GROUPS)[number]))).toBe(true);
  });

  it("stops the sync, and keeps the mirror, when a page still fails after the retries", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    globalThis.fetch = async (input) => {
      if (String(input).endsWith("/syntax/pie.html")) return new Response("busy", { status: 503 });
      return new Response(pageHtml(), { status: 200, headers: { "content-type": "text/html" } });
    };
    await expect(syncReference()).rejects.toThrow(/existing library left unchanged\. Could not copy pie:/);
    await expect(fs.access(path.join(temp.dir, ".meta", "reference", "manifest.json"))).rejects.toThrow();
  });

  it("keeps the server free while a page is slow to read, and stops at the time limit", async () => {
    // The search and the Markdown converter need minutes for this 300 KB page.
    const slow = `<main>${"<div>".repeat(60_000)}`;
    const converter = createReferenceConverter(3000);
    let ticks = 0;
    const timer = setInterval(() => (ticks += 1), 50);
    try {
      expect(await converter.convert(pageHtml())).toEqual(convertReferencePage(pageHtml()));
      ticks = 0;
      await expect(converter.convert(slow)).rejects.toThrow("The page took too long to read");
      expect(ticks).toBeGreaterThan(20);
      await expect(converter.convert(pageHtml())).rejects.toBeInstanceOf(ReferenceConverterStopped);
    } finally {
      clearInterval(timer);
      await converter.close();
    }
  });

  it("stops the sync, and keeps the mirror, when a page is far larger than a docs page", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const calls: string[] = [];
    globalThis.fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      const body = url.endsWith("/syntax/pie.html") ? "x".repeat(MAX_REFERENCE_PAGE_BYTES + 1) : pageHtml();
      return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
    };
    await expect(syncReference()).rejects.toThrow(/existing library left unchanged.*pie\.html is too large to copy/);
    // The size does not change, so the page is not tried again.
    expect(calls.filter((url) => url.endsWith("/syntax/pie.html"))).toHaveLength(1);
    await expect(fs.access(path.join(temp.dir, ".meta", "reference", "manifest.json"))).rejects.toThrow();
  });

  it("reads a page that leaves out optional tags", () => {
    const page = "<title>Pie | Mermaid</title><script>x()</script><p>One &amp; caf\u00e9<p>Two <a href=/syntax/pie.html>link</a> <a href=#top>top</a><ul><li>a<li>b</ul>";
    const read = convertReferencePage(page);
    expect(read.title).toBe("Pie");
    expect(read.markdown.split(/\n+/)).toEqual([
      "One & caf\u00e9",
      "Two [link](https://mermaid.js.org/syntax/pie.html) [top](#top)",
      "-   a",
      "-   b",
    ]);
  });

  it("ships a bundled mirror of the whole Mermaid 13 syntax reference, grouped like the site", async () => {
    const raw = JSON.parse(await fs.readFile(path.join(REPO_ROOT, "reference", "manifest.json"), "utf8")) as {
      pages: { id: string; group?: string; filename: string }[];
    };
    const ids = raw.pages.map((page) => page.id);
    expect(ids).toEqual(expect.arrayContaining(["syntax-reference", "common-label-handling", "embedded-diagrams", "json", "gantt", "grid-layout", "config-theming", "config-configuration"]));
    for (const page of raw.pages) {
      expect(REFERENCE_GROUPS, page.id).toContain(page.group);
      await expect(fs.access(path.join(REPO_ROOT, "reference", "pages", page.filename))).resolves.toBeUndefined();
    }
  });

  it("rewrites retired Mermaid doc URLs so a sync cannot put them back", async () => {
    const retired =
      "See [Getting Started](https://mermaid.js.org/getting-started.html#_4-calling-the-mermaid-javascript-api) and [Flowchart](https://mermaid.js.org/flowchart.html#links-between-nodes).";
    const rewritten = rewriteReferenceLinks(retired);
    expect(rewritten).toContain(
      "https://mermaid.js.org/intro/getting-started.html#_4-calling-the-mermaid-javascript-api",
    );
    expect(rewritten).toContain("https://mermaid.js.org/syntax/flowchart.html#links-between-nodes");
    expect(rewritten).not.toContain("https://mermaid.js.org/getting-started.html");
    expect(rewritten).not.toContain("](https://mermaid.js.org/flowchart.html");

    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    globalThis.fetch = async () =>
      new Response(
        `<!doctype html><html><head><title>Diagram | Mermaid</title></head><body><main class="vp-doc"><p><a href="https://mermaid.js.org/getting-started.html">Start</a> <a href="https://mermaid.js.org/pie.html">Pie</a></p><p>${TOKEN}</p></main></body></html>`,
        { status: 200, headers: { "content-type": "text/html" } },
      );
    await syncReference();
    const synced = await fs.readFile(
      path.join(temp.dir, ".meta", "reference", "pages", "flowchart.md"),
      "utf8",
    );
    expect(synced).toContain("https://mermaid.js.org/intro/getting-started.html");
    expect(synced).toContain("https://mermaid.js.org/syntax/pie.html");
    expect(synced).not.toContain("https://mermaid.js.org/getting-started.html");
    expect(synced).not.toMatch(/https:\/\/mermaid\.js\.org\/pie\.html/);
    const served = await getReferencePage("syntax-reference");
    expect(served.content).toContain("https://mermaid.js.org/intro/getting-started.html");
    expect(served.content).not.toContain("https://mermaid.js.org/getting-started.html");
  });

  it("strips source comments and a repeated title from the served page", async () => {
    const temp = await makeTempDataDir();
    cleanup = temp.cleanup;
    const page = await getReferencePage("flowchart");
    expect(page.content).not.toContain("<!-- Source:");
    expect(page.content).not.toContain("<!-- License:");
    expect(page.content.startsWith("# Flowchart\n")).toBe(false);
    expect(page.content).toContain("Offline mirror for NerdGram1337");
    expect(page.content).toMatch(/^# Flowcharts\b/m);
    const kept = presentReferenceContent("<!-- License: MIT (Mermaid documentation) -->\n\n# Other heading\n\nBody\n", "Flowchart");
    expect(kept).toContain("# Other heading");
    const raw = await fs.readFile(path.join(REPO_ROOT, "reference", "pages", "flowchart.md"), "utf8");
    expect(raw).toContain("<!-- Source:");
  });

  it("keeps the repo-root layout when NERDGRAM_DATA_DIR is unset", async () => {
    const previous = process.env.NERDGRAM_DATA_DIR;
    delete process.env.NERDGRAM_DATA_DIR;
    try {
      const layout = referenceWriteLayout();
      expect(layout.inDataDir).toBe(false);
      expect(layout.live).toBe(path.join(REPO_ROOT, "reference"));
      expect(layout.staging).toBe(path.join(REPO_ROOT, "reference.staging"));
    } finally {
      if (previous === undefined) delete process.env.NERDGRAM_DATA_DIR;
      else process.env.NERDGRAM_DATA_DIR = previous;
    }
  });
});
