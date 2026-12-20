<!-- Source: https://mermaid.js.org/config/schema-docs/config.html -->
<!-- License: MIT (Mermaid documentation) -->

# Configuration Reference

> Offline mirror for NerdGram1337. Upstream: [https://mermaid.js.org/config/schema-docs/config.html](https://mermaid.js.org/config/schema-docs/config.html)

# Configuration Reference [​](#configuration-reference)

Search across all global, plugin, theme, and diagram-specific options, or click **Copy YAML** / **Copy JS** for a ready-to-paste snippet. See **[Configuration](https://mermaid.js.org/configuration.html)** for layer precedence.

YAML JS

Deprecated v12 keys

Scope: All 704Global 31Plugins & Layouts 30Theme Variables 137

Diagrams:Flowchart 15Sequence 32Class 13State 11ER 11Gantt 18Architecture 6C4 118Mindmap 7GitGraph 11Pie 7Timeline 6+23 more ▾

Showing **31** options in `global`

[theme](#theme)"default" | "base" | "dark" +12 ▾ default: "default"

Copy YAML

Color and geometry theme ('default' unless set, 'auto' to follow prefers-color-scheme).

[layout](#layout)string default: "layered"

Copy YAML

Defines which layout algorithm to use for rendering the diagram.Details ▾

[curve](#curve)"basis" | "bumpX" | "bumpY" +10 ▾

Copy YAML

How edges are drawn between their route points, for every diagram type that draws edges and has a `curve` key of its own. Unset by default: each type then draws its own default curve.Details ▾

[lineHops](#linehops)false | true | "arc" +1 ▾ default: false

Copy YAML

Draws edge crossings as small arcs ("hops") or breaks in the line, so it is clear which line passes over which where two edges meet. Every diagram that draws edges reads it.Details ▾

[groupTitlePosition](#grouptitleposition)"top-left" | "top-center" | "top-right" +4 ▾

Copy YAML

Where the title of every group sits in its frame, for each diagram type that reads it: at the top or the bottom, and at the left, the middle or the right. Unset by default: each title is where the layout engine puts it, at the top in the middle (at the top left with the `compass` layout).Details ▾

[markdownAlwaysOn](#markdownalwayson)boolean default: false

Copy YAML

Reads every label of the diagram as markdown, as a markdown string (`"`…`"`) is read, whether it is written as one or not: `**bold**`, `_italic_`, code spans and lists are drawn as markdown. Tags and a written `\n` are read as without it.Details ▾

[fontFamily](#fontfamily)string default: "Arimo, Arial, \\"Liberation Sans\\", Helvetica, sans-serif"

Copy YAML

Specifies the font to be used in the rendered diagrams. Can be any possible CSS `font-family`. See https://developer.mozilla.org/en-US/docs/Web/CSS/font-family

[fontSize](#fontsize)number

Copy YAML

[securityLevel](#securitylevel)"strict" | "loose" | "stricter" +2 ▾ default: "strict" initialize() only

Copy JS

Level of trust for parsed diagram. `strict` (the default) allows `http`, `https`, `mailto` and relative link URLs (matching v12's `strict`); `loose` also turns on click callbacks and interactive widgets; `stricter` allows relative links only (and raster `data:image/*` sources).

[linkSchemes](#linkschemes)string\[\] default: \["http", "https", "mailto"\] initialize() only

Copy JS

Allowed URL schemes for diagram links at securityLevel: "strict" or "loose".

[deterministic](#deterministic)boolean default: false initialize() only

Copy JS

Measure text strictly with built-in font metric tables instead of the browser canvas for byte-identical SVG output across machines.

[output.cssVariables](#output-cssvariables)boolean default: true initialize() only

Copy JS

Emit --mermaid-\* CSS custom properties and CSS Color 5 expressions for live re-theming. Set false for static hex/RGB output in sharp, resvg, or Inkscape.

[fontTables](#fonttables)FontTable\[\] initialize() only

Copy JS

Custom font width metric tables (from mermaid/fonts/\*.json or npx mermaid font-table) used in Node.js and deterministic renders.

[startOnLoad](#startonload)boolean default: false initialize() only

Copy JS

Dictates whether mermaid starts on page load. Off by default in npm entries (`mermaid`, `@mermaid-js/mermaid-max`); on by default in the CDN builds.

[suppressErrorRendering](#suppresserrorrendering)boolean default: false initialize() only

Copy JS

Suppresses inserting 'Syntax error' diagram in the DOM. This is useful when you want to control how to handle syntax errors in your application.

[limits.maxSourceLength](#limits-maxsourcelength)number default: 50000 initialize() only

Copy JS

Maximum input diagram length in UTF-16 characters (supersedes maxTextSize).

[limits.maxEdges](#limits-maxedges)number default: 5000 initialize() only

Copy JS

Maximum rendered edges per diagram before rejecting with MermaidError { code: "LIMIT" }.

[limits.maxNodes](#limits-maxnodes)number default: 10000 initialize() only

Copy JS

Maximum vertices/nodes per diagram.

[limits.maxDepth](#limits-maxdepth)number default: 100 initialize() only

Copy JS

Maximum container / subgraph nesting depth.

[limits.maxOutputLength](#limits-maxoutputlength)number default: 4000000 initialize() only

Copy JS

Maximum serialized SVG character length.

[limits.maxLayoutWork](#limits-maxlayoutwork)number default: 1500000 initialize() only

Copy JS

Maximum steps a layout may take where the other limits do not bound its work, such as the calendar days a Gantt schedule walks.

[ascii.charset](#ascii-charset)"unicode" | "ascii"

Copy YAML

Glyph set: `unicode` box drawing (the default) or pure `ascii`.

[ascii.maxWidth](#ascii-maxwidth)integer

Copy YAML

Columns the drawing should fit. It becomes the layout's `availableWidth` in cells (tighten, then turn LR into TB). Output is never cropped; an `ASCII_TOO_WIDE` warning says when it still does not fit.

[ascii.padding](#ascii-padding)"compact" | "roomy"

Copy YAML

Cell padding preset: `compact` (the default; box padding 1 across, 0 down; gaps 2 and 4) or `roomy` (mermaid-ascii-like: padding 1 each way, gaps of 5).

[maxTextSize](#maxtextsize)number default: 50000 initialize() only

Copy JS

The maximum allowed size of the users text diagram

[maxEdges](#maxedges)integer default: 5000 initialize() only

Copy JS

Defines the maximum number of edges that can be drawn in a graph.

[imageLabels](#imagelabels)boolean default: false initialize() only

Copy JS

Render HTML `<img>` tags inside labels as SVG `<image>` elements without requiring HTML labels or a DOM. Image sources are validated with `checkImageUrl` under the active `securityLevel`.Details ▾

[secure](#secure)array default: \["secure","securityLevel","startOnLoad","maxTextSize","suppressErrorRendering","maxEdges"\] initialize() only

Copy JS

This option controls which `currentConfig` keys are considered secure and can only be changed via call to `mermaid.initialize`. This prevents malicious graph directives from overriding a site's default security.

[deterministicIds](#deterministicids)boolean default: false

Copy YAML

This option controls if the generated ids of nodes in the SVG are generated randomly or based on a seed. If set to `false`, the IDs are generated based on the current date and thus are not deterministic. This is the default behavior.Details ▾

[deterministicIDSeed](#deterministicidseed)string

Copy YAML

This option is the optional seed for deterministic ids. If set to `undefined` but deterministicIds is `true`, a simple number iterator is used. You can set this attribute to base the seed on a static string.

[markdownAutoWrap](#markdownautowrap)boolean default: true

Copy YAML
