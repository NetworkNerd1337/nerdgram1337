<!-- Source: https://mermaid.js.org/intro/ -->
<!-- License: MIT (Mermaid documentation) -->

# Quickstart

> Offline mirror for NerdGram1337. Upstream: [https://mermaid.js.org/intro/](https://mermaid.js.org/intro/)

# Quickstart [​](#quickstart)

Mermaid renders text definitions into **SVG** or **plain-text (`ascii`)** diagrams across Markdown tools, browsers, Node.js (`>= 20`), workers, and terminals.

```
flowchart LR
    Text[Diagram text] --> Engine[Mermaid]
    Engine --> SVG[SVG]
    Engine --> ASCII[ASCII / Unicode]
```

Try editing the code

## 1\. Markdown & Live Editor [​](#_1-markdown-live-editor)

In **GitHub, GitLab, Notion, Obsidian, VitePress, Docusaurus, and Astro**, use a `mermaid` fenced code block:

markdown

```
```mermaid
flowchart LR
  A[Client] --> B[API] --> C[(Database)]
```
```

To sketch and share in the browser with no setup, open **[Mermaid Live Editor](https://mermaid.live)**.

## 2\. HTML (CDN) [​](#_2-html-cdn)

Drop `<pre class="mermaid">` elements into a page and import the ES module build. It renders them on page load and fetches each diagram type on demand:

html

```
<pre class="mermaid">
  sequenceDiagram
    Alice->>Server: POST /orders
    Server-->>Alice: 201 Created
</pre>
<script type="module">
  import 'https://cdn.jsdelivr.net/npm/mermaid@13/dist/mermaid.esm.min.mjs';
</script>
```

Pages that cannot load ES modules can use the classic single-file script instead, `dist/mermaid.min.js`, which bundles every diagram type (see **[Packages & Bundles](https://mermaid.js.org/config/packages.html#cdn-entry-points)**).

## 3\. npm & CLI [​](#_3-npm-cli)

bash

```
npm install mermaid
```

js

```
import mermaid from 'mermaid';

const { svg } = await mermaid.render('id-flow', 'flowchart LR\n  A --> B');
const { text } = await mermaid.render('id-flow-text', 'flowchart LR\n  A --> B', {
  format: 'ascii',
});
```

Or render directly from a terminal:

bash

```
npx mermaid render diagram.mmd --format ascii
npx mermaid render diagram.mmd --format svg > diagram.svg
```

For optional plugins, React/Vue `mount()`, SSR, or minimal-install `@mermaid-js/mermaid-base`, see **[Install & JS API](https://mermaid.js.org/config/usage.html)**.

Mermaid ships in three tiers: `mermaid` (Standard), `@mermaid-js/mermaid-base` (Custom, you register the diagram types you use) and `@mermaid-js/mermaid-max` (every browser-compatible first-party plugin and layout registered, on a CDN as `dist/mermaid-max.esm.min.mjs`). **[Packages & Bundles](https://mermaid.js.org/config/packages.html)** compares them.
